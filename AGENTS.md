# AGENTS.md — Tauri + Rust + Django Boilerplate

Reusable desktop-app boilerplate: **Tauri v2 (Rust)** desktop shell + **Vite frontend** + **Django REST backend** (Python) with PostgreSQL, Redis, Django Channels (WebSockets) served by uvicorn (ASGI), bundled as a Tauri sidecar.

## Current Status

Scaffolded so far:
- **Backend**: Django 5.2.20 + DRF + SimpleJWT in `backend/` (`uv`, PostgreSQL via psycopg 3, Redis cache + Channels channel layer, WhiteNoise static serving, `config/asgi.py` + `config/routing.py`, versioned API routing (`config/api/v1/urls.py`), uvicorn ASGI, settings split `config/settings/{base,dev,prod}.py`, `.env` loaded with python-dotenv, shared `common/` infrastructure (base models, response envelope, centralized pagination, Redis response cache), **five implemented apps**: `apps.auth` (email/password + OTP login, trusted devices, device-bound JWT access/refresh, JWT middleware), `apps.users` (custom email-login User model + user CRUD), `apps.security` (failed-attempt tracking, automatic blocklist, blocklist middleware, staff block/unblock API, realtime SecurityConsumer), `apps.audit` (request/action audit log, error log, 90-day retention/rotation, read-only log APIs), and `apps.permissions` (group/permission management, factory groups, versioned permission cache, live WebSocket updates), 94 tests passing).
- **Frontend / Tauri**: scaffolded with official `bunx tauri init` + `create-vite` React-TS. Stack: Vite 8 + React 19 + TypeScript 7 + Tailwind CSS v4 + shadcn/ui (Radix Nova style, `components.json`). Brand system from `deisgn_system/` implemented in `src/index.css` (light/dark tokens, Space Grotesk/IBM Plex Sans/JetBrains Mono via Fontsource, 6px control radius, brand palette); `ThemeToggle` persists `boilerplate-theme` in localStorage with system preference support. Dedicated splashscreen window (`splashscreen.html` + `src/splash.css`, branded logo/progress) shown while `main` is hidden; `src-tauri/src/lib.rs` `on_page_load` closes splash and reveals main when main finishes loading. **Rust API layer** in `src-tauri/src/api/`: centralized `ApiClient` with `ApiConfig`/`ApiAuth` supporting `Public` and `Private { token, device_id }` (Bearer JWT + `X-Device-Id`); methods GET/POST/PUT/PATCH/DELETE, query params, extra headers, and multipart file uploads (`UploadFile`, `post_multipart`/`put_multipart`); decodes the `{error, Message, data}` envelope into typed Rust data or serializable `ApiError`. Public auth commands in `src-tauri/src/commands/auth.rs`: `auth_login`, `auth_verify_otp`, `auth_refresh_token`, all using the managed public `ApiClient`. Device pinning: `src-tauri/src/device.rs` collects IP/MAC (via `local_ip_address`/`mac_address`), OS (`std::env::consts::OS`), OS version (`os_info`), and app version (`CARGO_PKG_VERSION`); `device_info` command powers the title bar, and `auth_login` always enriches the Django payload with `device_id`, `device_ip`, `mac_address`, `os`, `os_version`, `app_version` (+ `platform`/`device_name`). Backend `Device` and `OTPChallenge` store `mac_address`, `os`, `os_version`, `app_version`, `last_ip`; `LoginSerializer` validates/normalizes them, trusted logins refresh metadata, and OTP verification copies the challenge metadata onto the trusted Device. Backend test suite: 96 passing. Frontend auth API invokes these Tauri commands at runtime (browser dev falls back to fetch); capabilities remain minimal (`core:default`) plus `core:window` allow-minimize/toggle-maximize/close/start-dragging for the custom titlebar. Toasts: Sonner (`src/components/ui/sonner.tsx` + `src/lib/toast.ts`, `toastSuccess`/`toastError`) mounted in the root route and wired to auth/lock success + error events. **Per-request device fingerprint headers**: every centralized `ApiClient` request (public, private, and multipart) automatically sends `X-Device-Id`, `X-Device-IP` (valid IP only), `X-Device-MAC` (valid MAC only), `X-Device-OS`, `X-Device-OS-Version`, and `X-App-Version`; the frontend registers its persistent local device id at startup via `set_device_id` (`src/lib/device-id.ts` + `src/lib/device-info.ts`). Backend `RequestAuditMiddleware` reads these headers into `RequestContext`, and both `AuditLog` and `ErrorLog` persist `device_id`, `device_ip`, `mac_address`, `os`, `os_version`, `app_version` (in addition to server-observed `ip_address`); backend test suite: 98 passing. Main window is frameless (`decorations: false`); `src/components/layout/title-bar.tsx` is rendered by the root route on every screen: left shows logo + app name on line 1 and `v0.1.0 | IP icon address | MAC icon address` on line 2 (device info via Rust `network_info` command using `local_ip_address`/`mac_address`, frontend helper `src/lib/network.ts`); right shows platform-styled minimize / maximize-or-restore / close controls (macOS round buttons, Linux compact rounded buttons, Windows square buttons; close uses destructive/red hover) using `data-tauri-drag-region="deep"` and the Tauri window API. Custom brand app icon source `src-tauri/app-icon.png` generated into `src-tauri/icons/` via `bunx tauri icon`. **TanStack Router file-based routing** in `src/routes/` (generated `src/routeTree.gen.ts` via `@tanstack/router-plugin/vite`), grouped into folders: `src/routes/_auth/route.tsx` layout + `login.tsx`, `verify-otp.tsx`, `forgot-password.tsx`; `src/routes/_app/route.tsx` layout (sidebar shell) + `index.tsx` protected dashboard. **Self-contained apps** live in `src/apps/`: `src/apps/auth/` (api/session/device/countdown/types, `components/` incl. auth layout + OTP/password/form components, `pages/` for login/verify/forgot) and `src/apps/dashboard/`; shared code only lives in `src/components/` (ui, brand, layout/title-bar, theme-toggle), `src/layouts/` (AppLayout), `src/hooks/`, and `src/lib/`. Login + OTP verification are wired to Django `POST /api/v1/auth/login/` and `POST /api/v1/auth/otp/verify/` via `src/lib/api-client.ts` (`VITE_API_BASE_URL`, default `http://127.0.0.1:8000`). OTP expiry/resend deadlines use server `expires_in`/`resend_after`, stored as absolute deadlines in `sessionStorage` and recomputed on visibility/focus; the backend stays authoritative. Password is kept in memory only for resend (never persisted); after reload resend requires password confirmation. No sign-up screen or link. Password recovery is fully connected as a **three-step device-bound flow**: `/forgot-password` calls `auth_request_password_reset` → `POST /api/v1/auth/password-reset/request/` (`{email, device_id}`, generic anti-enumeration response, hashed 6-digit code emailed, 5-minute expiry, 1-minute resend cooldown, 2 attempts, bound to user + device); `/reset-password` is the OTP verification screen calling `auth_verify_password_reset` → `POST /api/v1/auth/password-reset/verify/` which returns a **secret reset token bound to that user + device**; the Rust command stores the token only in process memory (never returned to the webview) and issues a sanitized `{verified, expires_in}`; `/new-password` calls `auth_confirm_password_reset` → `POST /api/v1/auth/password-reset/confirm/` using the in-memory token + `X-Device-Id` to set the password with confirmation and Django password validators, then consumes/clears the token. Other devices/people cannot use the token. Both endpoints are public; frontend routes: `_auth/forgot-password.tsx`, `_auth/reset-password.tsx`, `_auth/new-password.tsx`. **Secure session lifecycle (Rust)**: access/refresh JWTs are stored only in the OS credential store via `keyring` (`src-tauri/src/auth/secure_store.rs`, service `com.boilerplate.desktop`, entry `auth-session:<device_id>`); auth commands strip tokens from responses so the webview/localStorage never receives them. `AuthSession` (`src-tauri/src/auth/session.rs`) proactively refreshes when the access JWT is within 30s of `exp` (decoded in `auth/jwt.rs`), serializes concurrent refreshes with a `tokio::sync::Mutex`, and `private_request`/`get`/`post`/`put`/`patch`/`delete`/`post_multipart` attach the rotated token + device fingerprint headers and retry once on auth/token errors. `auth_session_status` validates/refreshes on app entry; `auth_logout` deletes only the keyring token entry (device id/info and backend Device record stay). Frontend `AuthSession` marker stores only `{device, email}`; legacy tokens in localStorage are stripped on read; `lockWorkspace` calls Rust `auth_logout` before clearing UI state. Commands: `auth_refresh_token`, `auth_logout`, `auth_session_status`. **API rate limiting**: centralized Redis-backed layered fixed-window limiter in `common/rate_limit/` (`ApiRateLimitMiddleware`, ordered after `RequestAuditMiddleware` before `BlocklistMiddleware`/JWT/DRF so every `/api/` request — public, private, blocked, invalid-token — is counted). Policies: universal defaults applied automatically to EVERY `/api/` request — global per-IP (`300/min`) and global per-device (`120/min` via `X-Device-Id`, hashed identity keys) — plus optional view-declared scopes resolved automatically by URL `resolve()` from `rate_limit_scope` class attribute or `@rate_limit("scope")` decorator (`common/rate_limit/scopes.py`, no URL-to-policy map to maintain). Scoped rate limits live in `common/rate_limit/scopes.py` (`SCOPED_RATE_LIMITS` dict, e.g. `auth_login: "12/min"`) so they can be reviewed/edited next to scope resolution; auth views declare `auth_login`, `auth_otp_verify`, `auth_refresh`, `auth_password_reset_request/confirm`, `auth_session_status`. Global IP/device limits remain configurable via `RATE_LIMIT_GLOBAL_*` env; `RATE_LIMIT_ENABLED` toggles the layer. Unknown/misconfigured scopes are logged and skipped rather than crashing the API. Uses atomic `cache.add` + `cache.incr` time-bucketed Redis counters (no read-modify-write races), fails open with a warning log if Redis is unavailable, returns `429` with the exact error envelope + `Retry-After`/`X-RateLimit-Policy/Limit/Remaining/Reset` headers, skips CORS preflight OPTIONS, and logs 429s through audit/error logs. **Rust WebSocket realtime**: `src-tauri/src/realtime.rs` runs a background `tokio-tungstenite` client to `/ws/security/`, authenticates with the secure-store access token + device id, sends heartbeat pings, reconnects with exponential backoff, and emits Tauri events `security-blocked`, `permissions-updated`, `realtime-status`. It starts automatically after login/OTP/bootstrap-authenticated and stops on logout; a blocking event exits the socket and retries slowly. Frontend `src/apps/realtime/` (`RealtimeProvider` in the root route) listens to events, routes to `/blocked` on live block, fetches permissions snapshots through Rust private command `permissions_me` (auto-refresh + device headers), and updates the dashboard Live security card + sidebar live indicator on `permissions.updated` events. **Reusable DataTable** (`src/components/data-table.tsx`, types in `data-table-types.ts`): configurable search (`search={{ fields, placeholder, value, onValueChange }}`; local filtering by default, server-side when `onValueChange` is provided; column `searchValue` supported), first-column checkbox selection by default (`selectable`/`selectedRowIds`/`onSelectionChange`), four-button pagination (First/Previous/Next/Last) via `pagination={{ page, pageSize, totalItems, onPageChange }}`, last-column `pr-4` padding on all table cells/headers, loading skeletons, empty state, toolbar/footer. Used on Blocked Devices with server search (`?search=` on blocklist API) and filters. **Sidebar navigation** (`src/layouts/app-layout.tsx`): the logo lives only in the custom title bar; the sidebar has a collapsible Users group (`List` → `/users`), Home (`/`), Permissions (`/permissions`), and Management links: Blocked Devices (`/blocked-devices`), Audit Logs (`/audit-logs`), Error Logs (`/error-logs`), with active-route highlighting and router breadcrumb labels. Each menu has its own folder under both `src/routes/_app/` and `src/apps/`: `users/list/index.tsx` + `apps/users/list/` (`/users/list`), `users/permissions/index.tsx` + `apps/users/permissions/` (`/users/permissions`, under Users at the same level as List), `management/blocked-devices/index.tsx` + `apps/management/blocked-devices/` (`/management/blocked-devices`), and likewise `audit-logs` and `error-logs`; `_app/index.tsx` is Home `/`. **Blocked devices page**: Rust private commands in `src-tauri/src/commands/blocklist.rs` (`blocklist_list`, `blocklist_block`, `blocklist_unblock`, `blocklist_delete`) call `/api/v1/security/blocklist/` through `AuthSession` (auto-refresh + device headers). Backend supports `POST /api/v1/security/blocklist/` (block), `POST /api/v1/security/blocklist/{id}/unblock/` (deactivate + preserve record), and `DELETE /api/v1/security/blocklist/{id}/` (unblock if active + soft-delete record via `delete_entry`, preserving audit logs). Frontend `src/apps/management/blocked-devices/blocked-devices-page.tsx` uses reusable `DataTable`: blocklist API groups entries by `(block_type, value)` into one row with `block_count` (shown as `N× blocked` under Status), active representative preferred, status/type filters, server search across block + device metadata, modal block form, Block/Unblock toggle and Delete actions (delete soft-deletes all history records for that block_type+value; global ConfirmDialog requires typing DELETE). Combined device columns: Device/Value (value + device name + user email), OS/Version (OS/platform·OS version + app version), IP/MAC (last IP + MAC). Backend `BlockEntrySerializer` enriches device blocks with nested `device` metadata from `Device` (prefetched per page by `BlocklistViewSet`) and blocklist search includes device fields. Pagination buttons are icon-only First/Previous/Next/Last with aria-labels/tooltips. **Confirmation dialogs**: global `ConfirmDialogProvider`/`useConfirm()` in `src/components/confirm-dialog.tsx` (mounted in `__root.tsx`) provides promise-based warning/confirmation modals for destructive actions (used by Blocked Devices delete); destructive dialogs require typing exact `DELETE` (uppercase) before the confirm button enables (`confirmationText` option overrides). Blocked Devices row actions toggle **Block/Unblock** depending on status plus **Delete**, with modal delete confirmation and status history list. **Audit Logs page**: Rust private command `audit_logs_list` (`src-tauri/src/commands/audit.rs`) calls `GET /api/v1/audit/logs/` via `AuthSession`; backend audit selector/view supports `search` across action/outcome/actor/path/method/message/device/target/request fields plus existing filters. Frontend `src/apps/management/audit-logs/audit-logs-page.tsx` uses `DataTable` with server search, outcome/method filters, 4-button pagination, combined Action/Outcome, Actor/Device and Request columns, and a read-only detail dialog showing actor, request, device metadata, message, changes and metadata JSON. **Error Logs page**: Rust private command `error_logs_list` (`src-tauri/src/commands/audit.rs`) calls `GET /api/v1/audit/errors/`; backend error-log selector/view supports `search` across error_type/severity/exception/message/actor/path/method/device/request plus severity/error_type/method filters. Frontend `src/apps/management/error-logs/error-logs-page.tsx` uses `DataTable` with server search, filters, 4-button pagination, combined Error/Severity, Message/Exception, Request, Actor/Device, Device/Network columns and read-only detail dialog with traceback + metadata JSON. **Users page**: Rust private commands in `src-tauri/src/commands/users.rs`: `users_list` (pagination/search/is_active/is_staff), `user_get`, `user_create`, `user_update` (supports clearing fields), `user_block` (blocklist API user batch), `user_unblock` (finds active user block and unblocks), `user_delete` (soft delete). Backend users selector/view supports `search` (email/name/phone), `is_active`, `is_staff` filters. Users routes: `/users/list` (row click opens profile; row actions show an Edit icon button in the actions column plus a shadcn `DropdownMenu` more-actions trigger with a Security label section (Change password, Reset password, Block/Unblock) and Delete (row-click/keyboard guards ignore menu/dialog interactions so actions open modals instead of navigating)) and `/users/$userId` profile page (`src/apps/users/profile/users-profile-page.tsx`) with a horizontal action toolbar: Edit (photo upload + preview), Change password, Reset password (emails reset code; admin-issued code binds to verifying device), Block/Unblock, Delete (global DELETE confirmation). Backend actions `POST /api/v1/users/{id}/change-password/` (password validators + audit) and `POST /api/v1/users/{id}/reset-password/` (admin reset code, blank device bound on verify); Rust commands `user_change_password`, `user_reset_password`. Users list uses `DataTable` fixed layout with server search, status filter, icon-only pagination, combined User column with a shared avatar on the left beside the email and name | phone icons line (— placeholders), Status/Created columns, create/edit dialogs where photo upload (`patch_multipart`) is the first field on edit, plus List-side Change password dialog and Block/Unblock/Reset/Delete actions. **Splash boot flow**: main window stays hidden while splash is visible; `main.tsx` registers device id, calls Rust `app_bootstrap` (checks block status via public `GET /api/v1/auth/session/status/`, validates/refreshes keyring session; backend `BlocklistMiddleware` 403 `Access denied.` => blocked), then routes to `/blocked`, `/login`, or `/` before loading/rendering the router and calling `app_ready` to reveal main + close splash (Rust has a 20s safety timeout). `/blocked` screen auto-rechecks every 15s plus window focus/visibility and manually; auth 403 `Access denied.` responses also redirect to `/blocked`.

Until a path exists on disk, treat the layout and commands below as the **target contract**. Do not introduce an alternative layout without updating this file first.

## Target Repository Layout

```text
tauri-django-boilerplate/
├── AGENTS.md
├── README.md
├── .env.example
├── .gitignore
├── .editorconfig
├── package.json                  # frontend + Tauri CLI scripts
├── vite.config.ts
├── tsconfig.json
├── index.html
├── src/                          # frontend source (React + TypeScript)
│   ├── main.tsx
│   ├── App.tsx
│   └── lib/
│       ├── tauri.ts              # typed invoke() wrappers
│       └── api.ts                # HTTP client for the Django API
├── src-tauri/                    # Tauri v2 + Rust crate
│   ├── Cargo.toml
│   ├── build.rs
│   ├── tauri.conf.json
│   ├── capabilities/             # permissions/capabilities JSON
│   ├── icons/
│   ├── binaries/                 # generated sidecars (gitignored)
│   └── src/
│       ├── main.rs               # entry point only, calls lib::run()
│       ├── lib.rs                # builder, plugins, setup, handlers
│       ├── commands/             # #[tauri::command] handlers
│       ├── backend/              # Django sidecar lifecycle manager
│       ├── error.rs
│       └── state.rs
├── backend/                      # Django REST backend (layered folders per app)
│   ├── manage.py
│   ├── entrypoint.py             # frozen sidecar entry: migrate + uvicorn ASGI
│   ├── pyproject.toml
│   ├── uv.lock
│   ├── backend.spec
│   ├── config/                   # project configuration only
│   │   ├── urls.py               # admin + versioned API mounts (api/v1/, api/v2/, ...)
│   │   ├── api/
│   │   │   └── v1/urls.py        # /api/v1/ routes: SimpleJWT + app includes
│   │   ├── asgi.py               # ProtocolTypeRouter: http + websocket
│   │   ├── wsgi.py
│   │   ├── routing.py            # root WebSocket URL patterns
│   │   └── settings/
│   │       ├── base.py
│   │       ├── dev.py
│   │       └── prod.py
│   ├── common/                   # shared infrastructure package (installed app: AppConfig signals + mgmt commands)
│   │   ├── models/               # BaseModel + mixins/managers: UUID, timestamps, audit users, soft delete
│   │   ├── mixins/               # reusable model/serializer/view mixins
│   │   ├── utils/                # pure helper functions (no business logic)
│   │   ├── exceptions/           # domain errors + DRF exception handler
│   │   ├── permissions/          # shared DRF permissions
│   │   └── validators/           # shared validators
│   └── apps/                     # domain Django apps
│       ├── auth/                 # implemented: OTP login, devices, device-bound JWT, middleware (label app_auth)
│       ├── users/                # implemented: custom User model + CRUD endpoints
│       ├── security/             # implemented: attempts, blocklist entries, blocklist middleware, staff API
│       ├── audit/                # implemented: AuditLog, ErrorLog, request middleware, retention, read-only log APIs
│       ├── permissions/          # implemented: group/permission management, factory groups, versioned cache, live WS updates
│       ├── core/                 # planned: health endpoint + app-level helpers
│       └── <domain>/             # e.g. items/
│           ├── apps.py
│           ├── urls.py
│           ├── admin.py
│           ├── models/           # schema: fields, relations, constraints, properties
│           ├── selectors/        # read-only queries (list/get/filter)
│           ├── services/         # write use-cases; transactions; no DRF imports
│           ├── serializers/      # input validation + output representation
│           ├── views/            # thin HTTP layer; calls selectors/services
│           ├── permissions/      # app-specific permissions
│           ├── filters/          # query-param FilterSets
│           ├── validators/       # app-specific validation helpers
│           ├── consumers/        # optional: Channels WebSocket consumers
│           ├── signals/          # optional; register in apps.py ready()
│           ├── tasks/            # optional background tasks
│           ├── routing.py        # optional: app WebSocket routes
│           ├── migrations/
│           └── tests/            # test_<entity>_selectors/services/api.py
├── scripts/
│   ├── dev-backend.sh            # run Django dev server
│   ├── build-sidecar.sh          # PyInstaller + target-triple copy
│   └── dev.sh                    # Django dev + tauri dev
├── docs/agents/
│   ├── tauri-rust.md
│   └── django-backend.md
└── .agents/skills/               # project skills (Pi / Agent Skills)
    ├── tauri-rust/SKILL.md
    └── django-backend/SKILL.md
```

## Architecture Contract

- **Frontend ↔ Rust**: Tauri `invoke()` commands and events. Rust owns OS-level work.
- **Frontend ↔ Django**: plain HTTP to `http://127.0.0.1:<port>` with `/api/v1/` prefix (versioned API: `/api/v1/`, future `/api/v2/`).
- **Rust owns Django's lifecycle**: spawn the packaged sidecar in production, wait for health, kill it on app exit. The frontend never spawns processes.
- **Dev mode**: Django runs separately on `127.0.0.1:8000` under uvicorn (via `scripts/dev-backend.sh` or `scripts/dev.sh`); Tauri dev connects to it without spawning a sidecar.
- **Production**: Django is frozen with PyInstaller and shipped via `bundle.externalBin`, served by **uvicorn (ASGI)**. Rust chooses a free loopback port, passes runtime config via environment variables, and polls `/api/health/`.
- **WebSockets**: Django Channels + `channels_redis` Redis channel layer; clients connect to `ws://127.0.0.1:<port>/ws/...`. Consumers stay thin and call `services`/`selectors`.
- **Security realtime channel (`/ws/security/`)**: `apps.security.consumers.SecurityConsumer`; client connects, then sends `{"type": "authenticate", "token": "<access>", "device_id": "<device_id>"}` within `WS_AUTH_TIMEOUT_SECONDS` (10s; token NOT in query string). Server validates device-bound JWT + blocklist (user/device/IP), replies `{"type": "security.authenticated", "user_id", "device_id"}`, joins Channels groups `security.user.<user_uuid>`, `security.device.<device_uuid>`, `security.ip.<sha256(ip)[:32]>`, and `permissions.user.<user_uuid>`; answers `ping` → `pong`; pushes `{"type": "permissions.updated", "version", "permissions": [...]}` to affected users when groups/permissions change (after commit; socket stays open). Any block creation schedules a post-commit broadcast (`transaction.on_commit`) to the matching groups; the consumer pushes `{"type": "security.blocked", "scope": "user|device|ip", "message": "Access denied."}` and immediately closes with WebSocket code **4003** — live sessions/devices are disconnected the moment a block commits (no waiting for token expiry). On auth failure: `security.error` + close 4401. Redis channel layer must be reachable.
- **Loopback only**: Django must bind `127.0.0.1`, never `0.0.0.0`.
- **Database**: PostgreSQL (psycopg 3), configured by `POSTGRES_*` env vars. Dev reads them from `backend/.env`; packaged builds receive them from Rust. Generated secrets live in the Tauri app data directory — never inside the app bundle or repo.
- **Redis**: Django cache + Channels channel layer, configured by `REDIS_URL` (`redis://127.0.0.1:6379/0` in dev).
- **Permissions (Django built-in)**: every business view is gated by Django's built-in model permissions (`add/change/delete/view_<model>`) through `apps.permissions.permissions.DjangoModelPermissionsWithView`, set as DRF's global `DEFAULT_PERMISSION_CLASSES`. Superusers pass; public exceptions are auth entry points (`LoginView`, `VerifyOTPView`, `RefreshTokenView`) and health. Groups/permissions management under `/api/v1/permissions/`: `GET /me/` (own effective permissions + version + groups, `IsAuthenticated`), `GET /catalog/` (all Django permissions, requires `auth.view_permission`), `GET/POST /groups/`, `GET/PUT/PATCH/DELETE /groups/{id}/` (`auth.view/add/change/delete_group`), `PUT /groups/{id}/permissions/` `{permissions: ["app.codename", ...]}` and `POST /groups/{id}/users/` `{user_id}` + `DELETE /groups/{id}/users/{user_id}/` (require `auth.change_group`). Permissions are cached per user with global version key (`PERMISSION_VERSION_KEY`/`PERMISSION_CACHE_TTL_SECONDS=300`, Redis; DB fallback; version bumped by services and Django m2m/group signals); changes broadcast `{"type": "permissions.updated", "version": n, "permissions": [...]}` over `/ws/security/` to affected users via `permissions.user.<uuid>` groups after commit. Factory groups (`apps.permissions.factory.FACTORY_GROUPS`: User Manager, Security Manager, Auditor, Permission Manager) are created/synced by `uv run python manage.py sync_permissions`. Permission management actions are audited (`permission.group_*`, `permission.factory_synced`).
- **Pagination & Redis caching**: list endpoints use centralized `common.pagination.CustomPageNumberPagination`/`PaginatedListMixin` (default `page_size=10`, `max_page_size=100`, query params `page`/`page_size`; invalid/out-of-range page falls back to page 1) and return `{"error": false, "Message": "Success", "data": {"count": N, "results": [...]}}`. Centralized response cache (`common/cache/`): `ResponseCacheMiddleware` (after JWT middleware) caches authenticated JSON `GET` 200 responses **in Redis only** (`django.core.cache.backends.redis.RedisCache` via `REDIS_URL`; **no PostgreSQL cache tables**), keyed by path + sorted query string (filters + pagination) + hashed `Authorization` + `X-Device-Id` + cache namespace/global versions + permission version; TTL `API_RESPONSE_CACHE_TTL_SECONDS=60`; sets `X-Cache: HIT/MISS`; only caches requests with `Authorization` header. Invalidation: signals on User/Group/Permission/Group m2m/BlockEntry save/delete bump namespace versions (`users`, `permissions`, `security`), AuditLog/ErrorLog delete bumps `audit`, permission changes bump permission version; `python manage.py clear_api_cache [--namespace N]` bumps global/namespace versions. `API_RESPONSE_CACHE_ENABLED` toggles it. Cache failures never break requests.
- **API**: JSON only in production. **URL-path versioned**: all domain/auth routes live under `/api/v1/` (`config/api/v1/urls.py` includes each app's `urls.py`; mounted in `config/urls.py` via `re_path(r"^api/(?P<version>v1)/", include("config.api.v1.urls"))`); DRF uses `URLPathVersioning` (`DEFAULT_VERSION="v1"`, `ALLOWED_VERSIONS=["v1"]`). Future versions add `config/api/v2/urls.py`, a matching mount, and `"v2"` in `ALLOWED_VERSIONS`. DRF defaults: `apps.auth.authentication.DeviceBoundJWTAuthentication` + `IsAuthenticated` (global default permission — do NOT repeat `permission_classes = [IsAuthenticated]` in views; override only for explicit public/different access). Login identifier is **email** (`AUTH_USER_MODEL="users.User"`, inherits `common.models.BaseModel`, fields include `phone` + `photo`).
- **Auth flow (`apps.auth`, mounted at `/api/v1/auth/`):** `POST login/` with `{email, password, device_id, device_name?, platform?}` → if device_id is already trusted for that user, returns tokens immediately (`otp_required: false`); otherwise emails a 6-digit OTP and returns `{otp_required: true, otp_id, expires_in, resend_after}` (5-min TTL, hashed OTP, max **2** verification attempts, single use). OTP resend cooldown is exponential: level 1 = 1 min, level 2 = 5 min, then 15 min → 45 min → 135 min → capped at 300 min (5 hours); requests during cooldown reuse the still-valid pending challenge (no resend), while a locked/expired challenge during cooldown returns **429** envelope. `POST otp/verify/` with `{otp_id, code}` verifies OTP, saves/trusts the `Device` for that user, and returns device-bound tokens (`access` 15 min, `refresh` 7 days) with `device_id` claim. `POST token/refresh/` requires `{refresh}` plus `X-Device-Id` header and rotates/blacklists the old refresh token. Auth endpoints are public; all other API endpoints require `Authorization: Bearer <access>` **and** `X-Device-Id: <device_id>` header matching the token's device.
- **JWT middleware/auth:** `apps.auth.middleware.JWTAuthenticationMiddleware` validates Bearer access tokens for `/api/` (except `/api/v1/auth/`) and returns **403** JSON envelope for expired/invalid tokens, missing/mismatched device header, inactive/deleted user/device; `DeviceBoundJWTAuthentication` provides the same enforcement inside DRF. No logout (stateless JWT + rotation/blacklist).
- **Users app:** `GET/POST /api/v1/users/`, `GET/PUT/PATCH/DELETE /api/v1/users/{id}/` (soft delete).
- **Audit & error logging (`apps.audit`)**: `RequestAuditMiddleware` sets a per-request UUID (`X-Request-ID` header) and contextvars (method, path, IP, `X-Device-Id`, authenticated user) and logs every non-excluded request to `AuditLog` (`action="http.request"`, path, method, status_code, outcome, duration_ms, actor/actor_email, IP, device_id, request_id, sanitized query metadata). Excluded prefixes: `/api/health/`, `/static/`, `/media/`, `/favicon.ico`. Explicit service audit events record semantic actions and before/after changes: `user.created/updated/deleted` (changes snapshot, no passwords), `auth.login.success/otp_challenge/failed/denied`, `auth.otp.verified`, `security.block/unblock/user_deactivated/user_reactivated`. Sensitive keys (password/token/secret/otp/authorization/code/access/refresh/key) are recursively redacted; messages are single-line (log-injection hygiene).
  - `ErrorLog` captures every API exception through the wrapped DRF exception handler (`apps.audit.handlers.api_exception_handler`) plus middleware-level HTTP >=400 responses and unhandled exceptions: severity, error_type, exception_class, message, status_code, method, path, actor, IP, device_id, request_id, traceback, sanitized metadata. Logging failures never break requests.
  - **Retention/rotation**: DB logs (`AuditLog`, `ErrorLog`) are pruned by `python manage.py rotate_logs` (default `LOG_RETENTION_DAYS=90`, supports `--retention-days`, `--batch-size`, `--dry-run`; hard-deletes old rows in batches). File logs use `TimedRotatingFileHandler` daily at midnight with `backupCount=90` (UTC) in `LOG_DIR` (`DJANGO_LOG_DIR` overrides for packaged sidecar). Run `rotate_logs` daily (cron/scheduler).
  - **Read-only log APIs** (gated by Django perms `audit.view_auditlog` / `audit.view_errorlog`): `GET /api/v1/audit/logs/` (retrieve: `/api/v1/audit/logs/{id}/`) and `GET /api/v1/audit/errors/` (`/errors/{id}/`) with simple filters (`action`, `outcome`, `actor_email`, `path`, `method`, `status_code`, `request_id`, `target_type`, `target_id`; errors: `error_type`, `severity`, ...) and centralized pagination (`page`/`page_size`). Logs are append-only; APIs are read-only (no POST/PATCH/DELETE).
- **Automatic blocking (`apps.security`)**: failed login attempts are tracked in `LoginAttempt` (soft-deleted on successful password login to reset counters).
  - Unknown/wrong username (email not found): **3** failures within `LOGIN_FAILURE_WINDOW_MINUTES` (15) per IP+device → automatically block that `device_id` + IP (`BlockType.DEVICE` + `IP`) in one batch.
  - Correct user + wrong password: **5** failures within the window per user → deactivate the user (`is_active=False`) and block the user + all known `Device` records + current `device_id` + current IP in one batch (`BlockType.USER/DEVICE/IP`, `reason="wrong_password"`).
  - Blocked machines/devices are rejected by `apps.security.middleware.BlocklistMiddleware` before any view: any `/api/` request (except `/api/health/`) from a blocked IP or with a blocked `X-Device-Id` header returns **403** `{"error": true, "Message": "Access denied.", "data": []}`. Blocked users/devices are also rejected in login/OTP verification, JWT validation, and refresh validation.
  - Manual blocklist API (gated by Django perms `security.view_blockentry` / `add_blockentry` / `delete_blockentry`): `GET/POST /api/v1/security/blocklist/` (list active entries / block entity `{block_type: user|device|ip, value, reason?, expires_at?}`) and `DELETE /api/v1/security/blocklist/{id}/` (unblock; unblocking a user entry cascades the whole auto-block batch and reactivates the user). Block entries live in `BlockEntry` with optional `expires_at` (`AUTO_BLOCK_TTL_MINUTES=0` means permanent until unblocked). Blocklist lookups are cached (`BLOCKLIST_CACHE_TTL_SECONDS`, DB fallback on cache miss/error) and cache entries are invalidated on block/unblock.
- The only unversioned operational endpoint is the sidecar liveness probe `GET /api/health/` → `{"status": "ok"}` (planned, public).
- **Response envelope (all JSON API views)**: success is `{"error": false, "Message": "Success", "data": ...}` (use `common.responses.success_response`); errors are `{"error": true, "Message": "...", "data": []}` (use `common.responses.error_response`). Global `common.exceptions.handlers.api_exception_handler` wraps every DRF/domain/HTTP error into the error envelope. `data` may be an object, list, or paginated payload. Keys are exact: lowercase `error`, capital `Message`, lowercase `data`.
- **Tauri origins** for CORS/CSRF: `tauri://localhost` (macOS/Linux), `http://tauri.localhost` (Windows), `https://tauri.localhost`, plus the Vite dev origin (`http://localhost:1420`).

Environment variables passed by Rust to Django (target contract):

| Variable | Purpose |
| --- | --- |
| `DJANGO_PORT` | Loopback port chosen by Rust |
| `DJANGO_SETTINGS_MODULE` | `config.settings.prod` in packaged builds |
| `POSTGRES_DB` | PostgreSQL database name |
| `POSTGRES_USER` | PostgreSQL user |
| `POSTGRES_PASSWORD` | PostgreSQL password |
| `POSTGRES_HOST` | PostgreSQL host |
| `POSTGRES_PORT` | PostgreSQL port |
| `REDIS_URL` | Redis URL for cache + Channels channel layer |
| `DJANGO_SECRET_KEY` | Generated/persisted per install |
| `DJANGO_DEBUG` | `False` in packaged builds |
| `DJANGO_CORS_ALLOWED_ORIGINS` | Comma-separated frontend origins |
| `DJANGO_AUTH_TOKEN` | Optional local sidecar token (separate from JWT; JWT signing uses `DJANGO_SECRET_KEY`) |
| `OTP_DELIVERY_CHANNEL` | `email` now; pluggable for WhatsApp later |
| `OTP_EXPIRY_MINUTES` / `OTP_MAX_ATTEMPTS` | OTP code TTL (5 min) / max verification attempts (2) |
| `OTP_COOLDOWN_INITIAL_MINUTES` / `OTP_COOLDOWN_SECOND_MINUTES` / `OTP_COOLDOWN_FACTOR` / `OTP_COOLDOWN_MAX_MINUTES` | Exponential resend cooldown schedule (defaults 1 / 5 / 3 / 300 → 1m, 5m, 15m, 45m, 135m, 300m cap) |
| `DJANGO_EMAIL_BACKEND` / `DEFAULT_FROM_EMAIL` / `EMAIL_*` | Email delivery backend + sender (console in dev, SMTP env in prod) |
| `UNKNOWN_USER_MAX_ATTEMPTS` / `WRONG_PASSWORD_MAX_ATTEMPTS` | Auto-block thresholds: 3 (unknown email) / 5 (wrong password for existing user) |
| `LOGIN_FAILURE_WINDOW_MINUTES` / `AUTO_BLOCK_TTL_MINUTES` / `BLOCKLIST_CACHE_TTL_SECONDS` | Attempt window 15m, auto-block TTL (0=permanent), blocklist cache TTL 30s |
| `LOG_RETENTION_DAYS` / `DJANGO_LOG_DIR` / `DJANGO_LOG_LEVEL` | Log retention 90d (DB prune + daily file rotation), log directory (default `backend/logs`, packaged: writable app data dir), log level |
| `WS_AUTH_TIMEOUT_SECONDS` | Seconds to authenticate a WebSocket before server closes it (default 10, code 4401) |
| `PERMISSION_CACHE_TTL_SECONDS` | Versioned effective-permission cache TTL in Redis/cache (default 300) |
| `API_RESPONSE_CACHE_TTL_SECONDS` / `API_RESPONSE_CACHE_ENABLED` | Redis API response cache TTL (60s) / enable toggle |

## Commands

```bash
# Frontend (Bun is the default; keep the lockfile consistent)
bun install
bun run dev
bun run build
bun run typecheck
bun run lint

# Tauri
bun run tauri dev
bun run tauri build

# Both Django + Tauri in one terminal, combined prefixed logs
make dev

# Rust (from src-tauri/)
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test

# Django (from backend/)
uv sync
uv run python manage.py check
uv run uvicorn config.asgi:application --env-file .env --reload --host 127.0.0.1 --port 8000
uv run python manage.py makemigrations
uv run python manage.py migrate
uv run python manage.py collectstatic --noinput
uv run pytest
uv run ruff check .
uv run ruff format --check .

# Sidecar packaging
scripts/build-sidecar.sh
```

## Cross-Cutting Rules

- **Never** bind Django to `0.0.0.0` or disable CORS/ALLOWED_HOSTS with `*`.
- **Never** commit `.env`, PostgreSQL credentials, secrets, `src-tauri/binaries/*` (except `.gitkeep`), `src-tauri/target/`, `src-tauri/gen/`, `dist/`, `node_modules/`, `.vite/`, `.venv/`, `__pycache__/`.
- **Frontend routing/auth**: use TanStack Router file-based routes (`src/routes/`); group route files in folders under `src/routes/` (`_auth/route.tsx` + page route files; `_app/route.tsx` + `index.tsx`). Keep each app self-contained in `src/apps/<app>/` (pages, components, API, state/types) unless something is genuinely shared; shared UI/brand/layout/title-bar live in `src/components/`, shared app shell in `src/layouts/`, shared hooks in `src/hooks/`, shared utilities in `src/lib/`. Add new pages as route files rather than manual route arrays. Auth screens: no sign-up flow; login/OTP call `src/apps/auth/api.ts`; never persist passwords or OTP codes (in-memory resend password only); derive resend/expiry timers from server values stored as absolute deadlines, never a pure client decrement, and handle 429/server errors without bypassing server enforcement. Forgot-password UI must stay generic to avoid account enumeration.
- **Frontend/design system**: use Tailwind v4 + shadcn/ui components (`src/components/ui/`), brand tokens from the brand guide (light `bg #EEF1F3 / surface #FFFFFF / text #17212B / muted #526170 / primary #1F6F54 / danger #B4481F / accent #F2B632`; dark `bg #10171F / surface #17212B / text #EEF1F3 / muted #A7B4C0 / primary #3FAE82 / danger #F08A5D`); fonts Space Grotesk headings, IBM Plex Sans UI, JetBrains Mono code. Respect `prefers-reduced-motion`, focus rings, 4.5:1 contrast, 44px targets, sentence-case labels. Splash behavior is owned by Rust (`on_page_load`) — keep `main` hidden and splash visible until main finishes loading; no backend API/commands until explicitly added.
- **Never** launch Django from the frontend via the shell plugin; use the Rust lifecycle manager.
- Keep Tauri capabilities minimal. App commands are allowed by default; add plugin permissions only for the specific plugin commands used.
- Keep Rust code in `src-tauri/src/lib.rs` modules; `main.rs` only calls `lib::run()`.
- **Rust API client**: every Tauri command that calls Django must go through the managed `ApiClient` in `src-tauri/src/api/` (never raw `reqwest` in commands). Public endpoints use the managed public client; private endpoints build `client.as_private(token)` (or `as_private_with_device(token, device_id)`) so Bearer JWT + `X-Device-Id` are centralized. File uploads use `UploadFile` + multipart methods. Keep command errors as `ApiError` and frontend toasts wired through `toastSuccess`/`toastError` (Sonner).
- Keep Django settings split (`base`/`dev`/`prod`) and driven by environment variables.
- **Common model base**: every concrete model inherits `common.models.BaseModel` — UUID `id`, `created_at`/`updated_at`, nullable `created_by`/`updated_by` audit FKs, and soft delete (`deleted_at`). Default manager `objects` hides soft-deleted rows; `all_objects` includes them; `objects.with_deleted()`, `objects.only_deleted()`; `.delete()` soft-deletes, `.restore()` restores, `.hard_delete()` permanently deletes. Audit fields are set by services (never by serializers/clients).
- **Backend layering**: each domain app splits concerns into folders (`models/`, `selectors/`, `services/`, `serializers/`, `views/`, …). Views are thin; writes go through `services` (atomic), reads through `selectors`; serializers only validate/shape data; models hold schema + invariants. Shared building blocks (abstract models, mixins, utils, exceptions) live in `backend/common/`, never in an app. Package `__init__.py` files re-export the public API of each layer. Full rules: `.agents/skills/django-backend/references/layout-and-settings.md`.
- **Auth separation**: `apps.auth` handles authentication (password + OTP login, trusted devices, JWT issuance/refresh, JWT middleware/auth) only. `apps.users` handles only user CRUD (create/update/delete/list/retrieve). Do not mix auth endpoints into users or user CRUD into auth; no logout endpoint with stateless JWT.
- **Auth security**: use generic "Invalid email or password." for both wrong password and unknown/deleted email; never reveal whether an email exists. Store only hashed OTP codes; enforce expiry, max attempts, single use, invalidation of previous OTPs, and resend cooldown. Tokens must be device-bound (`device_id` claim) and requests must include matching `X-Device-Id`; refresh requires the same header. Device/binding failures and expired/invalid access tokens return 403 envelope via middleware.
- **Permissions**: DRF default is `apps.permissions.permissions.DjangoModelPermissionsWithView` (Django built-in model permissions: GET/HEAD → `view_<model>`, POST → `add_<model>`, PUT/PATCH → `change_<model>`, DELETE → `delete_<model>`). Every business view is permission-gated by default — do not add `permission_classes = [IsAuthenticated]`; add explicit permission classes only where access genuinely differs (public auth entry points `AllowAny`, own-permissions view `IsAuthenticated`, custom actions `HasDjangoPermission("auth.change_group")`). Never use ad-hoc role flags/`IsAdminUser` for business authorization — create/assign Django groups/permissions via `apps.permissions` (or factory groups). Permission changes must bump the permission version (`bump_permission_version`) and notify via `notify_permissions_changed`; signals also bump version on direct m2m/group changes. Clear Django's per-user `_perm_cache` before recomputing effective permissions. Use `sync_permissions` management command to seed factory groups after migrations.
- **Caching & pagination**: every list view must use `common.pagination.PaginatedListMixin` (never hand-roll lists); cache layer is Redis-only (`common/cache/`), no cache tables in PostgreSQL. Key includes path, normalized query (filters + pagination), auth/device identity hashes and version keys. Invalidate via signals/services on data changes; never serve cached responses to different users/devices; skip caching on errors/auth endpoints/health. Add tests with real JWT headers for HIT/MISS, filter/page keys, invalidation after update/delete/permission change, and `clear_api_cache`.
- **Audit/logging**: logs are append-only (no update/delete endpoints; staff read-only only); never log passwords, tokens, OTP codes, secrets, auth headers, or request bodies; keep sensitive-key redaction when adding audit fields; middleware records every request except health/static/media; retention is 90 days (`rotate_logs` + daily rotating file handler with 90 backups); log failures must never break requests.
- **Security/blocking**: never bypass `BlocklistMiddleware` for new API paths; keep `/api/health/` exempt (sidecar liveness). Check block status in login/OTP/JWT/refresh flows, use `AccessDeniedError` → 403 envelope, and invalidate blocklist cache on every block/unblock. Blocklist management endpoints use built-in model permissions (`security.view/add/delete_blockentry`). IP-only blocking is a defense-in-depth layer (not sole protection; shared NAT/local loopback caveat) — keep device binding + OTP as primary controls.
- **Responses**: views must return `success_response(...)` (never a bare `Response(data)`) and raise exceptions for error paths (never build ad-hoc error dicts). Keep the envelope keys exact (`error`, `Message`, `data`).
- **API versioning**: never add new domain routes outside `/api/v1/` (or the current version). New endpoints go in the current version's URL module; breaking changes create a new version (`config/api/v2/urls.py`) while keeping v1 working. Keep domain apps version-agnostic where possible; use version-specific serializers/views only when the contract changes. The `/api/health/` liveness probe stays unversioned for the Rust sidecar manager.
- Any new dependency must be justified; prefer existing stack pieces over adding new frameworks/plugins.
- Update this file and the relevant stack doc when conventions or paths change.

## Agent Docs and Skills

- **Tauri + Rust handbook**: `docs/agents/tauri-rust.md`
- **Django backend handbook**: `docs/agents/django-backend.md`
- **Skills** (project-local, auto-discovered):
  - `.agents/skills/tauri-rust/SKILL.md` — Tauri v2/Rust tasks, commands, capabilities, sidecar lifecycle, packaging.
  - `.agents/skills/django-backend/SKILL.md` — Django/DRF tasks, settings, migrations, tests, CORS/CSRF, PyInstaller packaging.

Load the matching skill (or `/skill:tauri-rust`, `/skill:django-backend`) before working on that stack.
