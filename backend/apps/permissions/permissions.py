from rest_framework.permissions import BasePermission, DjangoModelPermissions

from apps.permissions.services.cache import get_effective_permissions, has_perm


class DjangoModelPermissionsWithView(DjangoModelPermissions):
    """Django model permissions including GET -> view_<model>."""

    perms_map = {
        "GET": ["%(app_label)s.view_%(model_name)s"],
        "OPTIONS": [],
        "HEAD": ["%(app_label)s.view_%(model_name)s"],
        "POST": ["%(app_label)s.add_%(model_name)s"],
        "PUT": ["%(app_label)s.change_%(model_name)s"],
        "PATCH": ["%(app_label)s.change_%(model_name)s"],
        "DELETE": ["%(app_label)s.delete_%(model_name)s"],
    }

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        queryset = getattr(view, "queryset", None)
        if queryset is None:
            try:
                queryset = view.get_queryset()
            except Exception:
                return False
        required = self.get_required_permissions(request.method, queryset.model)
        if not required:
            return True
        if getattr(user, "is_superuser", False):
            return True
        effective = set(get_effective_permissions(user))
        return all(permission in effective for permission in required)


class HasDjangoPermission(BasePermission):
    """Check a single built-in permission string using the versioned permission cache."""

    def __init__(self, permission: str):
        self.permission = permission

    def has_permission(self, request, view):
        return has_perm(request.user, self.permission)
