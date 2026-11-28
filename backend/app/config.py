"""Application configuration with safe zero-secret defaults."""

import os
from pathlib import Path


def _default_database_url() -> str:
    data_dir = Path(__file__).resolve().parent.parent / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    db_path = data_dir / "voiceledger.db"
    return f"sqlite:///{db_path.as_posix()}"


class Settings:
    """Configuration loaded from environment variables with safe fallbacks."""

    APP_NAME: str = os.getenv("APP_NAME", "VoiceLedger")
    APP_ENV: str = os.getenv("APP_ENV", "development")
    DATABASE_URL: str = os.getenv("DATABASE_URL") or _default_database_url()
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://localhost:8080",
        ).split(",")
        if origin.strip()
    ]


settings = Settings()
