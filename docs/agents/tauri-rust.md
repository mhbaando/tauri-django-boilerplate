# Agent Handbook — Tauri + Rust Shell

Stack-specific guidance for coding agents working on the desktop shell. Repo-wide rules live in `AGENTS.md`; on-demand operational steps and code snippets live in `.agents/skills/tauri-rust/`.

> **Status:** scaffolded with `bunx tauri init` (Tauri v2 / Rust) + `create-vite` React-TS. Frontend uses Tailwind CSS v4 + shadcn/ui + brand tokens from `deisgn_system/` with light/dark themes. Splashscreen flow implemented in `src-tauri/src/lib.rs` (`on_page_load` closes splash, shows/focuses main). Frontend uses TanStack Router file-based routing (`src/routes/`, generated `src/routeTree.gen.ts`) with shared auth/app layouts, login/OTP screens wired to Django HTTP endpoints through `src/lib/api-client.ts`, and a Forgot password screen (UI-only until a reset endpoint exists). Rust HTTP API layer is implemented in `src-tauri/src/api/`: centralized `ApiClient` with public and private (Bearer JWT + optional `X-Device-Id`) configs, GET/POST/PUT/PATCH/DELETE, query/header support, envelope decoding, typed `ApiError`, and multipart file upload helpers. Public auth commands in `src-tauri/src/commands/auth.rs` (`auth_login`, `auth_verify_otp`, `auth_refresh_token`, `auth_logout`, `auth_session_status`, `auth_request_password_reset`, `auth_verify_password_reset`, `auth_confirm_password_reset`) use the managed `AuthSession`; `commands/system.rs` exposes `device_info` and `set_device_id` (from `src-tauri/src/device.rs`: IP, MAC, OS, OS version, app version); `auth_login` attaches those fields to the Django login payload so backend devices are pinned with `device_ip`, `mac_address`, `os`, `os_version`, and `app_version`. Every centralized `ApiClient` request also injects device headers (`X-Device-Id`, `X-Device-IP`, `X-Device-MAC`, `X-Device-OS`, `X-Device-OS-Version`, `X-App-Version`); callers cannot override those reserved headers via `post_with_headers`. Sidecar lifecycle/process spawning is not implemented yet — capabilities stay minimal (`core:default` + custom titlebar window permissions).

## Role in the Boilerplate

The Tauri/Rust layer is the **trusted desktop host**:

- Owns the app window, menus, tray, single-instance behavior, and OS integration.
- Exposes typed commands/events to the frontend.
- Owns the Django sidecar lifecycle: port allocation, secrets, database path, spawn, health check, logs, shutdown.
- Keeps the frontend free of OS/process privileges.

## File Ownership

| Path | Responsibility |
| --- | --- |
| `src-tauri/src/main.rs` | Desktop entry only; calls `app_lib::run()`. No business logic. |
| `src-tauri/src/lib.rs` | Builder wiring: plugins, managed state, setup, `invoke_handler`, exit hook. |
| `src-tauri/src/commands/` | `#[tauri::command]` handlers; thin, validated, typed. |
| `src-tauri/src/backend/` | Sidecar manager: dev/prod decision, free port, env vars, spawn, health poll, shutdown. |
| `src-tauri/src/error.rs` | `AppError` (`thiserror` + `Serialize`). |
| `src-tauri/src/state.rs` | Shared state (`AppState`, backend handle/base URL). |
| `src-tauri/tauri.conf.json` | Product config, window, CSP, bundle (`externalBin`, icons). |
| `src-tauri/capabilities/default.json` | Narrow permissions for the main window. |
| `src-tauri/build.rs` | `tauri_build::build()`; optional `AppManifest::commands` allowlist. |
| `src-tauri/binaries/` | Generated sidecars (gitignored; `.gitkeep` only). |

## Target Stack

- Tauri v2 + Rust (edition 2021+), plugins: `tauri-plugin-shell` (sidecar), optionally `tauri-plugin-log`, `tauri-plugin-single-instance`, `tauri-plugin-opener`.
- Frontend (scaffolded): Vite 8 + React 19 + TypeScript 7 + Tailwind CSS v4 + shadcn/ui, Bun package manager, dev server `http://localhost:1420`. Brand tokens/fonts/light-dark themes in `src/index.css`; `ThemeToggle` persists theme on auth screens, while the app header uses `src/components/layout/user-menu.tsx` (profile avatar dropdown with My profile, Appearance theme switcher, and Sign out with confirmation); splashscreen at `splashscreen.html`.
- Django sidecar: PyInstaller-frozen executable named `backend`.

## Architecture Contract

```text
Frontend (React/TS)
   │  invoke("...") / events        │  fetch("http://127.0.0.1:<port>/api/v1/...")
   ▼                                ▼
Rust/Tauri host  ──spawn/env/kill──►  Django sidecar (loopback only)
```

- Frontend receives the API base URL/token only via Rust commands or a `backend-ready` event.
- Rust never proxies every API call through IPC; HTTP to loopback is the normal path.
- Dev: external Django at `http://127.0.0.1:8000`.
- Prod: Rust picks a free port, sets env vars (see `AGENTS.md`), spawns `backend`, polls `/api/health/`, emits ready.
- Auth headers: every authenticated API call needs `Authorization: Bearer <access>` **and** `X-Device-Id: <client device_id>`; refresh also requires `X-Device-Id`. Missing token → 401 envelope; invalid/expired token or device mismatch → 403 envelope.
- On `RunEvent::Exit`, kill the child. Handle spawn failure with a visible error state, not a silent hang.

### Command module organization
- Group Tauri commands by feature under `src-tauri/src/commands/<feature>/` with `mod.rs`, shared `types.rs`/`common.rs`, and small files grouped by use case (`users/read.rs`, `users/write.rs`, `users/block.rs`, `users/password.rs`, `users/sessions.rs`; `permissions/groups.rs`, `members.rs`, `group_permissions.rs`, `catalog.rs`; `auth/login.rs`, `session.rs`, `password_reset.rs`; etc.).
- Register commands in `lib.rs` via their nested module paths (`commands::users::read::users_list`); Tauri keeps the exposed command name equal to the function name, so frontend `invoke` names stay stable.

## Conventions

### Rust
- No `unwrap()`/`expect()` in command or request paths.
- Commands return `Result<T, AppError>` with serializable errors.
- Do not mark `#[tauri::command]` fns `pub`.
- Use `std::sync::Mutex` for short lock sections; don't hold guard across `.await`.
- Long-running work: `tauri::async_runtime::spawn`.
- Use `log`/`tauri-plugin-log` for sidecar output and lifecycle events.

### Tauri
- Keep capabilities minimal; scope plugin permissions explicitly.
- App commands are allowed by default; only add `AppManifest::commands` if implementing a strict allowlist.
- If CSP is enabled, allow `ipc: http://ipc.localhost` and loopback (`http://127.0.0.1:*`) in `connect-src`.
- `externalBin: ["binaries/backend"]` requires `src-tauri/binaries/backend-<target-triple>[.exe]`.
- Don't commit generated `gen/schemas`, `target/`, or sidecar binaries.

### Frontend boundary (owned by Rust contract)
- Typed wrappers in `src/lib/tauri.ts`; HTTP client in `src/lib/api.ts`.
- Wait for `backend-ready` (or retry connection refused) before API calls in packaged mode.
- No direct process spawning from JS.

## Commands

```bash
# from repo root
bun install
bun tauri dev
bun tauri build

# from src-tauri/
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test

# sidecar packaging (repo root)
scripts/build-sidecar.sh
```

## Workflows

1. **New feature touching Rust:** define command/event contract → implement command + module logic → register in `lib.rs` → typed TS wrapper → tests for pure logic → run quality gates.
2. **Backend lifecycle change:** update `src-tauri/src/backend/` and `docs/agents/django-backend.md` if the env/API contract changes. Verify both dev (external Django) and prod paths conceptually; smoke-test frozen binary with `references/packaging-sidecar.md` in the Django skill.
3. **Config/permission change:** edit `tauri.conf.json` / `capabilities/*.json`; verify `bun tauri dev`; run `bun tauri build` for bundle changes.
4. **Dependency addition:** justify, pin Tauri v2-compatible versions, update `Cargo.lock`, avoid duplicate HTTP/logging stacks.

## Verification Checklist

- [ ] `cargo fmt --check` and `cargo clippy ... -D warnings` pass.
- [ ] `cargo test` passes; pure helpers (port/env/paths) have tests.
- [ ] `bun run build` (frontend) succeeds.
- [ ] Dev path: app connects to externally run Django without spawning a sidecar.
- [ ] Prod path: sidecar binary named with the host target triple exists; app emits ready only after `/api/health/` passes.
- [ ] Child process is killed on quit; no orphaned Django.
- [ ] No broad capability/permission added; no console window on Windows release.
- [ ] No secrets, binaries, or build artifacts staged in git.

## Detailed References

- Command/event/state/error patterns & CSP: `.agents/skills/tauri-rust/references/tauri-v2.md`
- Sidecar lifecycle, env table, packaging, smoke checklist: `.agents/skills/tauri-rust/references/sidecar.md`
- Rust style, errors, async, tests: `.agents/skills/tauri-rust/references/rust-conventions.md`
- Cross-stack contract: `AGENTS.md`


- `make dev` (repo root): runs Django uvicorn (`backend/`, port 8000) and `bun run tauri dev` together via `scripts/dev.sh`, with `[django]` / `[tauri]` prefixed logs combined in one terminal and shared cleanup on exit/Ctrl-C.


## Secure token storage and automatic refresh

- `src-tauri/src/auth/secure_store.rs`: stores `{device_id, access, refresh}` JSON in the OS credential store using `keyring` (macOS Keychain / Windows Credential Manager / Linux Secret Service), keyed by `auth-session:<device_id>`. No token is written to localStorage or returned to the webview.
- `src-tauri/src/auth/jwt.rs`: decodes JWT `exp` (no signature trust) to proactively refresh 30 seconds before expiry.
- `src-tauri/src/auth/session.rs`: `AuthSession` manages token registration, serialized refresh (`tokio::sync::Mutex`), and `private_request` wrappers (GET/POST/PUT/PATCH/DELETE/multipart) that attach Bearer token + device fingerprint headers and retry once after a refresh on 401/token-expired 403. Invalid refresh tokens are cleared from secure storage.
- `auth_session_status` refreshes/validates at app entry; `auth_logout` clears only token storage — never the local device id or backend Device metadata.

## Splash bootstrap flow

1. Splash window is visible; main window stays hidden.
2. `main.tsx` registers the local device id, then invokes `app_bootstrap`.
3. `AuthSession::bootstrap()` checks/no-token public access via `GET /api/v1/auth/session/status/` (BlocklistMiddleware 403 `Access denied.` => blocked), or validates/refreshes keyring tokens against the endpoint.
4. Frontend sets initial URL to `/blocked`, `/login`, or `/` before loading/rendering the router, then calls `app_ready`.
5. `app_ready` idempotently closes splash, shows/focuses main; Rust has a 20s safety timeout on main page load so a frontend failure cannot leave the splash stuck forever.
6. `/blocked` background-polls bootstrap every 15s and on focus/visibility; auth 403 Access denied redirects there.


## Realtime WebSocket client

- `src-tauri/src/realtime.rs`: background `tokio-tungstenite` client connects to `{ws|wss}://<api-host>/ws/security/` with `Origin: http://localhost`, sends `{"type":"authenticate","token":<access>,"device_id":...}` as first message, answers server pings, sends heartbeat pings every 25s, reconnects with exponential backoff (2s → 30s), and retries blocked sockets after 30s.
- Emits Tauri events: `security-blocked` `{scope, message}`, `permissions-updated` `{version, permissions}`, `realtime-status` `{state, detail?}` (`connecting|authenticated|disconnected|blocked|unauthenticated`).
- `RealtimeManager` is managed state; starts on `auth_login` trusted success, `auth_verify_otp`, and authenticated `app_bootstrap`; stops on `auth_logout` / non-authenticated bootstrap. `realtime_connect` / `realtime_disconnect` commands allow explicit control.
- `permissions_me` command calls private `GET /api/v1/permissions/me/` through `AuthSession` (auto token refresh + device headers) and returns `{version, permissions, groups}`.
- Frontend `src/apps/realtime/realtime-context.tsx` mounts `RealtimeProvider` at the root, listens to Tauri events, navigates to `/blocked` on `security-blocked`, updates live permission badges/version in the dashboard and a sidebar live/offline indicator.


### Password reset token handling

`auth_verify_password_reset` stores the backend-issued secret reset token only in `AuthSession` process memory (`Arc<StdMutex<Option<StoredResetToken>>>`), bound to the registered device id; it returns only `{verified, expires_in}`. `auth_confirm_password_reset` sends `{reset_token, new_password, confirm_password}` with `X-Device-Id`, clears the token on success, and `auth_logout`/new reset requests also clear it. The frontend `/new-password` route is guarded by the in-memory verified flag; reloading requires re-verifying the code.
