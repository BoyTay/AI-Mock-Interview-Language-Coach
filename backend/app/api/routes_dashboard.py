from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.routes_profile import get_default_profile
from app.core.database import get_db
from app.schemas.dashboard import DashboardStats
from app.services.dashboard_stats import collect_stats

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/stats", response_model=DashboardStats)
def dashboard_stats(db: Session = Depends(get_db)) -> DashboardStats:
    return collect_stats(db, get_default_profile(db), date.today())
