"""Health check endpoint for Docker and readiness probes."""

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db

router = APIRouter(tags=["health"])


@router.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    """Verify API and SQLite database connectivity."""
    db.execute(text("SELECT 1"))
    return {"status": "ok", "service": "voiceledger-backend", "database": "connected"}
