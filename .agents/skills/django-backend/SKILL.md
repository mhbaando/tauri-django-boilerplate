---
name: django-backend
description: Use when working on the Django REST backend in this repository — app/module layout with separate models, views, services, serializers, selectors, consumers, permissions, filters, utils and mixins; models, DRF APIs, SimpleJWT auth, versioned APIs, URLs, migrations, settings and env config, CORS/CSRF for Tauri, Django Channels WebSockets, Redis channel layers/cache, uvicorn ASGI, pytest tests, ruff linting, or freezing the server as a PyInstaller sidecar.
---

# Django REST Backend

Operational rules for `backend/`. **Status:** Django 5.2.20 + DRF + SimpleJWT is scaffolded (`config/settings/{base,dev,prod}.py`, PostgreSQL, Redis cache + Channels layer, `config/asgi.py` + `config/routing.py`, versioned API routing (`config/api/v1/urls.py`), uvicorn ASGI, `.env`, `common/` infrastructure: base models, response envelope, centralized pagination, Redis response cache). **Five apps are implemented:** `apps.auth` (email/password + OTP login, trusted devices, device-bound JWT access/refresh, JWT middleware; AppConfig label `app_auth`), `apps.users` (custom `users.User` inheriting `BaseModel` + user CRUD), `apps.security` (failed-attempt tracking, automatic/user blocklist, blocklist middleware, block/unblock API, authenticated realtime SecurityConsumer), `apps.audit` (request/action audit log, error log, 90-day retention/rotation, read-only log APIs), and `apps.permissions` (Django built-in groups/permissions management, factory groups, versioned permission cache, live WS updates). Use them as the reference for the layered layout below. Read `references/layout-and-settings.md` for the full layout, layering contract, shared `common/` building blocks and code examples; `references/drf-testing.md` for API/testing patterns; `references/packaging-sidecar.md` before changing the frozen entrypoint or runtime env contract.

## Ground Rules

- **Python 3.14+**, **Django 5.2.20 (pinned exactly — do not upgrade to 6.x)**, **Django REST Framework**, **djangorestframework-simplejwt 5.5.1**, managed with **uv** (`pyproject.toml` + `uv.lock`). Quality: **ruff** + **pytest-django**.
- **Auth flow (`apps.auth`, label `app_auth`, mounted at `/api/v1/auth/`)**:
  - `POST login/` `{email, password, device_id, device_name?, platform?}`: valid password + already-trusted device → tokens (`otp_required: false`); valid password + new device → generate/email 6-digit OTP, response `{otp_required: true, otp_id, expires_in}`. Invalid password and unknown/deleted/inactive email → same generic `"Invalid email or password."` 401 envelope (no user enumeration).
  - `POST otp/verify/` `{otp_id, code}` → verify OTP (stored hashed, 5-min TTL, max **2** attempts, single-use, previous pending OTP invalidated; exponential resend cooldown 1m → 5m → 15m → 45m → 135m → 300m cap; valid pending challenge reused during cooldown, 429 envelope for locked/expired challenge during cooldown), create/trust `Device` for user, return device-bound tokens (`access` 15 min, `refresh` 7 days) with claim `device_id = str(device.id)` + device info.
  - `POST token/refresh/` `{refresh}` + header `X-Device-Id` → validates device binding, rotates + blacklists old refresh (401 envelope on failure).
  - All other API requests require `Authorization: Bearer <access>` **and** `X-Device-Id: <client device_id>` matching the token's device. `apps.auth.middleware.JWTAuthenticationMiddleware` validates Bearer tokens on `/api/` except `/api/v1/auth/` and returns **403** envelope for expired/invalid token, missing/mismatched device, deleted device, inactive/deleted user. `DEFAULT_AUTHENTICATION_CLASSES = ["apps.auth.authentication.DeviceBoundJWTAuthentication"]` enforces the same inside DRF. JWT is stateless — **no logout endpoint**.
  - `apps.users` owns user CRUD only: `GET/POST /api/v1/users/`, `GET/PUT/PATCH/DELETE /api/v1/users/{id}/` via `UserViewSet` → selectors/services; delete is soft delete. Custom user is `users.User` (`AUTH_USER_MODEL="users.User"`, inherits `BaseModel`); `USERNAME_FIELD="email"`; fields include `phone` and `photo` (`ImageField`, uploads under `users/photos/`, Pillow + `MEDIA_ROOT` required, photo upload via multipart); `UserManager` excludes soft-deleted users.
  - OTP delivery: `apps/auth/services/otp.py::send_otp_code` uses `OTP_DELIVERY_CHANNEL` (`email` now; pluggable for WhatsApp later), `OTP_EXPIRY_MINUTES=5`, `OTP_MAX_ATTEMPTS=2`, `OTP_COOLDOWN_INITIAL_MINUTES=1`, `OTP_COOLDOWN_SECOND_MINUTES=5`, `OTP_COOLDOWN_FACTOR=3`, `OTP_COOLDOWN_MAX_MINUTES=300`, `DJANGO_EMAIL_BACKEND` (console dev / SMTP env prod), `DEFAULT_FROM_EMAIL`. Never store raw OTP codes; never reveal account existence.
  - User password actions: change-password requires the target user's `old_password` (`Current password is incorrect.` on mismatch), validates strength, audits `user.password_changed`; reset-password generates a random strong password, delivers it via `PASSWORD_RESET_DELIVERY_CHANNEL` (`email` or `whatsapp` through `common/notifications.py`; WhatsApp uses `WHATSAPP_API_URL`/`WHATSAPP_PHONE_NUMBER_ID`/`WHATSAPP_ACCESS_TOKEN`), audits `user.password_reset`, returns `{reset, channel}`, and never returns/logs the password. `GET /api/v1/users/{id}/sessions/` lists device sessions with `status=active|inactive|current`, active block decoration, and `POST .../sessions/{session_id}/block|unblock/` per-session actions; audit/error log APIs accept `?user_id=` for profile activity. See `docs/agents/django-backend.md`.
- **Permissions (Django built-in, everything gated)**: `REST_FRAMEWORK["DEFAULT_PERMISSION_CLASSES"] = ["apps.permissions.permissions.DjangoModelPermissionsWithView"]`; maps method→built-in model permission (`GET/HEAD` view_<model>, POST add_<model>, PUT/PATCH change_<model>, DELETE delete_<model>) evaluated against versioned cache of explicit user/group permissions; no superuser bypass. Do NOT add `permission_classes = [IsAuthenticated]` or `IsAdminUser`; override only for genuinely different access (public `LoginView`/`VerifyOTPView` AllowAny + no auth; `RefreshTokenView` SimpleJWT public; `MePermissionsView` IsAuthenticated; Group custom actions `HasDjangoPermission("auth.change_group")`). Sessions list requires `users.view_user` + `app_auth.view_device`. Existing gated models: users CRUD (`users.*_user`), custom user action permissions (`users.block_user`, `users.change_user_password`, `users.reset_user_password`), blocklist (`security.view/add/delete_blockentry` plus custom `security.block_user/block_device/block_ip` for block/unblock per type), logs (`audit.view_auditlog`/`audit.view_errorlog`), catalog (`auth.view_permission`), groups (`auth.*_group`). When a built-in model permission does not fit an action, declare a custom permission in model `Meta.permissions`, add a migration, and gate with `HasDjangoPermission("app.codename")` + matching frontend `PERMISSIONS`/`PermissionGate`.
- **Permission management (`apps.permissions`, label `permissions`, no own models)**: uses Django `Group`/`Permission`/`User.groups`. Services: `create_group`, `update_group`, `delete_group`, `set_group_permissions` (`"app.codename"` strings), `add_user_to_group`, `remove_user_from_group`; atomic, bump permission version, schedule `notify_permissions_changed` via `transaction.on_commit`, audit `permission.group_*`. Cache: global version key `permissions:version`; effective permissions cached per user at `permissions:user:{user_id}:v{version}` for `PERMISSION_CACHE_TTL_SECONDS=300` (DB fallback; clear Django per-instance `_perm_cache`/`_user_perm_cache`/`_group_perm_cache` before recomputing!). Signals on `Group.permissions`, `User.groups`, `User.user_permissions`, `Group` save/delete bump version for direct ORM/admin changes. Factory groups in `apps/permissions/factory.py` (`FACTORY_GROUPS`: User Manager, Security Manager, Auditor, Permission Manager) synced idempotently with `manage.py sync_permissions` (audits `permission.factory_synced`). Live WS: `notify_permissions_changed` sends `permissions.updated` to `permissions.user.<uuid>` after commit; `SecurityConsumer` joins that group and forwards `{"type":"permissions.updated","version","permissions":[...]}` without closing. API `/api/v1/permissions/`: `GET me/` (snapshot), `GET catalog/` (`auth.view_permission`), groups CRUD + `PUT groups/{id}/permissions/` `{permissions:[...]}`, `GET groups/{id}/members/` (paginated/searchable, `auth.view_group`), `POST groups/{id}/users/` `{user_id}`, `DELETE groups/{id}/users/{user_id}/` (custom actions require `auth.change_group`; action methods accept `*args, **kwargs`). Tests: grant all perms to default fixture user; create fresh no-perm users for denial tests; test version cache invalidation, factory idempotency, API, and live WS event.
- **Audit/error logging (`apps.audit`)**: `RequestAuditMiddleware` (after `AuthenticationMiddleware`, before `BlocklistMiddleware`) sets `X-Request-ID` + context and logs every non-excluded request (`AuditLog` action `http.request`: path/method/status/outcome/duration/actor/actor_email/ip/device_id/request_id/sanitized query; excludes `/api/health/`, `/static/`, `/media/`, `/favicon.ico`). `apps.audit.handlers.api_exception_handler` (wired as `EXCEPTION_HANDLER`) delegates to the common envelope handler then writes `ErrorLog` for every API exception with actor/request context/traceback/metadata and marks `_error_logged`; middleware logs remaining HTTP >=400 responses + unhandled exceptions. Explicit `record_audit()` calls log semantic events with before/after changes: `user.created/updated/deleted`, `auth.login.success/otp_challenge/failed/denied`, `auth.otp.verified`, `security.block/unblock/user_deactivated/user_reactivated`. Sanitize sensitive keys (`password`, `token`, `secret`, `otp`, `authorization`, `code`, `access`, `refresh`, `key`) recursively; single-line messages; never log request bodies/secrets. Log failures must never break requests. Retention 90 days: `rotate_logs` management command prunes DB logs (`--retention-days`, `--batch-size`, `--dry-run`) + `TimedRotatingFileHandler` daily midnight UTC with `backupCount=LOG_RETENTION_DAYS` in `LOG_DIR` (`DJANGO_LOG_DIR`; packaged sidecar uses writable app-data dir). Read-only log APIs (`audit.view_auditlog`/`audit.view_errorlog`): `GET /api/v1/audit/logs/` (+ `/{id}/`) and `GET /api/v1/audit/errors/` (+ `/{id}/`) with filters + centralized `page`/`page_size` pagination; no create/update/delete (405 envelope). Schedule `rotate_logs` daily.
- **Automatic blocking (`apps.security`, label `security`)**: failed logins tracked in `LoginAttempt`; successful password login clears that user's wrong-password attempts and the machine's unknown-email attempts. Rules within `LOGIN_FAILURE_WINDOW_MINUTES` (15): 3 unknown-email failures per IP+device → block `device_id` + IP; 5 wrong-password failures for an existing user → deactivate user + block user, all known `Device.device_id`s, current `device_id`, and current IP in one batch (`batch_id`). Threshold response is **403** `{"error": true, "Message": "Access denied.", "data": []}`; below thresholds wrong password/unknown email both return generic 401 `"Invalid email or password."`.
  - `BlocklistMiddleware` (in `apps.security.middleware`, ordered before `JWTAuthenticationMiddleware`) blocks any `/api/` request (except `/api/health/`) with a blocked IP or blocked `X-Device-Id` header → 403 envelope `"Access denied."` before reaching views (login/OTP included). All blocklist checks are cached via `BLOCKLIST_CACHE_TTL_SECONDS=30` with DB fallback; block/unblock invalidates cache. Blocked users/devices also rejected in login, OTP verify, JWT auth, token refresh.
  - Blocklist API gated by Django perms (`security.view/add/delete_blockentry`): `GET/POST /api/v1/security/blocklist/`, `DELETE /api/v1/security/blocklist/{id}/` (unblock; unblocking user entry cascades batch + reactivates user). `BlockEntry` types `user`/`device`/`ip`; optional `expires_at` (`AUTO_BLOCK_TTL_MINUTES=0` permanent). `LoginAttempt` and `BlockEntry` inherit `BaseModel`.
  - OWASP notes: account-scoped counters for known users, central threshold/window, generic errors; IP/device blocking is defense-in-depth (shared NAT/local loopback caveat), not a replacement for OTP + device-bound JWT; manual unblock + optional TTL mitigate lockout DoS.
- **Keep scope tight**: auth app = authentication only (password+OTP login, trusted devices, device-bound JWT issuance/refresh, JWT middleware/auth); users app = user CRUD only; no logout with stateless JWT; no duplicate auth views/endpoints.
- **Response envelope**: every JSON response (success and error) uses exact keys `{"error": bool, "Message": str, "data": ...}`. Success: `common.responses.success_response(data)` (default Message `"Success"`, `data` default `[]`, `data` may hold lists/objects/paginated payloads). Errors: raise `common.exceptions` domain errors or DRF exceptions; `common.exceptions.handlers.api_exception_handler` maps them to `{"error": true, "Message": ..., "data": []}` (domain 400/404/409, DRF validation/auth/permission/404/405, unhandled 500). Views must NOT return bare `Response(data)` or ad-hoc error dicts. Auth views wrap SimpleJWT success payloads via `EnvelopeTokenViewMixin`; users CRUD uses `success_response` (delete returns 200 + `data: []`).
- **API versioning**: all domain/auth routes live under `/api/v1/` (mounted in `config/urls.py` via `re_path(r"^api/(?P<version>v1)/", include("config.api.v1.urls"))`); DRF `URLPathVersioning` with `DEFAULT_VERSION="v1"`, `ALLOWED_VERSIONS=["v1"]`. New endpoints go in the current version module (`config/api/v1/urls.py` includes app `urls.py` files). Because `URLPathVersioning` passes the named URL kwarg `version` into views, custom `APIView` handlers must accept `*args, **kwargs` (viewsets/generics already do). Breaking changes add a new `config/api/v2/urls.py`, a matching mount, and `"v2"` in `ALLOWED_VERSIONS`; keep v1 working. Only `/api/health/` is unversioned (sidecar liveness probe).
- **PostgreSQL** via psycopg 3 configured by `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`; `.env` is loaded by `python-dotenv` in `config/settings/base.py`. No SQLite fallback.
- **Caching & pagination (Redis-only, centralized)**: list endpoints use `common.pagination.PaginatedListMixin` + `CustomPageNumberPagination` (`page_size=10`, `max_page_size=100`, `page`/`page_size`; invalid/out-of-range page falls back to page 1) and return `success_response({"count": N, "results": [...]})`. Response cache lives in `common/cache/` (not an app): `ResponseCacheMiddleware` ordered **after** `JWTAuthenticationMiddleware`, caches only authenticated (`Authorization` present) JSON GET 200 under `/api/` excluding `/api/health/`, `/api/v1/auth/` and `/api/v1/audit/`; key includes path, sorted query (filters+pagination), sha256(Authorization), `X-Device-Id`, global/namespace cache versions, permission version; TTL `API_RESPONSE_CACHE_TTL_SECONDS=60`; sets `X-Cache: HIT|MISS`; failures never break requests. Cache storage is **Redis only** via Django `CACHES` RedisCache (`REDIS_URL`, `KEY_PREFIX=tauri_django`) — **no cache tables/models in PostgreSQL**. Invalidation: `common/cache/signals.py` (connected in `CommonConfig.ready()` with `"common"` installed in `INSTALLED_APPS`) bumps versions on User/Group/Permission m2m/save/delete, BlockEntry save/delete, AuditLog/ErrorLog delete; permission version handles permission-dependent responses; `python manage.py clear_api_cache [--namespace users]` clears manually. Cache read/write failures caught. Test with real JWT headers (force_auth bypasses cache) for HIT/MISS, filters/page keys, update/delete/permission invalidation, cross-user isolation, `clear_api_cache`, pagination envelope, max page size, page-1 fallback for invalid/out-of-range pages. Never store cache in DB; never serve cached data across users; avoid raw `.update()` that bypasses invalidation signals (or call `invalidate_namespaces`).
- **ASGI + WebSockets**: served by **uvicorn** (`uvicorn[standard]`) with **Django Channels**; WebSockets use the `channels_redis` Redis channel layer. Redis (`REDIS_URL`, default `redis://127.0.0.1:6379/0`) backs both `CHANNEL_LAYERS` and Django `CACHES`. `config/asgi.py` is a `ProtocolTypeRouter` (`http` + `websocket`) reading routes from `config/routing.py`. `daphne` is a **dev-only** dependency required solely to import `channels.testing.WebsocketCommunicator` in tests — never add it to `INSTALLED_APPS`/runtime or freeze it. Dev runs uvicorn directly (`uv run uvicorn config.asgi:application --env-file .env --reload --host 127.0.0.1 --port 8000`).
- **Security realtime WebSocket (`/ws/security/`, implemented)**: `apps.security.consumers.SecurityConsumer`; connect → first message `{"type":"authenticate","token":"<access>","device_id":"<device_id>"}` within `WS_AUTH_TIMEOUT_SECONDS=10` (no token in query string). Validates via `sync_to_async(authenticate_access_token)` + `sync_to_async(is_ip_blocked)`; success → `security.authenticated` + groups `security.user.<uuid>`, `security.device.<uuid>`, `security.ip.<sha256(ip)[:32]>`, `permissions.user.<uuid>`; forwards `permissions.updated` events; failure → `security.error` + close 4401; `ping` → `pong`; disconnect discards groups. Block creation schedules `transaction.on_commit(realtime.schedule_block_notification)` → `group_send` `security.blocked` (`scope` user/device/ip); consumer sends `{"type":"security.blocked","scope":...,"message":"Access denied."}` and closes code **4003** immediately — live sockets of blocked user/device/IP disconnect the moment the block commits (no waiting for JWT expiry).
- Bind `127.0.0.1` only. Never `0.0.0.0`, never `ALLOWED_HOSTS = ["*"]`.
- Settings package `config/settings/` split into `base.py`, `dev.py`, `prod.py`. All environment-specific or secret values come from env vars.
- Domain apps live under `backend/apps/<domain>/`; app-level shared functionality (health, app-level auth helpers) in `backend/apps/core/`. JWT wiring lives in `config/api/v1/urls.py` + `config/settings/base.py`.
- **Required layer folders in every domain app:** `models/`, `selectors/`, `services/`, `serializers/`, `views/`. Add `permissions/`, `filters/`, `validators/`, `consumers/`, `signals/`, `tasks/` only when needed. Apps with WebSocket consumers add `apps/<domain>/routing.py` (route list) included in `config/routing.py`. Never dump layers into a single flat `models.py`/`views.py` once the app grows; use package folders from the start.
- **Shared building blocks** (abstract base models, reusable mixins, pure utils, domain exceptions, shared permissions/validators) live in `backend/common/` — never inside a domain app.
- **All concrete models inherit `common.models.BaseModel`**: UUID `id`, `created_at`/`updated_at`, nullable `created_by`/`updated_by` FKs, and soft delete (`deleted_at`, `is_deleted`). Default manager `objects` filters out soft-deleted rows; `all_objects` includes them; helpers: `objects.with_deleted()`, `objects.only_deleted()`, `all_objects.deleted()`, `.restore()`, `.delete()` (soft), `.hard_delete()` (permanent). Services set `created_by`/`updated_by`; selectors use `objects` (alive) unless audit/restore explicitly needs `all_objects`. Never redeclare these fields in app models.
- **Subfolders by concern, not files by accident:** each file has one job (one entity/use-case group per file), singular entity filenames (`models/item.py`, `services/item.py`, `selectors/item.py`, `serializers/item.py`, `views/item.py`), tests mirror layers (`tests/test_item_services.py`, `tests/test_item_api.py`).
- **Re-export pattern:** each layer's `__init__.py` re-exports its public symbols so imports stay clean and stable:
  ```python
  # apps/items/models/__init__.py
  from .item import Item
  __all__ = ["Item"]
  ```
  `models/__init__.py` must import every model file so Django registers them for migrations.
- API under `/api/v1/` (versioned; future `/api/v2/`). Keep `GET /api/health/` unversioned, public, returning `{"status": "ok"}` (sidecar liveness probe).
- Production is **JSON only** (no DRF browsable API, no Django admin dependency on static files unless explicitly packaged).
- Django is a sidecar of Tauri: Rust passes `DJANGO_PORT`, `DJANGO_SECRET_KEY`, `DJANGO_SETTINGS_MODULE`, `DJANGO_CORS_ALLOWED_ORIGINS`, the `POSTGRES_*` connection vars, `REDIS_URL`, optional `DJANGO_AUTH_TOKEN`. JWT signing uses `DJANGO_SECRET_KEY`; keep it stable per install.
- Migrations are committed. Never edit applied migrations; create new ones.
- No secrets or `.env` in git (it holds the PostgreSQL password). `.env.example` documents variables only.

## Layering Contract (Non-Negotiable)

| Folder | Only job | May import | Must NOT |
| --- | --- | --- | --- |
| `models/` | Schema: fields, relations, constraints/indexes, simple properties | `common.models`, `common.utils` | Views, serializers, services, `request`, DRF; no I/O or orchestration |
| `selectors/` | Read-only queries (`list_*`, `get_*`), filtering, `select_related`/`prefetch_related` | `models`, `filters`, `common.querysets` | Any writes/saves; DRF request/response |
| `services/` | Write use-cases (`create_*`, `update_*`, `delete_*`), business rules, `transaction.atomic` | `models`, `selectors`, `validators`, `common.exceptions`, `common.utils` | DRF imports; returning HTTP responses; accepting `request` |
| `serializers/` | Input validation/shape, output representation | `models`, `validators`, DRF serializers | Writes (`create`/`update` override with business logic), cross-entity orchestration |
| `views/` | Thin HTTP layer: permissions, parse → call selector/service → serialize → respond | `serializers`, `selectors`, `services`, `permissions`, `filters` | Direct ORM queries, business logic, `Model.objects.create()` |
| `consumers/` | Thin WebSocket layer: auth/accept, manage groups, call selector/service, send events | `selectors`, `services`, `serializers` (optional), Channels | Direct ORM writes, business rules, HTTP views, long blocking work |
| `permissions/` | DRF permission classes | DRF, `models` | Side effects, DB writes |
| `filters/` | `django-filter` FilterSets for query params | `models` | Mutations |
| `validators/` | Reusable validation helpers/pure checks | `common.validators`, stdlib | DB writes, DRF views |
| `signals/` | Thin receivers for cross-cutting side effects | `tasks`, `services` | Core business logic; prefer explicit service calls |
| `tasks/` | Background job entrypoints | `services`, `selectors` | Business logic duplication |
| `common/` | Abstract base models, mixins, pure utils, exceptions, response envelope, centralized pagination, Redis response cache | Django/stdlib | Domain-specific models or logic; core common utilities must not import `apps/` (exception: `common/cache` cache-key/invalidation wiring) |
| `config/` | Settings split, root URLs + versioned API modules (`api/v1/urls.py`, …), ASGI/Uvicorn + Channels routing, WSGI | `apps` wiring only | Domain logic |

**Import direction:** `views/consumers → serializers/services/selectors`; `services → models/selectors/validators/utils/exceptions`; `selectors → models/filters`; `serializers → models/validators`; `models → common`. Never reverse these; avoid circular imports by keeping common helpers pure and lifting shared code into `common/`.

## Repo Map (target)

```text
backend/
├── manage.py
├── entrypoint.py               # frozen sidecar entry: migrate + uvicorn ASGI
├── pyproject.toml
├── uv.lock
├── backend.spec
├── conftest.py
├── .env.example
├── config/
│   ├── __init__.py
│   ├── urls.py                 # admin + versioned API mounts (api/v1/, api/v2/, ...)
│   ├── api/
│   │   └── v1/urls.py          # /api/v1/ routes: SimpleJWT + app includes
│   ├── asgi.py                 # ProtocolTypeRouter: http + websocket
│   ├── routing.py              # root WebSocket URL patterns
│   ├── wsgi.py
│   └── settings/{base,dev,prod}.py
├── common/                     # shared infrastructure (installed app: AppConfig signals + mgmt commands; abstract models only)
│   ├── __init__.py
│   ├── models/
│   │   ├── __init__.py
│   │   ├── mixins.py           # UUIDMixin, TimestampMixin, AuditUserMixin, SoftDeleteMixin
│   │   ├── managers.py         # SoftDeleteQuerySet, SoftDeleteManager, AllObjectsManager
│   │   └── base.py             # BaseModel (combines all mixins)
│   ├── responses.py            # success_response / error_response envelope helpers
│   ├── mixins/{__init__,models,serializers,views}.py
│   ├── utils/{__init__,dates,strings,http}.py
│   ├── exceptions/{__init__,handlers}.py
│   ├── permissions/{__init__,base}.py
│   ├── validators/{__init__,common}.py
│   ├── filters.py
│   ├── pagination.py           # CustomPageNumberPagination + PaginatedListMixin
│   ├── cache/                  # services.py, middleware.py, signals.py (Redis-only response cache)
│   ├── management/commands/clear_api_cache.py
│   └── constants.py
└── apps/
    ├── __init__.py
    ├── auth/                   # implemented: OTP login, devices, device-bound JWT, middleware (label app_auth)
    ├── users/                  # implemented reference app: User model + CRUD endpoints
    ├── security/               # implemented: attempts, blocklist, BlocklistMiddleware, staff API, SecurityConsumer + routing + realtime
    ├── audit/                  # implemented: AuditLog, ErrorLog, RequestAuditMiddleware, retention, read-only log APIs
    ├── permissions/            # implemented: groups/permissions management, factory, versioned cache, live WS updates
    ├── core/                   # planned: health + app-level helpers
    └── <domain>/               # e.g. items/
        ├── __init__.py
        ├── apps.py
        ├── admin.py
        ├── urls.py
        ├── models/{__init__,<entity>}.py
        ├── selectors/{__init__,<entity>}.py
        ├── services/{__init__,<entity>}.py
        ├── serializers/{__init__,<entity>}.py
        ├── views/{__init__,<entity>}.py
        ├── consumers/{__init__,<entity>}.py     # optional WebSocket consumers
        ├── permissions/, filters/, validators/   # optional, when needed
        ├── signals/, tasks/                      # optional, when needed
        ├── routing.py                            # optional app WebSocket routes
        ├── migrations/__init__.py
        └── tests/
            ├── __init__.py
            ├── test_<entity>_selectors.py
            ├── test_<entity>_services.py
            ├── test_<entity>_api.py
            └── test_<entity>_consumers.py        # if consumers exist
```

## Workflows

### Add a Django app

```bash
cd backend
uv run python manage.py startapp <name> apps/<name>
```

Then restructure into the required layer folders (`models/`, `selectors/`, `services/`, `serializers/`, `views/`, plus optional folders), create `__init__.py` re-exports, set `name = "apps.<name>"` in `apps.py`, add `"apps.<name>"` to `INSTALLED_APPS` in `config/settings/base.py`, and include `apps/<name>/urls.py` in `config/api/v1/urls.py` under `/api/v1/`. For WebSocket-capable apps, add `consumers/` and `routing.py`, then include its `websocket_urlpatterns` in `config/routing.py`.

### Add an endpoint (read + write)

1. **Model** in `models/<entity>.py`; re-export in `models/__init__.py`; run `makemigrations` + `migrate`.
2. **Selector** in `selectors/<entity>.py` for reads; **service** in `services/<entity>.py` for writes (wrap in `transaction.atomic`; accept keyword-only args; raise `common.exceptions` domain errors; no DRF imports).
3. **Serializer** in `serializers/<entity>.py` — validate shape, expose fields; no writes.
4. **View** in `views/<entity>.py` — `ModelViewSet`/`APIView`; `get_queryset()` calls selector; `perform_create`/`perform_update`/`perform_destroy` call services; class-level `permission_classes` and `filterset_class`.
5. **URLs** in `apps/<name>/urls.py` via `DefaultRouter`; include in `config/api/v1/urls.py` (mounted under `/api/v1/`).
6. **Tests** per layer in `apps/<name>/tests/`; run `pytest` + `ruff`.

Full code examples for every layer: `references/layout-and-settings.md`.

### Shared building blocks (`common/`)

- `common/models/`: abstract only — `mixins.py` (`UUIDMixin`, `TimestampMixin`, `AuditUserMixin`, `SoftDeleteMixin`), `managers.py` (`SoftDeleteQuerySet`, `SoftDeleteManager`, `AllObjectsManager`), `base.py` (`BaseModel` combining all). Every concrete app model inherits `BaseModel`; never define concrete/app models in `common/`.
- `common/mixins/`: reusable mixins shared by ≥2 apps (e.g., `ActionSerializerMixin` for viewsets, filterset/queryset helpers). Don't over-abstract; app-specific behavior stays in the app.
- `common/utils/`: pure helpers grouped by topic (`dates.py`, `strings.py`, `http.py`). No model imports, no business logic. A function used by one service stays in that app's `validators/` or service module.
- `common/exceptions/`: `DomainError` base + `NotFoundError`, `ConflictError`, `ValidationError`; DRF `EXCEPTION_HANDLER` maps them to API responses.
- `common/permissions/`, `common/pagination.py`, `common/filters.py`, `common/validators/`: shared DRF/base pieces.

### Models & migrations

```bash
uv run python manage.py makemigrations
uv run python manage.py migrate
uv run python manage.py makemigrations --check --dry-run
```

Name migrations meaningfully (`-n add_status_field`). Test migrations against real data when altering tables.

### CORS / CSRF for Tauri origins

`django-cors-headers`, configured from `DJANGO_CORS_ALLOWED_ORIGINS` in settings. Dev origin: `http://localhost:1420`. Packaged Tauri origins: `tauri://localhost` (macOS/Linux), `http://tauri.localhost` (Windows), `https://tauri.localhost`. If the custom scheme fails, add `CORS_ALLOWED_ORIGIN_REGEXES = [r"^tauri://localhost$"]`. Details in `references/layout-and-settings.md`.

### WebSocket feature (Channels)

1. **Consumer** in `apps/<domain>/consumers/<entity>.py` — subclass `AsyncJsonWebsocketConsumer` (or `JsonWebsocketConsumer`); keep it thin: auth/authorize, join/leave namespaced groups, call `selectors`/`services` for data, push updates with `channel_layer.group_send`. No ORM writes or business logic inside the consumer.
2. **App routing** in `apps/<domain>/routing.py`:
   ```python
   from django.urls import path
   from apps.items.consumers.item import ItemConsumer

   websocket_urlpatterns = [path("ws/items/", ItemConsumer.as_asgi())]
   ```
3. **Root routing** in `config/routing.py`: import and merge app route lists into `websocket_urlpatterns`.
4. **Auth**: `AuthMiddlewareStack` is wired in `config/asgi.py` (session), but for device-bound JWT use **first-message authentication** (`{"type":"authenticate","token","device_id"}`) + `sync_to_async(authenticate_access_token)` / `is_ip_blocked` (see `apps/security/consumers/security.py`). Never put tokens in query strings/URLs (access logs leak them). Authenticate before joining groups, enforce auth timeout (`WS_AUTH_TIMEOUT_SECONDS`, close 4401), reject invalid/expired/blocked users/devices, and discard all groups on disconnect. For server-push block patterns: subscribe per user/device/ip groups, schedule `channel_layer.group_send` via `transaction.on_commit`, send event then close (code 4003).
5. **Origins**: `AllowedHostsOriginValidator` validates Origin against `ALLOWED_HOSTS`. Tauri macOS/Linux `tauri://localhost` matches hostname `localhost`; Windows `http://tauri.localhost` requires `tauri.localhost` in `ALLOWED_HOSTS` or a custom Tauri-origin validator.
6. **Tests**: `WebsocketCommunicator` from `channels.testing`; avoid `InMemoryChannelLayer` in prod (tests may override `CHANNEL_LAYERS` only if they do not require cross-process Redis behavior).

### API Versioning

- Routes are versioned by URL path: `/api/v1/...` now, `/api/v2/...` in the future. `config/urls.py` mounts each version with `re_path(r"^api/(?P<version>vN)/", include("config.api.vN.urls"))`; DRF `URLPathVersioning` exposes `request.version` and enforces `ALLOWED_VERSIONS`.
- **New endpoint** → add to `config/api/v1/urls.py` (or the current version module); never create unversioned domain endpoints.
- **Breaking change** → create `config/api/v2/urls.py`, mount it, add `"v2"` to `ALLOWED_VERSIONS`, and keep v1 working. Prefer keeping app `services`/`selectors`/`models` version-agnostic; version only the affected serializers/views/URL wiring.
- **Health** `/api/health/` stays unversioned (sidecar liveness).

### Auth flow (OTP + device-bound JWT)

- **Endpoints**:
  - `apps.auth` (mounted at `/api/v1/auth/`): `POST login/` → password step (tokens if device trusted, else OTP challenge); `POST otp/verify/` → verifies OTP, trusts device, issues tokens; `POST token/refresh/` → device-bound refresh rotation (`X-Device-Id` header required). No logout, no token-verify endpoint.
  - `apps.users` (router at `/api/v1/users/`): `GET /users/`; `POST /users/` create; `GET /users/{id}/`; `PUT/PATCH /users/{id}/`; `DELETE /users/{id}/` soft delete. All use the global `IsAuthenticated` default (no explicit `permission_classes` in views).
- **Flow**:
  1. Client generates/stores a stable random `device_id` (e.g., UUID) and sends `{email, password, device_id, device_name?, platform?}` to `login/`.
  2. Valid password + device already trusted for that user → response `data: {otp_required: false, access, refresh, device}`.
  3. Valid password + new/untrusted device → create `OTPChallenge` (user + device, hashed 6-digit code, 5-min TTL, max **2** attempts, single-use, cooldown level/until), send via email provider, response `data: {otp_required: true, otp_id, expires_in, resend_after}`. Existing pending OTPs for same user+device are invalidated. Resend cooldown is exponential: level 1 = 1 min, level 2 = 5 min, then 15m → 45m → 135m → 300m (5h cap). Within cooldown the still-valid pending challenge is reused (no email); if the latest challenge is locked/expired while cooldown is active, return 429 envelope. Escalation resets after a successful OTP verification (device becomes trusted).
  4. Client posts `{otp_id, code}` to `otp/verify/` → on success consume OTP, create/restore `Device` for user, issue JWT access (15 min) + refresh (7 days) with `device_id` claim (Device UUID); response includes tokens + device.
  5. Every authenticated request sends `Authorization: Bearer <access>` **and** `X-Device-Id: <client device_id>`. Missing token → DRF `IsAuthenticated` returns 401 envelope; expired/invalid token, missing/mismatched device header, deleted device, inactive/deleted user → `JWTAuthenticationMiddleware` returns **403** envelope. `DeviceBoundJWTAuthentication` enforces the same inside DRF (including WebSocket/manual authentication paths).
  6. Refresh: `POST token/refresh/` `{refresh}` + `X-Device-Id` → validates refresh signature/type/device; rotates refresh and blacklists old one; returns new `{access, refresh}`. Wrong device/header/invalid refresh → 401 envelope.
- **Security rules**: generic error for wrong password and unknown/deleted/inactive email; OTP code generated with `secrets`, stored only as Django password hash (`make_password`/`check_password`), never logged/returned; OTP failures persist attempt counts (raise after transaction commit — do not roll back increments); no user enumeration; refresh rotation + blacklist (`SIMPLE_JWT`); device claim + `X-Device-Id` binding; reject refresh token used as access token; soft-deleted users/devices invalid.
- **Config**: `SIMPLE_JWT` + `DEFAULT_AUTHENTICATION_CLASSES` + OTP/email settings in `config/settings/base.py`; `JWTAuthenticationMiddleware` in `MIDDLEWARE`; `rest_framework_simplejwt.token_blacklist` in `INSTALLED_APPS` and migrated. JWT signed with Django `SECRET_KEY` (rotating invalidates all tokens).
- **Sidecar token**: `DJANGO_AUTH_TOKEN` is optional and separate from JWT; use only for local Rust↔Django handshake if needed. JWT is the primary API auth.
- Always `DEBUG=False` in packaged builds; store `SECRET_KEY` per install.

### Tests & lint

```bash
cd backend
uv run pytest
uv run pytest apps/<domain>/tests/test_<entity>_services.py -q
uv run pytest apps/<domain>/tests/test_<entity>_api.py::test_create_<entity> -q
uv run ruff check .
uv run ruff format --check .
```

- `pytest-django` + DRF `APIClient`; mark DB tests `@pytest.mark.django_db`.
- Test services directly (business rules, atomicity, error cases), selectors (filtering), views (CRUD status/auth/validation/soft delete/phone/photo), auth in `apps/auth/tests/`, security in `apps/security/tests/` (including WebSocket security channel: first-message auth/ping, invalid token rejection, user block and device-only block closing live sockets with 4003 while other devices stay connected, blocked device auth rejection), permissions in `apps/permissions/tests/` (every business view 403 for no-perm user; group/permission CRUD + custom action permission checks; `/permissions/me/` snapshot; versioned cache invalidation; factory sync idempotency; live `permissions.updated` WS event; permission audit events), and audit in `apps/audit/tests/` (request audit actor/device/status/request-id, semantic user/security/auth audit changes, sanitized secrets, single ErrorLog per failed request + unhandled middleware error + traceback, staff read-only log APIs/filters/405, `rotate_logs` 90-day prune/dry-run/batching). 3 unknown-email failures block machine (IP+device), 5 wrong-password failures deactivate user and block user+devices+IP in one batch, successful login resets attempt counters, blocked middleware 403 before views, blocked tokens rejected, staff blocklist list/block/unblock + cascade unblock. Add autouse `cache.clear()` in `conftest.py` for blocklist cache isolation. Don't test DRF internals.
- WebSocket consumers: `channels.testing.WebsocketCommunicator` (requires dev-only `daphne` to import; pass an allowed `Origin` header; use `@pytest.mark.django_db(transaction=True)` for post-commit broadcast tests; see `references/drf-testing.md`).

### Frozen sidecar

- Entrypoint: `backend/entrypoint.py` sets `DJANGO_SETTINGS_MODULE=config.settings.prod`, runs `django.setup()`, applies migrations non-interactively, serves with **uvicorn** (`uvicorn.run(application, host="127.0.0.1", port=port)`) on `127.0.0.1:$DJANGO_PORT` — HTTP + WebSockets through `config.asgi:application`. Redis must be reachable (local or remote `REDIS_URL`).
- Build with PyInstaller (`scripts/build-sidecar.sh` in repo root) and copy to `src-tauri/binaries/backend-<target-triple>`.
- Keep prod dependency set lean; verify the frozen binary runs standalone on each OS. Details in `references/packaging-sidecar.md`.

## Common Pitfalls

- Flat `models.py`/`views.py` with mixed responsibilities — use the layer folders and re-export via `__init__.py`.
- Business logic in serializers or views (e.g., `serializer.save()` with custom `create()` doing multi-step writes) — move writes into `services/`.
- ORM queries in views (`Model.objects.filter(...)` inside the view) — use `selectors/`.
- Services importing DRF/`request` — keep services framework-agnostic; accept plain values/model instances.
- Shared code dumped in one app and imported by another — move it to `common/`.
- Forgetting `models/__init__.py` re-exports — Django misses models/migrations.
- Forgetting `CORS_ALLOWED_ORIGINS` for the Tauri webview origin — dev works in browser, packaged app fails.
- Serving with `manage.py runserver` or in production with reload — uvicorn does not serve WebSockets in this project unless running `config.asgi:application`; use uvicorn for dev and frozen entrypoint (never `--reload` in prod).
- Using `InMemoryChannelLayer` or missing Redis — channel layer/cache must use `channels_redis` via `REDIS_URL`.
- Blocking or heavy business logic inside a WebSocket consumer — delegate to services/selectors; keep consumers thin.
- Forgetting WebSocket origin checks — `AllowedHostsOriginValidator` is wired in `config/asgi.py`; add Tauri Windows host `tauri.localhost` to `ALLOWED_HOSTS` or a custom validator if needed.
- Running migrations only on the dev DB and not in the frozen entrypoint.
- Hardcoding PostgreSQL credentials or committing `.env` — use `POSTGRES_*` env vars (`.env` dev-only, gitignored).
- Switching DB engine silently — the project is PostgreSQL-only; treat any SQLite change as an explicit architecture decision and update docs.
- `DEBUG=True` or a committed `SECRET_KEY` in a packaged build.
- Missing hidden imports / package data in PyInstaller (especially `channels`, `channels_redis`, `uvicorn`) — always smoke-test the frozen binary.
- Caching/pagination pitfalls: hand-rolling list responses instead of `PaginatedListMixin`; caching unauthenticated/force-auth requests or keying without auth/device/permission version (cross-user leakage); storing cache in PostgreSQL instead of Redis; forgetting namespace invalidation on raw `.update()`/bulk delete (signals bypassed — use services/save or `invalidate_namespaces`); caching auth/health/error responses; letting Redis failures break requests; forgetting filters/page/page_size in cache key; forgetting `cache.clear()` in tests.
- Permission pitfalls: bypassing DjangoModelPermissionsWithView with ad-hoc `IsAuthenticated`/`IsAdminUser`; forgetting custom action `get_permissions` (`auth.change_group`) or forgetting `*args, **kwargs` on custom action methods (URLPathVersioning passes `version` → 500); not bumping permission version on group m2m/user group changes (services + signals should bump); stale Django per-user `_perm_cache` on long-lived User objects (clear `_perm_cache`, `_user_perm_cache`, `_group_perm_cache` before recomputing); broadcasting before commit (use `transaction.on_commit`); using non-UUID/unsafe group names (Channels allows alphanumerics/hyphens/periods only); forgetting `sync_permissions` after migrate/deploy; testing denial with fixture user that has all permissions (create a fresh no-perm user).
- WebSocket pitfalls: tokens in query strings; sync ORM/cache calls directly in async consumers (use `sync_to_async`); broadcasting before transaction commit (use `transaction.on_commit`); forgetting `group_discard`; no auth timeout; testing without allowed `Origin` header (rejected by `AllowedHostsOriginValidator`); invalid group names (use UUIDs/hashes, not raw IPv6).
- Logging pitfalls: logging secrets/passwords/tokens/OTP in changes/metadata; bypassing `select_related`/indexes on log queries; letting audit/error persistence raise and break requests; forgetting to mark `_error_logged` causing duplicate ErrorLog rows; forgetting read-only/staff permissions on log API; relying only on DB retention without scheduling `rotate_logs`; writing file logs into read-only packaged app directory (use `DJANGO_LOG_DIR` writable app data dir).
- Security pitfalls: forgetting cache invalidation on block/unblock or bypassing `BlocklistMiddleware` for a new API path; blocking order (must be before JWT middleware); relying on IP-only blocking (shared NAT/loopback; OWASP warns IP blocking alone is bypassable); leaving management APIs accessible without the required Django permissions/model perms (use Django model permissions/factory groups instead of `IsAdminUser`); raising `AccessDeniedError` inside a transaction before persisting attempt/lock state; using raw remote IP without trusting only configured proxies (we use `REMOTE_ADDR`); no cleanup/expiry audit for blocklist entries (`AUTO_BLOCK_TTL_MINUTES` optional).
- Auth pitfalls: `BLACKLIST_AFTER_ROTATION` requires `rest_framework_simplejwt.token_blacklist` in `INSTALLED_APPS` + `migrate`; changing `SECRET_KEY` invalidates all tokens; no logout endpoint with stateless JWT; don't bypass OTP/device flow with a direct SimpleJWT TokenObtain endpoint; always require `X-Device-Id` on authenticated requests and refresh; never return/store raw OTP codes; use generic credential errors; don't raise/rollback inside `transaction.atomic` before persisting OTP attempt increments (raise after commit); refresh tokens must not be accepted as access tokens; soft-deleted user/device must be rejected.
- JWT pitfalls: never override DRF permission classes to `AllowAny` globally; login/OTP views are the only public auth endpoints.
- Response-envelope pitfalls: bare `Response(data)` bypasses the success envelope; ad-hoc error dicts bypass the global handler; keys are case-sensitive (`error`, `Message`, `data`); error `data` defaults to `[]`; `success_response` handles `None` data as `[]`.
- Permission pitfalls: don't repeat `permission_classes = [IsAuthenticated]` in every view (it's the global DRF default); set permissions explicitly only when access differs.
- App separation pitfalls: don't put token/login endpoints in `users` or user CRUD in `auth`; `apps.auth` AppConfig needs `label = "app_auth"` because `django.contrib.auth` already uses label `auth`.
- Versioning pitfalls: adding unversioned routes outside `/api/v1/`; breaking v1 in place instead of adding v2; mounting a v2 URLconf without adding `"v2"` to `ALLOWED_VERSIONS` (DRF returns 404); hardcoding `/api/...` paths in clients/frontend instead of `/api/v1/...`; custom `APIView` handlers missing `*args, **kwargs` (URLPathVersioning passes `version` kwarg → `TypeError`).
- Custom-user pitfalls: `AUTH_USER_MODEL` must be set before the first migration (swapping later requires a DB reset/migration); keep `UserManager.objects` filtered to alive users so soft-deleted users cannot log in or authenticate via JWT; never expose password/audit fields in serializers.
