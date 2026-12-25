# Django Layout, Layering, Shared Building Blocks & Settings

This is the mandatory layout contract for agents working on the Django backend. **Status:** Django 5.2.20 + DRF + SimpleJWT is scaffolded (`backend/config/`, `backend/common/`, `backend/apps/`) with PostgreSQL, Redis (cache + Channels layer), Django Channels + `config/asgi.py` + `config/routing.py`, versioned API routing (`config/api/v1/urls.py`), and uvicorn ASGI. **Common infrastructure** (base models, response envelope, centralized pagination, Redis response cache) + **five apps are implemented:** `apps.auth` (email/password + OTP login, trusted devices, device-bound JWT access/refresh, JWT middleware; AppConfig label `app_auth`), `apps.users` (custom `users.User` inheriting `BaseModel` with phone/photo fields + user CRUD only), `apps.security` (failed-attempt tracking, BlockEntry blocklist, blocklist middleware, blocklist API, realtime SecurityConsumer), `apps.audit` (AuditLog, ErrorLog, request audit middleware, 90-day retention/rotation, read-only log APIs), and `apps.permissions` (Django built-in group/permission management, factory groups, versioned permission cache, live WS updates). Follow this layout for every new app and use them as references.

## Top-Level Layout

```text
backend/
├── manage.py
├── entrypoint.py               # frozen sidecar entry: migrate + uvicorn ASGI
├── pyproject.toml
├── uv.lock
├── backend.spec
├── conftest.py                 # shared pytest fixtures
├── .env.example
├── config/                     # project configuration only
│   ├── __init__.py
│   ├── urls.py                 # admin + versioned API mounts (api/v1/, api/v2/, ...)
│   ├── api/
│   │   └── v1/urls.py          # /api/v1/ routes: SimpleJWT + app includes
│   ├── asgi.py                 # ProtocolTypeRouter: http + websocket
│   ├── routing.py              # root WebSocket URL patterns
│   ├── wsgi.py
│   └── settings/
│       ├── __init__.py
│       ├── base.py
│       ├── dev.py
│       └── prod.py
├── common/                     # shared infrastructure (installed app: AppConfig signals + mgmt commands; abstract models only)
│   ├── __init__.py
│   ├── models/
│   │   ├── __init__.py
│   │   ├── mixins.py           # UUIDMixin, TimestampMixin, AuditUserMixin, SoftDeleteMixin
│   │   ├── managers.py         # SoftDeleteQuerySet, SoftDeleteManager, AllObjectsManager
│   │   └── base.py             # BaseModel (combines all mixins)
│   ├── mixins/
│   │   ├── __init__.py
│   │   ├── models.py
│   │   ├── serializers.py
│   │   └── views.py
│   ├── utils/
│   │   ├── __init__.py
│   │   ├── dates.py
│   │   ├── strings.py
│   │   └── http.py
│   ├── responses.py            # success_response / error_response envelope helpers
│   ├── exceptions/
│   │   ├── __init__.py         # DomainError, NotFoundError, ConflictError, ValidationError
│   │   └── handlers.py         # DRF exception handler -> envelope
│   ├── permissions/
│   │   ├── __init__.py
│   │   └── base.py
│   ├── validators/
│   │   ├── __init__.py
│   │   └── common.py
│   ├── apps.py                 # CommonConfig: connects Redis cache invalidation signals
│   ├── pagination.py           # CustomPageNumberPagination + PaginatedListMixin
│   ├── cache/                  # services.py, middleware.py, signals.py (Redis-only response cache)
│   ├── management/commands/clear_api_cache.py
│   ├── filters.py
│   └── constants.py
└── apps/
    ├── __init__.py
    ├── auth/                   # implemented: OTP login, devices, device-bound JWT, middleware (label app_auth)
    ├── users/                  # implemented: custom User (BaseModel) + CRUD endpoints
    ├── security/               # implemented: attempts, blocklist, middleware, staff API, SecurityConsumer + routing + realtime
    ├── audit/                  # implemented: AuditLog, ErrorLog, RequestAuditMiddleware, retention, read-only log APIs
    ├── permissions/            # implemented: group/permission management, factory, versioned cache, live WS updates
    ├── core/                   # planned: health + app-level helpers
    └── <domain>/               # e.g. items/, orders/, customers/
```

## Domain App Layout (mandatory)

Every domain app splits concerns into folders. Create all core layer folders; add optional folders only when the app needs them.

```text
apps/<domain>/
├── __init__.py
├── apps.py                     # AppConfig; name = "apps.<domain>"
├── admin.py
├── urls.py                     # DefaultRouter / urlpatterns for this app
├── models/
│   ├── __init__.py             # re-exports all models (required for Django discovery)
│   └── <entity>.py
├── selectors/
│   ├── __init__.py
│   └── <entity>.py             # reads: list_<entity>s, get_<entity>
├── services/
│   ├── __init__.py
│   └── <entity>.py             # writes/use-cases: create/update/delete
├── serializers/
│   ├── __init__.py
│   └── <entity>.py
├── views/
│   ├── __init__.py
│   └── <entity>.py
├── consumers/                  # optional: WebSocket consumers
│   ├── __init__.py
│   └── <entity>.py
├── routing.py                  # optional: app WebSocket routes
├── permissions/                # optional
│   ├── __init__.py
│   └── <entity>.py
├── filters/                    # optional
│   ├── __init__.py
│   └── <entity>.py
├── validators/                 # optional
│   ├── __init__.py
│   └── <entity>.py
├── signals/                    # optional
│   ├── __init__.py
│   └── <entity>.py
├── tasks/                      # optional
│   ├── __init__.py
│   └── <entity>.py
├── migrations/
│   └── __init__.py
└── tests/
    ├── __init__.py
    ├── test_<entity>_selectors.py
    ├── test_<entity>_services.py
    ├── test_<entity>_api.py
    └── test_<entity>_consumers.py   # if consumers exist
```

### File & package naming rules

- **Singular entity file** inside each plural layer folder: `models/item.py`, `selectors/item.py`, `services/item.py`, `serializers/item.py`, `views/item.py`, `consumers/item.py`.
- **One file, one job**: one entity per model/selector/service/serializer/view file; split further into a package if a layer grows (e.g., `services/item/create.py`, `services/item/update.py`) rather than mixing concerns.
- **Layer `__init__.py` re-exports public symbols** so cross-app imports are stable:
  ```python
  # apps/items/services/__init__.py
  from .item import create_item, delete_item, update_item
  __all__ = ["create_item", "delete_item", "update_item"]
  ```
  Import from the package (`from apps.items.services import create_item`), not deep modules, in views/other layers.
- **`models/__init__.py` must import every model class** — Django only discovers models via `app.models` (the package `__init__`). Forgetting this breaks migrations and admin.
- **Tests mirror layers**: `test_<entity>_selectors.py`, `test_<entity>_services.py`, `test_<entity>_api.py`, `test_<entity>_consumers.py` (when consumers exist). Shared fixtures in `backend/conftest.py`.
- **Absolute imports** (`from apps.items.models import Item`, `from common.models import BaseModel`); relative imports only inside a package re-export.

## Layering Contract

| Folder | Only job | Allowed imports | Forbidden |
| --- | --- | --- | --- |
| `models/` | Fields, relations, DB constraints/indexes, simple computed properties, `__str__` | `django.db.models`, `common.models`, `common.utils` | DRF, views, serializers, services, `request`, network/IO, orchestration |
| `selectors/` | Read-only queries and filtering (`list_items`, `get_item`); `select_related`/`prefetch_related` | `models`, `filters`, `common.querysets` | Writes/saves, DRF request/response |
| `services/` | Write use-cases (`create_item`, `update_item`, `delete_item`), business rules, `transaction.atomic`, domain errors | `models`, `selectors`, `validators`, `common.exceptions`, `common.utils` | DRF, `request`, `Response`, HTTP status codes |
| `serializers/` | Input validation/shape, output representation | DRF, `models`, `validators` | Business logic, multi-step writes, ORM writes in `create`/`update` |
| `views/` | HTTP boundary: permissions, serializer validation, call selector/service, return `Response` | `serializers`, `selectors`, `services`, `permissions`, `filters` | Direct ORM (`Model.objects...`), business rules, `.save()`/`.delete()` |
| `consumers/` | WebSocket boundary: auth/accept, manage channel groups, call selector/service, send events | `selectors`, `services`, `serializers` (optional), Channels | Direct ORM writes, business rules, HTTP views, blocking/long work |
| `permissions/` | DRF permission classes | DRF, `models` | Side effects, DB writes |
| `filters/` | `django-filter` FilterSets mapping query params to querysets | `models`, DRF filters | Mutations |
| `validators/` | Pure validation helpers | `common.validators`, stdlib | DB writes, DRF views |
| `signals/` | Thin receivers; register in `apps.py.ready()` | `tasks`, `services` | Core business logic |
| `tasks/` | Background job entrypoints calling services/selectors | `services`, `selectors` | Duplicated business logic |
| `common/` | Reusable framework pieces: abstract models, mixins, pure utils, exceptions, response envelope, centralized pagination, Redis response cache | Django/stdlib | Domain models; core common utilities must not import `apps/` (exception: `common/cache` cache-key/invalidation wiring) |

**Dependency direction (no cycles):**

```text
views / consumers ──► serializers
  │                       │
  ├──► services ──► models
  │       │  └──► selectors ──► models
  │       └──► validators / common.exceptions / common.utils
  └──► selectors
models ──► common.models / common.utils
```

If two apps need the same helper: pure helper → `common/utils/`; shared abstract model/mixin → `common/`; shared domain logic → new `core`/shared service, never import `apps.a` from `apps.b` internals (use its `services`/`selectors` public API if cross-domain coordination is required).

## Layer Examples

### `models/item.py`

```python
from django.db import models

from common.models import BaseModel


class Item(BaseModel):
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["name"])]

    def __str__(self) -> str:
        return self.name
```

```python
# models/__init__.py
from .item import Item

__all__ = ["Item"]
```

### `selectors/item.py`

```python
from django.db.models import QuerySet
from django.shortcuts import get_object_or_404

from apps.items.models import Item


def list_items(*, filters: dict | None = None) -> QuerySet[Item]:
    queryset = Item.objects.all()
    if name := (filters or {}).get("name"):
        queryset = queryset.filter(name__icontains=name)
    return queryset.order_by("-created_at")


def get_item(*, pk) -> Item:
    return get_object_or_404(Item, pk=pk)
```

### `services/item.py`

```python
from django.db import transaction

from apps.items.models import Item
from apps.items.validators.item import validate_item_name


@transaction.atomic
def create_item(*, name: str, description: str = "") -> Item:
    validate_item_name(name)
    return Item.objects.create(name=name.strip(), description=description)


@transaction.atomic
def update_item(*, item: Item, **data) -> Item:
    if "name" in data:
        validate_item_name(data["name"])
        item.name = data["name"].strip()
    if "description" in data:
        item.description = data["description"]
    item.full_clean()
    item.save()
    return item


@transaction.atomic
def delete_item(*, item: Item) -> None:
    item.delete()
```

### `validators/item.py`

```python
from common.exceptions import ValidationError


def validate_item_name(name: str) -> None:
    if not name or not name.strip():
        raise ValidationError("Item name cannot be blank.")
    if len(name) > 255:
        raise ValidationError("Item name must be at most 255 characters.")
```

(Use one exception convention consistently: raise `common.exceptions.ValidationError` in services/validators; never import DRF exceptions in services.)

### `serializers/item.py`

```python
from rest_framework import serializers

from apps.items.models import Item


class ItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = Item
        fields = ["id", "name", "description", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Name cannot be blank.")
        return value
```

### `views/item.py`

```python
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.items.filters.item import ItemFilter
from apps.items.serializers.item import ItemSerializer
from apps.items.selectors.item import list_items
from apps.items.services.item import create_item, delete_item, update_item


class ItemViewSet(viewsets.ModelViewSet):
    serializer_class = ItemSerializer
    permission_classes = [IsAuthenticated]
    filterset_class = ItemFilter

    def get_queryset(self):
        return list_items(filters=self.request.query_params)

    def perform_create(self, serializer):
        serializer.instance = create_item(**serializer.validated_data)

    def perform_update(self, serializer):
        serializer.instance = update_item(
            item=serializer.instance,
            **serializer.validated_data,
        )

    def perform_destroy(self, instance):
        delete_item(item=instance)
```

### `filters/item.py` (optional)

```python
import django_filters

from apps.items.models import Item


class ItemFilter(django_filters.FilterSet):
    name = django_filters.CharFilter(field_name="name", lookup_expr="icontains")

    class Meta:
        model = Item
        fields = ["name"]
```

### `urls.py`

```python
from rest_framework.routers import DefaultRouter

from apps.items.views import ItemViewSet

router = DefaultRouter()
router.register("items", ItemViewSet, basename="item")
urlpatterns = router.urls
```

### `config/urls.py` and `config/api/v1/urls.py`

```python
# config/urls.py
from django.contrib import admin
from django.urls import include, path, re_path

urlpatterns = [
    path("admin/", admin.site.urls),
    re_path(r"^api/(?P<version>v1)/", include("config.api.v1.urls")),
]
```

```python
# config/api/v1/urls.py
from django.urls import include, path

urlpatterns = [
    path("auth/", include("apps.auth.urls")),
    path("users/", include("apps.users.urls")),
    # path("", include("apps.items.urls")),
]
```

### API Versioning (mandatory)

- All domain/auth routes live under `/api/v1/` (future `/api/v2/`, `/api/v3/`, …); never expose new domain endpoints unversioned.
- `config/urls.py` mounts each API version with `re_path(r"^api/(?P<version>vN)/", include("config.api.vN.urls"))`; the named `version` param drives DRF `URLPathVersioning` (`request.version`) and `ALLOWED_VERSIONS` validation.
- DRF settings in `base.py`: `DEFAULT_VERSIONING_CLASS="rest_framework.versioning.URLPathVersioning"`, `DEFAULT_VERSION="v1"`, `ALLOWED_VERSIONS=["v1"]`, `VERSION_PARAM="version"`.
- **Adding v2**: create `config/api/v2/urls.py` (copy/adapt v1 routes), add `re_path(r"^api/(?P<version>v2)/", include("config.api.v2.urls"))` to `config/urls.py`, append `"v2"` to `ALLOWED_VERSIONS`. Keep v1 routes working; deprecate explicitly later.
- **What changes per version**: URL wiring and, only when the contract breaks, version-specific serializers/views (e.g., subclass a v1 viewset with a v2 serializer). Keep `models`, `selectors`, `services` version-agnostic — business logic does not branch on API version.
- Clients use `http://127.0.0.1:<port>/api/v1/...`; health liveness probe stays unversioned at `/api/health/`.

### WebSocket consumer & routing (when the app exposes WebSockets)

```python
# apps/items/consumers/item.py
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from apps.items.serializers.item import ItemSerializer
from apps.items.selectors.item import list_items


class ItemConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        await self.channel_layer.group_add("items:updates", self.channel_name)
        await self.accept()
        items = [ItemSerializer(item).data async for item in list_items().aiterator()]
        await self.send_json({"type": "items.snapshot", "items": items})

    async def disconnect(self, code):
        await self.channel_layer.group_discard("items:updates", self.channel_name)

    async def item_created(self, event):
        await self.send_json({"type": "item.created", "item": event["item"]})
```

```python
# apps/items/routing.py
from django.urls import path

from apps.items.consumers.item import ItemConsumer

websocket_urlpatterns = [
    path("ws/items/", ItemConsumer.as_asgi()),
]
```

```python
# config/routing.py
from apps.items.routing import websocket_urlpatterns as items_ws

websocket_urlpatterns = [*items_ws]
```

Keep consumers thin: auth/authorize, group membership, call `selectors`/`services`, send/receive JSON. Outbound group events are sent from services/views with `async_to_sync(channel_layer.group_send)("items:updates", {"type": "item.created", "item": data})`; name groups with an app prefix.

### `apps/<domain>/apps.py` (signals hook)

```python
from django.apps import AppConfig


class ItemsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.items"

    def ready(self) -> None:
        from apps.items import signals  # noqa: F401  (only if signals exist)
```

## Shared Building Blocks (`backend/common/`)

### `common/models/` (implemented)

Every concrete domain model inherits `BaseModel` from `common.models`; never redeclare these fields in app models.

| File | Contents |
| --- | --- |
| `mixins.py` | `UUIDMixin` (UUID pk `id`), `TimestampMixin` (`created_at`, `updated_at`), `AuditUserMixin` (`created_by`, `updated_by` nullable FKs), `SoftDeleteMixin` (`deleted_at`, managers, `is_deleted`, soft `delete()`, `restore()`, `hard_delete()`) |
| `managers.py` | `SoftDeleteQuerySet` (`alive()`, `deleted()`, soft `delete()`, `restore()`, `hard_delete()`), `SoftDeleteManager` (default; excludes soft-deleted, plus `with_deleted()`, `only_deleted()`), `AllObjectsManager` (unfiltered) |
| `base.py` | `BaseModel(UUIDMixin, TimestampMixin, AuditUserMixin, SoftDeleteMixin)`; `Meta.abstract=True`, `default_manager_name="objects"`, `base_manager_name="all_objects"` |

Usage rules:

- `Model.objects` → alive rows only (soft-deleted hidden). Default for selectors/views/API.
- `Model.all_objects` → all rows (admin, audit, restore, FK integrity).
- Soft delete: `instance.delete()` sets `deleted_at` and returns `(1, {label: 1})`; `instance.restore()` clears it; `instance.hard_delete()` permanently removes.
- Bulk: `Model.objects.filter(...).delete()` soft-deletes; `.hard_delete()` permanently deletes; `.restore()` restores; `Model.all_objects.deleted()` lists deleted rows.
- Audit fields: `created_by` / `updated_by` are nullable FKs to `AUTH_USER_MODEL` (`SET_NULL`), `editable=False`; services set them explicitly (`created_by=user`, `updated_by=user`). Serializers must not accept them from clients.
- `created_at`/`updated_at` are `editable=False`; `updated_at` refreshes on soft delete/restore.

### `common/mixins/`

- `views.py`: e.g., `ActionSerializerMixin` (pick serializer class by `self.action`).
- `serializers.py`: reusable validation/representation mixins.
- `models.py`: reusable model behavior that doesn't need fields.
- Only move a mixin here once it is used (or clearly will be used) by ≥2 apps. Don't build an abstraction bazaar.

### `common/utils/`

- Pure functions grouped by topic (`dates.py`, `strings.py`, `http.py`).
- No Django model imports, no DB access, no DRF imports, no business rules.
- If a helper is used by one app only, keep it in that app (`validators/` or the service module).

### `common/exceptions/`

```python
# common/exceptions/__init__.py
class DomainError(Exception):
    """Base for business-rule violations."""


class NotFoundError(DomainError):
    pass


class ConflictError(DomainError):
    pass


class ValidationError(DomainError):
    pass
```

`common/exceptions/handlers.py` wraps every API error into the project error envelope:

- `NotFoundError → 404`, `ValidationError → 400`, `ConflictError → 409`, unknown `DomainError → 400` — `Message` is the exception text, `data=[]`.
- DRF exceptions (validation/auth/permission/404/405/...) keep their status code and get a flattened human-readable `Message`; `data=[]`.
- Unhandled exceptions return `500 {"error": true, "Message": "Internal server error.", "data": []}` and are logged.

Register:

```python
REST_FRAMEWORK = {
    "EXCEPTION_HANDLER": "common.exceptions.handlers.api_exception_handler",
    ...
}
```

### Response envelope (`common/responses.py`)

Every JSON API response (success and error) must use this exact shape:

```json
// success
{"error": false, "Message": "Success", "data": ...}

// error
{"error": true, "Message": "Error Message", "data": []}
```

```python
# common/responses.py
success_response(data=None, *, message="Success", status=200, headers=None)
error_response(message="Error", *, data=None, status=400, headers=None)
```

- Views call `success_response(data)` for success (never a bare `Response(data)`); `data` may be an object, list, or paginated payload. Default `Message` is `"Success"`; `None` data becomes `[]`.
- Views raise domain/DRF exceptions for error paths; the global handler converts them to the error envelope. Don't hand-build error dicts.
- Keys are exact: lowercase `error`, capital `Message`, lowercase `data`.
- Delete actions return `200` with `{"error": false, "Message": "Success", "data": []}` so clients always receive JSON.

`common/pagination.py`: `CustomPageNumberPagination` (`page_size=10`, `max_page_size=100`, invalid/out-of-range page → page 1) + `PaginatedListMixin` (`{count, results}` envelope). `common/permissions/base.py`: shared permissions (e.g., `IsAppAuthenticated`, `IsOwner`, `ReadOnly`). `common/constants.py`: project-wide constants/choices only.

### Implemented reference apps

**`apps/auth/`** (authentication only; AppConfig `label = "app_auth"` to avoid clash with `django.contrib.auth`):

```text
apps/auth/
├── apps.py                     # name="apps.auth", label="app_auth"
├── authentication.py           # DeviceBoundJWTAuthentication (DRF JWT auth + device binding)
├── middleware.py               # JWTAuthenticationMiddleware (403 envelope for invalid/expired token)
├── urls.py                     # login/, otp/verify/, token/refresh/ (mounted at /api/v1/auth/)
├── models/{device,otp}.py      # Device(user, device_id, device_name, platform, last_used_at, last_ip); OTPChallenge(...)
├── selectors/{device,otp}.py   # device lookups (alive/all_objects); OTP lookup for update / pending OTP
├── services/
│   ├── auth.py                 # login_with_password, verify_otp_and_issue_tokens, LoginResult
│   ├── otp.py                  # generate/hash OTP, send via provider, create/verify challenge, Device trust
│   └── tokens.py               # issue_tokens_for_device, authenticate_access_token, validate_refresh_token_device
├── serializers/auth.py         # LoginSerializer, VerifyOTPSerializer, DeviceSerializer, DeviceBoundRefreshSerializer
├── views/auth.py               # LoginView, VerifyOTPView, RefreshTokenView
├── migrations/                 # Device + OTPChallenge
└── tests/{test_auth_flow,test_auth_middleware}.py
```

**`apps/users/`** (users only — model + CRUD):

```text
apps/users/
├── apps.py, admin.py, urls.py  # DefaultRouter: users -> UserViewSet
├── models/{managers,user}.py   # UserManager; User(BaseModel, AbstractBaseUser, PermissionsMixin)
├── validators/user.py
├── selectors/user.py           # get_user_by_email, get_user_by_id, user_exists_by_email, list_users
├── services/user.py            # create_user, update_user, delete_user (soft delete)
├── serializers/user.py         # UserSerializer, UserCreateSerializer, UserUpdateSerializer
├── views/user.py               # UserViewSet (CRUD; no explicit permission_classes)
├── migrations/
└── tests/{test_user_selectors,test_user_services,test_user_api}.py
```

- `User` inherits `common.models.BaseModel` + `AbstractBaseUser` + `PermissionsMixin`; fields: `email` (unique, `USERNAME_FIELD`, normalized lowercase), `first_name`, `last_name`, `phone` (`CharField(max_length=32, blank=True)`), `photo` (`ImageField(upload_to="users/photos/", blank=True, null=True)`), `is_active`, `is_staff`.
- `Device` and `OTPChallenge` inherit `BaseModel` (UUID pk, timestamps, audit FKs, soft delete); `Device` unique per `(user, device_id)`, trust is only created/updated after OTP verification; `OTPChallenge` stores `code_hash` only (never raw code), `expires_at`, `attempts`/`max_attempts`, `consumed_at`, device details and IP.
- `UserManager` filters soft-deleted users out of default `objects` (they cannot log in/authenticate); `all_objects` includes them. `Device.objects` similarly excludes soft-deleted devices (revoked trust).
- `photo` requires Pillow + `MEDIA_ROOT`/`MEDIA_URL` (`backend/media/`, gitignored); global DRF parsers include JSON + multipart + form for multipart uploads.
- User CRUD uses DRF's global default permission (`IsAuthenticated`); do not add `permission_classes = [IsAuthenticated]` to views. Only `LoginView`/`VerifyOTPView` are genuinely public (`AllowAny` + no authentication); `RefreshTokenView` requires device header and validates refresh binding.
- Auth views/flow return `success_response` envelopes; errors flow through the global exception handler (generic credentials error for wrong password and unknown/deleted/inactive email).

**`apps/security/`** (blocking + attempt tracking only):

```text
apps/security/
├── apps.py, urls.py            # DefaultRouter: blocklist -> BlocklistViewSet (Django model permissions)
├── middleware.py               # BlocklistMiddleware: blocked IP/device -> 403 envelope before views
├── models/{block_entry,login_attempt}.py  # BlockEntry(user/device/ip); LoginAttempt(unknown_user/wrong_password)
├── selectors/{blocklist,attempts}.py      # active blocks/lookup/batch; windowed attempt counts
├── services/
│   ├── blocklist.py            # is_blocked/is_ip/device/user_blocked (cached), block_device, block_machine,
│   │                           # block_user_account (batch+deactivate), block_entity, unblock_entry (cascade for user)
│   └── attempts.py             # record/clear unknown-user & wrong-password attempts
├── serializers/blocklist.py    # BlockEntrySerializer, BlockEntryCreateSerializer
├── views/blocklist.py          # BlocklistViewSet (List/Create/Destroy; default Django model permissions)
├── consumers/security.py       # SecurityConsumer: first-message auth, groups, ping/pong, block push + close 4003
├── routing.py                  # ws/security/ route (included by config/routing.py)
├── migrations/
└── tests/{test_blocking_flow,test_blocklist_api,test_security_ws}.py
```

- `BlockEntry` types: `user` (value = user UUID), `device` (value = client `device_id`), `ip` (normalized via `ipaddress`). Fields: `value`, optional `user` FK, `reason`, `batch_id` (groups auto-block entries), `is_active`, optional `expires_at`, `metadata`; inherits `BaseModel` (UUID pk/timestamps/audit/soft delete).
- `LoginAttempt` records `UNKNOWN_USER` and `WRONG_PASSWORD` failures (`email`, `ip_address`, `device_id`, optional `user`); counting uses `LOGIN_FAILURE_WINDOW_MINUTES`; successful password login soft-deletes attempts to reset counters. Auto-block failures persist their threshold attempts before raising (service raises after recording/blocking).
- Automatic rules: 3 unknown-email failures per IP+device within window → block IP + device (`batch_id`); 5 wrong-password failures per existing user within window → deactivate user (`is_active=False`) + block user + all known `Device.device_id`s + current device + current IP in one batch (`reason="wrong_password"`). Below thresholds both wrong password and unknown/deleted/inactive email return generic 401 `"Invalid email or password."`; threshold response is 403 `{"error": true, "Message": "Access denied.", "data": []}`.
- Blocklist lookup: cache (`BLOCKLIST_CACHE_TTL_SECONDS`, Redis) with DB fallback on miss/error; every block/unblock invalidates the affected cache keys. `BlocklistMiddleware` (before JWT middleware) checks `/api/` except `/api/health/` for blocked `REMOTE_ADDR` IP or blocked `X-Device-Id` header and returns 403 envelope before views (login/OTP included). Blocked users/devices are also rejected in JWT auth, refresh, login, and OTP verification.
- Realtime WebSocket (`/ws/security/`): `SecurityConsumer`; connect → first message `{"type":"authenticate","token","device_id"}` (10s timeout, no token in URL/query); validates device-bound JWT + IP block; success `security.authenticated` + join groups `security.user.<uuid>`, `security.device.<uuid>`, `security.ip.<sha256(ip)[:32]>`; auth failure `security.error` + close 4401; ping/pong; disconnect discards groups. Any block creation schedules `realtime.schedule_block_notification` via `transaction.on_commit` → `group_send` `security.blocked` to matching groups; consumer forwards `{type:"security.blocked",scope:"user|device|ip",message:"Access denied."}` and closes **4003** immediately — all live user/device/IP sessions disconnect at block commit. Broadcasts only after commit; broadcast failures are logged and never break block creation. Tests use `channels.testing.WebsocketCommunicator` (dev-only `daphne` dependency), an allowed `Origin` header (`http://localhost`), and `@pytest.mark.django_db(transaction=True)` for commit-callback broadcasts.
- Blocklist API (gated by Django model perms `security.view/add/delete_blockentry`): `GET /api/v1/security/blocklist/` (active entries, optional `?block_type=&value=`), `POST /api/v1/security/blocklist/` `{block_type, value, reason?, expires_at?}` → 201, `DELETE /api/v1/security/blocklist/{id}/` → 200 `data: []` (unblock; unblocking a user entry also deactivates its `batch_id` entries and reactivates the user). Blocklist settings: `UNKNOWN_USER_MAX_ATTEMPTS=3`, `WRONG_PASSWORD_MAX_ATTEMPTS=5`, `LOGIN_FAILURE_WINDOW_MINUTES=15`, `AUTO_BLOCK_TTL_MINUTES=0` (0=permanent), `BLOCKLIST_CACHE_TTL_SECONDS=30`.

**`apps/audit/`** (audit + error logging only):

```text
apps/audit/
├── apps.py, urls.py            # DefaultRouter: logs/errors -> read-only staff viewsets
├── context.py                  # contextvars RequestContext (request_id/method/path/ip/device/user)
├── middleware.py               # RequestAuditMiddleware: X-Request-ID, AuditLog http.request, ErrorLog fallback
├── handlers.py                 # api_exception_handler wrapper: envelope + ErrorLog for every API exception
├── models/{audit_log,error_log}.py  # AuditLog, ErrorLog (inherit BaseModel; append-only)
├── selectors/audit.py          # log list filters
├── serializers/audit.py        # read-only AuditLogSerializer / ErrorLogSerializer
├── views/audit.py              # AuditLogViewSet / ErrorLogViewSet (ReadOnlyModelViewSet, audit.view_* perms)
├── services/
│   ├── audit.py                # record_audit, sanitize_data, single_line; sensitive-key recursive redaction
│   └── errors.py               # record_error_log, record_error_from_exception, error-type/severity mapping
├── management/commands/rotate_logs.py  # prune DB logs older than LOG_RETENTION_DAYS in batches
├── migrations/
└── tests/{test_audit_logging,test_audit_api,test_log_retention}.py
```

- `AuditLog`: `action`, `outcome` (success/failure/denied), `actor` + `actor_email`, `target_type`/`target_id`, `method`, `path`, `status_code`, `duration_ms`, `ip_address`, `device_id`, `request_id`, `message`, `changes` (before/after JSON), `metadata`, `created_at`; indexes on action/actor/status + created_at.
- `ErrorLog`: `severity`, `error_type` (validation/auth/permission/not_found/rate_limit/domain/client/http/server/unhandled), `exception_class`, `message`, `status_code`, `method`, `path`, `actor` + `actor_email`, `ip_address`, `device_id`, `request_id`, `traceback`, `metadata`, `created_at`; indexes on error_type/status + created_at.
- `RequestAuditMiddleware` (after `AuthenticationMiddleware`, before `BlocklistMiddleware`) logs every request except excluded prefixes (`/api/health/`, `/static/`, `/media/`, `/favicon.ico`) as `AuditLog(action="http.request")` with `X-Request-ID` response header, duration, sanitized query; logs HTTP >=400 responses not already logged as ErrorLog; logs unhandled exceptions (`unhandled_exception`, traceback) and re-raises. `DeviceBoundJWTAuthentication` updates request context with authenticated user/device.
- `apps.audit.handlers.api_exception_handler` is wired as DRF `EXCEPTION_HANDLER`: delegates to `common.exceptions.handlers` for the envelope, then creates one `ErrorLog` per exception with request context, actor, status, message, exception class, traceback, sanitized metadata; marks underlying request `_error_logged` to avoid duplicates. Tolerant: logging failures never break requests.
- Explicit audit events via `apps.audit.services.audit.record_audit()`: `user.created/updated/deleted` (before/after snapshots, no passwords), `auth.login.success/otp_challenge/failed/denied`, `auth.otp.verified`, `security.block/unblock/user_deactivated/user_reactivated`. Sensitive keys (`password`, `token`, `secret`, `otp`, `authorization`, `code`, `access`, `refresh`, `key`) are recursively replaced with `"***"`; message single-lined (log injection hygiene). Never log request bodies/secrets.
- **Retention/rotation (90 days)**: DB logs pruned by `python manage.py rotate_logs [--retention-days N] [--batch-size N] [--dry-run]` (hard-delete old `AuditLog`/`ErrorLog` in batches; `LOG_RETENTION_DAYS=90`); schedule daily. File logging (`LOGGING`) uses `TimedRotatingFileHandler` at midnight UTC with `backupCount=LOG_RETENTION_DAYS` to `LOG_DIR` (`DJANGO_LOG_DIR`, default `backend/logs`, packaged sidecar must pass writable app-data dir). `DJANGO_LOG_LEVEL` default `INFO`.
- **Read-only log APIs** (gated by Django model perms `audit.view_auditlog`/`audit.view_errorlog`; `ReadOnlyModelViewSet`, only GET): `GET /api/v1/audit/logs/` (+ `/{id}/`) and `GET /api/v1/audit/errors/` (+ `/{id}/`), filters (`action`, `outcome`, `actor_email`, `path`, `method`, `status_code`, `request_id`, `target_type`, `target_id`; errors: `error_type`, `severity`, same rest) and centralized pagination (`page`/`page_size`). POST/PATCH/DELETE → 405 envelope.
- Research basis: OWASP Logging Cheat Sheet (who/what/when/where, actor/device/IP, action/target/outcome/status, backend/API event capture, avoid sensitive data, retention/disposal, log-injection prevention); django-auditlog pattern (actor + JSON changes + correlation/request IDs); Django logging rotation.

**`apps/permissions/`** (permission management over Django built-in auth models; no own models/migrations):

```text
apps/permissions/
├── apps.py, urls.py            # DefaultRouter: groups, catalog; me/
├── factory.py                  # FACTORY_GROUPS presets + sync_factory_permissions()
├── permissions.py              # DjangoModelPermissionsWithView, HasDjangoPermission
├── signals.py                  # m2m_changed/post_save/post_delete bump permission version
├── selectors/groups.py         # list_groups (annotated user_count/prefetch perms), list_permissions
├── services/
│   ├── cache.py                # versioned cache: get_permission_version, bump_permission_version,
│   │                           # get_effective_permissions, has_perm, has_any_perm; clears Django _perm_cache
│   ├── groups.py               # create/update/delete group, set_group_permissions, add/remove user
│   │                           # (atomic + bump version + audit + notify perms changed)
│   └── realtime.py             # permissions_group(user_id), notify_permissions_changed(user_ids)
├── serializers/groups.py       # GroupSerializer, PermissionSerializer, GroupPermissionsUpdateSerializer, GroupUserSerializer
├── views/groups.py             # MePermissionsView, PermissionViewSet, GroupViewSet (+ permissions/users actions)
├── management/commands/sync_permissions.py
└── tests/{test_permissions_cache,test_permissions_api,test_factory_permissions,test_permissions_ws}.py
```

- Built-in perms enforced per view: users CRUD `users.{view,add,change,delete}_user`; blocklist `security.{view,add,delete}_blockentry`; logs `audit.view_auditlog`/`audit.view_errorlog`; permission catalog `auth.view_permission`; groups `auth.{view,add,change,delete}_group`; custom group actions require `auth.change_group` via `HasDjangoPermission`; `me/` requires `IsAuthenticated`.
- Cache/versioning: `PERMISSION_VERSION_KEY="permissions:version"`; per-user cache key `permissions:user:{user_id}:v{version}` TTL `PERMISSION_CACHE_TTL_SECONDS=300`; DB fallback; clear Django `_perm_cache`/`_user_perm_cache`/`_group_perm_cache` before recompute; signals bump version on direct m2m/group changes.
- Live WS: permission changes broadcast `permissions.updated` to `permissions.user.<uuid>` after commit; `SecurityConsumer` joins that group and forwards event; client fetches `GET /api/v1/permissions/me/` for snapshot.
- Factory groups: `User Manager`, `Security Manager`, `Auditor`, `Permission Manager`; `uv run python manage.py sync_permissions` (idempotent, reports missing). Audit actions `permission.group_created/updated/deleted/group_permissions_updated/group_user_added/group_user_removed/factory_synced`.

### `apps/core/` (planned)

Installed app for app-level shared functionality:
- `views/health.py` — public `GET /api/health/` → `{"status": "ok"}` (`@api_view`, `authentication_classes([])`, `permission_classes([AllowAny])` — the explicit `AllowAny` is justified because it differs from the global default).
- Custom JWT serializers/views belong in `apps/auth/`; health/shared API helpers belong here.

## Settings Split (scaffolded)

`config/settings/` is a package: `base.py` holds shared settings; `dev.py` and `prod.py` override per environment. `manage.py` defaults to `config.settings.dev`; `wsgi.py`/`asgi.py` default to `config.settings.prod`. Environment variables are loaded from `backend/.env` by `python-dotenv` in `base.py` (`load_dotenv(BASE_DIR / ".env")`).

### Environment variables (`.env`, gitignored; see `.env.example`)

| Variable | Purpose | Dev value |
| --- | --- | --- |
| `DJANGO_SETTINGS_MODULE` | Settings module | `config.settings.dev` |
| `DJANGO_SECRET_KEY` | Django secret key (quote values containing `#` or `$`) | generated random value |
| `DJANGO_DEBUG` | Debug flag | `True` |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated allowed hosts | `127.0.0.1,localhost` |
| `DJANGO_CORS_ALLOWED_ORIGINS` | Comma-separated frontend origins | `http://localhost:1420,http://127.0.0.1:1420` |
| `POSTGRES_DB` | PostgreSQL database name | `tauri_django_boilerplate` |
| `POSTGRES_USER` | PostgreSQL user | `postgres` |
| `POSTGRES_PASSWORD` | PostgreSQL password | local secret (never commit `.env`) |
| `POSTGRES_HOST` | PostgreSQL host | `127.0.0.1` |
| `POSTGRES_PORT` | PostgreSQL port | `5432` |
| `REDIS_URL` | Redis URL (Django cache + Channels channel layer) | `redis://127.0.0.1:6379/0` |

`.env.example` contains placeholders only; `.env` is gitignored.

### `config/settings/base.py` (actual scaffold)

```python
import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent  # backend/
load_dotenv(BASE_DIR / ".env")

LOG_DIR = Path(os.environ.get("DJANGO_LOG_DIR", str(BASE_DIR / "logs")))
LOG_DIR.mkdir(parents=True, exist_ok=True)
LOG_RETENTION_DAYS = int(os.environ.get("LOG_RETENTION_DAYS", "90"))
PERMISSION_CACHE_TTL_SECONDS = int(os.environ.get("PERMISSION_CACHE_TTL_SECONDS", "300"))
API_RESPONSE_CACHE_TTL_SECONDS = int(os.environ.get("API_RESPONSE_CACHE_TTL_SECONDS", "60"))
API_RESPONSE_CACHE_ENABLED = os.environ.get("API_RESPONSE_CACHE_ENABLED", "true").lower() in {"1", "true", "yes", "on"}


def env_bool(name: str, default: bool = False) -> bool:
    return os.environ.get(name, str(default)).lower() in {"1", "true", "yes", "on"}


def env_list(name: str) -> list[str]:
    return [item.strip() for item in os.environ.get(name, "").split(",") if item.strip()]


SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "unsafe-dev-only-key")
DEBUG = env_bool("DJANGO_DEBUG", False)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS") or ["127.0.0.1", "localhost"]

AUTH_USER_MODEL = "users.User"

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "apps.users",
    "apps.auth",
    "apps.security",
    "apps.audit",
    "apps.permissions",
    "common",
    "channels",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "django_filters",
    # Add other domain apps here.
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.audit.middleware.RequestAuditMiddleware",
    "apps.security.middleware.BlocklistMiddleware",
    "apps.auth.middleware.JWTAuthenticationMiddleware",
    "common.cache.middleware.ResponseCacheMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("POSTGRES_DB", "tauri_django_boilerplate"),
        "USER": os.environ.get("POSTGRES_USER", "postgres"),
        "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
        "HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        "PORT": os.environ.get("POSTGRES_PORT", "5432"),
        "CONN_MAX_AGE": 60,
    }
}

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "apps.auth.authentication.DeviceBoundJWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "apps.permissions.permissions.DjangoModelPermissionsWithView",
    ],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
        "rest_framework.parsers.FormParser",
    ],
    "EXCEPTION_HANDLER": "apps.audit.handlers.api_exception_handler",
    "DEFAULT_PAGINATION_CLASS": "common.pagination.CustomPageNumberPagination",
    "DEFAULT_VERSIONING_CLASS": "rest_framework.versioning.URLPathVersioning",
    "DEFAULT_VERSION": "v1",
    "ALLOWED_VERSIONS": ["v1"],
    "VERSION_PARAM": "version",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "ALGORITHM": "HS256",
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
    "AUTH_TOKEN_CLASSES": ("rest_framework_simplejwt.tokens.AccessToken",),
}

CORS_ALLOWED_ORIGINS = env_list("DJANGO_CORS_ALLOWED_ORIGINS")
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS
CORS_ALLOW_CREDENTIALS = False

# OTP / email / password-reset delivery
OTP_DELIVERY_CHANNEL = os.environ.get("OTP_DELIVERY_CHANNEL", "email")
PASSWORD_RESET_DELIVERY_CHANNEL = os.environ.get(
    "PASSWORD_RESET_DELIVERY_CHANNEL", OTP_DELIVERY_CHANNEL
)
WHATSAPP_API_URL = os.environ.get("WHATSAPP_API_URL", "https://graph.facebook.com/v22.0")
WHATSAPP_PHONE_NUMBER_ID = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
WHATSAPP_ACCESS_TOKEN = os.environ.get("WHATSAPP_ACCESS_TOKEN", "")
OTP_EXPIRY_MINUTES = int(os.environ.get("OTP_EXPIRY_MINUTES", "5"))
OTP_MAX_ATTEMPTS = int(os.environ.get("OTP_MAX_ATTEMPTS", "2"))
OTP_COOLDOWN_INITIAL_MINUTES = int(os.environ.get("OTP_COOLDOWN_INITIAL_MINUTES", "1"))
OTP_COOLDOWN_SECOND_MINUTES = int(os.environ.get("OTP_COOLDOWN_SECOND_MINUTES", "5"))
OTP_COOLDOWN_FACTOR = int(os.environ.get("OTP_COOLDOWN_FACTOR", "3"))
OTP_COOLDOWN_MAX_MINUTES = int(os.environ.get("OTP_COOLDOWN_MAX_MINUTES", "300"))
EMAIL_BACKEND = os.environ.get("DJANGO_EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "no-reply@localhost")
EMAIL_HOST = os.environ.get("EMAIL_HOST", "")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)

# Automatic blocking / blocklist
UNKNOWN_USER_MAX_ATTEMPTS = int(os.environ.get("UNKNOWN_USER_MAX_ATTEMPTS", "3"))
WRONG_PASSWORD_MAX_ATTEMPTS = int(os.environ.get("WRONG_PASSWORD_MAX_ATTEMPTS", "5"))
LOGIN_FAILURE_WINDOW_MINUTES = int(os.environ.get("LOGIN_FAILURE_WINDOW_MINUTES", "15"))
AUTO_BLOCK_TTL_MINUTES = int(os.environ.get("AUTO_BLOCK_TTL_MINUTES", "0"))
BLOCKLIST_CACHE_TTL_SECONDS = int(os.environ.get("BLOCKLIST_CACHE_TTL_SECONDS", "30"))

REDIS_URL = os.environ.get("REDIS_URL", "redis://127.0.0.1:6379/0")

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": REDIS_URL,
    }
}

CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels_redis.core.RedisChannelLayer",
        "CONFIG": {"hosts": [REDIS_URL]},
    }
}
```

Also present from `startproject`: `TEMPLATES`, `AUTH_PASSWORD_VALIDATORS`, `LANGUAGE_CODE`, `TIME_ZONE`, `USE_I18N`, `USE_TZ`, `STATIC_URL`, `DEFAULT_AUTO_FIELD`.

### `config/settings/dev.py` (actual scaffold)

```python
import os

from .base import *  # noqa: F403

DEBUG = True
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or "django-insecure-dev-only-key"
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS") or ["127.0.0.1", "localhost"]  # noqa: F405

CORS_ALLOWED_ORIGINS = env_list("DJANGO_CORS_ALLOWED_ORIGINS") or [  # noqa: F405
    "http://localhost:1420",
    "http://127.0.0.1:1420",
]
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS

REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
}
```

### `config/settings/prod.py` (actual scaffold)

```python
import os

from .base import *  # noqa: F403

DEBUG = False
SECRET_KEY = os.environ["DJANGO_SECRET_KEY"]  # fail fast if missing
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS") or ["127.0.0.1", "localhost"]  # noqa: F405

CORS_ALLOWED_ORIGINS = env_list("DJANGO_CORS_ALLOWED_ORIGINS") or [  # noqa: F405
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
]
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS
STATIC_ROOT = BASE_DIR / "staticfiles"  # noqa: F405

REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}
```

### PostgreSQL notes

- Django 5.2 uses `django.db.backends.postgresql` with **psycopg 3** (`psycopg[binary]`).
- Dev DB: `tauri_django_boilerplate` on `127.0.0.1:5432`; `.env` holds credentials and is gitignored.
- Packaged sidecar: PostgreSQL connection env vars are passed by Rust; there is no SQLite fallback. If the packaged app needs an embedded DB later, treat that as an explicit architecture change and update the docs.
- Tests use a PostgreSQL test database (pytest-django creates/drops `test_<POSTGRES_DB>`), so the DB user needs `CREATEDB` privileges.
- Run migrations in the frozen `entrypoint.py` against the configured PostgreSQL database.
- Redis is a separate service (local dev: `redis://127.0.0.1:6379/0`; packaged: pass `REDIS_URL`). Both `CACHES` and `CHANNEL_LAYERS` point at it; channel-layer round-trip check: `uv run python -c "import asyncio; ..."` or use Django shell with `channels.layers.get_channel_layer()`.

## ASGI / Uvicorn / Redis

- `settings/base.py` sets `ASGI_APPLICATION = "config.asgi.application"`, `CHANNEL_LAYERS` (channels_redis), and `CACHES` (Django Redis cache) from `REDIS_URL`.
- `config/asgi.py` is a `ProtocolTypeRouter` with `http` and `websocket` branches; WebSockets use `AllowedHostsOriginValidator(AuthMiddlewareStack(URLRouter(websocket_urlpatterns)))` where `websocket_urlpatterns` comes from `config/routing.py`.
- Run dev server (ASGI, HTTP + WebSockets):

  ```bash
  cd backend
  redis-cli ping   # expect PONG
  uv run uvicorn config.asgi:application --env-file .env --reload --host 127.0.0.1 --port 8000
  ```

- `--env-file .env` loads `DJANGO_SETTINGS_MODULE=config.settings.dev` before `config/asgi.py` runs; without it, `asgi.py` defaults to `config.settings.prod`.
- Do **not** use `manage.py runserver` for WebSockets in this setup; uvicorn serves `config.asgi:application`. `daphne` is a dev-only dependency for `channels.testing.WebsocketCommunicator` tests — never add it to `INSTALLED_APPS`/runtime.
- Production/frozen entrypoint runs `uvicorn.run(application, host="127.0.0.1", port=port)` (no `--reload`, no workers) after migrations; Redis must be reachable at `REDIS_URL` for the channel layer/cache to work.
- Health check: `GET http://127.0.0.1:<port>/api/health/` → `{"status": "ok"}` (implemented in `apps/core/views/health.py` once apps are created).

## Tauri Webview Origins

| Platform | Origin |
| --- | --- |
| macOS / Linux packaged | `tauri://localhost` |
| Windows packaged | `http://tauri.localhost` |
| Android packaged | `https://tauri.localhost` |
| Vite dev (default Tauri port) | `http://localhost:1420` |

Confirm `build.devUrl` in `tauri.conf.json` matches the dev origin you allow. If `django-cors-headers` does not match the custom scheme, add `CORS_ALLOWED_ORIGIN_REGEXES = [r"^tauri://localhost$"]`.

## Auth: OTP + Device-Bound JWT (scaffolded)

`djangorestframework-simplejwt` + custom OTP/login/device flow. DRF defaults:

- `DEFAULT_AUTHENTICATION_CLASSES = ["apps.auth.authentication.DeviceBoundJWTAuthentication"]` — validates signature/expiry, `token_type == "access"`, active alive user, `device_id` claim matching an active `Device` belonging to the user, and `X-Device-Id` header matching `Device.device_id`. Attaches `request.device`.
- `DEFAULT_PERMISSION_CLASSES = ["apps.permissions.permissions.DjangoModelPermissionsWithView"]` — global default enforcing Django built-in model permissions (`GET/HEAD` view, POST add, PUT/PATCH change, DELETE delete) via versioned cache; explicit user/group permissions only, no superuser bypass. Override only for genuinely different access (`LoginView`/`VerifyOTPView` `AllowAny` + empty auth; `MePermissionsView` `IsAuthenticated`; Group custom actions `HasDjangoPermission("auth.change_group")`).
- `DEFAULT_PARSER_CLASSES` includes JSON, multipart, form.
- `SIMPLE_JWT`: access 15 min, refresh 7 days, refresh rotation + blacklist, `AUTH_HEADER_TYPES=("Bearer",)`; JWT signing uses `SECRET_KEY`.
- `JWTAuthenticationMiddleware` in `MIDDLEWARE` (after `AuthenticationMiddleware`): for `/api/` paths except `/api/v1/auth/`, if `Authorization: Bearer <token>` is present it validates via `authenticate_access_token`; failures return **403** JSON envelope `{"error": true, "Message": "...", "data": []}` (expired/invalid token, missing/mismatched `X-Device-Id`, deleted device, inactive/deleted user). Missing token passes through; DRF's `IsAuthenticated` then returns 401 envelope. New API paths inherit middleware automatically.
- OTP/email settings: `OTP_DELIVERY_CHANNEL=email` (provider function `apps/auth/services/otp.py::send_otp_code`; swap/add WhatsApp later), `OTP_EXPIRY_MINUTES=5`, `OTP_MAX_ATTEMPTS=2`, `OTP_COOLDOWN_INITIAL_MINUTES=1`, `OTP_COOLDOWN_SECOND_MINUTES=5`, `OTP_COOLDOWN_FACTOR=3`, `OTP_COOLDOWN_MAX_MINUTES=300` (1m, 5m, 15m, 45m, 135m, 300m cap), `DJANGO_EMAIL_BACKEND` (console dev / SMTP env vars prod), `DEFAULT_FROM_EMAIL`. Password reset delivery uses `PASSWORD_RESET_DELIVERY_CHANNEL` (`email` or `whatsapp`, default `OTP_DELIVERY_CHANNEL`) with WhatsApp Cloud API env (`WHATSAPP_API_URL`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`).

### Routing

```python
# config/api/v1/urls.py  (mounted at /api/v1/ by config/urls.py)
from django.urls import include, path

urlpatterns = [
    path("auth/", include("apps.auth.urls")),
    path("users/", include("apps.users.urls")),
    path("security/", include("apps.security.urls")),
    path("audit/", include("apps.audit.urls")),
    # path("", include("apps.items.urls")),
]
```

```python
# apps/auth/urls.py  -> /api/v1/auth/...
from django.urls import path

from apps.auth.views import LoginView, RefreshTokenView, VerifyOTPView

urlpatterns = [
    path("login/", LoginView.as_view(), name="auth_login"),
    path("otp/verify/", VerifyOTPView.as_view(), name="auth_otp_verify"),
    path("token/refresh/", RefreshTokenView.as_view(), name="token_refresh"),
]
```

```python
# apps/users/urls.py  -> /api/v1/users/, /api/v1/users/{id}/
from rest_framework.routers import DefaultRouter

from apps.users.views import UserViewSet

router = DefaultRouter()
router.register("", UserViewSet, basename="user")
urlpatterns = router.urls
```

### Auth flow

1. `POST /api/v1/auth/login/` body `{email, password, device_id, device_name?, platform?}`.
   - Valid credentials + already-trusted device for this user → `data: {otp_required: false, access, refresh, device}`.
   - Valid credentials + new device → email 6-digit OTP; `data: {otp_required: true, otp_id, expires_in, resend_after}` (5-min TTL, hashed, max **2** attempts, single-use, old pending OTP invalidated). Resend cooldown is exponential: 1m → 5m → 15m → 45m → 135m → 300m cap (5h), configurable via `OTP_COOLDOWN_*`; during cooldown a still-valid pending challenge is reused without email; locked/expired challenge during cooldown returns 429 envelope.
   - Invalid password / unknown / deleted / inactive email → identical `401 {"error": true, "Message": "Invalid email or password.", "data": []}` (OWASP: prevent user enumeration; `authenticate()` performs dummy hash for missing users).
2. `POST /api/v1/auth/otp/verify/` body `{otp_id, code}` → consumes OTP, creates/restores/trusts `Device` for the user, returns `data: {otp_required: false, access, refresh, device}`. Failed attempts persist even though a `ValidationError` is raised (raise outside `transaction.atomic`).
3. Tokens carry `device_id = str(device.id)` in both refresh and access tokens. Access lifetime **15 minutes**, refresh lifetime **7 days**.
4. Every authenticated request sends **both**:
   - `Authorization: Bearer <access>`
   - `X-Device-Id: <client device_id>` (must match `Device.device_id` for the token's device UUID)
5. Refresh: `POST /api/v1/auth/token/refresh/` body `{refresh}` + `X-Device-Id` header → validates refresh signature/expiry/type + active user + device binding, then rotates refresh and blacklists the old one; returns new `{access, refresh}` (device claim preserved). Failures → 401 envelope.
6. Error status summary: missing credentials → 401 (DRF); invalid/expired token or device mismatch on protected APIs → 403 (middleware); invalid/expired/mismatched refresh → 401; invalid OTP → 400. JWT is stateless: **no logout endpoint**.

### Endpoints

All endpoints return the response envelope: success `{"error": false, "Message": "Success", "data": ...}`, errors `{"error": true, "Message": "...", "data": []}`.

| Endpoint | Method | Auth | Body / headers | Response `data` |
| --- | --- | --- | --- | --- |
| `/api/v1/auth/login/` | POST | public | `{email, password, device_id, device_name?, platform?}` | `{otp_required, ...}` (tokens+device if trusted, else otp_id+expires_in) |
| `/api/v1/auth/otp/verify/` | POST | public | `{otp_id, code}` | `{otp_required: false, access, refresh, device}` |
| `/api/v1/auth/token/refresh/` | POST | public + `X-Device-Id` | `{refresh}` | `{access, refresh}` (rotated) |
| `/api/v1/users/` | GET/POST | Bearer + `X-Device-Id` | create: `{email, password, first_name?, last_name?, phone?}` | user list / created user |
| `/api/v1/users/{id}/` | GET/PUT/PATCH/DELETE | Bearer + `X-Device-Id` | update: `{email?, first_name?, last_name?, phone?, photo?}` (photo multipart) | user / `[]` on delete (soft delete, 200) |

- Token claims/customization lives in `apps/auth/services/tokens.py::issue_tokens_for_device` (manual token creation, not TokenObtainPairView). Device binding is required — never issue tokens without a `Device`.
- `rest_framework_simplejwt.token_blacklist` must stay in `INSTALLED_APPS` + migrated for rotation blacklist.
- `DJANGO_AUTH_TOKEN` is an optional local sidecar handshake token, not API auth; DRF/JWT is the primary auth.

## Security / Blocklist (scaffolded)

- Middleware order: `AuthenticationMiddleware` → `BlocklistMiddleware` → `JWTAuthenticationMiddleware` → … `BlocklistMiddleware` blocks `/api/` requests (except `/api/health/`) from blocked IP or blocked `X-Device-Id` with 403 envelope `{"error": true, "Message": "Access denied.", "data": []}` before any view runs.
- Lookup performance: cached in Redis via Django cache (`BLOCKLIST_CACHE_TTL_SECONDS=30`); block/unblock and cascade unblock call `invalidate_block_cache`; DB fallback if cache errors; blocked cache never outlives `expires_at`.
- Rules/settings:
  - `UNKNOWN_USER_MAX_ATTEMPTS=3` (per IP + device, window `LOGIN_FAILURE_WINDOW_MINUTES=15`) → block IP + device.
  - `WRONG_PASSWORD_MAX_ATTEMPTS=5` (per user, same window) → deactivate user + block user, all known devices, current device, and IP with shared `batch_id`.
  - `AUTO_BLOCK_TTL_MINUTES=0` → automatic blocks permanent until manual unblock; set >0 for temporary blocks. Expired entries are ignored by lookups/filters.
  - Successful password login clears attempt counters (soft-deletes `LoginAttempt` rows).
- Blocklist API (gated by Django model perms `security.view/add/delete_blockentry`):
  | Endpoint | Method | Body | Response `data` |
  | --- | --- | --- | --- |
  | `/api/v1/security/blocklist/` | GET | optional `?block_type=&value=` | active block entries list |
  | `/api/v1/security/blocklist/` | POST | `{block_type: "user"|"device"|"ip", value, reason?, expires_at?}` | created block entry (201) |
  | `/api/v1/security/blocklist/{id}/` | DELETE | — | `[]` (unblocked, 200; user block cascades batch + reactivates user) |
- Tests must clear cache between tests (`autouse` `cache.clear()` fixture in `conftest.py`) and use distinct `REMOTE_ADDR` values when an IP gets blocked mid-test; blocked IP blocks staff requests from that IP too (manage from an unblocked address).
- OWASP caveats: IP/device blocking is defense-in-depth (shared NAT/local loopback `127.0.0.1` means IP blocking can affect all local clients; IP blocking alone is bypassable), so device-bound JWT + OTP remain primary controls; thresholds/windows + generic errors + manual unblock/optional TTL mitigate lockout DoS.

## Caching & Pagination (scaffolded)

- **Centralized pagination (`common/pagination.py`)**: `CustomPageNumberPagination(PageNumberPagination)` with `page_size=10`, `max_page_size=100`, `page_query_param="page"`, `page_size_query_param="page_size"`; catches `NotFound` in `paginate_queryset` and defaults to page 1 for invalid/out-of-range pages; `get_paginated_response(data)` returns success envelope with `data: {"count": self.page.paginator.count, "results": data}`. `PaginatedListMixin.paginated_list_response(request, queryset)` used by all list views (users, security blocklist, audit logs/errors, permission groups/catalog). `REST_FRAMEWORK["DEFAULT_PAGINATION_CLASS"]="common.pagination.CustomPageNumberPagination"`. Filters + page/page_size included in cache key; pagination applied after filters.
- **Centralized Redis caching (`common/cache/`, NOT an app, NOT PostgreSQL)**: `common` is installed in `INSTALLED_APPS` only for `CommonConfig.ready()` (signal wiring) and management command discovery; it has no concrete models/migrations. Cache backend is Django `CACHES` Redis (`django.core.cache.backends.redis.RedisCache`, `REDIS_URL`, `KEY_PREFIX="tauri_django"`); **no PostgreSQL cache tables**. `ResponseCacheMiddleware` (`MIDDLEWARE` after `JWTAuthenticationMiddleware`) caches authenticated JSON GET 200 under `/api/` except `/api/health/` and `/api/v1/auth/`; requires `Authorization` header; key = path + sorted query + sha256(Authorization) + `X-Device-Id` + namespace version + global version + permission version; TTL `API_RESPONSE_CACHE_TTL_SECONDS=60`; `X-Cache: HIT|MISS`; failures caught. Toggle `API_RESPONSE_CACHE_ENABLED`.
- **Invalidation**: `common/cache/signals.py` bumps namespace versions on User (`users`+`permissions`), Group/Permission + m2m (`permissions`), BlockEntry (`security`), AuditLog/ErrorLog delete (`audit`); permission changes also bump permission version (included in every response key). `python manage.py clear_api_cache [--namespace N]` bumps global/namespace cache versions. Soft-delete via `save()` fires signals; raw `.update()` bypasses signals — use services/save or call `invalidate_namespaces`. Cache read/write failures never break requests.
- **Tests**: `common/tests/test_api_cache.py` (HIT/MISS, filter/page keys, invalidation after update/delete/permission change, cross-user/device isolation, `clear_api_cache`, Redis backend assertion, blocklist security invalidation) and `test_pagination.py` (default 10/max 100 page size, invalid/out-of-range page defaults to page 1, filter+pagination, all list endpoints `{count, results}` envelope). Use real JWT + `X-Device-Id` headers (force-auth bypasses response cache and tests permission gating separately).

## Permissions & Groups (scaffolded)

- **Source of truth**: Django built-in `Permission`/`Group`/`User.groups`/`User.user_permissions`; default model permissions (`add/change/delete/view`) exist after migrations. No custom permission models.
- **Global enforcement**: `REST_FRAMEWORK["DEFAULT_PERMISSION_CLASSES"] = ["apps.permissions.permissions.DjangoModelPermissionsWithView"]`. Every business view inherits model permission checks; no `IsAuthenticated`/`IsAdminUser` repeats. Public exceptions: auth `login/`, `otp/verify/`, `token/refresh/`; `me/` uses `IsAuthenticated`; `Health` planned public.
- **Management API** (`/api/v1/permissions/`):
  | Endpoint | Method | Permission |
  | --- | --- | --- |
  | `me/` | GET | authenticated (snapshot `{version, permissions, groups}`) |
  | `catalog/` (+ `/{id}/`) | GET | `auth.view_permission` |
  | `groups/` | GET/POST | `auth.view_group` / `auth.add_group` |
  | `groups/{id}/` | GET/PUT/PATCH/DELETE | `auth.view_group` / `auth.change_group` / `auth.delete_group` |
  | `groups/{id}/permissions/` | PUT | `auth.change_group` (body `{permissions: ["app.codename", ...]}`) |
  | `groups/{id}/users/` | POST | `auth.change_group` (body `{user_id}`) |
  | `groups/{id}/users/{user_id}/` | DELETE | `auth.change_group` |
- **Versioned cache**: global version counter `permissions:version`; per-user effective permissions cached at `permissions:user:{user_id}:v{version}` for `PERMISSION_CACHE_TTL_SECONDS=300`; DB fallback if Redis/cache fails; old versioned keys expire naturally. Clear Django per-user `_perm_cache`/`_user_perm_cache`/`_group_perm_cache` before computing fresh perms.
- **Invalidation/live updates**: services bump version inside atomic and schedule `notify_permissions_changed(user_ids)` via `transaction.on_commit`; signals also bump version on direct `Group.permissions`/`User.groups`/`User.user_permissions` m2m changes and `Group` save/delete. Broadcast event `permissions.updated` to Channels group `permissions.user.<uuid>`; `SecurityConsumer` forwards `{"type":"permissions.updated","version","permissions"}` without closing socket; socket auth already joins that group.
- **Factory permissions**: `apps/permissions/factory.py::FACTORY_GROUPS` presets (`User Manager`, `Security Manager`, `Auditor`, `Permission Manager`); `uv run python manage.py sync_permissions` idempotently creates/updates groups and exact permission sets, bumps version/notifies, audits `permission.factory_synced`. Run after migrations/deploy.
- **Audit**: services record `permission.group_created`, `permission.group_updated`, `permission.group_deleted`, `permission.group_permissions_updated`, `permission.group_user_added`, `permission.group_user_removed` with before/after changes.
- **Tests**: `apps/permissions/tests/` cover versioned cache invalidation, all business views 403 for no-perm user, group/permission management & custom action permission checks, `/me/` snapshot, factory idempotency, live WS `permissions.updated` after commit. Test fixture `user` has all permissions; use a fresh no-perm user for denial tests.

## Audit & Error Logging (scaffolded)

- **Middleware order**: `AuthenticationMiddleware` → `RequestAuditMiddleware` → `BlocklistMiddleware` → `JWTAuthenticationMiddleware` → ... `RequestAuditMiddleware` sets `X-Request-ID` and contextvars; logs `AuditLog(action="http.request", outcome, status_code, duration_ms, method, path, actor, actor_email, ip_address, device_id, request_id, metadata={"query": ...})` for every request except `/api/health/`, `/static/`, `/media/`, `/favicon.ico`. It also creates `http_error` ErrorLog rows for HTTP >=400 responses not already logged by the exception handler, and `unhandled_exception` ErrorLogs for exceptions escaping views (then re-raises).
- **Error capture**: `REST_FRAMEWORK["EXCEPTION_HANDLER"] = "apps.audit.handlers.api_exception_handler"` (wrapper around `common.exceptions.handlers.api_exception_handler`). Every API exception → one `ErrorLog` with `status_code`, `message`, `exception_class`, `error_type`, `traceback`, actor/IP/device/request context, sanitized metadata. `_error_logged` flag on the underlying Django request prevents duplicate middleware logging. Persistence errors are caught and logged to Python logging only.
- **Data-update audit**: service-level `record_audit()` calls capture semantic actions with before/after snapshots and metadata; current events:
  - users: `user.created`, `user.updated`, `user.deleted` (snapshot excludes password; includes email/names/phone/photo name/is_active/is_staff; `metadata.fields` lists changed fields)
  - auth: `auth.login.success`, `auth.login.otp_challenge`, `auth.login.failed`, `auth.login.denied`, `auth.otp.verified`
  - security: `security.block`, `security.unblock`, `security.user_deactivated`, `security.user_reactivated`
  - Sensitive keys are redacted recursively in `changes`/`metadata` (`password`, `token`, `secret`, `otp`, `authorization`, `code`, `access`, `refresh`, `key`, ...); `message` stripped to single line.
- **Read-only log APIs** (`audit.view_auditlog`/`audit.view_errorlog`; `http_method_names=["get","head","options"]`):
  | Endpoint | Method | Filters/params |
  | --- | --- | --- |
  | `/api/v1/audit/logs/` (+ `/{id}/`) | GET | `action`, `outcome`, `actor_email`, `path`, `method`, `status_code`, `request_id`, `target_type`, `target_id`, `page`, `page_size` |
  | `/api/v1/audit/errors/` (+ `/{id}/`) | GET | `error_type`, `severity`, `actor_email`, `path`, `method`, `status_code`, `request_id`, `page`, `page_size` |
  - Both return success envelope with a list (or object for detail); non-staff → 403; POST/PATCH/DELETE → 405 envelope. Logs are append-only (no update/delete APIs).
- **Retention/rotation (90 days)**:
  - DB: `python manage.py rotate_logs` hard-deletes `AuditLog`/`ErrorLog` older than `LOG_RETENTION_DAYS=90` in batches; flags `--retention-days N`, `--batch-size N`, `--dry-run`. Run daily via cron/systemd/scheduler.
  - Files: `LOGGING` root/django handlers include `logging.handlers.TimedRotatingFileHandler` (`filename=LOG_DIR/app.log`, `when="midnight"`, `utc=True`, `backupCount=LOG_RETENTION_DAYS` (90), `encoding="utf-8"`). `LOG_DIR` defaults to `backend/logs` but overrides with `DJANGO_LOG_DIR` (packaged sidecar must point to a writable app-data dir). Add `logs/` to `.gitignore`.
  - Settings env: `LOG_RETENTION_DAYS=90`, `DJANGO_LOG_DIR`, `DJANGO_LOG_LEVEL=INFO`.
- **Performance**: log tables indexed by created_at (BaseModel) + action/actor/status/type; middleware writes two small indexed rows per request (audit + only on errors error); bulk prune in batches; avoid logging huge bodies (none); explicit audit changes only semantic fields. Tests should verify request_id correlation, one ErrorLog per error, redaction, staff read-only enforcement, and `rotate_logs` batching/dry-run.

## pyproject.toml (actual scaffold)

```toml
[project]
name = "backend"
version = "0.1.0"
description = "Django REST backend for the Tauri + Django boilerplate"
requires-python = ">=3.14"
dependencies = [
    "channels>=4.3.2",
    "channels-redis>=4.3.0",
    "django==5.2.20",
    "django-cors-headers>=4.9.0",
    "django-filter>=26.2",
    "djangorestframework>=3.18.3",
    "djangorestframework-simplejwt>=5.5.1",
    "pillow>=13.0.0",
    "psycopg[binary]>=3.3.11",
    "python-dotenv>=1.2.4",
    "uvicorn[standard]>=0.58.0",
]

[dependency-groups]
dev = [
    "daphne>=4.2.3",  # dev-only: required to import channels.testing.WebsocketCommunicator; not used as server
    "pytest>=9.2.0",
    "pytest-django>=4.14.0",
    "ruff>=0.17.8",
]

[tool.pytest.ini_options]
DJANGO_SETTINGS_MODULE = "config.settings.dev"
pythonpath = ["."]
testpaths = ["apps", "common"]
addopts = "-q"

[tool.ruff]
target-version = "py314"
line-length = 100

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "B", "DJ"]

[tool.ruff.lint.per-file-ignores]
"config/settings/*.py" = ["F403", "F405"]
"**/migrations/*.py" = ["E501", "I001"]
```

Dev dependency group includes `daphne` **only** so `channels.testing.WebsocketCommunicator` can be imported in tests; uvicorn remains the ASGI server and daphne must not be added to `INSTALLED_APPS` or frozen. When PyInstaller packaging starts, add `pyinstaller` to the dev dependency group. Implemented apps live in `apps/{auth,users,security,audit,permissions}` plus shared `common` infrastructure (pagination + Redis cache); `apps/core` (health) is still planned.
