from alembic.script import ScriptDirectory
from sqlalchemy import text

from tests.integration.db.conftest import alembic_config, migrate


def user_objects(engine) -> dict[str, list[str]]:
    with engine.connect() as conn:
        tables = conn.execute(text(
            "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1")).scalars().all()
        funcs = conn.execute(text(
            "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace "
            "WHERE n.nspname='public' AND p.prokind='f' "
            "AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e') ORDER BY 1")).scalars().all()
    return {"tables": [t for t in tables if t != "alembic_version"], "functions": list(funcs)}


def test_single_linear_head(migrated):
    with migrated.connect() as conn:
        script = ScriptDirectory.from_config(alembic_config(conn))
    assert len(script.get_heads()) == 1
    revs = list(script.walk_revisions())
    assert all(not isinstance(r.down_revision, tuple) for r in revs)


def test_up_down_up_on_fresh_database(make_database):
    engine = make_database()
    migrate(engine, "upgrade", "head")
    after_up = user_objects(engine)
    assert "app_student_id" in after_up["functions"]

    migrate(engine, "downgrade", "base")
    assert user_objects(engine) == {"tables": [], "functions": []}

    migrate(engine, "upgrade", "head")
    assert user_objects(engine) == after_up


def test_each_revision_downgrades_one_step(make_database):
    engine = make_database()
    with engine.connect() as conn:
        script = ScriptDirectory.from_config(alembic_config(conn))
    revisions = [r.revision for r in reversed(list(script.walk_revisions()))]
    for rev in revisions:
        migrate(engine, "upgrade", rev)
    for rev in reversed(revisions[:-1]):
        migrate(engine, "downgrade", rev)
    migrate(engine, "downgrade", "base")
    assert user_objects(engine) == {"tables": [], "functions": []}


def test_app_role_is_not_privileged(migrated):
    with migrated.connect() as conn:
        row = conn.execute(text(
            "SELECT rolsuper, rolbypassrls, rolcanlogin, rolcreatedb, rolcreaterole "
            "FROM pg_roles WHERE rolname='studytwin_app'")).one()
    assert tuple(row) == (False, False, True, False, False)
