from fastapi import APIRouter, HTTPException

from ..services.system import readiness

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/ready")
def ready():
    result = readiness()
    if not result.ok:
        raise HTTPException(status_code=503, detail=result.payload)
    return result.payload
