import json

import pytest
from django.test import RequestFactory

from apps.audit.middleware import RequestAuditMiddleware
from apps.audit.models import AuditLog, ErrorLog
from apps.audit.services.audit import record_audit, sanitize_data
from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device
from apps.security.services.blocklist import block_device, unblock_entry
from apps.users.models import User

PASSWORD = "Str0ng-Passw0rd!42"


def _make_device_and_tokens(user):
    device = Device.objects.create(
        user=user,
        device_id="device-1",
        created_by=user,
        updated_by=user,
    )
    return device, issue_tokens_for_device(user=user, device=device)


@pytest.mark.django_db
def test_unauthorized_request_logs_audit_and_single_error(api_client, user):
    res = api_client.get("/api/v1/users/")
    assert res.status_code == 401
    request_id = res.headers["X-Request-ID"]
    assert request_id

    audit = AuditLog.objects.filter(action="http.request", path="/api/v1/users/").first()
    assert audit is not None
    assert str(audit.request_id) == request_id
    assert audit.method == "GET"
    assert audit.status_code == 401
    assert audit.outcome == "failure"
    assert audit.actor is None

    errors = ErrorLog.objects.filter(request_id=request_id)
    assert errors.count() == 1
    error = errors.first()
    assert error.error_type == ErrorLog.ErrorType.AUTHENTICATION
    assert error.status_code == 401
    assert error.path == "/api/v1/users/"
    assert error.method == "GET"
    assert error.traceback


@pytest.mark.django_db
def test_authenticated_jwt_request_audit_contains_actor_and_device(api_client, user):
    device, tokens = _make_device_and_tokens(user)
    res = api_client.get(
        "/api/v1/users/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
        HTTP_X_DEVICE_ID="device-1",
        HTTP_X_DEVICE_IP="10.0.0.21",
        HTTP_X_DEVICE_MAC="aa:bb:cc:dd:ee:ff",
        HTTP_X_DEVICE_OS="linux",
        HTTP_X_DEVICE_OS_VERSION="6.8.0",
        HTTP_X_APP_VERSION="0.1.0",
    )
    assert res.status_code == 200
    audit = AuditLog.objects.filter(
        action="http.request",
        path="/api/v1/users/",
        status_code=200,
    ).first()
    assert audit is not None
    assert audit.actor == user
    assert audit.actor_email == user.email
    assert audit.device_id == "device-1"
    assert audit.device_ip == "10.0.0.21"
    assert audit.mac_address == "AA:BB:CC:DD:EE:FF"
    assert audit.os == "linux"
    assert audit.os_version == "6.8.0"
    assert audit.app_version == "0.1.0"
    assert audit.ip_address == "127.0.0.1"
    assert audit.duration_ms is not None
    assert str(audit.request_id) == res.headers["X-Request-ID"]


@pytest.mark.django_db
def test_user_update_audit_records_before_after_changes(authed_client, user):
    res = authed_client.patch(
        f"/api/v1/users/{user.id}/",
        {"first_name": "Updated", "phone": "123456"},
        format="json",
    )
    assert res.status_code == 200

    audit = AuditLog.objects.filter(action="user.updated", target_id=str(user.id)).first()
    assert audit is not None
    assert audit.actor == user
    assert audit.outcome == "success"
    assert audit.path == f"/api/v1/users/{user.id}/"
    assert audit.method == "PATCH"
    assert audit.status_code == 200
    assert audit.changes["before"]["first_name"] == "Test"
    assert audit.changes["after"]["first_name"] == "Updated"
    assert audit.changes["after"]["phone"] == "123456"
    assert "password" not in json.dumps(audit.changes)
    assert audit.metadata["fields"] == ["first_name", "phone"]


@pytest.mark.django_db
def test_user_create_and_delete_are_audited(authed_client, user):
    create_res = authed_client.post(
        "/api/v1/users/",
        {
            "email": "created-audit@example.com",
            "password": PASSWORD,
            "first_name": "Created",
        },
        format="json",
    )
    assert create_res.status_code == 201
    created_id = create_res.json()["data"]["id"]
    created_audit = AuditLog.objects.filter(
        action="user.created",
        target_id=created_id,
    ).first()
    assert created_audit is not None
    assert created_audit.actor == user
    assert created_audit.changes["after"]["email"] == "created-audit@example.com"
    assert "password" not in json.dumps(created_audit.changes)

    delete_res = authed_client.delete(f"/api/v1/users/{created_id}/")
    assert delete_res.status_code == 200
    delete_audit = AuditLog.objects.filter(
        action="user.deleted",
        target_id=created_id,
    ).first()
    assert delete_audit is not None
    assert delete_audit.changes["after"] == {"is_deleted": True}


@pytest.mark.django_db
def test_security_block_and_unblock_are_audited(user):
    actor = User.objects.create_user(
        email="audit-staff@example.com",
        password=PASSWORD,
        is_staff=True,
    )
    entry = block_device(device_id="blocked-device", reason="lost", actor=actor)
    block_audit = AuditLog.objects.filter(
        action="security.block",
        target_type="device",
        target_id="blocked-device",
    ).first()
    assert block_audit is not None
    assert block_audit.actor == actor
    assert block_audit.metadata["reason"] == "lost"

    unblock_entry(entry=entry, actor=actor)
    unblock_audit = AuditLog.objects.filter(
        action="security.unblock",
        target_type="device",
        target_id="blocked-device",
    ).first()
    assert unblock_audit is not None
    assert unblock_audit.actor == actor


@pytest.mark.django_db
def test_domain_conflict_logs_error_with_traceback_and_no_duplicate(authed_client, user):
    res = authed_client.post(
        "/api/v1/users/",
        {"email": user.email, "password": PASSWORD},
        format="json",
    )
    assert res.status_code == 409
    request_id = res.headers["X-Request-ID"]
    errors = ErrorLog.objects.filter(request_id=request_id)
    assert errors.count() == 1
    error = errors.first()
    assert error.error_type == ErrorLog.ErrorType.DOMAIN_ERROR
    assert error.status_code == 409
    assert error.message == "An account with this email already exists."
    assert error.exception_class == "common.exceptions.ConflictError"
    assert "ConflictError" in error.traceback
    assert error.actor == user
    assert error.path == "/api/v1/users/"


@pytest.mark.django_db
def test_unhandled_exception_logged_by_audit_middleware(user):
    request = RequestFactory().post("/api/v1/explode/", data={"x": "1"})

    def boom(_request):
        raise RuntimeError("boom")

    middleware = RequestAuditMiddleware(boom)
    with pytest.raises(RuntimeError, match="boom"):
        middleware(request)

    error = ErrorLog.objects.filter(error_type=ErrorLog.ErrorType.UNHANDLED).first()
    assert error is not None
    assert error.status_code == 500
    assert error.message == "boom"
    assert error.path == "/api/v1/explode/"
    assert error.method == "POST"
    assert "RuntimeError: boom" in error.traceback

    audit = AuditLog.objects.filter(action="http.request", path="/api/v1/explode/").first()
    assert audit is not None
    assert audit.status_code == 500
    assert audit.outcome == "failure"


@pytest.mark.django_db
def test_sanitize_data_redacts_sensitive_keys_and_single_line_message():
    cleaned = sanitize_data(
        {
            "password": "secret",
            "nested": {"refresh_token": "tok", "email": "a@example.com"},
            "items": [{"otp": "123456"}, {"code": "999999"}, {"device_id": "d1"}],
            "first_name": "Test",
        }
    )
    assert cleaned["password"] == "***"
    assert cleaned["nested"]["refresh_token"] == "***"
    assert cleaned["nested"]["email"] == "a@example.com"
    assert cleaned["items"][0]["otp"] == "***"
    assert cleaned["items"][1]["code"] == "***"
    assert cleaned["items"][2]["device_id"] == "d1"
    assert cleaned["first_name"] == "Test"

    audit = record_audit(action="test", message="line1\nline2\r\nline3", metadata={"token": "x"})
    assert audit is not None
    assert audit.message == "line1 line2 line3"
    assert audit.metadata["token"] == "***"


@pytest.mark.django_db
def test_device_fingerprint_headers_are_logged_on_public_and_error_requests(api_client):
    res = api_client.post(
        "/api/v1/auth/login/",
        {
            "email": "nobody@example.com",
            "password": "wrong",
            "device_id": "device-header-test",
        },
        format="json",
        HTTP_X_DEVICE_ID="device-header-test",
        HTTP_X_DEVICE_IP="192.168.50.20",
        HTTP_X_DEVICE_MAC="aa:bb:cc:dd:ee:ff",
        HTTP_X_DEVICE_OS="macos",
        HTTP_X_DEVICE_OS_VERSION="26.6.2",
        HTTP_X_APP_VERSION="0.1.0",
    )
    assert res.status_code == 401

    audit = AuditLog.objects.filter(
        action="http.request",
        path="/api/v1/auth/login/",
        status_code=401,
    ).first()
    error = ErrorLog.objects.filter(
        path="/api/v1/auth/login/",
        status_code=401,
    ).first()
    assert audit is not None
    assert error is not None
    for entry in (audit, error):
        assert entry.device_id == "device-header-test"
        assert entry.device_ip == "192.168.50.20"
        assert entry.mac_address == "AA:BB:CC:DD:EE:FF"
        assert entry.os == "macos"
        assert entry.os_version == "26.6.2"
        assert entry.app_version == "0.1.0"
        assert entry.ip_address == "127.0.0.1"


@pytest.mark.django_db
def test_invalid_device_ip_header_is_ignored_in_logs(api_client):
    res = api_client.get(
        "/api/v1/users/",
        HTTP_X_DEVICE_ID="device-invalid-ip",
        HTTP_X_DEVICE_IP="not-an-ip",
    )
    assert res.status_code == 401
    audit = AuditLog.objects.filter(
        action="http.request",
        path="/api/v1/users/",
        status_code=401,
    ).first()
    assert audit is not None
    assert audit.device_id == "device-invalid-ip"
    assert audit.device_ip is None


@pytest.mark.django_db
def test_cached_authenticated_get_keeps_actor_and_device_in_audit(api_client, user):
    device, tokens = _make_device_and_tokens(user)
    headers = {
        "HTTP_AUTHORIZATION": f"Bearer {tokens['access']}",
        "HTTP_X_DEVICE_ID": "device-1",
        "HTTP_X_DEVICE_IP": "10.0.0.21",
        "HTTP_X_DEVICE_MAC": "aa:bb:cc:dd:ee:ff",
    }
    first = api_client.get("/api/v1/users/", **headers)
    assert first.status_code == 200
    second = api_client.get("/api/v1/users/", **headers)
    assert second.status_code == 200
    assert second.headers.get("X-Cache") == "HIT"

    audits = list(
        AuditLog.objects.filter(
            action="http.request", path="/api/v1/users/", status_code=200
        ).order_by("-created_at")[:2]
    )
    assert len(audits) == 2
    assert all(a.actor == user for a in audits)
    assert all(a.actor_email == user.email for a in audits)
    assert all(a.device_id == "device-1" for a in audits)


@pytest.mark.django_db
def test_viewing_error_logs_is_audited_and_not_cached(api_client, user):
    device, tokens = _make_device_and_tokens(user)
    headers = {
        "HTTP_AUTHORIZATION": f"Bearer {tokens['access']}",
        "HTTP_X_DEVICE_ID": "device-1",
    }
    first = api_client.get("/api/v1/audit/errors/", **headers)
    second = api_client.get("/api/v1/audit/errors/", **headers)
    assert first.status_code == 200
    assert second.status_code == 200
    assert first.headers.get("X-Cache") is None
    assert second.headers.get("X-Cache") is None

    audits = list(
        AuditLog.objects.filter(
            action="http.request", path="/api/v1/audit/errors/", status_code=200
        ).order_by("-created_at")[:2]
    )
    assert len(audits) == 2
    assert all(a.actor == user for a in audits)
    assert all(a.actor_email == user.email for a in audits)
