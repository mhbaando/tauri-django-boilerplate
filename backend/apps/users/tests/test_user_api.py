import io
import json
import re

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.users.models import User


def _png_file(name: str = "avatar.png") -> SimpleUploadedFile:
    buffer = io.BytesIO()
    Image.new("RGB", (2, 2), color=(255, 0, 0)).save(buffer, format="PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


def _assert_success(res, status_code: int = 200):
    assert res.status_code == status_code, res.data
    body = res.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    assert "data" in body
    return body["data"]


def _assert_error(res, status_code: int):
    assert res.status_code == status_code, res.data
    body = res.json()
    assert body["error"] is True
    assert isinstance(body["Message"], str) and body["Message"]
    assert body["data"] == []
    return body


@pytest.mark.django_db
def test_users_endpoints_use_default_is_authenticated_permission(api_client):
    res = api_client.get("/api/v1/users/")
    _assert_error(res, 401)

    res = api_client.post(
        "/api/v1/users/",
        {"email": "new@example.com", "password": "Str0ng-Passw0rd!42"},
        format="json",
    )
    _assert_error(res, 401)


@pytest.mark.django_db
def test_list_users(authed_client, user):
    res = authed_client.get("/api/v1/users/")
    data = _assert_success(res)
    assert [row["email"] for row in data["results"]] == [user.email]
    assert data["count"] == 1
    assert set(data) == {"count", "results"}


@pytest.mark.django_db
def test_create_user(authed_client, user):
    res = authed_client.post(
        "/api/v1/users/",
        {
            "email": "new@example.com",
            "password": "Str0ng-Passw0rd!42",
            "first_name": "New",
            "last_name": "Person",
            "phone": " +1 555 0100 ",
        },
        format="json",
    )
    data = _assert_success(res, 201)
    assert data["email"] == "new@example.com"
    assert data["full_name"] == "New Person"
    assert data["phone"] == "+1 555 0100"
    assert "password" not in data

    created = User.objects.get(email="new@example.com")
    assert created.check_password("Str0ng-Passw0rd!42")
    assert created.created_by == user
    assert created.updated_by == user


@pytest.mark.django_db
def test_create_user_duplicate_email_returns_409(authed_client, user):
    res = authed_client.post(
        "/api/v1/users/",
        {"email": user.email, "password": "Str0ng-Passw0rd!42"},
        format="json",
    )
    body = _assert_error(res, 409)
    assert body["Message"] == "An account with this email already exists."


@pytest.mark.django_db
def test_create_user_weak_password_returns_400(authed_client):
    res = authed_client.post(
        "/api/v1/users/",
        {"email": "weak@example.com", "password": "123"},
        format="json",
    )
    _assert_error(res, 400)


@pytest.mark.django_db
def test_create_user_invalid_email_returns_400_envelope(authed_client):
    res = authed_client.post(
        "/api/v1/users/",
        {"email": "not-an-email", "password": "Str0ng-Passw0rd!42"},
        format="json",
    )
    body = _assert_error(res, 400)
    assert "email" in body["Message"].lower()


@pytest.mark.django_db
def test_retrieve_user(authed_client, user):
    res = authed_client.get(f"/api/v1/users/{user.id}/")
    data = _assert_success(res)
    assert data["email"] == user.email


@pytest.mark.django_db
def test_update_user(authed_client, user):
    res = authed_client.patch(
        f"/api/v1/users/{user.id}/",
        {"first_name": "Updated", "phone": " +1 555 0100 "},
        format="json",
    )
    data = _assert_success(res)
    assert data["first_name"] == "Updated"
    assert data["phone"] == "+1 555 0100"
    user.refresh_from_db()
    assert user.updated_by == user


@pytest.mark.django_db
def test_update_user_duplicate_email_returns_409(authed_client, user):
    User.objects.create_user(email="taken@example.com", password="Str0ng-Passw0rd!42")
    res = authed_client.patch(
        f"/api/v1/users/{user.id}/",
        {"email": "taken@example.com"},
        format="json",
    )
    body = _assert_error(res, 409)
    assert body["Message"] == "An account with this email already exists."


@pytest.mark.django_db
def test_update_user_photo(authed_client, user, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    res = authed_client.patch(
        f"/api/v1/users/{user.id}/",
        {"photo": _png_file()},
        format="multipart",
    )
    data = _assert_success(res)
    user.refresh_from_db()
    assert user.photo.name.startswith("users/photos/")
    assert user.photo.name.endswith(".png")
    assert (tmp_path / user.photo.name).exists()
    assert data["photo"].endswith(user.photo.url)


@pytest.mark.django_db
def test_delete_user_soft_deletes(authed_client, user):
    target = User.objects.create_user(email="target@example.com", password="Str0ng-Passw0rd!42")
    res = authed_client.delete(f"/api/v1/users/{target.id}/")
    data = _assert_success(res)
    assert data == []
    assert not User.objects.filter(pk=target.pk).exists()
    deleted = User.all_objects.get(pk=target.pk)
    assert deleted.is_deleted is True
    assert deleted.updated_by == user

    res = authed_client.get(f"/api/v1/users/{target.id}/")
    _assert_error(res, 404)


@pytest.mark.django_db
def test_change_user_password_requires_old_password_and_updates(authed_client, user):
    target = User.objects.create_user(email="pw-target@example.com", password="Old-Passw0rd!42")

    missing_old = authed_client.post(
        f"/api/v1/users/{target.id}/change-password/",
        {"new_password": "N3w-Str0ng-Pass!84", "confirm_password": "N3w-Str0ng-Pass!84"},
        format="json",
    )
    _assert_error(missing_old, 400)

    wrong_old = authed_client.post(
        f"/api/v1/users/{target.id}/change-password/",
        {
            "old_password": "Not-The-Password!99",
            "new_password": "N3w-Str0ng-Pass!84",
            "confirm_password": "N3w-Str0ng-Pass!84",
        },
        format="json",
    )
    body = _assert_error(wrong_old, 400)
    assert body["Message"] == "Current password is incorrect."
    target.refresh_from_db()
    assert target.check_password("Old-Passw0rd!42")

    weak = authed_client.post(
        f"/api/v1/users/{target.id}/change-password/",
        {
            "old_password": "Old-Passw0rd!42",
            "new_password": "short",
            "confirm_password": "short",
        },
        format="json",
    )
    _assert_error(weak, 400)

    mismatch = authed_client.post(
        f"/api/v1/users/{target.id}/change-password/",
        {
            "old_password": "Old-Passw0rd!42",
            "new_password": "N3w-Str0ng-Pass!84",
            "confirm_password": "Other-Pass!99",
        },
        format="json",
    )
    _assert_error(mismatch, 400)

    res = authed_client.post(
        f"/api/v1/users/{target.id}/change-password/",
        {
            "old_password": "Old-Passw0rd!42",
            "new_password": "N3w-Str0ng-Pass!84",
            "confirm_password": "N3w-Str0ng-Pass!84",
        },
        format="json",
    )
    _assert_success(res)
    target.refresh_from_db()
    assert target.check_password("N3w-Str0ng-Pass!84")
    assert not target.check_password("Old-Passw0rd!42")


@pytest.mark.django_db
def test_admin_reset_password_generates_random_password_and_emails_it(
    authed_client, user, mailoutbox
):
    target = User.objects.create_user(email="reset-target@example.com", password="Old-Passw0rd!42")
    res = authed_client.post(f"/api/v1/users/{target.id}/reset-password/", format="json")
    data = _assert_success(res)
    assert data == {"reset": True, "channel": "email"}
    assert len(mailoutbox) == 1
    assert target.email in mailoutbox[0].to
    match = re.search(r"new temporary password is: (\S+)", mailoutbox[0].body)
    assert match, mailoutbox[0].body
    new_password = match.group(1)
    target.refresh_from_db()
    assert target.check_password(new_password)
    assert not target.check_password("Old-Passw0rd!42")
    assert target.updated_by == user


@pytest.mark.django_db
def test_admin_reset_password_uses_whatsapp_channel(
    authed_client, user, settings, mailoutbox, monkeypatch
):
    target = User.objects.create_user(
        email="reset-whatsapp@example.com",
        password="Old-Passw0rd!42",
        phone="+1 555 0100",
    )
    settings.PASSWORD_RESET_DELIVERY_CHANNEL = "whatsapp"
    settings.WHATSAPP_ACCESS_TOKEN = "test-access-token"
    settings.WHATSAPP_PHONE_NUMBER_ID = "1234567890"
    sent: dict = {}

    class DummyResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return b'{"messages":[{"id":"wamid.test"}]}'

    def fake_urlopen(request, timeout=None):
        sent["url"] = request.full_url
        sent["headers"] = {key.lower(): value for key, value in request.header_items()}
        sent["payload"] = json.loads(request.data.decode("utf-8"))
        sent["timeout"] = timeout
        return DummyResponse()

    monkeypatch.setattr("common.notifications.urllib.request.urlopen", fake_urlopen)

    res = authed_client.post(f"/api/v1/users/{target.id}/reset-password/", format="json")
    data = _assert_success(res)
    assert data == {"reset": True, "channel": "whatsapp"}
    assert len(mailoutbox) == 0
    assert sent["url"] == "https://graph.facebook.com/v22.0/1234567890/messages"
    assert sent["headers"]["authorization"] == "Bearer test-access-token"
    assert sent["payload"]["messaging_product"] == "whatsapp"
    assert sent["payload"]["to"] == "15550100"
    message = sent["payload"]["text"]["body"]
    match = re.search(r"new temporary password is: (\S+)", message)
    assert match, message
    target.refresh_from_db()
    assert target.check_password(match.group(1))
    assert not target.check_password("Old-Passw0rd!42")


@pytest.mark.django_db
def test_admin_reset_password_rolls_back_when_channel_delivery_fails(authed_client, user, settings):
    target = User.objects.create_user(email="reset-fail@example.com", password="Old-Passw0rd!42")
    settings.PASSWORD_RESET_DELIVERY_CHANNEL = "unsupported"
    res = authed_client.post(f"/api/v1/users/{target.id}/reset-password/", format="json")
    _assert_error(res, 400)
    target.refresh_from_db()
    assert target.check_password("Old-Passw0rd!42")
