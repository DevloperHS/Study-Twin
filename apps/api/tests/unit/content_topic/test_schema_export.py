import json

from content_topic.export_schema import SCHEMA_DIR, build_schemas, main
from content_topic.models import FILES


def test_one_schema_per_file_with_the_expected_fields():
    schemas = build_schemas()
    assert set(schemas) == set(FILES)
    assert "overview" in schemas["chapter"]["properties"]
    assert schemas["questions"]["$defs"]["Question"]["properties"]["purpose"]["enum"] == ["A", "B", "C"]
    assert schemas["chapter"]["additionalProperties"] is False


def test_committed_schema_files_are_up_to_date():
    """Fails when a model changed and `python -m content_topic.export_schema` was not re-run."""
    for name, schema in build_schemas().items():
        on_disk = json.loads((SCHEMA_DIR / f"{name}.schema.json").read_text(encoding="utf-8"))
        assert on_disk == schema, f"run: uv run python -m content_topic.export_schema ({name})"


def test_export_writes_files(tmp_path):
    assert main([str(tmp_path)]) == 0
    assert {p.name for p in tmp_path.iterdir()} == {f"{n}.schema.json" for n in FILES}
