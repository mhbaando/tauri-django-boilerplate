import pytest


@pytest.mark.django_db
def test_obtain_token_with_email(api_client, user):
    res = api_client.post(
        "/api/v1/auth/token/",
        {"email": "TESTUSER@example.com", "password": "Str0ng-Passw0rd!42"},
        format="json",
    )
    assert res.status_code == 200
    data = res.json()
    assert "access" in data
    assert "refresh" in data


@pytest.mark.django_db
def test_bad_credentials_rejected(api_client, user):
    res = api_client.post(
        "/api/v1/auth/token/",
        {"email": user.email, "password": "wrong"},
        format="json",
    )
    assert res.status_code == 401


@pytest.mark.django_db
def test_verify_token(api_client, user):
    access = api_client.post(
        "/api/v1/auth/token/",
        {"email": user.email, "password": "Str0ng-Passw0rd!42"},
        format="json",
    ).json()["access"]
    res = api_client.post("/api/v1/auth/token/verify/", {"token": access}, format="json")
    assert res.status_code == 200


@pytest.mark.django_db
def test_refresh_rotates_and_blacklists_old_token(api_client, user):
    tokens = api_client.post(
        "/api/v1/auth/token/",
        {"email": user.email, "password": "Str0ng-Passw0rd!42"},
        format="json",
    ).json()

    refreshed = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert refreshed.status_code == 200
    assert refreshed.json()["refresh"] != tokens["refresh"]

    reused = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert reused.status_code == 401


@pytest.mark.django_db
def test_soft_deleted_user_cannot_get_tokens(api_client, user):
    user.delete()
    res = api_client.post(
        "/api/v1/auth/token/",
        {"email": user.email, "password": "Str0ng-Passw0rd!42"},
        format="json",
    )
    assert res.status_code == 401
