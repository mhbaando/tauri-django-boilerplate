from django.urls import Resolver404, resolve

RATE_LIMIT_SCOPE_ATTR = "rate_limit_scope"


def scope_for_request(request) -> str | None:
    """Resolve the view's declared scope (class attribute or decorator).

    No URL-to-policy map is maintained: scopes live next to the views, and every
    API route without a declared scope automatically receives the universal
    global IP/device policies.
    """
    try:
        match = resolve(request.path_info)
    except Resolver404:
        return None

    view_class = getattr(match.func, "view_class", None)
    scope = getattr(view_class, RATE_LIMIT_SCOPE_ATTR, None) if view_class else None
    if scope is None:
        scope = getattr(match.func, RATE_LIMIT_SCOPE_ATTR, None)

    if not isinstance(scope, str):
        return None
    scope = scope.strip()
    return scope or None
