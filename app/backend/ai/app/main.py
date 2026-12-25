from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.datastructures import MutableHeaders

from .config import settings
from .dependencies import ApiAuthError, auth_error_handler
from .routers import quick_entry, system, voice, voice_stream


class AiNoStoreMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not (scope["path"] == "/ai" or scope["path"].startswith("/ai/")):
            await self.app(scope, receive, send)
            return

        async def send_no_store(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["Cache-Control"] = "no-store"
            await send(message)

        await self.app(scope, receive, send_no_store)


async def unhandled_exception_handler(_request, _exception) -> JSONResponse:
    # ServerErrorMiddleware is the outermost middleware, so its 500 responses never
    # pass through AiNoStoreMiddleware; emit `no-store` here as well (TR-AI-01).
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error"},
        headers={"Cache-Control": "no-store"},
    )


def create_app() -> FastAPI:
    app = FastAPI(
        title="ChronoFlow AI API",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.add_exception_handler(ApiAuthError, auth_error_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)

    app.include_router(system.router)
    app.include_router(quick_entry.router)
    app.include_router(voice.router)
    app.include_router(voice_stream.router)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[origin.strip() for origin in settings.cors_origins.split(",")],
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.add_middleware(AiNoStoreMiddleware)
    return app


app = create_app()
