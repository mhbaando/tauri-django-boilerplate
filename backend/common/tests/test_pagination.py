import pytest
from django.contrib.auth.models import Group
from rest_framework.test import APIClient

from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device

PASSWORD = "Str0ng-Passw0rd!42"


def _client_with_token(user, device_id="pagination-device"):
    device = Device.objects.create(user=user, device_id=device_id)
    tokens = issue_tokens_for_device(user=user, device=device)
    client = APIClient()
    return client, {
        "HTTP_AUTHORIZATION": f"Bearer {tokens['access']}",
        "HTTP_X_DEVICE_ID": device_id,
    }


@pytest.mark.django_db
def test_centralized_pagination_defaults_page_and_max(user):
    for index in range(5):
        Group.objects.create(name=f"Pagination Group {index}")
    client, headers = _client_with_token(user)
    url = "/api/v1/permissions/groups/"

    default_page = client.get(url, **headers)
    assert default_page.status_code == 200
    pagination = default_page.json()["data"]["pagination"]
    assert pagination["page_size"] == 20
    assert pagination["page"] == 1
    assert pagination["count"] >= 5

    page_one = client.get(f"{url}?page_size=2&page=1", **headers)
    assert page_one.status_code == 200
    data = page_one.json()["data"]
    assert len(data["results"]) == 2
    assert data["pagination"]["pages"] >= 3
    assert data["pagination"]["next"] is not None
    assert data["pagination"]["previous"] is None

    page_two = client.get(f"{url}?page_size=2&page=2", **headers)
    assert len(page_two.json()["data"]["results"]) == 2
    assert page_two.json()["data"]["pagination"]["previous"] is not None

    capped = client.get(f"{url}?page_size=999", **headers)
    assert capped.status_code == 200
    assert capped.json()["data"]["pagination"]["page_size"] == 100

    out_of_range = client.get(f"{url}?page=999", **headers)
    assert out_of_range.status_code == 404
    assert out_of_range.json()["error"] is True
    assert out_of_range.json()["data"] == []


@pytest.mark.django_db
def test_filtering_and_pagination_work_together(user):
    client, headers = _client_with_token(user)
    res = client.get(
        "/api/v1/permissions/catalog/?app_label=users&page_size=2&page=1",
        **headers,
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert len(data["results"]) <= 2
    assert data["pagination"]["count"] > 2
    assert data["pagination"]["page_size"] == 2
    assert all(row["app_label"] == "users" for row in data["results"])

    # Page 2 only contains rows that pass the filter.
    page_two = client.get(
        "/api/v1/permissions/catalog/?app_label=users&page_size=2&page=2",
        **headers,
    )
    assert page_two.status_code == 200
    assert all(row["app_label"] == "users" for row in page_two.json()["data"]["results"])


@pytest.mark.django_db
def test_every_list_endpoint_uses_paginated_envelope(user):
    client, headers = _client_with_token(user)
    endpoints = [
        "/api/v1/users/",
        "/api/v1/security/blocklist/",
        "/api/v1/audit/logs/",
        "/api/v1/audit/errors/",
        "/api/v1/permissions/groups/",
        "/api/v1/permissions/catalog/",
    ]
    for path in endpoints:
        res = client.get(path, **headers)
        assert res.status_code == 200, path
        body = res.json()
        assert body["error"] is False
        assert body["Message"] == "Success"
        assert isinstance(body["data"], dict), path
        assert "results" in body["data"], path
        assert "pagination" in body["data"], path
        pagination = body["data"]["pagination"]
        assert set(pagination) >= {
            "count",
            "page",
            "page_size",
            "pages",
            "next",
            "previous",
        }
