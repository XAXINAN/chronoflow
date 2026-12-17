from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.datastructures import MutableHeaders

from .config import settings
from .routers import schedule_extract, system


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


def create_app(ai_enabled: bool | None = None) -> FastAPI:
    enabled = settings.ai_chat_enabled if ai_enabled is None else ai_enabled
    app = FastAPI(
        title="ChronoFlow AI API",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.include_router(system.router)
    app.include_router(schedule_extract.router)
    if enabled:
        from .routers import agent, chat, image_draft

        app.include_router(chat.router)
        app.include_router(agent.router)
        app.include_router(image_draft.router)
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
