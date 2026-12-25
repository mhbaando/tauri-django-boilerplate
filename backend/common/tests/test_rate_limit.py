import pytest
from django.core.cache import cache
from django.test import RequestFactory, override_settings

from apps.audit.models import AuditLog, ErrorLog
from common.rate_limit.decorators import rate_limit
from common.rate_limit.policies import RateLimitPolicy, parse_rate
from common.rate_limit.scopes import SCOPED_RATE_LIMITS, scope_for_request
from common.rate_limit.services import check_rate_limit


def test_parse_rate_supports_drf_style_periods():
    assert parse_rate("10/min") == (10, 60)
    assert parse_rate("2/s") == (2, 1)
    assert parse_rate("5/h") == (5, 3600)
    with pytest.raises(ValueError):
        parse_rate("bad")


def test_check_rate_limit_fixed_window_and_reset():
    cache.clear()
    policy = RateLimitPolicy(name="unit_test", limit=2, window_seconds=60)

    first = check_rate_limit(policy=policy, identity="device-a", now=120.5)
    second = check_rate_limit(policy=policy, identity="device-a", now=121.0)
    third = check_rate_limit(policy=policy, identity="device-a", now=122.0)

    assert first.allowed and first.remaining == 1
    assert second.allowed and second.remaining == 0
    assert not third.allowed and third.remaining == 0
    assert third.reset_after == 58

    next_window = check_rate_limit(policy=policy, identity="device-a", now=181.0)
    assert next_window.allowed
    assert next_window.remaining == 1


@pytest.mark.django_db
@override_settings(RATE_LIMIT_POLICIES={"global_ip": "2/min", "global_device": "100/min"})
def test_global_ip_limit_applies_to_public_and_returns_retry_headers(api_client):
    for _ in range(2):
        res = api_client.get("/api/v1/users/")
        assert res.status_code == 401

    blocked = api_client.get("/api/v1/users/")
    assert blocked.status_code == 429
    assert blocked.json()["error"] is True
    assert blocked.json()["data"] == []
    assert blocked.json()["Message"].startswith("Too many requests.")
    assert blocked["Retry-After"] == blocked["X-RateLimit-Reset"]
    assert blocked["X-RateLimit-Policy"] == "global_ip"
    assert blocked["X-RateLimit-Limit"] == "2"
    assert blocked["X-RateLimit-Remaining"] == "0"

    audit = AuditLog.objects.filter(path="/api/v1/users/", status_code=429).first()
    error = ErrorLog.objects.filter(path="/api/v1/users/", status_code=429).first()
    assert audit is not None
    assert error is not None


@pytest.mark.django_db
@override_settings(RATE_LIMIT_POLICIES={"global_ip": "100/min", "global_device": "2/min"})
def test_global_device_limit_tracks_device_header_order_independently(api_client):
    headers = {"HTTP_X_DEVICE_ID": "rate-device-a"}
    for _ in range(2):
        res = api_client.get("/api/v1/users/", **headers)
        assert res.status_code == 401

    blocked = api_client.get("/api/v1/users/", **headers)
    assert blocked.status_code == 429
    assert blocked["X-RateLimit-Policy"] == "global_device"

    other = api_client.get("/api/v1/users/", HTTP_X_DEVICE_ID="rate-device-b")
    assert other.status_code == 401


@pytest.mark.django_db
@override_settings(
    RATE_LIMIT_POLICIES={
        "global_ip": "100/min",
        "global_device": "100/min",
    }
)
def test_endpoint_scoped_policy_protects_public_login(api_client, monkeypatch):
    monkeypatch.setitem(SCOPED_RATE_LIMITS, "auth_login", "2/min")
    payload = {"email": "nobody@example.com", "password": "wrong", "device_id": "d1"}
    for _ in range(2):
        res = api_client.post("/api/v1/auth/login/", payload, format="json")
        assert res.status_code == 401

    blocked = api_client.post("/api/v1/auth/login/", payload, format="json")
    assert blocked.status_code == 429
    assert blocked["X-RateLimit-Policy"] == "auth_login"
    assert blocked["X-RateLimit-Limit"] == "2"
    assert blocked["X-RateLimit-Remaining"] == "0"


@pytest.mark.django_db
def test_allowed_api_response_includes_rate_limit_headers(api_client):
    res = api_client.get("/api/v1/auth/session/status/")
    assert res.status_code == 200
    assert res["X-RateLimit-Policy"] == "auth_session_status"
    assert res["X-RateLimit-Limit"] == "30"
    assert res["X-RateLimit-Remaining"] == "29"
    assert int(res["X-RateLimit-Reset"]) >= 1


def test_rate_limit_decorator_sets_scope():
    @rate_limit("custom_scope")
    def sample_view(request):
        return None

    assert sample_view.rate_limit_scope == "custom_scope"


def test_scope_for_request_resolves_view_class_attribute():
    request = RequestFactory().get("/api/v1/auth/login/")
    assert scope_for_request(request) == "auth_login"

    request_no_scope = RequestFactory().get("/api/v1/users/")
    assert scope_for_request(request_no_scope) is None
