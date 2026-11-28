"""SQLite / SQLAlchemy engine, session management, and safe schema migrations."""

from pathlib import Path
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings


def _ensure_sqlite_dir(database_url: str) -> None:
    if database_url.startswith("sqlite:///") and ":memory:" not in database_url:
        raw_path = database_url.replace("sqlite:///", "", 1)
        db_file = Path(raw_path)
        db_file.parent.mkdir(parents=True, exist_ok=True)


_ensure_sqlite_dir(settings.DATABASE_URL)

connect_args = (
    {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
)

engine = create_engine(settings.DATABASE_URL, connect_args=connect_args, future=True)

if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    """Declarative base for ORM models."""


def ensure_schema_migrations(target_engine: Engine) -> None:
    """Safely add new columns/indexes to existing SQLite databases without losing data."""
    Base.metadata.create_all(bind=target_engine)
    if not str(target_engine.url).startswith("sqlite"):
        return

    with target_engine.begin() as conn:
        tx_cols = {
            row[1]
            for row in conn.execute(text("PRAGMA table_info(transactions)")).fetchall()
        }
        additions = {
            "batch_id": "VARCHAR(80)",
            "sale_total_amount": "FLOAT",
            "sale_received_amount": "FLOAT",
            "sale_balance_due": "FLOAT",
        }
        for col_name, col_type in additions.items():
            if col_name not in tx_cols:
                conn.execute(text(f"ALTER TABLE transactions ADD COLUMN {col_name} {col_type}"))

        conn.execute(
            text("CREATE INDEX IF NOT EXISTS ix_transactions_batch_id ON transactions (batch_id)")
        )


def get_db():
    """Yield a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
