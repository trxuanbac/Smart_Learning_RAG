"""Lazy SQLAlchemy engine/session construction; importing the app opens no DB."""

from collections.abc import Iterator
from functools import lru_cache
from sqlalchemy import create_engine, Engine
from sqlalchemy.orm import Session, sessionmaker
from app.core.config import Settings, get_settings


@lru_cache(maxsize=8)
def _engine_for_url(database_url: str) -> Engine:
    return create_engine(database_url, pool_pre_ping=True, hide_parameters=True)


def get_engine(settings: Settings | None = None) -> Engine:
    """Build an engine without establishing a connection until first query."""
    return _engine_for_url((settings or get_settings()).database_url)


def get_session_factory(settings: Settings | None = None) -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(settings), expire_on_commit=False)


def session_scope(settings: Settings | None = None) -> Iterator[Session]:
    """Close and roll back any uncommitted work when the caller exits."""
    with get_session_factory(settings)() as session:
        yield session
