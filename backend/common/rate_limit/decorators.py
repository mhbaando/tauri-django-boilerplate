def rate_limit(scope: str):
    """Declare a rate-limit policy scope on a view class or function view."""

    def decorator(view):
        view.rate_limit_scope = scope
        return view

    return decorator
