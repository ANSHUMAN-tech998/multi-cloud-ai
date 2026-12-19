from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import List

from app.database import get_db
from app.models import Alert
from app.schemas import AlertOut

router = APIRouter()


@router.get("/", response_model=List[AlertOut])
def get_alerts(instance_id: int = None, unresolved_only: bool = False, limit: int = 50, db: Session = Depends(get_db)):
    query = db.query(Alert).order_by(desc(Alert.detected_at))
    if instance_id is not None:
        query = query.filter(Alert.instance_id == instance_id)
    if unresolved_only:
        query = query.filter(Alert.resolved == False)
    return query.limit(limit).all()