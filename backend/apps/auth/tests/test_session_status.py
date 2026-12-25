import pytest

from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device
from apps.security.services.blocklist import block_device

PASSWORD = "Str0ng-Passw0rd!42"


def _tokens_for_device(user, device_id: str):
    device = Device.objects.create(
        user=user,
        device_id=device_id,
        created_by=user,
        updated_by=user,
    )
    return device, issue_tokens_for_device(user=user, device=device)


@pytest.mark.django_db
def test_session_status_requires_no_auth_for_unauthenticated_device(api_client):
    res = api_client.get(
        "/api/v1/auth/session/status/",
        HTTP_X_DEVICE_ID="boot-check-device",
    )
    assert res.status_code == 200
    assert res.json()["error"] is False
    assert res.json()["data"] == {"authenticated": False}


@pytest.mark.django_db
def test_session_status_validates_device_bound_access_token(api_client, user):
    device, tokens = _tokens_for_device(user, "boot-valid-device")

    res = api_client.get(
        "/api/v1/auth/session/status/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
        HTTP_X_DEVICE_ID=device.device_id,
    )
    assert res.status_code == 200
    assert res.json()["data"] == {
        "authenticated": True,
        "device_id": "boot-valid-device",
    }


@pytest.mark.django_db
def test_session_status_returns_false_for_invalid_or_mismatched_token(api_client, user):
    device, tokens = _tokens_for_device(user, "boot-token-device")

    invalid = api_client.get(
        "/api/v1/auth/session/status/",
        HTTP_AUTHORIZATION="Bearer not-a-token",
        HTTP_X_DEVICE_ID=device.device_id,
    )
    assert invalid.status_code == 200
    assert invalid.json()["data"] == {"authenticated": False}

    wrong_device = api_client.get(
        "/api/v1/auth/session/status/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
        HTTP_X_DEVICE_ID="other-device",
    )
    assert wrong_device.status_code == 200
    assert wrong_device.json()["data"] == {"authenticated": False}


@pytest.mark.django_db
def test_session_status_blocked_device_returns_access_denied(api_client, user):
    device, tokens = _tokens_for_device(user, "boot-blocked-device")
    block_device(device_id=device.device_id, reason="test")

    res = api_client.get(
        "/api/v1/auth/session/status/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
        HTTP_X_DEVICE_ID=device.device_id,
    )
    assert res.status_code == 403
    assert res.json() == {"error": True, "Message": "Access denied.", "data": []}
