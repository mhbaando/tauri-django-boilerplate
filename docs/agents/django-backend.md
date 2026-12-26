# Agent Handbook — Django Backend

Stack-specific guidance for coding agents working on `backend/`. Repo-wide rules live in `AGENTS.md`; on-demand operational steps, code examples and the mandatory layer rules live in `.agents/skills/django-backend/`.

> **Status:** Django 5.2.20 + DRF + SimpleJWT project is scaffolded in `backend/` (`config/settings/{base,dev,prod}.py`, PostgreSQL via psycopg 3, Redis cache + Channels layer, `config/asgi.py` + `config/routing.py`, versioned API routing (`config/api/v1/urls.py`), uvicorn ASGI, `.env` loaded with python-dotenv, `common/` infrastructure: base models, response envelope, centralized pagination, Redis response cache). **Five apps are implemented:** `apps.auth` (email/password + OTP login, trusted devices, device-bound JWT access/refresh, JWT middleware; app label `app_auth`), `apps.users` (custom `users.User` inheriting `BaseModel` + user CRUD), `apps.security` (failed-attempt tracking, automatic/user blocklist, blocklist middleware, block/unblock API, realtime WS consumer), `apps.audit` (request/action audit logs, error logs, 90-day retention/rotation, read-only log APIs), and `apps.permissions` (Django built-in group/permission management, factory groups, versioned permission cache, live WebSocket updates). Other apps follow the layer rules below.

## Role in the Boilerplate

Django is a **local REST API sidecar** owned by the Tauri host:

- Serves versioned JSON under `/api/v1/` (future `/api/v2/`) and WebSockets under `/ws/` via ASGI (uvicorn + Django Channels) on `127.0.0.1:<port>`. Security realtime channel: `/ws/security/` (see below).
- `apps.permissions` owns permission management on Django's built-in `Group`/`Permission`/`User`: group CRUD, assign permissions to groups, add/remove users from groups, permission catalog, `/me/` effective permissions snapshot, factory groups (`sync_permissions`), versioned permission cache, realtime WS updates. See "Permissions & Groups" below.
- `apps.security` owns automatic and manual blocking: failed login attempts (`LoginAttempt`), blocklist entries (`BlockEntry`, types `user`/`device`/`ip`), blocklist middleware, and staff management endpoints. See "Automatic blocking & blocklist" below.
- Splits responsibilities: `apps.auth` owns authentication only; `apps.users` owns the custom user model (`users.User`, `AUTH_USER_MODEL="users.User"`, inherits `BaseModel`; email login; `phone` + `photo` fields) and user CRUD (`GET/POST /api/v1/users/`, `GET/PUT/PATCH/DELETE /api/v1/users/{id}/`). DRF defaults are `apps.auth.authentication.DeviceBoundJWTAuthentication` + `IsAuthenticated` (global; don't repeat `permission_classes = [IsAuthenticated]` in views). JWT is stateless: **no logout endpoint**.
- **Auth flow (`apps.auth`, mounted at `/api/v1/auth/`):** `POST login/` with `{email, password, device_id, device_name?, platform?}`
  - Valid email+password + already-trusted device → tokens immediately (`otp_required: false`).
  - Valid email+password + new/untrusted device → generate 6-digit OTP, email it (pluggable provider; WhatsApp later), return `{otp_required: true, otp_id, expires_in, resend_after}` (OTP 5-min TTL, hashed, max **2** verification attempts, single-use; exponential resend cooldown 1m → 5m → 15m → 45m → 135m → 300m cap; previous pending OTP invalidated; requests within cooldown reuse the valid pending challenge, locked/expired challenge during cooldown returns 429 envelope).
  - Wrong password and unknown/deleted/inactive email both return generic `401 {"error": true, "Message": "Invalid email or password.", "data": []}` (no user enumeration).
  - `POST otp/verify/` with `{otp_id, code}` → verifies OTP, creates/trusts `Device` for that user, returns device-bound tokens (`access` 15 min, `refresh` 7 days; claim `device_id` = Device UUID) + device info.
  - `POST token/refresh/` with `{refresh}` + header `X-Device-Id` → validates device binding, rotates refresh, blacklists old refresh (401 envelope on failure).
  - All other API requests require `Authorization: Bearer <access>` **and** `X-Device-Id: <client device_id>` matching the token's device. `apps.auth.middleware.JWTAuthenticationMiddleware` validates Bearer tokens on `/api/` (except `/api/v1/auth/`) and returns **403** JSON envelope for expired/invalid tokens, missing/mismatched device header, deleted device or inactive/deleted user. `DeviceBoundJWTAuthentication` enforces the same inside DRF.
- Stores data in PostgreSQL (connection configured by `POSTGRES_*` env vars).
- Runs with `config.settings.dev` during development (external process) and `config.settings.prod` when frozen as a sidecar.
- Never serves the frontend and never exposes itself to the network.

## Mandatory Conventions (Summary)

1. **Every domain app is split by layer into folders:**
   `models/`, `selectors/`, `services/`, `serializers/`, `views/` (required) and optional
   `permissions/`, `filters/`, `validators/`, `consumers/`, `signals/`, `tasks/`, plus `migrations/` and `tests/`.
   Apps with WebSocket consumers add `apps/<domain>/routing.py` and register routes in `config/routing.py`.
2. **Each file has one job.** Singular entity filename in each plural layer folder
   (`models/item.py`, `selectors/item.py`, `services/item.py`, `serializers/item.py`, `views/item.py`).
3. **`__init__.py` re-exports** the layer's public API
   (`from .item import Item`); `models/__init__.py` must import every model.
4. **Shared building blocks live in `backend/common/`:** `BaseModel` + mixins/managers (`common/models/{mixins,managers,base}.py` — UUID pk, timestamps, nullable `created_by`/`updated_by`, soft delete with `objects` alive-only and `all_objects` unfiltered),
   reusable mixins (`common/mixins/`), pure helpers (`common/utils/`), domain exceptions + DRF handler
   (`common/exceptions/`), shared permissions/validators/pagination/filters, `constants.py`.
   `common/` core utilities never import from `apps/`; the documented exception is `common/cache/` (response-cache middleware/services/signals) which references installed app models/services for cache-key permission versions and invalidation signals.
5. **All domain models inherit `common.models.BaseModel`** (do not redeclare `id`, timestamps, `deleted_at`, or audit FKs). Services set `created_by`/`updated_by`; delete via soft delete by default (`objects.delete()` hides rows; use `hard_delete()` only for explicit purge). Selectors should query `Model.objects` (alive-only); use `Model.all_objects` only for admin/audit/restore flows.
6. **Import direction:** `views → serializers/services/selectors`; `services → models/selectors/validators/common`;
   `selectors → models/filters`; `serializers → models/validators`; `models → common`. No reverse imports/cycles.
7. **Auth and users are separate apps:** `apps.auth` (AppConfig label `app_auth` to avoid clashing with `django.contrib.auth`) handles authentication (password + OTP login, devices, JWT issuance/refresh, JWT middleware/auth) only; `apps.users` handles user model + CRUD only. No logout endpoint (stateless JWT). `backend/apps/core/` (planned) holds health/shared API helpers.
8. **Permissions gate every business view**: `REST_FRAMEWORK["DEFAULT_PERMISSION_CLASSES"] = ["apps.permissions.permissions.DjangoModelPermissionsWithView"]` — maps method → Django built-in model permission (`GET/HEAD` → `view_<model>`, `POST` → `add_<model>`, `PUT/PATCH` → `change_<model>`, `DELETE` → `delete_<model>`), evaluated against the versioned permission cache (explicit user/group assignments only — no superuser bypass; DB fallback). Do not add `permission_classes = [IsAuthenticated]`; override only for genuinely different access (`LoginView`/`VerifyOTPView` public `AllowAny` + no authentication; `RefreshTokenView` SimpleJWT public; `MePermissionsView` own snapshot `IsAuthenticated`; Group custom actions `HasDjangoPermission("auth.change_group")`). Never use `IsAdminUser`/is_staff flags for business authorization — use groups/permissions/factory groups. Existing endpoints: users CRUD → `users.{view,add,change,delete}_user`; blocklist management → `security.{view,add,delete}_blockentry`; audit logs/errors → `audit.view_auditlog`/`audit.view_errorlog`; permission catalog → `auth.view_permission`; groups CRUD → `auth.{view,add,change,delete}_group`.
9. **API versioning is mandatory**: all routes live under `/api/v1/` via `config/api/v1/urls.py`; `config/urls.py` mounts `re_path(r"^api/(?P<version>v1)/", include("config.api.v1.urls"))`. DRF uses `URLPathVersioning` with `DEFAULT_VERSION="v1"`, `ALLOWED_VERSIONS=["v1"]`. To add v2: create `config/api/v2/urls.py`, mount `re_path(r"^api/(?P<version>v2)/", include("config.api.v2.urls"))`, add `"v2"` to `ALLOWED_VERSIONS`; keep v1 working. Health liveness probe stays unversioned at `/api/health/`.

### Layer Job Table

| Folder | Only job | Must NOT |
| --- | --- | --- |
| `models/` | Fields, relations, constraints/indexes, simple properties | DRF, services, I/O, orchestration |
| `selectors/` | Read-only queries (`list_*`, `get_*`) | Writes/saves, DRF request/response |
| `services/` | Write use-cases, business rules, `transaction.atomic`, domain errors | DRF imports, `request`/`Response`, HTTP status codes |
| `serializers/` | Input validation/shape, output representation | Business logic, multi-step writes |
| `views/` | Thin HTTP layer: permissions → selector/service → serialize → response | Direct ORM, `.save()`/`.delete()`, business rules |
| `consumers/` | Thin WebSocket layer: accept/deny, groups, call selector/service, send events | Direct ORM writes, business rules, HTTP views |
| `permissions/` | DRF permission classes | Side effects |
| `filters/` | FilterSets for query params | Mutations |
| `validators/` | Reusable validation helpers | DB writes |
| `signals/` | Thin receivers, registered in `apps.py.ready()` | Core business logic |
| `tasks/` | Background job entrypoints | Duplicated business logic |

## Target File Ownership

```text
backend/
├── manage.py
├── entrypoint.py               # frozen sidecar entry: migrate + uvicorn ASGI
├── pyproject.toml
├── uv.lock
├── backend.spec
├── conftest.py
├── config/
│   ├── urls.py                 # root URLconf: admin + versioned API mounts (api/v1/, api/v2/)
│   ├── api/
│   │   └── v1/urls.py          # /api/v1/ root: includes apps' urls (apps.users first)
│   ├── asgi.py                 # ProtocolTypeRouter: http + websocket (Channels)
│   ├── routing.py              # root WebSocket URL patterns
│   ├── wsgi.py
│   └── settings/{base,dev,prod}.py
├── common/
│   ├── models/{mixins,managers,base}.py  # BaseModel: UUID, timestamps, audit users, soft delete
│   ├── mixins/{models,serializers,views}.py
│   ├── utils/{dates,strings,http}.py
│   ├── exceptions/{__init__,handlers}.py
│   ├── permissions/, validators/
│   ├── apps.py                 # CommonConfig: connects cache invalidation signals
│   ├── pagination.py           # CustomPageNumberPagination + PaginatedListMixin
│   ├── cache/                  # services.py, middleware.py, signals.py (Redis-only response cache)
│   ├── management/commands/clear_api_cache.py
│   └── filters.py, constants.py
└── apps/
    ├── auth/                   # implemented: OTP login, devices, device-bound JWT, middleware (label app_auth)
    ├── users/                  # implemented: users.User (BaseModel) + user CRUD
    ├── security/               # implemented: attempts, blocklist, BlocklistMiddleware, staff API, realtime SecurityConsumer, routing.py
    ├── audit/                  # implemented: AuditLog, ErrorLog, RequestAuditMiddleware, retention, read-only log APIs
    ├── permissions/            # implemented: groups/permissions management, factory, versioned cache, live WS updates
    ├── core/                   # planned: health endpoint + app-level helpers
    └── <domain>/               # e.g. items/
        ├── apps.py, admin.py, urls.py
        ├── models/{__init__,<entity>}.py
        ├── selectors/{__init__,<entity>}.py
        ├── services/{__init__,<entity>}.py
        ├── serializers/{__init__,<entity>}.py
        ├── views/{__init__,<entity>}.py
        ├── consumers/{__init__,<entity>}.py        # optional WebSocket consumers
        ├── permissions/, filters/, validators/     # optional
        ├── signals/, tasks/                        # optional
        ├── routing.py                              # optional app WebSocket routes
        ├── migrations/__init__.py
        └── tests/{test_<entity>_selectors,test_<entity>_services,test_<entity>_api,test_<entity>_consumers}.py
```

## Target Stack

- Python 3.14+, **Django 5.2.20** (pinned exactly; do not upgrade to 6.x), Django REST Framework.
- `psycopg[binary]` (psycopg 3), `python-dotenv` (loads `backend/.env`), `django-cors-headers`, `django-filter`, `djangorestframework-simplejwt`, `pillow` (ImageField), `channels`, `channels-redis`, `redis>=7.4,<8` (pinned: redis-py 8 blocking `BZPOPMIN` polls raced `socket_timeout` and raised `TimeoutError`; custom `common.channels.BoilerplateRedisChannelLayer` sets `brpop_timeout=2s` and config uses `socket_timeout=15s`), `uvicorn[standard]` (ASGI server for dev + frozen sidecar), `pytest-django`, `ruff`, `pyinstaller`.
- Package manager: `uv`.
- DB: **PostgreSQL** (no SQLite fallback), configured by `POSTGRES_*` env vars.
- Redis: Django cache + Channels channel layer, configured by `REDIS_URL` (default `redis://127.0.0.1:6379/0`).

## Runtime Contract with Rust

Rust passes env vars on spawn:

`DJANGO_PORT`, `DJANGO_SETTINGS_MODULE=config.settings.prod`, `DJANGO_DEBUG=False`, `DJANGO_SECRET_KEY`, `DJANGO_CORS_ALLOWED_ORIGINS`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`, `REDIS_URL`, optional `DJANGO_AUTH_TOKEN`.

Endpoints/behaviors the host depends on:

- `GET /api/health/` → `200 {"status":"ok"}`, no auth.
- Binding `127.0.0.1` only; serving HTTP + WebSockets through ASGI (`config.asgi:application`) with uvicorn.
- Migrations applied before serving (in `entrypoint.py`).
- CORS allows packaged Tauri origins: `tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`; dev allows `http://localhost:1420`.
- Exit cleanly when killed; log startup errors to stderr.

## Conventions

### Settings & env
- No secrets or environment-specific literals in `base.py` beyond safe dev defaults.
- `prod.py` requires `DJANGO_SECRET_KEY` (`os.environ["..."]` fail fast).
- Parse booleans/lists with small helpers (`env_bool`, `env_list`).
- Keep `ALLOWED_HOSTS = ["127.0.0.1", "localhost"]`.
- DRF defaults: `apps.auth.authentication.DeviceBoundJWTAuthentication` + `IsAuthenticated`; `LoginView`/`VerifyOTPView` explicitly set `AllowAny` + empty authentication (genuinely public); health (planned) also `AllowAny`.
- JWT: `SIMPLE_JWT` in `base.py` (access 15 min, refresh 7 days, `ROTATE_REFRESH_TOKENS=True`, `BLACKLIST_AFTER_ROTATION=True`, `AUTH_HEADER_TYPES=("Bearer",)`); `DEFAULT_AUTHENTICATION_CLASSES = ["apps.auth.authentication.DeviceBoundJWTAuthentication"]`; endpoints in `apps/auth/urls.py` mounted at `/api/v1/auth/` (`login/`, `otp/verify/`, `token/refresh/`). Access tokens include `device_id` (Device UUID) copied from the refresh token across rotation. Clients send `Authorization: Bearer <access>` + `X-Device-Id: <client device_id>`; refresh requires `X-Device-Id` too. Middleware `apps.auth.middleware.JWTAuthenticationMiddleware` (added to `MIDDLEWARE`) validates Bearer tokens on `/api/` except `/api/v1/auth/` and returns 403 envelope on expired/invalid token, device mismatch, deleted device or inactive/deleted user; `DeviceBoundJWTAuthentication` enforces the same in DRF. Token blacklist app in `INSTALLED_APPS` and migrated. JWT signing uses Django `SECRET_KEY` — rotating it invalidates all tokens.
- **Auth security (OWASP/RFC 9700-informed)**: generic `"Invalid email or password."` for wrong password and unknown/deleted/inactive email (no user enumeration); OTP codes generated with `secrets`, stored hashed (`make_password`/`check_password`), expire in 5 min, max 2 verification attempts, single-use, previous pending OTP invalidated on new request; exponential resend cooldown ladder 1m → 5m → 15m → 45m → 135m → 300m cap (configurable `OTP_COOLDOWN_*`), with valid pending challenge reused during cooldown and 429 envelope when locked/expired during cooldown; `login_with_password` only emits a challenge after valid credentials. Token refresh uses rotation + blacklist and requires device binding. Refresh tokens are not accepted as access tokens; soft-deleted users/devices are rejected by middleware/auth.
- **User password actions**: `POST /api/v1/users/{id}/change-password/` requires `old_password`, `new_password`, `confirm_password`; verifies the target user's current password (`Current password is incorrect.`), applies Django password validators, and audits `user.password_changed`. `POST /api/v1/users/{id}/reset-password/` generates a random strong 16-character password, updates the user atomically, delivers it via `settings.PASSWORD_RESET_DELIVERY_CHANNEL` (`email` or `whatsapp`; WhatsApp Cloud API text message to the user's phone), audits `user.password_reset`, rolls back on delivery failure, and returns `{reset: true, channel}`. The plaintext password is never returned to API clients or logged.
- **User sessions & per-user logs**: `GET /api/v1/users/{id}/sessions/` paginates all `Device` records for the user (including soft-deleted history) with `status=active|inactive|current` and `search`; `UserSessionSerializer` decorates current device (`X-Device-Id`), active device blocks (`block_id`, `block_reason`, `block_expires_at`), `is_active`, and `status` (`active`/`blocked`/`inactive`). `POST /api/v1/users/{id}/sessions/{session_id}/block/` blocks that device via `block_device` (requires `security.add_blockentry`); `POST .../unblock/` unblocks its active device block. Audit/error log endpoints accept `?user_id=<uuid>` (`audit_logs_list`/`error_logs_list` Rust commands forward it); audit matches actor, target user, or target device owned by the user; error logs match actor or device owned by the user. Invalid `user_id` returns an empty page.
- **Custom user**: `users.User` inherits `common.models.BaseModel` (UUID pk, timestamps, soft delete, audit FKs) + `AbstractBaseUser` + `PermissionsMixin`; `USERNAME_FIELD="email"`; fields include `email`, `first_name`, `last_name`, `phone` (`CharField(max_length=32, blank=True)`), `photo` (`ImageField(upload_to="users/photos/", blank=True, null=True)`), `is_active`, `is_staff`. `UserManager` overrides objects to exclude soft-deleted users (so delete/soft-delete prevents login and JWT auth). Photo uploads require Pillow, `MEDIA_ROOT`/`MEDIA_URL` (`backend/media/`, gitignored), and multipart parsing. User CRUD is implemented as `UserViewSet` (`GET/POST /api/v1/users/`, `GET/PUT/PATCH/DELETE /api/v1/users/{id}/`) calling `services/{create,update,delete}_user`; delete is soft delete; audit fields set from `request.user`; serializers never expose/accept audit fields.
- **OTP/email settings**: `OTP_DELIVERY_CHANNEL` (`email` now; pluggable in `apps/auth/services/otp.py::send_otp_code` for WhatsApp later), `OTP_EXPIRY_MINUTES=5`, `OTP_MAX_ATTEMPTS=2`, `OTP_COOLDOWN_INITIAL_MINUTES=1`, `OTP_COOLDOWN_SECOND_MINUTES=5`, `OTP_COOLDOWN_FACTOR=3`, `OTP_COOLDOWN_MAX_MINUTES=300` (1m, 5m, 15m, 45m, 135m, 300m cap), `DJANGO_EMAIL_BACKEND` (console in dev; SMTP env vars in prod), `DEFAULT_FROM_EMAIL`. Admin password reset delivery uses `PASSWORD_RESET_DELIVERY_CHANNEL` (`email` or `whatsapp`, defaulting to `OTP_DELIVERY_CHANNEL`) through `common/notifications.py`; WhatsApp requires `WHATSAPP_API_URL`, `WHATSAPP_PHONE_NUMBER_ID`, and `WHATSAPP_ACCESS_TOKEN`.
- Prod renderer: JSON only; no admin/static dependency unless explicitly packaged.
- ASGI server is **uvicorn**; `daphne` is a **dev-only** dependency solely required by `channels.testing.WebsocketCommunicator` tests — do not add it to `INSTALLED_APPS`, use it as the server, or freeze it. Dev runs `uv run uvicorn config.asgi:application --env-file .env --reload --host 127.0.0.1 --port 8000`. Plain `manage.py runserver` does not serve WebSockets in this setup.
- Redis is the single source for `CACHES` and `CHANNEL_LAYERS` via `REDIS_URL`; never use `InMemoryChannelLayer` for shared/prod deployments.
- WebSocket consumers live in `apps/<domain>/consumers/<entity>.py`; they are thin — authenticate/authorize, manage groups, call selectors/services, send/receive JSON; no ORM writes or business logic in consumers. Routes go in `apps/<domain>/routing.py` and are included in `config/routing.py`. Test with `channels.testing.WebsocketCommunicator`.

### Apps & code
- Domain apps under `apps/`; set `AppConfig.name = "apps.<name>"`.
- Business logic in `services/`; queries in `selectors/`; serializers only validate/shape; views thin.
- Services accept keyword-only args/model instances, never `request` or serializers; raise `common.exceptions` errors.
- Multi-step writes wrapped in `@transaction.atomic` inside services.
- API routes are versioned under `/api/v1/` (future `/api/v2/`), trailing slashes. New endpoints go in `config/api/<version>/urls.py`; domain app URL modules stay version-agnostic and are included under the version module.
- Shared code goes to `common/` only when reused (or clearly reusable) across apps; don't over-abstract early.

### Data & migrations
- Commit migrations; never edit applied ones.
- PostgreSQL connection comes from `POSTGRES_*` env vars (loaded from `backend/.env` in dev, passed by Rust in packaged builds).
- Tests use a PostgreSQL test DB (`test_<POSTGRES_DB>`) created by pytest-django; the DB user needs `CREATEDB`.
- Test migrations against existing data when altering tables.

### Response envelope (mandatory for API views)

All JSON responses use one shape:

```json
{"error": false, "Message": "Success", "data": null}
{"error": true, "Message": "Error Message", "data": []}
```

- Success: call `common.responses.success_response(data)` (optional `message`, `status`, `headers`); default `message="Success"`, status `200`, `data=[]` when `None`. `data` can be an object, list, or paginated payload (`{"results": [...], "count": ...}` etc.).
- Errors: call `common.responses.error_response(message, status=...)` only if you must return an error directly; normally raise domain (`common.exceptions.*`) or DRF exceptions and let the global `EXCEPTION_HANDLER` (`common.exceptions.handlers.api_exception_handler`) produce the envelope:
  - `DomainError` → 400/404/409 with `Message` from the exception; data `[]`
  - DRF `APIException`/validation/auth/permission errors → preserved status (`400/401/403/404/405/...`), parsed `Message`, data `[]`
  - Unhandled exception → 500 `{"error": true, "Message": "Internal server error.", "data": []}` (logged)
- SimpleJWT auth views wrap success payloads via `EnvelopeTokenViewMixin` in `apps/auth/views/auth.py`: login/refresh return `data: {access, refresh}`, verify returns `data: {}`.
- Users `UserViewSet` returns `success_response(...)` for list/retrieve/create/update/delete (delete returns `200` with `data: []`).
- Tests must assert the envelope keys (`error`, `Message`, `data`) on success and error paths.

### Automatic blocking & blocklist (implemented)

- `apps.security.models`: `LoginAttempt` (soft-deleted on successful password login to reset counters) and `BlockEntry` (`block_type` user/device/ip, `value`, optional `user`, `reason`, `batch_id`, `is_active`, optional `expires_at`, `metadata`; inherits `BaseModel`). Indexes on lookup fields.
- **Rules** (window `LOGIN_FAILURE_WINDOW_MINUTES=15`):
  - Unknown username/email (not found): **3** failures per IP+device → `block_machine()` blocks `device_id` + IP in one batch (403 envelope when threshold hit).
  - Existing user + wrong password: **5** failures per user → `block_user_account()` deactivates user (`is_active=False`) and blocks user + all known `Device.device_id`s + current `device_id` + current IP with shared `batch_id`; threshold response is 403 `{"error": true, "Message": "Access denied.", "data": []}`.
  - Successful password clears that user's wrong-password attempts and the machine's unknown-user attempts.
  - Failures 1–4 (wrong password) and 1–2 (unknown user) return generic 401 `"Invalid email or password."` (no enumeration).
- **WebSocket realtime block (`/ws/security/`)**: `apps.security.consumers.SecurityConsumer` (included via `apps/security/routing.py` → `config/routing.py`). Client connects then sends `{"type": "authenticate", "token": "<access>", "device_id": "<device_id>"}` within `WS_AUTH_TIMEOUT_SECONDS=10` (no tokens in query string → no URL/access-log leakage). Server validates via `authenticate_access_token` (signature/expiry/type/device binding/user+device block) and IP block check using `sync_to_async`; success sends `security.authenticated` and joins groups `security.user.<user_uuid>`, `security.device.<device_uuid>`, `security.ip.<sha256(normalized_ip)[:32]>`, `permissions.user.<user_uuid>`; failure sends `security.error{"Authentication failed."}` and closes 4401. It also handles `permissions.updated` group events by forwarding `{"type": "permissions.updated", "version", "permissions": [...]}` (socket stays open). Consumer answers `{"type":"ping"}` with `{"type":"pong"}`; ignores unknown messages with `security.error`. On disconnect it discards all groups. `blocklist._create_block_entry` schedules `apps.security.services.realtime.schedule_block_notification()` (uses `transaction.on_commit` so only committed blocks broadcast) which sends `security.blocked` (`scope: user|device|ip`) to matching groups; consumer forwards `{"type": "security.blocked", "scope": ..., "message": "Access denied."}` and closes with **4003** immediately — all live user/device/IP sockets disconnect the moment a block commits (no waiting for 15-min JWT expiry). Device blocks resolve active `Device` UUIDs by `device_id`; IP groups use hashed IP; failures to broadcast are logged and never break blocking.
- **Middleware**: `apps.security.middleware.BlocklistMiddleware` is ordered before `JWTAuthenticationMiddleware`; for `/api/` paths except `/api/health/`, blocked IP or `X-Device-Id` returns 403 envelope `"Access denied."` before reaching any view (including login/OTP). Cache via `BLOCKLIST_CACHE_TTL_SECONDS=30` using Redis/cache with DB fallback; block/unblock invalidates cache. Token/login/OTP/refresh checks also reject blocked users/devices.
- **Blocklist API** (Django model perms `security.view/add/delete_blockentry` via default `DjangoModelPermissionsWithView`): `GET /api/v1/security/blocklist/` (active entries, optional `?block_type=&value=`) — `POST /api/v1/security/blocklist/` `{block_type: "user"|"device"|"ip", value, reason?, expires_at?}` → 201 entry — `DELETE /api/v1/security/blocklist/{id}/` → 200 `data: []` (unblock; unblocking a user entry cascades batch entries + reactivates user).
- **Settings**: `UNKNOWN_USER_MAX_ATTEMPTS=3`, `WRONG_PASSWORD_MAX_ATTEMPTS=5`, `LOGIN_FAILURE_WINDOW_MINUTES=15`, `AUTO_BLOCK_TTL_MINUTES=0` (0 = permanent until manually unblocked), `BLOCKLIST_CACHE_TTL_SECONDS=30`.
- **Research note**: OWASP recommends account-scoped lockout counters (used for known users) + central window/threshold, and warns IP/device blocking alone is bypassable/shared-NAT collateral; keep device-bound JWTs + OTP as primary controls; manual unblock/staff visibility + optional TTL mitigate lockout DoS.

### Centralized caching & pagination (implemented)

- **Pagination (`common/pagination.py`)**: `CustomPageNumberPagination(PageNumberPagination)` with `page_size=10`, `max_page_size=100`, query params `page` and `page_size`; invalid/out-of-range page falls back to **page 1** (no 404). `paginate_queryset` catches `NotFound` and returns page 1; `get_paginated_response(data)` wraps `success_response({"count": self.page.paginator.count, "results": data})`. `PaginatedListMixin.paginated_list_response(request, queryset)` used by all list views (users, security blocklist, audit logs/errors, permission groups/catalog); filtering selectors run before pagination and both are part of the cache key. `REST_FRAMEWORK["DEFAULT_PAGINATION_CLASS"] = "common.pagination.CustomPageNumberPagination"`.
- **Could not use PostgreSQL for cache**: caching is **Redis-only** through Django's `CACHES` Redis backend (`django.core.cache.backends.redis.RedisCache`, `REDIS_URL`, `KEY_PREFIX="tauri_django"`). No cache tables/models/migrations exist in PostgreSQL (`common` has only abstract models; no concrete cache models). If Redis is unavailable, response caching middleware bypasses cache (requests still work); permission/blocklist caches fall back to source-of-truth DB reads.
- **Response cache (`common/cache/`)**: `ResponseCacheMiddleware` (ordered after `JWTAuthenticationMiddleware` so blocklist/JWT checks always run first) caches only authenticated JSON `GET` `200` responses under `/api/` excluding `/api/health/`, `/api/v1/auth/` and `/api/v1/audit/`; requires an `Authorization` header (prevents mixing session/anonymous/force-auth users). Key = path + sorted query string (filters, page, page_size) + sha256(Authorization) + `X-Device-Id` + namespace cache version + global cache version + permission version; TTL `API_RESPONSE_CACHE_TTL_SECONDS=60`; response headers `X-Cache: HIT|MISS`. Cache read/write failures are caught/logged and never break requests. Toggle with `API_RESPONSE_CACHE_ENABLED`. No caching of errors, POST/PATCH/PUT/DELETE, auth endpoints, or health.
- **Invalidation (immediate, version-key based)**: `common/cache/signals.py` connected in `CommonConfig.ready()` bumps namespace versions: `User` save/delete → `users` + `permissions`; `Group`/`Permission` save/delete + m2m changes on `Group.permissions`, `User.groups`, `User.user_permissions` → `permissions`; `BlockEntry` save/delete → `security`; `AuditLog`/`ErrorLog` delete → `audit` (creation does not invalidate to avoid invalidating audit cache on every request; 60s TTL bounds staleness). Permission version bump from `apps.permissions` is included in every key, so any permission/group change invalidates all API response caches that depend on auth. Management command `uv run python manage.py clear_api_cache [--namespace users ...]` bumps global (or namespace) versions to clear caches simply. Soft deletes use `save()` so signals fire; bulk `update()` bypasses signals — avoid raw updates or bump namespace explicitly (`invalidate_namespaces`).
- **Tests (`common/tests/test_api_cache.py`, `test_pagination.py`)**: Redis backend assertion, HIT/MISS, filter+page key differentiation, query-order normalization, invalidation after update/soft delete/permission change, cross-user/device isolation, `clear_api_cache` command, all list endpoints paginated envelope, default/max page size, out-of-range page, filtering+pagination; use real JWT headers/device IDs (force-auth without Authorization bypasses response cache).

### Permissions & groups (implemented)

- **Foundation**: Django built-in `django.contrib.auth.models.Permission` / `Group` / `User.groups` / `User.user_permissions` (default `add/change/delete/view` permissions auto-created per model by migrations). No custom permission models. `apps.permissions` has no own models/migrations. `apps/permissions` app label `permissions`.
- **Permission evaluation cache (`services/cache.py`)**: global version key `permissions:version` in Redis/cache (`get_permission_version`, `bump_permission_version`); per-user effective permission lists cached at `permissions:user:{user_id}:v{version}` for `PERMISSION_CACHE_TTL_SECONDS=300` using explicit `user.user_permissions` + `user.groups` permission assignments (superusers receive no implicit bypass); DB fallback if cache unavailable; old versioned keys simply expire. Before recomputing, Django's per-user `_perm_cache`/`_user_perm_cache`/`_group_perm_cache` attributes are cleared so version bumps are honored on long-lived User instances. `has_perm`, `has_any_perm`, `get_effective_permissions` helpers; all authenticated users including superusers require explicit permission assignments.
- **Signals (`signals.py`, connected in `apps.py.ready`)**: `m2m_changed` on `Group.permissions`, `User.groups`, `User.user_permissions` and `post_save`/`post_delete` on `Group` bump the permission version even for direct ORM/admin changes; services also bump + broadcast.
- **Services (`services/groups.py`)**: `create_group`, `update_group`, `delete_group`, `set_group_permissions` (resolves `"app_label.codename"` strings; raises domain `ValidationError` on unknown perms), `add_user_to_group`, `remove_user_from_group`. Each is atomic; bumps permission version; schedules `notify_permissions_changed(affected_user_ids)` via `transaction.on_commit`; records audit events 
  `permission.group_created`, `permission.group_updated`, `permission.group_deleted`, `permission.group_permissions_updated`, `permission.group_user_added`, `permission.group_user_removed` with before/after snapshots.
- **Factory permissions (`factory.py` + `manage.py sync_permissions`)**: `FACTORY_GROUPS` presets — **User Manager** (`users.*`), **Security Manager** (`security.view/add/delete_blockentry`, `security.view_loginattempt`, `audit.view_*`), **Auditor** (`audit.view_*`, `auth.view_group`, `auth.view_permission`), **Permission Manager** (`auth.view/add/change/delete_group`, `auth.view_permission`, `users.view_user`). `sync_factory_permissions()` idempotently creates/updates groups + exact permission sets, bumps version, notifies affected users, audits `permission.factory_synced`, reports missing permissions. Run `uv run python manage.py sync_permissions` after migrations/deploy.
- **Realtime WS**: `apps.permissions.services.realtime.notify_permissions_changed(user_ids)` sends `permissions.updated` events to Channels group `permissions.user.<user_id>` after commit; `SecurityConsumer` joins that group on auth and forwards `{"type": "permissions.updated", "version": n, "permissions": [...]}` without closing the socket. Frontend can also fetch `GET /api/v1/permissions/me/` for the initial snapshot.
- **API (`/api/v1/permissions/`)**:
  | Endpoint | Method | Required Django permission | Purpose |
  | --- | --- | --- | --- |
  | `/me/` | GET | authenticated (`IsAuthenticated`) | `{version, permissions, groups}` snapshot for current user |
  | `/catalog/` (+ `/{id}/`) | GET | `auth.view_permission` | List/retrieve Django permissions (`app_label.codename`, filters `?app_label=&search=`) |
  | `/groups/` | GET | `auth.view_group` | List groups (search `?search=`) with permission strings + user_count |
  | `/groups/` | POST | `auth.add_group` | Create group `{name}` → 201 |
  | `/groups/{id}/` | GET/PUT/PATCH/DELETE | `auth.view_group` / `auth.change_group` / `auth.delete_group` | Retrieve/rename/delete group |
  | `/groups/{id}/permissions/` | PUT | `auth.change_group` | Set group permissions `{permissions: ["app.codename", ...]}` → group payload |
  | `/groups/{id}/members/` | GET | `auth.view_group` | Paginated/searchable group members (`?search=&page=&page_size=`) using `list_group_members` + `UserSerializer` |
  | `/groups/{id}/users/` | POST | `auth.change_group` | Add user `{user_id}` to group → group payload |
  | `/groups/{id}/users/{user_id}/` | DELETE | `auth.change_group` | Remove user from group → group payload |
  - `GroupViewSet` CRUD uses default `DjangoModelPermissionsWithView`; custom actions override `get_permissions()` with `[HasDjangoPermission("auth.change_group")]`; action methods accept `*args, **kwargs` (URLPathVersioning passes `version`). Responses use success envelope; errors use global envelope (400 validation/unknown permission, 409 duplicate name).
- **Permission enforcement**: every business viewset/action is gated by the global `DjangoModelPermissionsWithView` or explicit `HasDjangoPermission(...)` for custom actions (`change_password` → custom `users.change_user_password`; `reset_password` → custom `users.reset_user_password`; sessions list → `users.view_user` + `app_auth.view_device`; session block/unblock → `users.change_user` + custom `security.block_device`; group permissions/remove user → `auth.change_group`; group add user → `auth.change_group` + `users.view_user`; group members GET → `auth.view_group`; catalog GET → `auth.view_permission`; blocklist create/unblock require type-specific custom `security.block_user` / `security.block_device` / `security.block_ip`; blocklist destroy → `security.delete_blockentry`). Custom permissions are declared via model `Meta.permissions` on `users.User` (`block_user`, `change_user_password`, `reset_user_password`) and `security.BlockEntry` (`block_user`, `block_device`, `block_ip`). Public exceptions remain only auth entry points (`login`, `otp/verify`, password reset request/verify/confirm, token refresh, session status) and `MePermissionsView` (`IsAuthenticated`, own snapshot). `test_permission_matrix.py` verifies a no-permission user gets 403 on every gated API/action and that action-specific grants enforce exactly their scope. Custom permissions can be added via Django model `Meta.permissions`/migration and checked with `HasDjangoPermission("app.codename")`.
- **Important test note**: test fixtures often grant all permissions to the default `user` (via `user.user_permissions.set(Permission.objects.all())`); permission-denial tests must create a fresh no-permission user or use factory groups with specific permissions.

### Audit & error logging (implemented)

- **Models** (`apps.audit`, inherit `BaseModel`):
  - `AuditLog`: `action`, `outcome` (success/failure/denied), `actor` FK + `actor_email` snapshot, `target_type`/`target_id`, `method`, `path`, `status_code`, `duration_ms`, `ip_address`, `device_id`, `request_id` UUID, `message`, `changes` JSON (before/after), `metadata` JSON, `created_at`. Indexes on action/actor/status + created_at.
  - `ErrorLog`: `severity`, `error_type` (validation/auth/permission/not_found/rate_limit/domain/client/http/server/unhandled), `exception_class`, `message`, `status_code`, `method`, `path`, `actor`/`actor_email`, `ip_address`, `device_id`, `request_id`, `traceback`, `metadata`, `created_at`.
- **Request middleware** (`apps.audit.middleware.RequestAuditMiddleware`, ordered after `AuthenticationMiddleware` and before `BlocklistMiddleware`): generates `X-Request-ID` response header, stores request context in contextvars (method/path/server IP/device fingerprint headers `X-Device-Id`, `X-Device-IP`, `X-Device-MAC`, `X-Device-OS`, `X-Device-OS-Version`, `X-App-Version`/user), logs every non-excluded request to `AuditLog` (`action="http.request"`, outcome, status, duration, sanitized query); excluded prefixes: `/api/health/`, `/static/`, `/media/`, `/favicon.ico`. Captures unhandled exceptions to `ErrorLog` + re-raises; logs HTTP >=400 responses not already logged by the exception handler as `http_error`. `DeviceBoundJWTAuthentication` updates request context with the authenticated user/device.
- **Exception handler wrapper** (`apps.audit.handlers.api_exception_handler`, wired as `REST_FRAMEWORK["EXCEPTION_HANDLER"]`): delegates to `common.exceptions.handlers.api_exception_handler` for the response envelope, then persists an `ErrorLog` for every API exception with request context, actor, status, message, exception class, traceback, and sanitized metadata; marks the underlying request `_error_logged` to prevent middleware duplicates. Log persistence failures are swallowed/logged to Python logging and never break requests.
- **Explicit audit events** (`apps.audit.services.audit.record_audit`): users create/update/delete with before/after snapshots (no passwords), auth login success/OTP challenge/failed/denied + OTP verified, security block/unblock/user deactivated/reactivated. Sensitive keys (password/token/secret/otp/authorization/code/access/refresh/key) are recursively redacted; messages single-lined against log injection.
- **Retention & rotation**: `LOG_RETENTION_DAYS=90`; management command `python manage.py rotate_logs [--retention-days N] [--batch-size N] [--dry-run]` hard-deletes `AuditLog`/`ErrorLog` rows older than retention in batches. File logging uses `TimedRotatingFileHandler` at midnight UTC with `backupCount=LOG_RETENTION_DAYS` writing to `LOG_DIR` (`DJANGO_LOG_DIR`, default `backend/logs`; packaged sidecar must pass a writable app-data path). Schedule `rotate_logs` daily.
- **Read-only log API** (Django model perms `audit.view_auditlog`/`audit.view_errorlog` via default `DjangoModelPermissionsWithView`): `GET /api/v1/audit/logs/` (+ `/{id}/`) and `GET /api/v1/audit/errors/` (+ `/{id}/`) with filters (`action`, `outcome`, `actor_email`, `path`, `method`, `status_code`, `request_id`, `target_type`, `target_id`; errors: `error_type`, `severity`, same rest) and centralized pagination (`page`/`page_size`). POST/PATCH/DELETE return 405 envelope.
- **Environment**: `LOG_RETENTION_DAYS=90`, `DJANGO_LOG_DIR`, `DJANGO_LOG_LEVEL=INFO`.

### Security
- Loopback only; no `0.0.0.0`, no `"*"` for hosts/CORS.
- `DEBUG=False` in prod; never commit `.env` (contains the PostgreSQL password) or secrets.
- JWT signing uses `SECRET_KEY`; keep it secret and stable per install (change invalidates tokens). If an optional local sidecar token (`DJANGO_AUTH_TOKEN`) is used, compare with `secrets.compare_digest`.
- Keep prod dependency set limited to runtime packages; dev tools stay in dev groups.

## Commands

```bash
# from backend/
uv sync
uv run python manage.py check
uv run uvicorn config.asgi:application --env-file .env --reload --host 127.0.0.1 --port 8000
uv run python manage.py makemigrations
uv run python manage.py migrate
uv run python manage.py makemigrations --check --dry-run

uv run pytest
uv run pytest apps/<domain>/tests/test_<entity>_services.py -q
uv run pytest apps/<domain>/tests/test_<entity>_api.py::test_create_<entity> -q
uv run ruff check .
uv run ruff format --check .

# packaging (from repo root)
scripts/build-sidecar.sh
```

## Workflows

1. **New domain feature:** create app folder with layer folders → model in `models/` (+ re-export) → migration → selector for reads → service for writes/validation → serializer → thin view → urls → tests per layer → `pytest` + `ruff`.
2. **Add a field/behavior:** update model + migration; adjust selector/service/serializer; update tests in the matching layer.
3. **New API setting:** add to `base.py` with safe default; override in `dev.py`/`prod.py`; document env var in `.env.example` if user-facing.
4. **Auth change:** adjust `SIMPLE_JWT` / DRF defaults in `config/settings/base.py`, auth flow routes/serializers/views/services in `apps/auth/`, device binding/middleware as needed; test password+OTP login, trusted-device skip, OTP expiry/attempts/single-use, refresh rotation/blacklist with `X-Device-Id`, generic credential errors, and 401/403 flows; keep `token_blacklist` migrations applied; do not add logout (stateless JWT); permissions default to `IsAuthenticated` globally — override only where genuinely different.
5. **API version change (v2):** add `config/api/v2/urls.py`, mount `re_path(r"^api/(?P<version>v2)/", include("config.api.v2.urls"))` in `config/urls.py`, add `"v2"` to `ALLOWED_VERSIONS`; keep v1 working; version only the serializers/views/contracts that changed.
6. **CORS/origin issue:** verify origin list against Tauri config/platform; check `CORS_ALLOWED_ORIGIN_REGEXES` for custom scheme; test with `Origin` header.
7. **WebSocket feature:** add a consumer in `apps/<domain>/consumers/<entity>.py` (thin, calls selectors/services via `sync_to_async` when touching ORM — never blocking async code), add routes in `apps/<domain>/routing.py`, include them in `config/routing.py`, test with `WebsocketCommunicator` (pass an `Origin` header allowed by `ALLOWED_HOSTS`; test with `@pytest.mark.django_db(transaction=True)` when testing post-commit broadcasts). For realtime security use the first-message authenticate pattern (`token` + `device_id`), namespaced groups, `transaction.on_commit` broadcasts, and immediate close code 4003; see `/ws/security/`.
8. **Packaging change:** update `entrypoint.py`/`backend.spec`, run `scripts/build-sidecar.sh`, smoke-test frozen binary per skill reference, then `bun tauri build`.

## Verification Checklist

- [ ] Domain app uses required layer folders and `__init__.py` re-exports; no mixed flat files.
- [ ] Views contain no ORM/business logic; services contain no DRF imports; selectors perform no writes.
- [ ] `uv run pytest` passes; selector/service/API behavior each tested in the matching test file.
- [ ] `uv run ruff check .` and `uv run ruff format --check .` pass.
- [ ] `uv run python manage.py makemigrations --check --dry-run` is clean.
- [ ] `apps/users/tests/` (selectors/services/CRUD API) and `apps/auth/tests/` (JWT obtain/verify/refresh/rotation/blacklist) pass.
- [ ] Unauthenticated access to user CRUD returns 401 from global default permission (no per-view `IsAuthenticated` declaration); `/api/health/` returns `{"status":"ok"}` without auth once `apps/core` exists.
- [ ] Auth flow verified: `POST /api/v1/auth/login/` returns `otp_required` + emails code for new devices; correct OTP creates/trusts `Device` and returns device-bound tokens; second login from trusted device skips OTP; `POST /api/v1/auth/token/refresh/` with `X-Device-Id` rotates refresh and rejects old refresh; wrong password and unknown/soft-deleted email return the same generic 401 envelope; no logout endpoint.
- [ ] Token security verified: valid access token + matching `X-Device-Id` works; missing/wrong device header, expired/invalid token, refresh token used as access, soft-deleted device/user return 403 envelope from middleware; missing token returns 401 envelope.
- [ ] User CRUD verified: authenticated create/list/retrieve/update/delete; delete soft-deletes (hidden from `objects`, present in `all_objects`); phone/photo update works (photo via multipart).
- [ ] All API responses use the envelope: success `{error: false, Message: "Success", data: ...}`; errors `{error: true, Message: ..., data: []}` (including 401/403/404/409/429/validation).
- [ ] Caching/pagination verified: list endpoints return `data: {count, results}` with default page_size 10/max 100, out-of-range/invalid page falls back to page 1, filters + page params included in Redis cache keys, `X-Cache` HIT/MISS; updating/deleting data or changing permissions immediately invalidates (version keys); no cross-user/device cache leakage; `clear_api_cache` clears cache; no cache models/tables in PostgreSQL (Redis-only).
- [ ] Permissions verified: Django built-in model permissions enforced on every business view (no-perm user gets 403 envelope, public auth endpoints remain 401/accessible as designed); group/permission management API works; assigning group permissions/users reflects in `/permissions/me/` and view access; permission version increments on changes and cache uses versioned keys; `sync_permissions` creates idempotent factory groups; permission changes push `permissions.updated` over `/ws/security/`; permission management events appear in AuditLog.
- [ ] Audit/error logging verified: every non-excluded request creates an `AuditLog` `http.request` with `X-Request-ID`, path/method/status/actor/device/IP/duration; exceptions create exactly one `ErrorLog` per request with traceback; semantic events (`user.created/updated/deleted`, auth events, security block/unblock) record before/after changes with redacted secrets; log APIs are read-only and gated by `audit.view_*` permissions; `rotate_logs` removes rows older than 90 days in batches and respects `--dry-run`; file handler rotates daily with backupCount 90.
- [ ] Auto-blocking verified: 3 unknown-email failures block IP+device; 5 wrong-password failures deactivate user and block user+all devices+IP in one batch; successful login resets attempt counters; blocked machine gets 403 envelope from middleware before views; blocked device/user tokens rejected; staff can list/block/unblock via `/api/v1/security/blocklist/`; unblocking user restores user and batch entries; cache invalidates immediately.
- [ ] URL versioning works: v1 routes resolve under `/api/v1/...` with `request.version == "v1"`; unversioned old routes return 404; `ALLOWED_VERSIONS` matches mounted versions.
- [ ] CORS success for packaged Tauri origins and dev origin.
- [ ] `uvicorn config.asgi:application` starts and serves HTTP; `/api/health/` works once implemented.
- [ ] Redis channel layer and cache round-trip via `REDIS_URL`; WebSocket tests pass (including `/ws/security/` first-message auth, ping/pong, invalid/blocked auth rejection, user block and single-device block closing live sockets with code 4003 while other devices stay connected).
- [ ] Frozen binary starts without source tree, serves health (HTTP + WS via uvicorn/Channels), migrates PostgreSQL.
- [ ] No DB, `.env`, secrets, `__pycache__`, or build artifacts staged.

## Detailed References

- Mandatory layout, layering contract, `common/` building blocks, settings/CORS/auth: `.agents/skills/django-backend/references/layout-and-settings.md`
- DRF layer rules & per-layer pytest: `.agents/skills/django-backend/references/drf-testing.md`
- PyInstaller entrypoint/spec/build/smoke test: `.agents/skills/django-backend/references/packaging-sidecar.md`
- Cross-stack contract: `AGENTS.md`


Device metadata (`device_ip`, `mac_address`, `os`, `os_version`, `app_version`) is pinned on `Device` and `OTPChallenge`; trusted logins refresh it and OTP verification copies challenge metadata onto the trusted Device. Every request's device fingerprint headers are also persisted on `AuditLog`/`ErrorLog` (`device_id`, `device_ip`, `mac_address`, `os`, `os_version`, `app_version`) alongside server-observed `ip_address`. The Rust `auth_login` command populates the auth payload automatically from `src-tauri/src/device.rs`.


Password recovery is a device-bound three-step flow stored in `PasswordResetChallenge` (`models/password_reset.py`): `POST /api/v1/auth/password-reset/request/` (`email`, `device_id`; generic `{requested: true}`, hashed 6-digit code emailed, 5-min expiry, 1-min cooldown, max 2 attempts, bound to user + device; `X-Device-Id` header must match), `POST /api/v1/auth/password-reset/verify/` (`email`, `device_id`, `code`; verifies same device, issues high-entropy reset token stored only as SHA-256 hash with 10-min `PASSWORD_RESET_TOKEN_TTL_MINUTES`, returns `reset_token`/`expires_in`), and `POST /api/v1/auth/password-reset/confirm/` (`reset_token`, `new_password`, `confirm_password` + `X-Device-Id`; verifies token hash + same device + not consumed/expired, validates Django password validators, updates password and consumes token). Rust commands `auth_request_password_reset`, `auth_verify_password_reset`, `auth_confirm_password_reset`; Rust keeps the reset token in process memory only so the webview never receives it.


Splash/session probe: public `GET /api/v1/auth/session/status/` (under `/api/v1/auth/`, so JWT middleware is exempt; BlocklistMiddleware still applies and returns 403 `Access denied.` for blocked devices/IPs). Without Bearer token → `{authenticated: false}`. With Bearer token + `X-Device-Id`, validates via `authenticate_access_token`: valid → `{authenticated: true, device_id}`, invalid/expired/mismatch → `{authenticated: false}`, blocked user → 403 `Access denied.`.


## Rate limiting

Implemented in `common/rate_limit/` as middleware rather than view-only DRF throttles, because DRF throttles run after authentication/permissions and never see requests short-circuited by `BlocklistMiddleware` or `JWTAuthenticationMiddleware`.

- `common/rate_limit/middleware.py`: `ApiRateLimitMiddleware` runs after `RequestAuditMiddleware` and before `BlocklistMiddleware`, applying layered checks to every `/api/` request (except CORS preflight `OPTIONS`): universal global per-IP → global per-device (`X-Device-Id`) → optional view-declared scoped policy keyed by client IP.
- `common/rate_limit/services.py`: atomic fixed-window counters via Django cache Redis `cache.add` + `cache.incr` on time-bucketed, SHA-256-hashed identity keys. Cache failures fail open and log a warning (rate limiting is defense-in-depth; auth/blocklist remain active).
- Scoped policies are declared next to the view via `rate_limit_scope = "scope"` class attribute or `@rate_limit("scope")` decorator; `common/rate_limit/scopes.py` resolves the current URL's view automatically, so there is no URL-to-policy registry to maintain. Views without a scope automatically get the universal IP/device limits. Unknown/invalid scopes log an error and are skipped.
- `common/rate_limit/scopes.py`: single `SCOPED_RATE_LIMITS` dict holds all endpoint scope rates (`auth_login`, `auth_otp_verify`, `auth_refresh`, `auth_password_reset_request`, `auth_password_reset_confirm`, `auth_session_status`); edit rates there (format `N/s|min|h|day`) or declare a new scope with `rate_limit_scope` / `@rate_limit("name")` on a view and add it to the dict. Global IP/device limits are env-configurable via `RATE_LIMIT_GLOBAL_IP` / `RATE_LIMIT_GLOBAL_DEVICE` in settings; toggle the whole layer with `RATE_LIMIT_ENABLED`.
- `common/rate_limit/policies.py`: DRF-style rate string parser and global policy lookup (`DEFAULT_RATE_LIMITS` for `global_ip`, `global_device`).
- Rejections return `429` in the standard envelope with `Retry-After` and `X-RateLimit-Policy/Limit/Remaining/Reset` headers; allowed responses include the same rate headers for the tightest policy applied. 429s are persisted by audit/error logging middleware.
- If a trusted reverse proxy is introduced, update client-IP extraction explicitly (currently `REMOTE_ADDR` only; never trust spoofable `X-Forwarded-For`).
