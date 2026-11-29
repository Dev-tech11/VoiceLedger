"""Health check and public-demo session bootstrap endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.session import get_session_id

router = APIRouter(tags=["health"])


@router.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    """Verify API and configured database connectivity without exposing credentials."""
    db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "service": "voiceledger-backend",
        "database": "connected",
        "storage_backend": "postgresql" if settings.IS_POSTGRES else "sqlite",
        "public_demo_mode": settings.PUBLIC_DEMO_MODE,
    }


@router.get("/api/session")
def init_session(_session_id: str = Depends(get_session_id)):
    """Ensure the visitor has an isolated signed guest session cookie and report runtime mode."""
    return {
        "session_active": True,
        "public_demo_mode": settings.PUBLIC_DEMO_MODE,
        "storage_backend": "postgresql" if settings.IS_POSTGRES else "sqlite",
        "synthetic_demo_only": settings.PUBLIC_DEMO_MODE,
    }
