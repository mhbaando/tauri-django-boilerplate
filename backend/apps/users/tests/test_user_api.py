import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.users.models import User


def _png_file(name: str = "avatar.png") -> SimpleUploadedFile:
    buffer = io.BytesIO()
    Image.new("RGB", (2, 2), color=(255, 0, 0)).save(buffer, format="PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


@pytest.mark.django_db
def test_register_api(api_client):
    res = api_client.post(
        "/api/v1/auth/register/",
        {
            "email": "new@example.com",
            "password": "Str0ng-Passw0rd!42",
            "first_name": "New",
            "last_name": "Person",
            "phone": " +1 555 0100 ",
        },
        format="json",
    )
    assert res.status_code == 201, res.data
    data = res.json()
    assert data["user"]["email"] == "new@example.com"
    assert data["user"]["full_name"] == "New Person"
    assert data["user"]["phone"] == "+1 555 0100"
    assert "access" in data and "refresh" in data
    assert User.objects.filter(email="new@example.com").exists()


@pytest.mark.django_db
def test_register_duplicate_email_returns_409(api_client, user):
    res = api_client.post(
        "/api/v1/auth/register/",
        {"email": user.email, "password": "Str0ng-Passw0rd!42"},
        format="json",
    )
    assert res.status_code == 409
    assert res.json()["code"] == "conflict"


@pytest.mark.django_db
def test_register_weak_password_returns_400(api_client):
    res = api_client.post(
        "/api/v1/auth/register/",
        {"email": "weak@example.com", "password": "123"},
        format="json",
    )
    assert res.status_code == 400


@pytest.mark.django_db
def test_me_requires_auth(api_client):
    assert api_client.get("/api/v1/users/me/").status_code == 401


@pytest.mark.django_db
def test_me_get_and_patch(authed_client, user):
    res = authed_client.get("/api/v1/users/me/")
    assert res.status_code == 200
    assert res.json()["email"] == user.email

    res = authed_client.patch(
        "/api/v1/users/me/",
        {"first_name": "Updated", "last_name": "User"},
        format="json",
    )
    assert res.status_code == 200
    assert res.json()["first_name"] == "Updated"
    user.refresh_from_db()
    assert user.updated_by == user


@pytest.mark.django_db
def test_me_patch_duplicate_email_returns_409(authed_client, user):
    User.objects.create_user(email="taken@example.com", password="Str0ng-Passw0rd!42")
    res = authed_client.patch(
        "/api/v1/users/me/",
        {"email": "taken@example.com"},
        format="json",
    )
    assert res.status_code == 409
    assert res.json()["code"] == "conflict"


@pytest.mark.django_db
def test_change_password_flow(authed_client, api_client, user):
    res = authed_client.post(
        "/api/v1/users/me/password/",
        {
            "old_password": "Str0ng-Passw0rd!42",
            "new_password": "N3w-Str0ng-Pass!99",
        },
        format="json",
    )
    assert res.status_code == 204
    user.refresh_from_db()
    assert user.check_password("N3w-Str0ng-Pass!99")

    old_login = api_client.post(
        "/api/v1/auth/token/",
        {"email": user.email, "password": "Str0ng-Passw0rd!42"},
        format="json",
    )
    assert old_login.status_code == 401

    new_login = api_client.post(
        "/api/v1/auth/token/",
        {"email": user.email, "password": "N3w-Str0ng-Pass!99"},
        format="json",
    )
    assert new_login.status_code == 200


@pytest.mark.django_db
def test_change_password_wrong_old_password_returns_400(authed_client, user):
    res = authed_client.post(
        "/api/v1/users/me/password/",
        {"old_password": "wrong", "new_password": "N3w-Str0ng-Pass!99"},
        format="json",
    )
    assert res.status_code == 400
    assert res.json()["code"] == "validation_error"


@pytest.mark.django_db
def test_logout_blacklists_refresh_token(api_client, user):
    tokens = api_client.post(
        "/api/v1/auth/token/",
        {"email": user.email, "password": "Str0ng-Passw0rd!42"},
        format="json",
    ).json()
    res = api_client.post(
        "/api/v1/auth/logout/",
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert res.status_code == 204
    res = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert res.status_code == 401


@pytest.mark.django_db
def test_me_patch_phone(authed_client, user):
    res = authed_client.patch(
        "/api/v1/users/me/",
        {"phone": " +1 555 0100 "},
        format="json",
    )
    assert res.status_code == 200, res.data
    assert res.json()["phone"] == "+1 555 0100"
    user.refresh_from_db()
    assert user.phone == "+1 555 0100"


@pytest.mark.django_db
def test_me_patch_photo(authed_client, user, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    res = authed_client.patch(
        "/api/v1/users/me/",
        {"photo": _png_file()},
        format="multipart",
    )
    assert res.status_code == 200, res.data
    user.refresh_from_db()
    assert user.photo.name.startswith("users/photos/")
    assert user.photo.name.endswith(".png")
    assert (tmp_path / user.photo.name).exists()
    assert res.json()["photo"].endswith(user.photo.url)
