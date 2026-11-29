"""Application configuration with safe zero-secret defaults for local Docker and Vercel."""

import os
import secrets
from pathlib import Path


def _default_database_url(is_vercel: bool) -> str:
    if is_vercel:
        tmp_db = Path("/tmp/voiceledger_ephemeral.db")
        return f"sqlite:///{tmp_db.as_posix()}"
    data_dir = Path(__file__).resolve().parent.parent / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    db_path = data_dir / "voiceledger.db"
    return f"sqlite:///{db_path.as_posix()}"


def _normalize_database_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def _resolve_database_url(is_vercel: bool) -> str:
    for env_key in (
        "DATABASE_URL",
        "POSTGRES_URL",
        "POSTGRES_PRISMA_URL",
        "POSTGRES_URL_NON_POOLING",
    ):
        candidate = os.getenv(env_key, "").strip()
        if candidate:
            return _normalize_database_url(candidate)
    return _default_database_url(is_vercel)


def _resolve_session_secret() -> str:
    configured = os.getenv("SESSION_SECRET", "").strip()
    if configured:
        return configured
    # Ephemeral fallback so zero hardcoded secrets ever exist in source code.
    return secrets.token_hex(32)


class Settings:
    """Configuration loaded from environment variables with safe fallbacks."""

    IS_VERCEL: bool = os.getenv("VERCEL", "").strip().lower() in ("1", "true", "yes")
    APP_NAME: str = os.getenv("APP_NAME", "VoiceLedger")
    APP_ENV: str = os.getenv("APP_ENV", "production" if IS_VERCEL else "development")
    DATABASE_URL: str = _resolve_database_url(IS_VERCEL)
    IS_POSTGRES: bool = DATABASE_URL.startswith("postgresql")
    PUBLIC_DEMO_MODE: bool = os.getenv(
        "PUBLIC_DEMO_MODE", "true" if IS_VERCEL else "false"
    ).strip().lower() in ("1", "true", "yes")
    SESSION_SECRET: str = _resolve_session_secret()
    RATE_LIMIT_MAX_REQUESTS: int = int(os.getenv("RATE_LIMIT_MAX_REQUESTS", "120"))
    DEMO_MAX_TRANSACTIONS_PER_SESSION: int = int(
        os.getenv("DEMO_MAX_TRANSACTIONS_PER_SESSION", "250")
    )
    DEMO_MAX_CUSTOMERS_PER_SESSION: int = int(
        os.getenv("DEMO_MAX_CUSTOMERS_PER_SESSION", "120")
    )
    DEMO_MAX_INVOICES_PER_SESSION: int = int(
        os.getenv("DEMO_MAX_INVOICES_PER_SESSION", "250")
    )
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://localhost:8080",
        ).split(",")
        if origin.strip()
    ]


settings = Settings()
