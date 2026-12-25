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
from rest_framework.test import APIClient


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

## JWT Auth Tests (SimpleJWT)

Place JWT endpoint tests in `apps/auth/tests/test_auth_jwt.py`; keep user CRUD tests in `apps/users/tests/`. Use the real endpoints instead of `force_authenticate` to verify rotation/blacklist.

```python
# apps/auth/tests/test_auth_jwt.py
import pytest


@pytest.mark.django_db
def test_obtain_token(api_client, user):
    res = api_client.post(
        "/api/v1/auth/token/",
        {"email": "testuser@example.com", "password": "TestPass123!"},
        format="json",
    )
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    assert "access" in body["data"] and "refresh" in body["data"]


@pytest.mark.django_db
def test_token_refresh_rotates_and_blacklists_old_refresh(api_client, user):
    tokens = api_client.post(
        "/api/v1/auth/token/",
        {"email": "testuser@example.com", "password": "TestPass123!"},
        format="json",
    ).json()["data"]

    refreshed = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert refreshed.status_code == 200
    assert refreshed.json()["data"]["refresh"] != tokens["refresh"]

    reused = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert reused.status_code == 401


@pytest.mark.django_db
def test_bad_credentials_rejected(api_client, user):
    res = api_client.post(
        "/api/v1/auth/token/",
        {"email": "testuser@example.com", "password": "wrong"},
        format="json",
    )
    assert res.status_code == 401


@pytest.mark.django_db
def test_verify_token(api_client, user):
    access = api_client.post(
        "/api/v1/auth/token/",
        {"email": "testuser@example.com", "password": "TestPass123!"},
        format="json",
    ).json()["data"]["access"]
    res = api_client.post("/api/v1/auth/token/verify/", {"token": access}, format="json")
    assert res.status_code == 200
    assert res.json()["error"] is False
```

For a protected API test using a real token, set the header explicitly:

```python
api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
res = api_client.get("/api/v1/items/")
assert res.status_code == 200
```

- All API test paths are versioned (`/api/v1/...`); only the health liveness probe stays at `/api/health/`.
- JWT tests hit PostgreSQL (blacklist/outstanding token tables require migrations; pytest-django applies them automatically).
- `force_authenticate` tests permissions/views; real-token tests cover issuance/refresh/rotation/blacklist. Keep both.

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

Test consumers with `channels.testing.WebsocketCommunicator`; keep channel-layer tests lightweight (override `CHANNEL_LAYERS` to `InMemoryChannelLayer` only in tests that do not need cross-process Redis semantics).

```python
# apps/items/tests/test_item_consumers.py
import pytest
from channels.testing import WebsocketCommunicator
from config.asgi import application


@pytest.mark.django_db
@pytest.mark.asyncio
async def test_item_consumer_sends_snapshot():
    communicator = WebsocketCommunicator(application, "/ws/items/")
    connected, _ = await communicator.connect()
    assert connected
    response = await communicator.receive_json_from()
    assert response["type"] == "items.snapshot"
    await communicator.disconnect()
```

- `@pytest.mark.asyncio` requires `pytest-asyncio` (add it to the dev dependency group when the first consumer is written).
- With `AllowedHostsOriginValidator` enabled, pass an allowed origin header in the communicator if your test includes an `Origin` header (e.g., `headers=[(b"origin", b"http://localhost")]`).
- Keep consumer tests focused on handshake, auth/permission denial, message shapes and group broadcasts; test business rules in service tests.
- HTTP/API tests and consumer tests that touch the DB need PostgreSQL; channel-layer tests need Redis unless they override `CHANNEL_LAYERS` with `InMemoryChannelLayer`.

## Commands

```bash
uv run pytest
uv run pytest apps/items/tests/test_item_services.py -q
uv run pytest apps/items/tests/test_item_api.py::test_create_item -q
uv run pytest -x -q                    # stop on first failure
uv run ruff check .
uv run ruff format .
```
