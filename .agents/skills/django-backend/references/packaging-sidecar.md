# PyInstaller Packaging & Sidecar Runtime

## Runtime Contract (from Rust)

Rust passes:

| Env var | Meaning |
| --- | --- |
| `DJANGO_PORT` | Loopback port to serve on (required in prod) |
| `DJANGO_SETTINGS_MODULE` | `config.settings.prod` |
| `POSTGRES_DB` | PostgreSQL database name |
| `POSTGRES_USER` | PostgreSQL user |
| `POSTGRES_PASSWORD` | PostgreSQL password |
| `POSTGRES_HOST` | PostgreSQL host |
| `POSTGRES_PORT` | PostgreSQL port |
| `REDIS_URL` | Redis URL for cache + Channels channel layer |
| `DJANGO_SECRET_KEY` | Per-install secret |
| `DJANGO_DEBUG` | `False` |
| `DJANGO_CORS_ALLOWED_ORIGINS` | Comma-separated Tauri origins |
| `DJANGO_AUTH_TOKEN` | Optional local sidecar token (JWT auth uses `DJANGO_SECRET_KEY`) |
| `OTP_DELIVERY_CHANNEL` / `OTP_EXPIRY_MINUTES` / `OTP_MAX_ATTEMPTS` | OTP provider (`email` now; WhatsApp later), TTL 5m, max 2 verification attempts |
| `OTP_COOLDOWN_INITIAL_MINUTES` / `OTP_COOLDOWN_SECOND_MINUTES` / `OTP_COOLDOWN_FACTOR` / `OTP_COOLDOWN_MAX_MINUTES` | Exponential resend cooldown (1m, 5m, 15m, 45m, 135m, 300m cap) |
| `UNKNOWN_USER_MAX_ATTEMPTS` / `WRONG_PASSWORD_MAX_ATTEMPTS` / `LOGIN_FAILURE_WINDOW_MINUTES` | Auto-block thresholds 3 (unknown email) / 5 (wrong password) within 15m window |
| `AUTO_BLOCK_TTL_MINUTES` / `BLOCKLIST_CACHE_TTL_SECONDS` | Auto-block duration (0 = permanent until unblocked) / blocklist cache TTL (30s) |
| `LOG_RETENTION_DAYS` / `DJANGO_LOG_DIR` / `DJANGO_LOG_LEVEL` | Log retention (90d), writable log dir (packaged sidecar must use app-data dir), log level |
| `PERMISSION_CACHE_TTL_SECONDS` | Versioned effective-permission cache TTL (default 300s, Redis) |
| `API_PAGE_SIZE` / `API_MAX_PAGE_SIZE` | Centralized pagination defaults (20 / 100) |
| `API_RESPONSE_CACHE_TTL_SECONDS` / `API_RESPONSE_CACHE_ENABLED` | Redis response cache TTL (60s) / toggle |
| `DJANGO_EMAIL_BACKEND` / `DEFAULT_FROM_EMAIL` / `EMAIL_HOST` / `EMAIL_PORT` / `EMAIL_HOST_USER` / `EMAIL_HOST_PASSWORD` / `EMAIL_USE_TLS` | OTP email delivery (console in dev; SMTP in packaged builds) |

The frozen binary must:
1. Set `DJANGO_SETTINGS_MODULE=config.settings.prod` and call `django.setup()`.
2. Apply migrations non-interactively.
3. Serve HTTP + WebSockets on `127.0.0.1:$DJANGO_PORT` (never `0.0.0.0`) through ASGI (`config.asgi:application`) with **uvicorn**.
4. Respond `200 {"status":"ok"}` at `/api/health/`.
5. Run without a Python installation or source tree on the target machine.

## `backend/entrypoint.py`

```python
import os
import sys


def main() -> None:
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.prod")
    os.environ.setdefault("DJANGO_DEBUG", "False")

    import django

    django.setup()

    from django.core.management import call_command

    # Ensure schema is present in the configured PostgreSQL database.
    call_command("migrate", interactive=False, verbosity=0, database="default")

    import uvicorn

    # ASGI app: HTTP + WebSocket (Channels) via uvicorn.
    from config.asgi import application

    port = int(os.environ.get("DJANGO_PORT", "8000"))
    host = "127.0.0.1"

    print(f"backend listening on http://{host}:{port}", flush=True)
    uvicorn.run(application, host=host, port=port, log_level="info")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # keep the traceback visible in sidecar logs
        print(f"fatal: {exc}", file=sys.stderr, flush=True)
        raise
```

- Use **uvicorn** with the ASGI application `config.asgi:application` (`--reload`/workers disabled in the frozen entrypoint). It serves both HTTP and WebSockets (Django Channels).
- Redis must be reachable at `REDIS_URL` for the channel layer (WebSockets) and cache; if Redis is unavailable, WebSocket features fail even though HTTP may still work.
- Keep loopback-only binding; uvicorn handles SIGTERM/SIGINT shutdown cleanly.
- Migrations on startup must be idempotent (Django `migrate` is).
- Log to stdout/stderr so Rust can forward sidecar logs.

## PyInstaller Spec (`backend/backend.spec`)

Start with a CLI onefile build. Example spec:

```python
# backend/backend.spec
from PyInstaller.utils.hooks import collect_submodules

hiddenimports = (
    collect_submodules("rest_framework")
    + collect_submodules("corsheaders")
    + collect_submodules("channels")
    + collect_submodules("apps")
)

a = Analysis(
    ["entrypoint.py"],
    pathex=["."],
    binaries=[],
    datas=[],
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["tkinter", "test", "unittest"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
)
```

Command form (if a spec isn't used):

```bash
uv run pyinstaller --noconfirm --clean --onefile --name backend \
  --collect-submodules rest_framework \
  --collect-submodules channels \
  --collect-submodules apps \
  entrypoint.py
```

Notes:
- Build **on each target OS/arch** (PyInstaller does not cross-compile).
- Django's own hooks handle most framework modules; `collect_submodules` for your apps, DRF and `channels` avoids missing dynamic imports. If the frozen binary fails importing `channels_redis`, `redis`, `uvicorn`, or `websockets`, add explicit hidden imports/collections for those packages. Always smoke-test the frozen binary.
- No admin/sessions/static app in prod → no need to bundle admin templates/static. If you add them, add their data files (`--add-data` / `datas` via `collect_data_files("django.contrib.admin")`) and collect static at build time; test the frozen binary.
- Antivirus false positives / Gatekeeper: sign and notarize the final app bundle; `--onefile` boots slower (self-extract). `--onedir` is faster but requires shipping `_internal/` via Tauri `bundle.resources` and resolving the path at runtime — only migrate when needed.

## Build & Copy

From repo root `scripts/build-sidecar.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/backend"

uv sync --frozen --no-dev 2>/dev/null || uv sync --frozen
uv run pyinstaller --noconfirm --clean backend.spec

TRIPLE="$(rustc --print host-tuple)"
EXT=""
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) EXT=".exe" ;;
esac

mkdir -p "$ROOT/src-tauri/binaries"
cp "dist/backend${EXT}" "$ROOT/src-tauri/binaries/backend-${TRIPLE}${EXT}"
echo "Sidecar built: src-tauri/binaries/backend-${TRIPLE}${EXT}"
```

Tauri config:

```json
{ "bundle": { "externalBin": ["binaries/backend"] } }
```

Tauri resolves the sidecar name `backend` to `binaries/backend-<target-triple>` (`.exe` on Windows) and bundles it next to the app executable.

## Frozen-Binary Smoke Test

Before wiring Rust:

```bash
cd /tmp
DJANGO_PORT=8123 \
DJANGO_SETTINGS_MODULE=config.settings.prod \
DJANGO_SECRET_KEY=test-secret \
DJANGO_CORS_ALLOWED_ORIGINS=tauri://localhost \
REDIS_URL=redis://127.0.0.1:6379/0 \
POSTGRES_DB=tauri_django_boilerplate_test \
POSTGRES_USER=postgres \
POSTGRES_PASSWORD='<local-password>' \
POSTGRES_HOST=127.0.0.1 \
POSTGRES_PORT=5432 \
  /path/to/src-tauri/binaries/backend-$(rustc --print host-tuple)

# in another shell
curl -s http://127.0.0.1:8123/api/health/
# => {"status":"ok"}
```

Check:
- [ ] Starts without the backend source tree / virtualenv visible.
- [ ] Serves HTTP through uvicorn (server header `uvicorn`).
- [ ] Health endpoint returns 200 JSON.
- [ ] Migrations created tables in the configured PostgreSQL database.
- [ ] Redis channel layer works (`REDIS_URL` reachable); WebSocket hello/handshake check against a consumer with `WebsocketCommunicator` or a small WS client.
- [ ] Auth flow works against the frozen binary: `/api/v1/auth/login/` returns OTP challenge for a new device and the configured email/SMTP provider receives a 6-digit code; `/api/v1/auth/otp/verify/` issues device-bound tokens; second login on same `device_id` skips OTP; `/api/v1/auth/token/refresh/` with `X-Device-Id` rotates; protected endpoints return 401 without token and 403 for invalid/expired token or device mismatch; `app_auth`/`token_blacklist` migrations applied; `/api/health/` still works unversioned.
- [ ] Centralized API cache/pagination works against the frozen binary: Redis-backed response cache with `X-Cache: HIT/MISS`, filters + page params cached separately, data update/delete invalidates immediately, `clear_api_cache` works, list responses paginated; no cache tables in PostgreSQL.
- [ ] Permissions work against the frozen binary: `uv run python manage.py sync_permissions` creates factory groups after migrations; no-permission user gets 403 envelope on business endpoints; group permission changes update access and push `permissions.updated` over `/ws/security/`.
- [ ] Audit/error logging works against the frozen binary: every request gets an audit row + `X-Request-ID`; errors create ErrorLog rows with tracebacks; `DJANGO_LOG_DIR` points to a writable app-data directory; rotated file logs exist; schedule `rotate_logs` daily.
- [ ] Blocklist works against the frozen binary: 3 unknown-email attempts block IP+device; blocked device requests get 403 envelope before reaching views; staff block/unblock API works; blocklist cache uses Redis with DB fallback.
- [ ] No import errors or missing template/static errors in stderr.
- [ ] Clean exit when killed.

## Dev vs Prod

- Dev: Django source with `DJANGO_SETTINGS_MODULE=config.settings.dev` on `127.0.0.1:8000`, run by `scripts/dev-backend.sh`; Rust debug build does not spawn a sidecar.
- Prod: frozen `backend` sidecar on a Rust-chosen loopback port with `config.settings.prod`; Rust waits for `/api/health/` and kills the process on exit.
- Keep dev-only dependencies (`pytest`, `ruff`, `pyinstaller`) in dev dependency groups; only runtime packages get frozen.
