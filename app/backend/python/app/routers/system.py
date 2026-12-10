from fastapi import APIRouter

from ..services.system import readiness

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/ready")
def ready():
    return readiness()
