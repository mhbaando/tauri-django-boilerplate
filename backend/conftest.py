import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APIClient


@pytest.fixture(autouse=True)
def use_locmem_email(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def grant_all_permissions(db):
    from django.contrib.auth.models import Permission

    def _grant(user):
        user.user_permissions.set(Permission.objects.all())
        return user

    return _grant


@pytest.fixture
def user(db, grant_all_permissions):
    user = get_user_model().objects.create_user(
        email="testuser@example.com",
        password="Str0ng-Passw0rd!42",
        first_name="Test",
        last_name="User",
    )
    return grant_all_permissions(user)


@pytest.fixture
def authed_client(api_client, user):
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()
    yield
    cache.clear()
