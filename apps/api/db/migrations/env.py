from alembic import context
from sqlalchemy import create_engine

from db import models  # noqa: F401  (registers the tables on Base.metadata)
from db.base import Base
from db.config import owner_url

config = context.config


def _run(connection) -> None:
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


# Tests hand over a ready connection through config.attributes["connection"].
connection = config.attributes.get("connection")
if connection is not None:
    _run(connection)
else:
    engine = create_engine(owner_url())
    with engine.connect() as connection:
        _run(connection)
    engine.dispose()
