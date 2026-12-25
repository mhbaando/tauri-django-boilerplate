from django.contrib.auth.models import Group, Permission
from django.db.models import Count, Q, QuerySet


def list_groups(*, search: str | None = None) -> QuerySet[Group]:
    queryset = (
        Group.objects.annotate(user_count=Count("user", distinct=True))
        .prefetch_related("permissions__content_type")
        .order_by("name")
    )
    if search:
        queryset = queryset.filter(name__icontains=search)
    return queryset


def list_permissions(
    *,
    app_label: str | None = None,
    search: str | None = None,
) -> QuerySet[Permission]:
    queryset = Permission.objects.select_related("content_type").order_by(
        "content_type__app_label", "codename"
    )
    if app_label:
        queryset = queryset.filter(content_type__app_label=app_label)
    if search:
        queryset = queryset.filter(Q(codename__icontains=search) | Q(name__icontains=search))
    return queryset


def list_group_members(*, group, search: str | None = None) -> QuerySet:
    queryset = group.user_set.all().order_by("email")
    if search and (query := search.strip()):
        queryset = queryset.filter(
            Q(email__icontains=query)
            | Q(first_name__icontains=query)
            | Q(last_name__icontains=query)
            | Q(phone__icontains=query)
        )
    return queryset
