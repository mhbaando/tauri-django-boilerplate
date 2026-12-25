# Agent Handbook — Django Backend

Stack-specific guidance for coding agents working on `backend/`. Repo-wide rules live in `AGENTS.md`; on-demand operational steps, code examples and the mandatory layer rules live in `.agents/skills/django-backend/`.

> **Status:** Django 5.2.20 + DRF + SimpleJWT project is scaffolded in `backend/` (`config/settings/{base,dev,prod}.py`, PostgreSQL via psycopg 3, Redis cache + Channels layer, `config/asgi.py` + `config/routing.py`, versioned API routing (`config/api/v1/urls.py`), uvicorn ASGI, `.env` loaded with python-dotenv, `common/` foundation). **Two apps are implemented:** `apps.auth` (JWT login/refresh/verify; app label `app_auth`) and `apps.users` (custom `users.User` inheriting `BaseModel` + user CRUD). Other apps follow the layer rules below.

## Role in the Boilerplate

Django is a **local REST API sidecar** owned by the Tauri host:

- Serves versioned JSON under `/api/v1/` (future `/api/v2/`) and WebSockets under `/ws/` via ASGI (uvicorn + Django Channels) on `127.0.0.1:<port>`.
- Splits responsibilities: `apps.auth` owns JWT endpoints only (`POST /api/v1/auth/token/` with email + password, `/api/v1/auth/token/refresh/`, `/api/v1/auth/token/verify/`); `apps.users` owns the custom user model (`users.User`, `AUTH_USER_MODEL="users.User"`, inherits `BaseModel`; email login; `phone` + `photo` fields) and user CRUD (`GET/POST /api/v1/users/`, `GET/PUT/PATCH/DELETE /api/v1/users/{id}/`). JWT is stateless: there is **no logout endpoint**. DRF defaults are `JWTAuthentication` + `IsAuthenticated` (set globally; don't repeat `permission_classes = [IsAuthenticated]` in views).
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
   `common/` never imports from `apps/`.
5. **All domain models inherit `common.models.BaseModel`** (do not redeclare `id`, timestamps, `deleted_at`, or audit FKs). Services set `created_by`/`updated_by`; delete via soft delete by default (`objects.delete()` hides rows; use `hard_delete()` only for explicit purge). Selectors should query `Model.objects` (alive-only); use `Model.all_objects` only for admin/audit/restore flows.
6. **Import direction:** `views → serializers/services/selectors`; `services → models/selectors/validators/common`;
   `selectors → models/filters`; `serializers → models/validators`; `models → common`. No reverse imports/cycles.
6. **Auth and users are separate apps:** `apps.auth` (AppConfig label `app_auth` to avoid clashing with `django.contrib.auth`) handles JWT login/refresh/verify only; `apps.users` handles user model + CRUD only. No logout endpoint (stateless JWT). `backend/apps/core/` (planned) holds health/shared API helpers.
7. **Permissions are global by default**: `REST_FRAMEWORK["DEFAULT_PERMISSION_CLASSES"] = ["rest_framework.permissions.IsAuthenticated"]`. Do not add `permission_classes = [IsAuthenticated]` to every view; only set `permission_classes`/`get_permissions` when a view/action genuinely differs (public endpoint, staff-only, etc.). SimpleJWT token views manage their own public access.
8. **API versioning is mandatory**: all routes live under `/api/v1/` via `config/api/v1/urls.py`; `config/urls.py` mounts `re_path(r"^api/(?P<version>v1)/", include("config.api.v1.urls"))`. DRF uses `URLPathVersioning` with `DEFAULT_VERSION="v1"`, `ALLOWED_VERSIONS=["v1"]`. To add v2: create `config/api/v2/urls.py`, mount `re_path(r"^api/(?P<version>v2)/", include("config.api.v2.urls"))`, add `"v2"` to `ALLOWED_VERSIONS`; keep v1 working. Health liveness probe stays unversioned at `/api/health/`.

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
│   └── filters.py, pagination.py, constants.py
└── apps/
    ├── auth/                   # implemented: JWT login/refresh/verify (label app_auth)
    ├── users/                  # implemented: users.User (BaseModel) + user CRUD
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
- `psycopg[binary]` (psycopg 3), `python-dotenv` (loads `backend/.env`), `django-cors-headers`, `django-filter`, `djangorestframework-simplejwt`, `pillow` (ImageField), `channels`, `channels-redis`, `uvicorn[standard]` (ASGI server for dev + frozen sidecar), `pytest-django`, `ruff`, `pyinstaller`.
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
- DRF defaults: SimpleJWT `JWTAuthentication` + `IsAuthenticated`; health explicitly `AllowAny` and no authentication.
- JWT: `SIMPLE_JWT` in `base.py` (access 15 min, refresh 7 days, `ROTATE_REFRESH_TOKENS=True`, `BLACKLIST_AFTER_ROTATION=True`, `AUTH_HEADER_TYPES=("Bearer",)`); endpoints in `apps/auth/urls.py` mounted at `/api/v1/auth/`; token blacklist app in `INSTALLED_APPS` and migrated. Clients send `Authorization: Bearer <access>`; refresh via `/api/v1/auth/token/refresh/`. JWT signing uses Django `SECRET_KEY` — rotating it invalidates all tokens. Custom claims require a `TokenObtainPairSerializer` subclass + view in `apps/auth/` (reuse `EmailTokenObtainPairSerializer` if possible).
- **Custom user**: `users.User` inherits `common.models.BaseModel` (UUID pk, timestamps, soft delete, audit FKs) + `AbstractBaseUser` + `PermissionsMixin`; `USERNAME_FIELD="email"`; fields include `email`, `first_name`, `last_name`, `phone` (`CharField(max_length=32, blank=True)`), `photo` (`ImageField(upload_to="users/photos/", blank=True, null=True)`), `is_active`, `is_staff`. `UserManager` overrides objects to exclude soft-deleted users (so delete/soft-delete prevents login and JWT auth). Token obtain/refresh use email + password. Photo uploads require Pillow, `MEDIA_ROOT`/`MEDIA_URL` (`backend/media/`, gitignored), and multipart parsing. User CRUD is implemented as `UserViewSet` (`GET/POST /api/v1/users/`, `GET/PUT/PATCH/DELETE /api/v1/users/{id}/`) calling `services/{create,update,delete}_user`; delete is soft delete; audit fields set from `request.user`; serializers never expose/accept audit fields.
- Prod renderer: JSON only; no admin/static dependency unless explicitly packaged.
- ASGI server is **uvicorn** (no daphne); dev runs `uv run uvicorn config.asgi:application --env-file .env --reload --host 127.0.0.1 --port 8000`. Plain `manage.py runserver` does not serve WebSockets in this setup.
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
4. **Auth change:** adjust `SIMPLE_JWT` / DRF defaults in `config/settings/base.py`, token routes/serializers/views in `apps/auth/`, and custom claims as needed; test obtain/verify/refresh/rotation/blacklist + 401/403 flows; keep `token_blacklist` migrations applied; do not add logout (stateless JWT); permissions default to `IsAuthenticated` globally — override only where genuinely different.
5. **API version change (v2):** add `config/api/v2/urls.py`, mount `re_path(r"^api/(?P<version>v2)/", include("config.api.v2.urls"))` in `config/urls.py`, add `"v2"` to `ALLOWED_VERSIONS`; keep v1 working; version only the serializers/views/contracts that changed.
6. **CORS/origin issue:** verify origin list against Tauri config/platform; check `CORS_ALLOWED_ORIGIN_REGEXES` for custom scheme; test with `Origin` header.
7. **WebSocket feature:** add a consumer in `apps/<domain>/consumers/<entity>.py` (thin, calls selectors/services), add routes in `apps/<domain>/routing.py`, include them in `config/routing.py`, test with `WebsocketCommunicator`; use `channel_layer.group_send` with namespaced group names.
8. **Packaging change:** update `entrypoint.py`/`backend.spec`, run `scripts/build-sidecar.sh`, smoke-test frozen binary per skill reference, then `bun tauri build`.

## Verification Checklist

- [ ] Domain app uses required layer folders and `__init__.py` re-exports; no mixed flat files.
- [ ] Views contain no ORM/business logic; services contain no DRF imports; selectors perform no writes.
- [ ] `uv run pytest` passes; selector/service/API behavior each tested in the matching test file.
- [ ] `uv run ruff check .` and `uv run ruff format --check .` pass.
- [ ] `uv run python manage.py makemigrations --check --dry-run` is clean.
- [ ] `apps/users/tests/` (selectors/services/CRUD API) and `apps/auth/tests/` (JWT obtain/verify/refresh/rotation/blacklist) pass.
- [ ] Unauthenticated access to user CRUD returns 401 from global default permission (no per-view `IsAuthenticated` declaration); `/api/health/` returns `{"status":"ok"}` without auth once `apps/core` exists.
- [ ] JWT flow verified: `/api/v1/auth/token/` issues access + refresh; verify works; refresh rotates and old refresh is rejected (blacklist); bad credentials return 401; protected endpoints reject missing/invalid tokens and accept valid Bearer tokens; no logout endpoint exists.
- [ ] User CRUD verified: authenticated create/list/retrieve/update/delete; delete soft-deletes (hidden from `objects`, present in `all_objects`); phone/photo update works (photo via multipart).
- [ ] All API responses use the envelope: success `{error: false, Message: "Success", data: ...}`; errors `{error: true, Message: ..., data: []}` (including 401/404/409/validation).
- [ ] URL versioning works: v1 routes resolve under `/api/v1/...` with `request.version == "v1"`; unversioned old routes return 404; `ALLOWED_VERSIONS` matches mounted versions.
- [ ] CORS success for packaged Tauri origins and dev origin.
- [ ] `uvicorn config.asgi:application` starts and serves HTTP; `/api/health/` works once implemented.
- [ ] Redis channel layer and cache round-trip via `REDIS_URL`; WebSocket tests pass.
- [ ] Frozen binary starts without source tree, serves health (HTTP + WS via uvicorn/Channels), migrates PostgreSQL.
- [ ] No DB, `.env`, secrets, `__pycache__`, or build artifacts staged.

## Detailed References

- Mandatory layout, layering contract, `common/` building blocks, settings/CORS/auth: `.agents/skills/django-backend/references/layout-and-settings.md`
- DRF layer rules & per-layer pytest: `.agents/skills/django-backend/references/drf-testing.md`
- PyInstaller entrypoint/spec/build/smoke test: `.agents/skills/django-backend/references/packaging-sidecar.md`
- Cross-stack contract: `AGENTS.md`
