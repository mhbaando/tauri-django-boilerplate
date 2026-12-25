# Tauri v2 Reference

## Project Structure (official)

```text
.                          # frontend root
├── package.json
├── index.html
├── src/                   # frontend source
└── src-tauri/             # Rust/Tauri crate
    ├── Cargo.toml
    ├── build.rs           # tauri_build::build()
    ├── tauri.conf.json    # main config + Tauri CLI project marker
    ├── src/
    │   ├── main.rs        # desktop entry; calls app_lib::run()
    │   └── lib.rs         # shared entry point + #[cfg_attr(mobile, tauri::mobile_entry_point)]
    ├── capabilities/      # capability JSON/TOML files (auto-enabled)
    ├── icons/
    └── gen/schemas/       # generated capability schemas (gitignored)
```

## tauri.conf.json — Relevant Keys

```json
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "Boilerplate",
  "version": "0.1.0",
  "identifier": "com.example.boilerplate",
  "build": {
    "devUrl": "http://localhost:1420",
    "frontendDist": "../dist",
    "beforeDevCommand": "bun run dev",
    "beforeBuildCommand": "bun run build"
  },
  "app": {
    "windows": [
      { "title": "Boilerplate", "width": 1200, "height": 800, "resizable": true }
    ],
    "security": {
      "csp": null
    }
  },
  "bundle": {
    "active": true,
    "targets": "all",
    "icon": ["icons/32x32.png", "icons/128x128.png", "icons/icon.icns", "icons/icon.ico"],
    "externalBin": ["binaries/backend"]
  }
}
```

- Relative `externalBin` paths are resolved relative to `src-tauri/`.
- Vite dev server should use the same port as `build.devUrl` (Tauri default `1420`).

### CSP when you enable it

Tauri's IPC needs `ipc: http://ipc.localhost` in `connect-src`, and the Django API needs loopback. Example:

```json
"security": {
  "csp": "default-src 'self'; connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:* http://localhost:*; img-src 'self' asset: http://asset.localhost data:; style-src 'self' 'unsafe-inline'"
}
```

Adjust for your frontend's needs (fonts, images, etc.). Verify both IPC and API work after enabling.

## Commands, Events, State

```rust
// src-tauri/src/commands/mod.rs
pub mod status;

// src-tauri/src/commands/status.rs
use serde::Serialize;

#[derive(Serialize)]
pub struct BackendStatus {
    pub ready: bool,
    pub port: Option<u16>,
}

#[tauri::command]
pub async fn get_backend_status(
    state: tauri::State<'_, crate::state::AppState>,
) -> Result<BackendStatus, crate::error::AppError> {
    let port = *state.backend_port.lock().unwrap();
    Ok(BackendStatus { ready: port.is_some(), port })
}
```

```rust
// src-tauri/src/lib.rs
mod backend;
mod commands;
mod error;
mod state;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(state::AppState::default())
        .setup(|app| {
            backend::start_or_attach(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::status::get_backend_status
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                backend::shutdown(app_handle);
            }
        });
}
```

Emit and listen:

```rust
use tauri::{Emitter, Manager};
app.emit("backend-ready", serde_json::json!({ "port": 8765 }))?;
```

```ts
import { listen } from "@tauri-apps/api/event";
const unlisten = await listen<{ port: number }>("backend-ready", (e) => {
  console.log("backend on", e.payload.port);
});
```

## Errors

```rust
// src-tauri/src/error.rs
use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("backend spawn failed: {0}")]
    Spawn(String),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}

impl Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}
```

Commands returning `Result<T, AppError>` reject the JS promise with the serialized error.

## Capabilities and Permissions

- Files in `src-tauri/capabilities/*.json` are auto-enabled unless `app.security.capabilities` explicitly lists identifiers.
- App commands registered via `invoke_handler` are allowed for all windows/webviews by default. Restrict with `AppManifest::commands` in `build.rs` if needed:

```rust
fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&["get_backend_status"]),
        ),
    )
    .unwrap();
}
```

- Plugin calls from JS require explicit permissions. Example `capabilities/default.json`:

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "description": "Main window capability",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "opener:default"
  ]
}
```

- If JS ever spawns a sidecar (not recommended for this repo), scope it minimally:

```json
{
  "identifier": "shell:allow-spawn",
  "allow": [{ "name": "backend", "sidecar": true, "args": false }]
}
```

Prefer spawning from Rust, where the plugin API is not gated by capability scopes. Keep `shell` plugin permissions out of the frontend unless there is a concrete need.

## Plugins Worth Knowing

| Need | Plugin |
| --- | --- |
| Spawn packaged Django sidecar | `tauri-plugin-shell` |
| Persistent logs | `tauri-plugin-log` |
| App data dir path | `app.path().app_data_dir()` (core `Manager`/`PathResolver`) |
| Single desktop instance | `tauri-plugin-single-instance` |
| Open links externally | `tauri-plugin-opener` |

## State Types

- `tauri::State<'_, T>` requires `T: Send + Sync + 'static`; wrap mutable values in `Mutex`/`RwLock` (std or tokio).
- Register with `.manage(...)` or `app.manage(...)` in setup.
- Avoid holding a `std::sync::MutexGuard` across `.await`.
