from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device
from common.exceptions import AuthenticationError


def _make_device_and_tokens(user, device_id="device-1"):
    device = Device.objects.create(user=user, device_id=device_id, created_by=user, updated_by=user)
    tokens = issue_tokens_for_device(user=user, device=device)
    return device, tokens


@pytest.mark.django_db
def test_protected_endpoint_without_token_returns_401_envelope(api_client, user):
    res = api_client.get("/api/v1/users/")
    assert res.status_code == 401
    body = res.json()
    assert body["error"] is True
    assert body["Message"]
    assert body["data"] == []


@pytest.mark.django_db
def test_valid_device_bound_token_allows_access(api_client, user):
    device, tokens = _make_device_and_tokens(user)
    res = api_client.get(
        "/api/v1/users/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
        HTTP_X_DEVICE_ID=device.device_id,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert [row["email"] for row in body["data"]["results"]] == [user.email]
    assert body["data"]["pagination"]["count"] == 1


@pytest.mark.django_db
def test_middleware_returns_403_for_missing_or_wrong_device(api_client, user):
    device, tokens = _make_device_and_tokens(user)

    missing = api_client.get(
        "/api/v1/users/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
    )
    assert missing.status_code == 403
    assert missing.json() == {
        "error": True,
        "Message": "Device information missing.",
        "data": [],
    }

    wrong = api_client.get(
        "/api/v1/users/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
        HTTP_X_DEVICE_ID="other-device",
    )
    assert wrong.status_code == 403
    assert wrong.json()["error"] is True
    assert wrong.json()["Message"] == "Device is not recognized."
    assert wrong.json()["data"] == []


@pytest.mark.django_db
def test_middleware_returns_403_for_expired_token(api_client, user):
    device, _ = _make_device_and_tokens(user)
    refresh = RefreshToken.for_user(user)
    refresh["device_id"] = str(device.id)
    access = refresh.access_token
    access.payload["exp"] = int((timezone.now() - timedelta(minutes=1)).timestamp())
    expired = str(access)

    res = api_client.get(
        "/api/v1/users/",
        HTTP_AUTHORIZATION=f"Bearer {expired}",
        HTTP_X_DEVICE_ID=device.device_id,
    )
    assert res.status_code == 403
    body = res.json()
    assert body["error"] is True
    assert body["Message"]
    assert body["data"] == []


@pytest.mark.django_db
def test_middleware_rejects_refresh_token_as_access_token(api_client, user):
    device, tokens = _make_device_and_tokens(user)
    res = api_client.get(
        "/api/v1/users/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['refresh']}",
        HTTP_X_DEVICE_ID=device.device_id,
    )
    assert res.status_code == 403
    assert res.json()["error"] is True


@pytest.mark.django_db
def test_soft_deleted_device_revokes_token(api_client, user):
    device, tokens = _make_device_and_tokens(user)
    device.delete()
    res = api_client.get(
        "/api/v1/users/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
        HTTP_X_DEVICE_ID=device.device_id,
    )
    assert res.status_code == 403
    assert res.json()["Message"] == "Device is not recognized."


@pytest.mark.django_db
def test_soft_deleted_user_token_is_rejected(api_client, user):
    device, tokens = _make_device_and_tokens(user)
    user.delete()
    res = api_client.get(
        "/api/v1/users/",
        HTTP_AUTHORIZATION=f"Bearer {tokens['access']}",
        HTTP_X_DEVICE_ID=device.device_id,
    )
    assert res.status_code == 403
    assert res.json()["Message"] == "User not found or inactive."


@pytest.mark.django_db
def test_auth_endpoints_are_exempt_from_token_middleware(api_client, user):
    device, _ = _make_device_and_tokens(user)
    res = api_client.post(
        "/api/v1/auth/login/",
        {
            "email": user.email,
            "password": "Str0ng-Passw0rd!42",
            "device_id": device.device_id,
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer not-a-valid-token",
    )
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert body["data"]["otp_required"] is False


def test_authenticate_access_token_rejects_malformed():
    with pytest.raises(AuthenticationError):
        from apps.auth.services.tokens import authenticate_access_token

        authenticate_access_token(token="not-a-token", device_identifier="x")
