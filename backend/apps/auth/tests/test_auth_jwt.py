import pytest

TOKEN_PAYLOAD = {"email": "testuser@example.com", "password": "Str0ng-Passw0rd!42"}


def _post_token(api_client, **overrides):
    return api_client.post("/api/v1/auth/token/", {**TOKEN_PAYLOAD, **overrides}, format="json")


@pytest.mark.django_db
def test_obtain_token_with_email(api_client, user):
    res = _post_token(api_client, email="TESTUSER@example.com")
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    assert set(body["data"]) == {"access", "refresh"}


@pytest.mark.django_db
def test_bad_credentials_rejected(api_client, user):
    res = _post_token(api_client, password="wrong")
    assert res.status_code == 401
    body = res.json()
    assert body["error"] is True
    assert body["Message"]
    assert body["data"] == []


@pytest.mark.django_db
def test_verify_token(api_client, user):
    access = _post_token(api_client).json()["data"]["access"]
    res = api_client.post("/api/v1/auth/token/verify/", {"token": access}, format="json")
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    assert body["data"] == {}


@pytest.mark.django_db
def test_refresh_rotates_and_blacklists_old_token(api_client, user):
    tokens = _post_token(api_client).json()["data"]
    refreshed = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert refreshed.status_code == 200
    body = refreshed.json()
    assert body["error"] is False
    assert body["data"]["refresh"] != tokens["refresh"]

    reused = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert reused.status_code == 401
    assert reused.json()["error"] is True
    assert reused.json()["data"] == []


@pytest.mark.django_db
def test_soft_deleted_user_cannot_get_tokens(api_client, user):
    user.delete()
    res = _post_token(api_client)
    assert res.status_code == 401
    assert res.json()["error"] is True


@pytest.mark.django_db
def test_invalid_token_rejected_with_envelope(api_client):
    res = api_client.post("/api/v1/auth/token/verify/", {"token": "bad-token"}, format="json")
    assert res.status_code == 401
    body = res.json()
    assert body["error"] is True
    assert body["Message"]
    assert body["data"] == []
