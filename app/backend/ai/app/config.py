from __future__ import annotations

from urllib.parse import urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict




class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    database_url: str = "postgresql+psycopg://chronoflow:chronoflow_dev@127.0.0.1:5433/chronoflow"
    jwt_secret: str = "local-development-secret-change-me"
    cors_origins: str = "http://localhost:5173,http://localhost:8081"
    dashscope_api_key: str = ""
    qwen_model: str = "qwen3.6-flash"
    qwen_vision_model: str = ""
    qwen_base_url: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    qwen_temperature: float = Field(default=0.2, ge=0, le=2)
    qwen_timeout_seconds: float = Field(default=120, gt=0)
    qwen_max_retries: int = Field(default=2, ge=0, le=10)

    @model_validator(mode="after")
    def validate_production_security(self):
        if self.app_env.lower() not in {"development", "test", "production"}:
            raise ValueError("APP_ENV must be development, test, or production")
        if self.app_env.lower() != "production":
            return self
        if len(self.jwt_secret.encode("utf-8")) < 32 or "change-me" in self.jwt_secret.lower() or "replace-with" in self.jwt_secret.lower():
            raise ValueError("JWT_SECRET must be a unique secret of at least 32 bytes in production")
        origins = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        def valid_origin(origin: str) -> bool:
            if any(char in origin for char in "*\\?#") or any(char.isspace() for char in origin):
                return False
            try:
                parsed = urlsplit(origin)
                return (parsed.scheme == "https" and bool(parsed.hostname) and parsed.username is None
                        and parsed.password is None and not parsed.path and not parsed.query
                        and not parsed.fragment and not parsed.netloc.endswith(":")
                        and (parsed.port is None or 1 <= parsed.port <= 65535))
            except ValueError:
                return False

        if not origins or not all(valid_origin(origin) for origin in origins):
            raise ValueError("CORS_ORIGINS must list valid HTTPS origins in production")
        return self


settings = Settings()
