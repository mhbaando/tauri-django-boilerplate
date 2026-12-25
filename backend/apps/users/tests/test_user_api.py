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
def test_users_endpoints_use_default_is_authenticated_permission(api_client):
    assert api_client.get("/api/v1/users/").status_code == 401
    assert (
        api_client.post(
            "/api/v1/users/",
            {"email": "new@example.com", "password": "Str0ng-Passw0rd!42"},
            format="json",
        ).status_code
        == 401
    )


@pytest.mark.django_db
def test_list_users(authed_client, user):
    res = authed_client.get("/api/v1/users/")
    assert res.status_code == 200
    assert [row["email"] for row in res.json()] == [user.email]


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
    assert res.status_code == 201, res.data
    data = res.json()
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
    assert res.status_code == 409
    assert res.json()["code"] == "conflict"


@pytest.mark.django_db
def test_create_user_weak_password_returns_400(authed_client):
    res = authed_client.post(
        "/api/v1/users/",
        {"email": "weak@example.com", "password": "123"},
        format="json",
    )
    assert res.status_code == 400


@pytest.mark.django_db
def test_retrieve_user(authed_client, user):
    res = authed_client.get(f"/api/v1/users/{user.id}/")
    assert res.status_code == 200
    assert res.json()["email"] == user.email


@pytest.mark.django_db
def test_update_user(authed_client, user):
    res = authed_client.patch(
        f"/api/v1/users/{user.id}/",
        {"first_name": "Updated", "phone": " +1 555 0100 "},
        format="json",
    )
    assert res.status_code == 200, res.data
    assert res.json()["first_name"] == "Updated"
    assert res.json()["phone"] == "+1 555 0100"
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
    assert res.status_code == 409
    assert res.json()["code"] == "conflict"


@pytest.mark.django_db
def test_update_user_photo(authed_client, user, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    res = authed_client.patch(
        f"/api/v1/users/{user.id}/",
        {"photo": _png_file()},
        format="multipart",
    )
    assert res.status_code == 200, res.data
    user.refresh_from_db()
    assert user.photo.name.startswith("users/photos/")
    assert user.photo.name.endswith(".png")
    assert (tmp_path / user.photo.name).exists()
    assert res.json()["photo"].endswith(user.photo.url)


@pytest.mark.django_db
def test_delete_user_soft_deletes(authed_client, user):
    target = User.objects.create_user(email="target@example.com", password="Str0ng-Passw0rd!42")
    res = authed_client.delete(f"/api/v1/users/{target.id}/")
    assert res.status_code == 204
    assert not User.objects.filter(pk=target.pk).exists()
    deleted = User.all_objects.get(pk=target.pk)
    assert deleted.is_deleted is True
    assert deleted.updated_by == user
    assert authed_client.get(f"/api/v1/users/{target.id}/").status_code == 404
