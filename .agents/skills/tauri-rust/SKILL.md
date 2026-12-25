---
name: tauri-rust
description: Use when working on the Tauri v2 desktop shell or Rust code in this repository — commands, events, state, capabilities/permissions, plugins, the Django sidecar lifecycle, Tauri configuration, or building/packaging the desktop app.
---

# Tauri v2 + Rust

**Status:** scaffolded (`bunx tauri init`, Vite 8 + React 19 + TS 7 + Tailwind v4 + shadcn/ui + TanStack Router file-based routes, brand tokens + light/dark theme, splashscreen window shown while `main` is hidden; `on_page_load` reveals `main`/closes splash). Auth UI invokes Rust commands (`auth_login`, `auth_verify_otp`, `auth_refresh_token`, `auth_request_password_reset`, `auth_verify_password_reset`, `auth_confirm_password_reset`) from `src-tauri/src/commands/auth.rs`, which call the centralized `ApiClient` in `src-tauri/src/api/` (public vs private JWT configs, all HTTP methods + multipart uploads, envelope decoding). `src-tauri/src/device.rs` collects device IP/MAC/OS/OS-version/app-version and `auth_login` attaches them for backend device pinning; `device_info` command powers the title bar. `ApiClient::with_headers` injects device fingerprint headers (`X-Device-Id`, `X-Device-IP`, `X-Device-MAC`, `X-Device-OS`, `X-Device-OS-Version`, `X-App-Version`) on every public/private/multipart request; the frontend registers `device_id` at startup via `set_device_id`. Sonner toasts (`src/lib/toast.ts`, `src/components/ui/sonner.tsx`) handle success/error feedback. **Secure session**: tokens live only in OS credential storage (`src-tauri/src/auth/secure_store.rs` via `keyring`), never in localStorage; `AuthSession` auto-refreshes expiring access JWTs and wraps private requests with one retry + device headers; `auth_logout` clears tokens only (device id/info remains). **Splash boot**: `app_bootstrap` checks device block/session (blocked → `/blocked`, unauthenticated → `/login`, authenticated → `/`), router renders, then `app_ready` reveals main + closes splash (20s Rust safety timeout); `/blocked` polls/rechecks. **Realtime**: Rust WebSocket client (`src-tauri/src/realtime.rs`, `tokio-tungstenite`) authenticates to Django Channels `/ws/security/` with stored token + device id, emits `security-blocked`/`permissions-updated`/`realtime-status`, reconnects with backoff; frontend `RealtimeProvider` updates view and redirects to `/blocked` live; `permissions_me` private command fetches snapshot via `AuthSession`. **No sidecar lifecycle yet**. Read `references/tauri-v2.md` for code patterns and `references/sidecar.md` before changing the Django process lifecycle, and `references/rust-conventions.md` for Rust style/error handling.

## Ground Rules

- **Tauri v2** (not v1 syntax). Put logic in `src-tauri/src/lib.rs` and modules; `main.rs` only calls `lib::run()`. Splash: `splashscreen` window visible + `main` hidden in `tauri.conf.json`; Rust `on_page_load` closes splash and shows/focuses `main` when `PageLoadEvent::Finished` (no JS IPC needed for splash; don't add backend calls/commands until asked). Frontend design tokens/theme live in `src/index.css`/`src/lib/theme.ts` per brand guide; use shadcn/ui components in `src/components/ui/`.
- Commands defined with `#[tauri::command]` are callable by all windows by default in Tauri v2. Only add `AppManifest::commands` in `build.rs` if you intentionally want an allowlist.
- Keep Rust commands organized by feature folder under `src-tauri/src/commands/<feature>/` with a `mod.rs`, shared `types.rs`/`common.rs`, and small files grouped by use case (e.g. `users/{read,write,block,password,sessions}.rs`, `permissions/{groups,members,group_permissions,catalog}.rs`, `auth/{login,session,password_reset}.rs`). Register nested module paths in `lib.rs`; Tauri command names remain function names.
- Capabilities in `src-tauri/capabilities/` gate **plugin/core** IPC permissions. Add only the narrowest permission needed, with an explicit scope for shell/sidecar entries.
- **Every command that talks to Django goes through `src-tauri/src/api/` `ApiClient`** (managed public state or `as_private(token)` / `as_private_with_device(token, device_id)`). Do not call `reqwest` directly from commands; use `UploadFile` + multipart methods for uploads and return `ApiError`.
- **Rust spawns and owns the Django sidecar.** Never spawn the backend from frontend JS. Frontend talks to Django over HTTP on `127.0.0.1`.
- In dev mode (`cfg!(debug_assertions)` or an explicit `TAURI_DEV_BACKEND=external` env), connect to the externally run Django server (default `http://127.0.0.1:8000`) instead of spawning a sidecar.
- Never use `0.0.0.0`; bind/connect loopback only.
- Do not hand-edit generated schemas in `src-tauri/gen/`.
- Keep dependencies lean; run `cargo fmt` and `cargo clippy --all-targets --all-features -- -D warnings` before finishing.

## Repo Map (target)

```text
src-tauri/
├── Cargo.toml
├── build.rs                    # tauri_build::build()
├── tauri.conf.json             # productName, identifier, devUrl, frontendDist, bundle
├── capabilities/default.json   # window + plugin permissions
├── binaries/                   # backend-<target-triple> sidecars (generated, gitignored)
└── src/
    ├── main.rs                 # calls app_lib::run()
    ├── lib.rs                  # Builder, plugins, setup, invoke_handler, RunEvent
    ├── commands/               # #[tauri::command] handlers
    ├── backend/                # sidecar spawn, port/token, health check, kill
    ├── error.rs                # serializable error type
    └── state.rs                # managed state (AppState/BackendHandle)
```

## Workflows

### Add a Tauri command

1. Implement the handler in `src-tauri/src/commands/`:
   ```rust
   #[tauri::command]
   async fn get_status(state: tauri::State<'_, crate::state::AppState>) -> Result<Status, crate::error::AppError> {
       Ok(state.status())
   }
   ```
2. Register it in `lib.rs`:
   ```rust
   .invoke_handler(tauri::generate_handler![commands::get_status])
   ```
3. Use a typed `Serialize` return/error type (not `String` errors) for nontrivial commands.
4. Add a typed wrapper in `src/lib/tauri.ts`:
   ```ts
   import { invoke } from "@tauri-apps/api/core";
   export const getStatus = () => invoke<Status>("get_status");
   ```

### Add a plugin or capability

1. Add Rust crate + `bun add @tauri-apps/plugin-<name>` if the frontend calls it.
2. Register the plugin: `.plugin(tauri_plugin_<name>::init())`.
3. Add only the needed permissions to `capabilities/default.json` (scoped, not `*`).
4. Verify with `bun tauri dev`; errors about missing permissions come from the capability scope.

### Backend sidecar lifecycle

1. Build/freeze Django (see the `django-backend` skill) into `src-tauri/binaries/backend-<target-triple>` (`.exe` on Windows).
2. `tauri.conf.json`:
   ```json
   { "bundle": { "externalBin": ["binaries/backend"] } }
   ```
3. Register `tauri-plugin-shell` in `lib.rs`.
4. In `.setup()`, spawn via `app.shell().sidecar("backend")`, pass env vars (`DJANGO_PORT`, `DJANGO_SECRET_KEY`, `DJANGO_SETTINGS_MODULE=config.settings.prod`, origins, `POSTGRES_*`, `REDIS_URL`), store the `CommandChild` in managed state, and forward stdout/stderr to logs.
5. Poll `GET http://127.0.0.1:<port>/api/health/` until ready (with timeout), then emit a `backend-ready` event with the port/token.
6. In `RunEvent::Exit` / `ExitRequested`, kill the child.
7. Never hardcode a port in production — pick a free loopback port with `TcpListener::bind("127.0.0.1:0")`.
8. Full code: `references/sidecar.md`.

### Dev runs

- `bun tauri dev`: frontend + Rust app. Backend dev server runs separately (`scripts/dev.sh` starts both).
- Do not require a freshly PyInstaller-built sidecar for dev.
- `bun tauri build`: production bundle; run `scripts/build-sidecar.sh` first.

### Quality gates

```bash
cd src-tauri
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cd ..
bun run build
bun tauri build   # when packaging/sidecar/config changed
```

## Common Pitfalls

- Editing `main.rs` instead of `lib.rs` (mobile builds break; follow the official pattern).
- Marking a `#[tauri::command]` function `pub` — the generated glue fails (`__cmd__...` duplicate). Keep handlers private or in modules with non-`pub` command fns.
- Setting a strict CSP in `tauri.conf.json` without allowing `ipc: http://ipc.localhost` and `http://127.0.0.1:*` in `connect-src` — IPC and API calls silently fail. See `references/tauri-v2.md`.
- Missing `-<target-triple>` suffix on sidecar binaries; build fails or the binary is missing at runtime.
- Blocking the main thread while waiting for health — use `tauri::async_runtime::spawn` / async command.
- Leaving orphaned Django processes on quit or crash; always kill the child and consider a startup cleanup.
- Enabling broad shell/fs permissions instead of narrow scopes.


- `make dev` (repo root): runs Django uvicorn (`backend/`, port 8000) and `bun run tauri dev` together via `scripts/dev.sh`, with `[django]` / `[tauri]` prefixed logs combined in one terminal and shared cleanup on exit/Ctrl-C.
