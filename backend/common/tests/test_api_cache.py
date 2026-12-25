from io import StringIO

import pytest
from django.conf import settings
from django.contrib.auth.models import Permission
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device
from apps.permissions.services.groups import (
    add_user_to_group,
    create_group,
    set_group_permissions,
)
from apps.security.services.blocklist import block_device
from apps.users.models import User
from apps.users.services.user import create_user, delete_user, update_user

PASSWORD = "Str0ng-Passw0rd!42"


def _device_and_headers(user, device_id="cache-device"):
    device = Device.objects.create(
        user=user,
        device_id=device_id,
        created_by=user,
        updated_by=user,
    )
    tokens = issue_tokens_for_device(user=user, device=device)
    return device, {
        "HTTP_AUTHORIZATION": f"Bearer {tokens['access']}",
        "HTTP_X_DEVICE_ID": device_id,
    }


def _grant_all(user):
    user.user_permissions.set(Permission.objects.all())
    return user


@pytest.mark.django_db
def test_cache_uses_redis_backend_and_no_cache_models():
    assert settings.CACHES["default"]["BACKEND"] == "django.core.cache.backends.redis.RedisCache"
    assert (
        settings.REST_FRAMEWORK["DEFAULT_PAGINATION_CLASS"] == "common.pagination.DefaultPagination"
    )
    assert settings.API_PAGE_SIZE == 20
    assert settings.API_MAX_PAGE_SIZE == 100


@pytest.mark.django_db
def test_response_cache_hits_miss_and_filter_pagination_key(user):
    client = APIClient()
    _device, headers = _device_and_headers(user)
    create_user(email="extra1@example.com", password=PASSWORD)
    create_user(email="extra2@example.com", password=PASSWORD)

    first = client.get("/api/v1/users/?page=1&page_size=2", **headers)
    assert first.status_code == 200
    assert first.headers["X-Cache"] == "MISS"
    payload = first.json()["data"]
    assert len(payload["results"]) == 2
    assert payload["pagination"]["count"] == 3
    assert payload["pagination"]["page"] == 1
    assert payload["pagination"]["page_size"] == 2
    assert payload["pagination"]["pages"] == 2
    assert payload["pagination"]["next"] is not None
    assert payload["pagination"]["previous"] is None

    second = client.get("/api/v1/users/?page=1&page_size=2", **headers)
    assert second.status_code == 200
    assert second.headers["X-Cache"] == "HIT"
    assert second.json() == first.json()

    # Different pagination is a different cache entry.
    page_two = client.get("/api/v1/users/?page=2&page_size=2", **headers)
    assert page_two.status_code == 200
    assert page_two.headers["X-Cache"] == "MISS"
    assert len(page_two.json()["data"]["results"]) == 1

    # Different query-string order still maps to the same cache key.
    reordered = client.get("/api/v1/users/?page_size=2&page=1", **headers)
    assert reordered.headers["X-Cache"] == "HIT"

    # Filters are part of the cache key.
    filtered = client.get(
        "/api/v1/permissions/catalog/?app_label=users&page_size=2&page=1",
        **headers,
    )
    assert filtered.status_code == 200
    assert filtered.headers["X-Cache"] == "MISS"
    results = filtered.json()["data"]["results"]
    assert results and all(row["app_label"] == "users" for row in results)
    assert filtered.json()["data"]["pagination"]["page_size"] == 2

    assert (
        client.get(
            "/api/v1/permissions/catalog/?app_label=users&page_size=2&page=1",
            **headers,
        ).headers["X-Cache"]
        == "HIT"
    )

    other_filter = client.get(
        "/api/v1/permissions/catalog/?app_label=auth&page_size=2&page=1",
        **headers,
    )
    assert other_filter.status_code == 200
    assert other_filter.headers["X-Cache"] == "MISS"
    assert all(row["app_label"] == "auth" for row in other_filter.json()["data"]["results"])


@pytest.mark.django_db
def test_cache_invalidates_when_data_updated_or_deleted(user):
    client = APIClient()
    _device, headers = _device_and_headers(user)
    target = create_user(email="cache-target@example.com", password=PASSWORD)
    url = "/api/v1/users/"

    first = client.get(url, **headers)
    assert first.status_code == 200
    assert first.headers["X-Cache"] == "MISS"
    assert client.get(url, **headers).headers["X-Cache"] == "HIT"

    # Update via service -> User post_save signal invalidates users namespace.
    update_user(user=target, actor=user, first_name="UpdatedNow")
    after_update = client.get(url, **headers)
    assert after_update.status_code == 200
    assert after_update.headers["X-Cache"] == "MISS"
    rows = after_update.json()["data"]["results"]
    row = next(item for item in rows if item["email"] == "cache-target@example.com")
    assert row["first_name"] == "UpdatedNow"
    assert client.get(url, **headers).headers["X-Cache"] == "HIT"

    # Soft delete via service -> invalidates again.
    delete_user(user=target, actor=user)
    after_delete = client.get(url, **headers)
    assert after_delete.status_code == 200
    assert after_delete.headers["X-Cache"] == "MISS"
    assert all(
        item["email"] != "cache-target@example.com"
        for item in after_delete.json()["data"]["results"]
    )


@pytest.mark.django_db
def test_cache_invalidates_when_permissions_change():
    target = User.objects.create_user(email="cache-perm-user@example.com", password=PASSWORD)
    client = APIClient()
    _device, headers = _device_and_headers(target)
    url = "/api/v1/users/"

    # No permission -> 403, not cached as success.
    assert client.get(url, **headers).status_code == 403

    group = create_group(name="Cache Perm Group")
    set_group_permissions(group=group, permission_names=["users.view_user"])
    add_user_to_group(group=group, user=target)

    allowed = client.get(url, **headers)
    assert allowed.status_code == 200
    assert allowed.headers["X-Cache"] == "MISS"
    assert client.get(url, **headers).headers["X-Cache"] == "HIT"

    # Removing the permission bumps the permission version -> cache miss -> 403.
    set_group_permissions(group=group, permission_names=[])
    revoked = client.get(url, **headers)
    assert revoked.status_code == 403


@pytest.mark.django_db
def test_cache_is_keyed_by_authentication_and_does_not_leak_between_users(
    user, grant_all_permissions
):
    other = _grant_all(User.objects.create_user(email="cache-other@example.com", password=PASSWORD))
    client_a = APIClient()
    _device_a, headers_a = _device_and_headers(user, "device-a")
    _device_b, headers_b = _device_and_headers(other, "device-b")

    assert client_a.get("/api/v1/users/", **headers_a).headers["X-Cache"] == "MISS"
    b_response = client_a.get("/api/v1/users/", **headers_b)
    assert b_response.status_code == 200
    assert b_response.headers["X-Cache"] == "MISS"
    assert client_a.get("/api/v1/users/", **headers_a).headers["X-Cache"] == "HIT"


@pytest.mark.django_db
def test_clear_api_cache_command_invalidates_cache(user):
    client = APIClient()
    _device, headers = _device_and_headers(user)
    url = "/api/v1/users/"
    assert client.get(url, **headers).headers["X-Cache"] == "MISS"
    assert client.get(url, **headers).headers["X-Cache"] == "HIT"

    out = StringIO()
    call_command("clear_api_cache", stdout=out)
    assert "Cleared all API response cache" in out.getvalue()
    assert client.get(url, **headers).headers["X-Cache"] == "MISS"
    assert client.get(url, **headers).headers["X-Cache"] == "HIT"

    out = StringIO()
    call_command("clear_api_cache", "--namespace", "users", stdout=out)
    assert "namespace 'users'" in out.getvalue()
    refreshed = client.get(url, **headers)
    assert refreshed.headers["X-Cache"] == "MISS"


@pytest.mark.django_db
def test_cache_invalidates_blocklist_security_namespace(user):
    client = APIClient()
    device, headers = _device_and_headers(user)
    url = "/api/v1/security/blocklist/?page_size=10"
    first = client.get(url, **headers)
    assert first.status_code == 200
    assert first.headers["X-Cache"] == "MISS"
    assert client.get(url, **headers).headers["X-Cache"] == "HIT"

    block_device(device_id="manually-blocked-other", reason="cache-test")
    after = client.get(url, **headers)
    assert after.status_code == 200
    assert after.headers["X-Cache"] == "MISS"
    assert any(row["value"] == "manually-blocked-other" for row in after.json()["data"]["results"])
