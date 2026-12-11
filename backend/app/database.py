"""Database connection (SQLAlchemy).

In production this points at Supabase Postgres. Locally and in tests it can use SQLite.
"""
import logging

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

log = logging.getLogger("shoppilot.db")


class Base(DeclarativeBase):
    pass


_url = settings.database_url
_connect_args = {"check_same_thread": False} if _url.startswith("sqlite") else {}
engine = create_engine(_url, connect_args=_connect_args, pool_pre_ping=True, pool_recycle=300)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db():
    """Give each API request its own database session and close it afterwards."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create the pgvector extension (Postgres only) and all tables that do not exist yet."""
    from . import models  # noqa: F401  (loads the table definitions)

    if settings.is_postgres:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.create_all(bind=engine)
    if settings.is_postgres:
        lock_tables_from_public_api()


def lock_tables_from_public_api() -> None:
    """Turn on Row Level Security for every ShopPilot table.

    Supabase exposes tables in the public schema through its REST API, and the anon key is
    visible in the browser. With RLS on and no policies, that API can read nothing.
    Our FastAPI server connects as the database owner, so it is not affected.
    """
    names = inspect(engine).get_table_names()
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name in names:
                conn.execute(text(f'ALTER TABLE "{table.name}" ENABLE ROW LEVEL SECURITY'))
    log.info("Row Level Security enabled on %d tables", len(Base.metadata.sorted_tables))
