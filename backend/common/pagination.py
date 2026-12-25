from rest_framework.exceptions import NotFound
from rest_framework.pagination import PageNumberPagination

from common.responses import success_response


class CustomPageNumberPagination(PageNumberPagination):
    """Centralized pagination with safe fallback to page 1 for invalid/out-of-range pages.

    Success responses keep the project envelope:
        {"error": false, "Message": "Success", "data": {"count": N, "results": [...]}}
    """

    page_size = 10
    page_query_param = "page"
    page_size_query_param = "page_size"
    max_page_size = 100

    def paginate_queryset(self, queryset, request, view=None):
        """Default to page 1 when the requested page is invalid or out of range."""
        self.request = request
        try:
            return super().paginate_queryset(queryset, request, view)
        except NotFound:
            paginator = self.django_paginator_class(queryset, self.get_page_size(request))
            self.page = paginator.page(1)
            return list(self.page)

    def get_paginated_data(self, data) -> dict:
        return {
            "count": self.page.paginator.count,
            "results": data,
        }

    def get_paginated_response(self, data):
        return success_response(self.get_paginated_data(data))


class PaginatedListMixin:
    """Use with DRF ViewSets to return paginated success envelopes."""

    pagination_class = CustomPageNumberPagination

    def paginated_list_response(self, request, queryset):
        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = self.get_serializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)
