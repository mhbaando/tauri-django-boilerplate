import pytest
from django.contrib.auth.models import Permission
from rest_framework.test import APIClient

from apps.audit.models import AuditLog, ErrorLog
from apps.users.models import User

PASSWORD = "Str0ng-Passw0rd!42"


def _staff_client():
    staff = User.objects.create_user(
        email="audit-admin@example.com",
        password=PASSWORD,
        is_staff=True,
    )
    staff.user_permissions.set(Permission.objects.all())
    client = APIClient()
    client.force_authenticate(staff)
    return client, staff


@pytest.mark.django_db
def test_audit_and_error_endpoints_are_staff_only(api_client, user):
    for path in ("/api/v1/audit/logs/", "/api/v1/audit/errors/"):
        res = api_client.get(path)
        assert res.status_code == 401
        assert res.json()["error"] is True

    no_permissions = User.objects.create_user(
        email="no-perms@example.com",
        password=PASSWORD,
    )
    non_staff = APIClient()
    non_staff.force_authenticate(no_permissions)
    for path in ("/api/v1/audit/logs/", "/api/v1/audit/errors/"):
        res = non_staff.get(path)
        assert res.status_code == 403
        assert res.json()["error"] is True
        assert res.json()["data"] == []


@pytest.mark.django_db
def test_staff_can_read_and_filter_audit_and_error_logs(authed_client, user):
    # Generate one API error + audit records.
    authed_client.post(
        "/api/v1/users/",
        {"email": user.email, "password": PASSWORD},
        format="json",
    )
    AuditLog.objects.create(
        action="custom.event", outcome="success", actor=user, actor_email=user.email
    )
    ErrorLog.objects.create(error_type="domain_error", message="custom error", status_code=409)

    staff_client, _staff = _staff_client()

    logs = staff_client.get("/api/v1/audit/logs/?action=custom.event&page_size=10")
    assert logs.status_code == 200
    body = logs.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    assert len(body["data"]["results"]) == 1
    assert body["data"]["results"][0]["action"] == "custom.event"
    assert body["data"]["pagination"]["count"] == 1

    by_actor = staff_client.get(f"/api/v1/audit/logs/?actor_email={user.email}")
    assert by_actor.status_code == 200
    assert by_actor.json()["data"]["results"]

    errors = staff_client.get("/api/v1/audit/errors/?error_type=domain_error&status_code=409")
    assert errors.status_code == 200
    error_data = errors.json()["data"]["results"]
    assert any(row["message"] == "custom error" for row in error_data)

    detail = staff_client.get(f"/api/v1/audit/logs/{logs.json()['data']['results'][0]['id']}/")
    assert detail.status_code == 200
    assert detail.json()["data"]["action"] == "custom.event"


@pytest.mark.django_db
def test_audit_log_endpoints_are_read_only(authed_client):
    staff_client, _staff = _staff_client()
    res = staff_client.post(
        "/api/v1/audit/logs/",
        {"action": "fake"},
        format="json",
    )
    assert res.status_code == 405
    assert res.json()["error"] is True
    assert res.json()["data"] == []

    res = staff_client.get("/api/v1/audit/logs/?page_size=1")
    assert res.status_code == 200
    assert len(res.json()["data"]["results"]) == 1
    first_id = res.json()["data"]["results"][0]["id"]
    delete_res = staff_client.delete(f"/api/v1/audit/logs/{first_id}/")
    assert delete_res.status_code == 405
    assert delete_res.json()["error"] is True
