from __future__ import annotations

from urllib.parse import urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine.url import make_url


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
    asr_model: str = "paraformer-realtime-v2"
    asr_timeout_seconds: float = Field(default=60, gt=0, le=120)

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
        self._validate_production_database_url()
        return self

    def _validate_production_database_url(self) -> None:
        try:
            url = make_url(self.database_url)
        except Exception as exc:
            raise ValueError("DATABASE_URL must be a valid PostgreSQL URL in production") from exc
        if not url.drivername.startswith("postgresql"):
            raise ValueError("DATABASE_URL must use a PostgreSQL driver in production")
        if (url.username or "").lower() != "chronoflow_ai":
            raise ValueError("DATABASE_URL must use the chronoflow_ai role in production")
        password = url.password
        # 生产可经 PGPASSWORD 提供密码（URL 中不含密码）；若 URL 中确有密码，则不得为开发口令。
        if password is not None and (not password or password == "chronoflow_dev"
                or "change-me" in password.lower() or "replace-with" in password.lower()):
            raise ValueError("DATABASE_URL must not use a development password in production (or omit it and set PGPASSWORD)")


settings = Settings()
