from django.conf import settings
from rest_framework.pagination import PageNumberPagination

from common.responses import success_response


class DefaultPagination(PageNumberPagination):
    """Centralized page-number pagination used by every list endpoint."""

    page_size_query_param = "page_size"

    def __init__(self):
        super().__init__()
        self.page_size = getattr(settings, "API_PAGE_SIZE", 20)
        self.max_page_size = getattr(settings, "API_MAX_PAGE_SIZE", 100)

    def get_paginated_data(self, data) -> dict:
        return {
            "results": data,
            "pagination": {
                "count": self.page.paginator.count,
                "page": self.page.number,
                "page_size": self.get_page_size(self.request),
                "pages": self.page.paginator.num_pages,
                "next": self.get_next_link(),
                "previous": self.get_previous_link(),
            },
        }

    def get_paginated_response(self, data):
        return success_response(self.get_paginated_data(data))


class PaginatedListMixin:
    """Use with DRF ViewSets to return paginated success envelopes."""

    pagination_class = DefaultPagination

    def paginated_list_response(self, request, queryset):
        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = self.get_serializer(page, many=True)
        return success_response(paginator.get_paginated_data(serializer.data))
