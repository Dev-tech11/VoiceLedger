"""SQLite & PostgreSQL SQLAlchemy engine, serverless pooling, and safe schema migrations."""

from pathlib import Path
import threading

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import settings


def _ensure_sqlite_dir(database_url: str) -> None:
    if database_url.startswith("sqlite:///") and ":memory:" not in database_url:
        raw_path = database_url.replace("sqlite:///", "", 1)
        db_file = Path(raw_path)
        db_file.parent.mkdir(parents=True, exist_ok=True)


_ensure_sqlite_dir(settings.DATABASE_URL)

is_sqlite = settings.DATABASE_URL.startswith("sqlite")
engine_kwargs: dict = {"future": True}
if is_sqlite:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
elif settings.IS_VERCEL:
    # Avoid holding open connections across Vercel serverless invocations.
    engine_kwargs["poolclass"] = NullPool
else:
    engine_kwargs["pool_pre_ping"] = True

engine = create_engine(settings.DATABASE_URL, **engine_kwargs)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)

_schema_lock = threading.Lock()
_schema_initialized = False


class Base(DeclarativeBase):
    """Declarative base for ORM models."""


def ensure_schema_migrations(target_engine: Engine) -> None:
    """Safely add new tables, columns, and indexes to existing databases without losing data."""
    Base.metadata.create_all(bind=target_engine)
    inspector = inspect(target_engine)
    dialect = target_engine.dialect.name

    with target_engine.begin() as conn:
        session_tables = (
            "customers",
            "customer_aliases",
            "vocabulary_corrections",
            "transactions",
            "invoices",
            "app_settings",
        )
        for table_name in session_tables:
            if not inspector.has_table(table_name):
                continue
            cols = {col["name"] for col in inspector.get_columns(table_name)}
            if "session_id" not in cols:
                conn.execute(
                    text(
                        f"ALTER TABLE {table_name} ADD COLUMN session_id VARCHAR(64) NOT NULL DEFAULT 'local'"
                    )
                )
            conn.execute(
                text(
                    f"CREATE INDEX IF NOT EXISTS ix_{table_name}_session_id ON {table_name} (session_id)"
                )
            )

        if inspector.has_table("transactions"):
            tx_cols = {col["name"] for col in inspector.get_columns("transactions")}
            tx_additions = {
                "batch_id": "VARCHAR(80)",
                "sale_total_amount": "FLOAT",
                "sale_received_amount": "FLOAT",
                "sale_balance_due": "FLOAT",
            }
            for col_name, col_type in tx_additions.items():
                if col_name not in tx_cols:
                    conn.execute(
                        text(f"ALTER TABLE transactions ADD COLUMN {col_name} {col_type}")
                    )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_transactions_batch_id ON transactions (batch_id)"
                )
            )

        if inspector.has_table("invoices"):
            inv_cols = {col["name"] for col in inspector.get_columns("invoices")}
            if "status" not in inv_cols:
                conn.execute(
                    text(
                        "ALTER TABLE invoices ADD COLUMN status VARCHAR(24) NOT NULL DEFAULT 'active'"
                    )
                )
            if "sync_note" not in inv_cols:
                conn.execute(text("ALTER TABLE invoices ADD COLUMN sync_note TEXT"))
            if "updated_at" not in inv_cols:
                dt_type = "DATETIME" if dialect == "sqlite" else "TIMESTAMP WITH TIME ZONE"
                conn.execute(text(f"ALTER TABLE invoices ADD COLUMN updated_at {dt_type}"))
                conn.execute(
                    text("UPDATE invoices SET updated_at = created_at WHERE updated_at IS NULL")
                )


def ensure_initialized() -> None:
    """Guarantee schema migrations have run once even in serverless invocations."""
    global _schema_initialized
    if _schema_initialized:
        return
    with _schema_lock:
        if not _schema_initialized:
            ensure_schema_migrations(engine)
            _schema_initialized = True


def get_db():
    """Yield a database session per request."""
    ensure_initialized()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
