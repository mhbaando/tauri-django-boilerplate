# DRF Patterns & Testing (Layered Apps)

> **Response envelope:** all JSON API responses are wrapped: success `{"error": false, "Message": "Success", "data": ...}` (use `res.json()["data"]`), errors `{"error": true, "Message": "...", "data": []}` (assert `error is True` and `data == []`). The examples below assert status codes and envelope fields accordingly.

## Test Layout (mirrors layers)

```text
backend/
├── conftest.py                       # shared fixtures (api_client, authed_client)
└── apps/items/
    └── tests/
        ├── __init__.py
        ├── test_item_selectors.py    # filtering, querysets
        ├── test_item_services.py     # business rules, atomicity, errors
        └── test_item_api.py          # HTTP status, auth, validation wiring
```

`conftest.py` lives at `backend/conftest.py` so all app tests share fixtures.

```python
# backend/conftest.py
import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APIClient


@pytest.fixture(autouse=True)
def use_locmem_email(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def user(db):
    return get_user_model().objects.create_user(
        email="testuser@example.com",
        password="TestPass123!",
    )


@pytest.fixture
def authed_client(api_client, user):
    # Bypasses JWT issuance for non-auth tests; use real tokens in auth tests.
    api_client.force_authenticate(user=user)
    return api_client
```

`pyproject.toml`:

```toml
[tool.pytest.ini_options]
DJANGO_SETTINGS_MODULE = "config.settings.dev"
pythonpath = ["."]
testpaths = ["apps", "common"]
addopts = "-q"
```

## Layer Responsibilities in Tests

### Selectors — `test_item_selectors.py`

Test filtering/querying only; no HTTP.

```python
import pytest

from apps.items.models import Item
from apps.items.selectors.item import get_item, list_items


@pytest.mark.django_db
def test_list_items_filters_by_name():
    Item.objects.create(name="Alpha")
    Item.objects.create(name="Beta")
    results = list_items(filters={"name": "alp"})
    assert [i.name for i in results] == ["Alpha"]


@pytest.mark.django_db
def test_get_item_missing_raises_http404():
    from django.http import Http404

    with pytest.raises(Http404):
        get_item(pk=999)
```

### Services — `test_item_services.py`

Test business rules directly; no DRF client.

```python
import pytest

from apps.items.models import Item
from apps.items.services.item import create_item, delete_item, update_item
from common.exceptions import ValidationError


@pytest.mark.django_db
def test_create_item_strips_name():
    item = create_item(name="  Widget  ")
    assert item.name == "Widget"
    assert Item.objects.filter(pk=item.pk).exists()


@pytest.mark.django_db
def test_create_item_rejects_blank_name():
    with pytest.raises(ValidationError):
        create_item(name="   ")


@pytest.mark.django_db
def test_delete_item_removes_row():
    item = create_item(name="Temp")
    delete_item(item=item)
    assert not Item.objects.filter(pk=item.pk).exists()
```

### API — `test_item_api.py`

Test HTTP contract only (status, auth, serializer validation, permission wiring); don't re-test service business rules.

```python
import pytest


@pytest.mark.django_db
def test_health_is_public(api_client):
    res = api_client.get("/api/health/")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


@pytest.mark.django_db
def test_list_requires_auth(api_client):
    res = api_client.get("/api/v1/items/")
    assert res.status_code in (401, 403)


@pytest.mark.django_db
def test_create_item(authed_client):
    res = authed_client.post("/api/v1/items/", {"name": "Widget"}, format="json")
    assert res.status_code == 201, res.data
    assert res.json()["name"] == "Widget"


@pytest.mark.django_db
def test_create_item_validates(authed_client):
    res = authed_client.post("/api/v1/items/", {"name": "   "}, format="json")
    assert res.status_code == 400
    assert "name" in res.json()


@pytest.mark.django_db
def test_update_item(authed_client, item):
    res = authed_client.patch(f"/api/v1/items/{item.pk}/", {"name": "Updated"}, format="json")
    assert res.status_code == 200
    assert res.json()["name"] == "Updated"


@pytest.mark.django_db
def test_delete_item(authed_client, item):
    res = authed_client.delete(f"/api/v1/items/{item.pk}/")
    assert res.status_code == 204
```

## Auth Tests (OTP Login + Device-Bound JWT)

Place auth flow tests in `apps/auth/tests/` (`test_auth_flow.py`, `test_auth_middleware.py`); keep user CRUD tests in `apps/users/tests/`. `conftest.py` should set `EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"` (autouse fixture) and use pytest-django's `mailoutbox` to read OTP codes. Use real tokens + `HTTP_X_DEVICE_ID` in security tests; `force_authenticate` (no Authorization header → middleware passes) is fine for non-auth CRUD tests.

```python
# apps/auth/tests/test_auth_flow.py
import re
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework_simplejwt.tokens import AccessToken

from apps.auth.models import Device, OTPChallenge

PASSWORD = "Str0ng-Passw0rd!42"


def _extract_otp(mail_message):
    match = re.search(r"\b(\d{6})\b", mail_message.body)
    assert match
    return match.group(1)


@pytest.mark.django_db
def test_login_new_device_verify_otp_and_skip_next_time(api_client, user, mailoutbox):
    # Step 1: password on a new device -> OTP challenge
    res = api_client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": PASSWORD, "device_id": "device-1"},
        format="json",
    )
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    data = body["data"]
    assert data["otp_required"] is True
    code = _extract_otp(mailoutbox[-1])

    # Step 2: verify OTP -> device trusted + tokens
    verify = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": data["otp_id"], "code": code},
        format="json",
    )
    assert verify.status_code == 200
    tokens = verify.json()["data"]
    device = Device.objects.get(user=user, device_id="device-1")
    assert AccessToken(tokens["access"])["device_id"] == str(device.id)

    # Step 3: same device logs in without OTP
    again = api_client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": PASSWORD, "device_id": "device-1"},
        format="json",
    )
    assert again.status_code == 200
    assert again.json()["data"]["otp_required"] is False
    assert again.json()["data"]["access"]


@pytest.mark.django_db
def test_wrong_password_and_unknown_email_are_generic(api_client, user, mailoutbox):
    for email, password in [(user.email, "wrong"), ("nobody@example.com", PASSWORD)]:
        res = api_client.post(
            "/api/v1/auth/login/",
            {"email": email, "password": password, "device_id": "device-1"},
            format="json",
        )
        assert res.status_code == 401
        assert res.json() == {
            "error": True,
            "Message": "Invalid email or password.",
            "data": [],
        }
    assert mailoutbox == []


@pytest.mark.django_db
def test_refresh_requires_device_header_and_rotates(api_client, user, mailoutbox):
    login = api_client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": PASSWORD, "device_id": "device-1"},
        format="json",
    ).json()["data"]
    code = _extract_otp(mailoutbox[-1])
    tokens = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": login["otp_id"], "code": code},
        format="json",
    ).json()["data"]

    missing_device = api_client.post(
        "/api/v1/auth/token/refresh/", {"refresh": tokens["refresh"]}, format="json"
    )
    assert missing_device.status_code == 401

    refreshed = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
        HTTP_X_DEVICE_ID="device-1",
    )
    assert refreshed.status_code == 200
    assert refreshed.json()["data"]["refresh"] != tokens["refresh"]

    reused = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
        HTTP_X_DEVICE_ID="device-1",
    )
    assert reused.status_code == 401
```

Protected API tests with real tokens need **both** headers:

```python
api_client.get(
    "/api/v1/users/",
    HTTP_AUTHORIZATION=f"Bearer {access}",
    HTTP_X_DEVICE_ID="device-1",
)
```

Middleware/auth tests:
- Missing token on protected path → 401 envelope (DRF default `IsAuthenticated`).
- Expired/invalid token, missing/wrong `X-Device-Id`, refresh token used as access, soft-deleted device/user → **403** envelope from `JWTAuthenticationMiddleware`.
- `/api/v1/auth/` paths are exempt from token middleware.

- All API test paths are versioned (`/api/v1/...`); only the health liveness probe stays at `/api/health/`.
- Auth tests hit PostgreSQL (blacklist/outstanding token tables require migrations; pytest-django applies them automatically) and Redis is not required unless a test touches the channel layer.
- OTP failure tests: attempts persist across requests; expiry/consumed checks return `400` envelope; `mailoutbox` captures codes (console backend prints OTP to logs in dev; use locmem in tests).

## Security / Blocking Tests

Keep blocking tests in `apps/security/tests/`:
- Unknown-email failures: 2 attempts → 401 generic; 3rd → 403 `{"error": true, "Message": "Access denied.", "data": []}`; `LoginAttempt` rows = 3; active `BlockEntry` rows for `device` + `ip` share `batch_id`. Next request from that IP/device is rejected by `BlocklistMiddleware` before the view; different `REMOTE_ADDR` + device still works.
- Wrong-password failures: first 4 → 401 generic; 5th → 403; user `is_active=False`; active blocks for `user` + all known `device_id`s + current device + IP share `batch_id`. Successful password login before the threshold clears `LoginAttempt` counters (soft delete).
- Staff API: non-staff call → 403; staff `POST /api/v1/security/blocklist/` blocks device → middleware returns 403 before login; `DELETE .../{id}/` unblocks → login proceeds (OTP required for new device); unblocking a user entry cascades batch and restores user.
- Token/middleware: blocked device/user tokens return 403 envelope; unblocking device invalidates cache immediately.
- Tests that block the current IP must pass `REMOTE_ADDR="10.0.0.x"` on subsequent requests that should bypass the block (including staff management calls), and rely on the autouse `cache.clear()` fixture for isolation.

## Audit / Error Logging Tests

Keep logging tests in `apps/audit/tests/`:
- Every non-excluded request writes `AuditLog(action="http.request")` with `X-Request-ID` header/request_id, method, path, status_code, duration_ms, IP, device_id; authenticated JWT requests include actor/actor_email (middleware context updated by `DeviceBoundJWTAuthentication`).
- Exceptions write exactly one `ErrorLog` per request (middleware duplicate suppressed via `request._error_logged`): check error_type/status/message/exception_class/traceback/request_id correlation.
- Unhandled exceptions escaping a view are caught by `RequestAuditMiddleware`: ErrorLog `unhandled_exception` status 500 + audit request outcome failure, then re-raised.
- Semantic audit events: users create/update/delete before/after snapshots (no password), auth login/OTP events, security block/unblock; sensitive keys redacted (`sanitize_data`), messages single-line.
- Read-only log APIs are gated by `audit.view_auditlog`/`audit.view_errorlog` (no-perm user/unauth → 403/401 envelope); POST/DELETE → 405 envelope; filters (`action`, `actor_email`, `status_code`, ...) + centralized `page`/`page_size` pagination work; detail GET works (don't slice queryset before `get_object()`).
- Retention: `call_command("rotate_logs", stdout=StringIO())` hard-deletes AuditLog/ErrorLog older than `LOG_RETENTION_DAYS` (90) in batches, keeps recent rows; `--dry-run` deletes nothing; `--retention-days`/`--batch-size` overrides work. Assert `settings.LOGGING` file handler uses `TimedRotatingFileHandler` with `backupCount == LOG_RETENTION_DAYS`.
- Logging persistence must never break request handling (services swallow/log persistence failures).

## Permissions / Authorization Tests

Keep tests in `apps/permissions/tests/`:
- Global default `DjangoModelPermissionsWithView` gates every business view: create a fresh **no-permission** user and assert 403 envelope for `GET /api/v1/users/`, `GET /api/v1/security/blocklist/`, `GET /api/v1/audit/logs/`, `GET /api/v1/audit/errors/`, `GET /api/v1/permissions/groups/`, `GET /api/v1/permissions/catalog/`; unauthenticated → 401 envelope; `GET /api/v1/permissions/me/` → 200 for any authenticated user.
- `conftest.py`: default `user` fixture can be granted all Django permissions (`user.user_permissions.set(Permission.objects.all())`) so CRUD/auth/security tests pass; **permission-denial tests must create a separate plain user**. `autouse` `cache.clear()` fixture is required for versioned permission/blocklist caches.
- Group/permission management: manager user with `auth.view/add/change/delete_group` + `auth.view_permission`; create group → 201; duplicate → 409; `PUT groups/{id}/permissions/` with `["users.view_user", ...]`; `POST groups/{id}/users/` adds user → target gains access to `/api/v1/users/` and `/permissions/me/` includes perms/group; remove/delete group revokes access; unknown permission → 400 envelope; custom actions require `auth.change_group` (viewer with only `auth.view_group` gets 403).
- Permission cache/versioning: `get_permission_version()` increases on group permission/user membership changes (services + signals); effective permissions cached at `permissions:user:{id}:v{version}`; old cached empty result must not stick on long-lived User instances (clear `_perm_cache` etc.); superuser passes `has_perm`.
- Factory groups: `call_command("sync_permissions")` creates `FACTORY_GROUPS` with exact permissions, idempotent on re-run; member of factory group gains expected permissions.
- Live WS: `SecurityConsumer` joins `permissions.user.<uuid>`; connect/auth on `/ws/security/` (allowed Origin header, `transaction=True`), call `sync_to_async(add_user_to_group)` / `set_group_permissions`, receive `{"type":"permissions.updated","version","permissions"}`; socket remains open for subsequent changes and ping/pong.
- Audit: permission actions create `AuditLog` (`permission.group_created` etc.).

## Caching & Pagination Tests

Keep tests in `common/tests/`:
- **Pagination**: all list endpoints return `{"error": false, "Message": "Success", "data": {"results": [...], "pagination": {count, page, page_size, pages, next, previous}}}`; default `page_size == API_PAGE_SIZE (20)`, `?page_size=999` capped at `API_MAX_PAGE_SIZE (100)`; page 2/previous/next links; out-of-range page → 404 envelope; filters + pagination combine correctly.
- **Redis response cache**: use real JWT + `X-Device-Id` headers (force_auth bypasses response cache); assert `X-Cache: MISS` first then `HIT` identical response; different `page`/`page_size` or filter query params → separate `MISS` entries; reordered query string still maps to same key.
- **Invalidation**: after service update/soft delete (User save triggers signals) next GET is `MISS` and reflects new data; permission/group changes bump permission version → no stale 200; BlockEntry create/unblock invalidates `security`; `call_command("clear_api_cache")` / `--namespace users` forces `MISS`.
- **Isolation**: different users/devices/tokens never share cached responses; responses without Authorization header are not cached; only 200 JSON GETs are cached; errors/auth endpoints/health not cached.
- **Redis-only**: assert `settings.CACHES["default"]["BACKEND"]` is RedisCache; no cache models/tables in PostgreSQL; cache failures must never break requests (or bypassed). Use autouse `cache.clear()` fixture from `conftest.py`.

## DRF Layer Rules (quick reference)

- **Serializers** validate input shape only; `validate_<field>` strips/formats. No `create()`/`update()` overrides that write domain data.
- **Views** are thin: `get_queryset()` calls selectors; `perform_create`/`perform_update`/`perform_destroy` call services; set `permission_classes` and `filterset_class` at class level.
- **Services** accept keyword-only args or model instances, never `request`/serializer; raise `common.exceptions` errors; wrap multi-step writes in `@transaction.atomic`.
- **Selectors** return `QuerySet`/instances; filtering logic lives here or in FilterSets; never write.
- **Models** contain schema, relations, constraints, simple properties. No service imports.
- **Permissions/filters** are independent and testable; shared ones live in `common/`.

## Test Rules

- `@pytest.mark.django_db` on every test touching models.
- Use `APIClient` only for API tests; use services/selectors directly for logic tests.
- Test: happy path, validation/domain error, auth required, object scoping where relevant.
- No network access in tests; mock external services if/when added.
- Fixtures like `item` go in `conftest.py` or app-level `tests/conftest.py` when app-specific.

## WebSocket Consumers (Channels)

Use `channels.testing.WebsocketCommunicator`; `daphne` is a dev-only dependency required only to import `channels.testing` (never used as the server). Pass an allowed `Origin` header (e.g. `http://localhost`) because `AllowedHostsOriginValidator` rejects missing origins. For post-commit broadcasts use `@pytest.mark.django_db(transaction=True)` and call services via `sync_to_async` inside the async scenario.

```python
# apps/security/tests/test_security_ws.py
import pytest
from asgiref.sync import async_to_sync, sync_to_async
from channels.testing import WebsocketCommunicator
from config.asgi import application
from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device
from apps.security.services.blocklist import block_user_account


def _communicator():
    return WebsocketCommunicator(
        application,
        "/ws/security/",
        headers=[(b"origin", b"http://localhost")],
    )


@pytest.mark.django_db(transaction=True)
def test_blocking_user_closes_live_security_socket(user):
    device = Device.objects.create(user=user, device_id="ws-device")
    tokens = issue_tokens_for_device(user=user, device=device)

    async def scenario():
        comm = _communicator()
        connected, _ = await comm.connect()
        assert connected
        await comm.send_json_to(
            {"type": "authenticate", "token": tokens["access"], "device_id": "ws-device"}
        )
        assert (await comm.receive_json_from(timeout=2))["type"] == "security.authenticated"

        await sync_to_async(block_user_account)(user=user, reason="test")
        event = await comm.receive_json_from(timeout=3)
        assert event["type"] == "security.blocked"
        assert event["scope"] in {"user", "device", "ip"}
        close_event = await comm.receive_output(timeout=2)
        assert close_event["type"] == "websocket.close"
        assert close_event["code"] == 4003
        await comm.disconnect()

    async_to_sync(scenario)()
```

Security WS protocol: connect → first message `{"type":"authenticate","token","device_id"}` (no token in query string) → `security.authenticated`; auth failure `security.error` + close 4401; `ping` → `pong`; block pushes `security.blocked` + close 4003. Verify device-only blocks close only that device group while other device sockets stay connected, and blocked device/user cannot authenticate.

## Commands

```bash
uv run pytest
uv run pytest apps/items/tests/test_item_services.py -q
uv run pytest apps/items/tests/test_item_api.py::test_create_item -q
uv run pytest -x -q                    # stop on first failure
uv run ruff check .
uv run ruff format .
```
