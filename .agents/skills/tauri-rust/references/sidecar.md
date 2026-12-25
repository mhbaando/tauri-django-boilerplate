# Django Sidecar Lifecycle & Packaging (Tauri v2)

## Contract

- **Production**: Rust spawns the frozen Django executable as a Tauri sidecar. Rust picks a free loopback port, passes runtime env vars, polls `/api/health/`, then emits `backend-ready` with `{ port }`. On app exit, Rust kills the child.
- **Dev**: Django runs externally on `127.0.0.1:8000`. Rust does not spawn a sidecar in debug builds.
- **Sidecar name**: `backend`. Config: `"externalBin": ["binaries/backend"]`.
- **Binary path**: `src-tauri/binaries/backend-<target-triple>` (plus `.exe` on Windows), where you get the triple via `rustc --print host-tuple` (Rust ≥ 1.84) or `rustc -Vv`. Example: `backend-aarch64-apple-darwin`.

## Env Vars Rust Passes to Django

| Var | Value |
| --- | --- |
| `DJANGO_PORT` | Chosen loopback port |
| `DJANGO_SETTINGS_MODULE` | `config.settings.prod` |
| `DJANGO_DEBUG` | `False` |
| `POSTGRES_DB` | PostgreSQL database name |
| `POSTGRES_USER` | PostgreSQL user |
| `POSTGRES_PASSWORD` | PostgreSQL password (from local config, never hardcode) |
| `POSTGRES_HOST` | PostgreSQL host (default `127.0.0.1`) |
| `POSTGRES_PORT` | PostgreSQL port (default `5432`) |
| `REDIS_URL` | Redis URL for Django cache + Channels channel layer |
| `DJANGO_LOG_DIR` | Writable log directory for Django file logs (Tauri app data dir, e.g. `<app_data_dir>/logs`) |
| `LOG_RETENTION_DAYS` | Log retention days (default 90) |
| `DJANGO_SECRET_KEY` | Persisted random key in app data dir (or generated once and stored) |
| `DJANGO_CORS_ALLOWED_ORIGINS` | Fixed frontend origins (see AGENTS.md) |
| `DJANGO_AUTH_TOKEN` | Optional random token; Django expects `Authorization: Bearer <token>` / `X-App-Token` |

Create the app data directory with `std::fs::create_dir_all(&app_data_dir)` before spawning. Resolve via:

```rust
use tauri::Manager;
let dir = app.path().app_data_dir()?; // platform-specific app data dir
```

## Rust Implementation Sketch

```rust
// src-tauri/src/backend/mod.rs
use std::net::TcpListener;
use std::sync::Mutex;
use tauri::{App, AppHandle, Emitter, Manager};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[derive(Default)]
pub struct BackendHandle(pub Mutex<Option<CommandChild>>);
#[derive(Default)]
pub struct BackendInfo {
    pub base_url: Mutex<Option<String>>,
}

fn free_port() -> std::io::Result<u16> {
    let l = TcpListener::bind("127.0.0.1:0")?;
    Ok(l.local_addr()?.port())
}

pub fn start_or_attach(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    // Dev: external Django on 127.0.0.1:8000
    if cfg!(debug_assertions) {
        *app.state::<BackendInfo>().base_url.lock().unwrap() =
            Some("http://127.0.0.1:8000".into());
        return Ok(());
    }

    let app_data = app.path().app_data_dir()?;
    std::fs::create_dir_all(&app_data)?;
    let port = free_port()?;
    let secret_path = app_data.join("secret_key");

    let secret = match std::fs::read_to_string(&secret_path) {
        Ok(s) if !s.trim().is_empty() => s,
        _ => {
            let s = uuid::Uuid::new_v4().to_string();
            let _ = std::fs::write(&secret_path, &s);
            s
        }
    };

    let (mut rx, child) = app
        .shell()
        .sidecar("backend")?
        .env("DJANGO_PORT", port.to_string())
        .env("DJANGO_SETTINGS_MODULE", "config.settings.prod")
        .env("DJANGO_DEBUG", "False")
        .env("DJANGO_SECRET_KEY", secret)
        // PostgreSQL connection: load from local config and pass
        // POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_HOST, POSTGRES_PORT.
        // Redis: pass REDIS_URL (e.g. redis://127.0.0.1:6379/0) for cache + Channels.
        // Logs: pass DJANGO_LOG_DIR pointing to a writable app data logs directory.
        .env(
            "DJANGO_CORS_ALLOWED_ORIGINS",
            "tauri://localhost,http://tauri.localhost,https://tauri.localhost",
        )
        .spawn()?;

    app.manage(BackendHandle(Mutex::new(Some(child))));
    app.manage(BackendInfo {
        base_url: Mutex::new(Some(format!("http://127.0.0.1:{port}"))),
    });

    let handle = app.handle().clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(bytes) => {
                    eprintln!("[django] {}", String::from_utf8_lossy(&bytes).trim_end());
                }
                CommandEvent::Stderr(bytes) => {
                    eprintln!("[django:err] {}", String::from_utf8_lossy(&bytes).trim_end());
                }
                CommandEvent::Terminated(payload) => {
                    eprintln!("[django] exited: {payload:?}");
                }
                _ => {}
            }
        }
    });

    // Wait for health (blocking in setup is acceptable for a short bounded timeout,
    // better: spawn async task and emit backend-ready when healthy).
    let base_url = format!("http://127.0.0.1:{port}");
    std::thread::spawn(move || {
        for _ in 0..100 {
            if ureq::get(&format!("{base_url}/api/health/"))
                .timeout(std::time::Duration::from_millis(300))
                .call()
                .is_ok()
            {
                let _ = handle.emit("backend-ready", &base_url);
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(150));
        }
        let _ = handle.emit("backend-error", "Django backend failed to become healthy");
    });

    Ok(())
}

pub fn shutdown(app: &AppHandle) {
    if let Some(state) = app.try_state::<BackendHandle>() {
        if let Some(child) = state.0.lock().unwrap().take() {
            let _ = child.kill();
        }
    }
}
```

Notes:
- `app.manage(...)` in `setup` is fine; don't manage `BackendHandle` twice.
- `CommandChild::kill()` consumes the child; taking it out of the `Option` avoids double kills.
- On Windows, add `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]` in `main.rs` so no console window appears.
- Keep `tauri-plugin-shell` in `lib.rs`: `.plugin(tauri_plugin_shell::init())`.
- If you need a shared token, generate it alongside the secret and pass `DJANGO_AUTH_TOKEN`; expose it to the frontend only through a Rust command that returns the base URL + token (or proxy requests through Rust).

## Packaging

### Build script target

`scripts/build-sidecar.sh` (run on the target OS):

```bash
#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/backend"

uv sync --frozen
uv run pyinstaller --noconfirm --clean backend.spec

TRIPLE="$(rustc --print host-tuple)"
EXT=""
if [[ "$(uname -s)" == "MINGW"* || "$(uname -s)" == "MSYS"* || "$(uname -s)" == "CYGWIN"* ]]; then EXT=".exe"; fi

mkdir -p "$ROOT/src-tauri/binaries"
cp "dist/backend${EXT}" "$ROOT/src-tauri/binaries/backend-${TRIPLE}${EXT}"
```

- Cross-compiling PyInstaller output is not practical; build the sidecar on each target OS/arch in CI.
- Gitignore generated files under `src-tauri/binaries/` (keep `.gitkeep`).
- If `tauri dev` complains about the missing external binary, either keep the harness tolerant in code or have `scripts/dev.sh` ensure a binary exists; the dev path should not require a fresh freeze on every change.

### PyInstaller mode

- **`--onefile`** (recommended to start): single executable matches Tauri's `externalBin` model cleanly. Tradeoff: extracts to a temp dir on each launch (slower startup, more antivirus friction).
- **`--onedir`**: faster startup, but Tauri bundles only the executable for `externalBin`; the `_internal/` directory must also be shipped via `bundle.resources` and placed next to the resolved binary. More moving parts — only switch if startup time matters and you test all platforms.

### Runtime checklist

- [ ] Backend binary named `backend-<triple>` (`.exe` on Windows) in `src-tauri/binaries/`.
- [ ] `tauri-plugin-shell` initialized; sidecar spawned in `setup`.
- [ ] Free port chosen, env vars passed, app data dir created.
- [ ] Health poll has a bounded timeout and emits `backend-ready` / `backend-error`.
- [ ] Child killed on `RunEvent::Exit` (and startup handles a stale port/token gracefully).
- [ ] No console window on Windows release builds.
- [ ] `DJANGO_DEBUG=False`, loopback-only bind, token/auth enabled if handling sensitive data.
- [ ] Frontend waits for `backend-ready` before calling the API (or retries on connection refused).
