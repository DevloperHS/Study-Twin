import warnings


def test_each_route_is_mounted_once(client):
    """A route mounted twice makes FastAPI warn about a duplicate operation id when it builds the schema."""
    client.app.openapi_schema = None
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        client.app.openapi()
