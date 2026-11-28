"""Lightweight shop settings and clearly labelled demo-data management."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AppSetting
from app.schemas import AppSettingOut, AppSettingUpdate
from app.seed_demo import clear_demo_data, load_demo_data

router = APIRouter(prefix="/api", tags=["settings"])


def _get_or_init_settings(db: Session) -> AppSetting:
    row = db.get(AppSetting, 1)
    if not row:
        row = AppSetting(id=1)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


@router.get("/settings", response_model=AppSettingOut)
def read_settings(db: Session = Depends(get_db)):
    """Get shop profile and language preferences."""
    return _get_or_init_settings(db)


@router.put("/settings", response_model=AppSettingOut)
def update_settings(payload: AppSettingUpdate, db: Session = Depends(get_db)):
    """Update shop profile and language preferences."""
    row = _get_or_init_settings(db)
    if payload.business_name is not None:
        row.business_name = payload.business_name.strip()
    if payload.owner_name is not None:
        row.owner_name = payload.owner_name.strip()
    if payload.preferred_language is not None:
        row.preferred_language = payload.preferred_language
    db.commit()
    db.refresh(row)
    return row


@router.post("/demo/load")
def load_sample_demo(db: Session = Depends(get_db)):
    """Load clearly labelled [DEMO] records for demonstration without touching real records."""
    return load_demo_data(db)


@router.post("/demo/clear")
def clear_sample_demo(db: Session = Depends(get_db)):
    """Remove all [DEMO] records while preserving user-recorded transactions."""
    return clear_demo_data(db)
