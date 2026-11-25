def test_every_route_needs_a_token(client):
    for method, path in [("get", "/consent"), ("post", "/consent"), ("get", "/subjects"), ("put", "/subjects"),
                         ("get", "/preferences"), ("put", "/preferences"), ("get", "/me/export"),
                         ("delete", "/me"), ("get", "/needs-consent")]:
        r = getattr(client, method)(f"/api/v1{path}")
        assert r.status_code == 401, (method, path)


def test_nothing_else_works_before_consent(student):
    for r in (student.get("/needs-consent"), student.get("/subjects"), student.put("/subjects", {"subjects": ["Physics"]}),
              student.get("/preferences"), student.put("/preferences", {"question_frequency": "after_section"})):
        assert r.status_code == 403
        assert r.json()["error"]["code"] == "consent_required"


