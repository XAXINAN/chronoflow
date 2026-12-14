from __future__ import annotations

from urllib.parse import urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


DEFAULT_AGENT_PROMPT = "你是时纪流里的纪灵。请用自然、友善、清楚的简体中文回答，并优先帮助用户理解和整理信息。"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    database_url: str = "postgresql+psycopg://chronoflow:chronoflow_dev@127.0.0.1:5433/chronoflow"
    jwt_secret: str = "local-development-secret-change-me"
    cors_origins: str = "http://localhost:5173,http://localhost:8081"
    dashscope_api_key: str = ""
    qwen_model: str = "qwen3.6-flash"
    qwen_base_url: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    qwen_context_window_tokens: int = Field(default=1_000_000, gt=0)
    qwen_temperature: float = Field(default=0.2, ge=0, le=2)
    qwen_timeout_seconds: float = Field(default=120, gt=0)
    qwen_max_retries: int = Field(default=2, ge=0, le=10)
    ai_chat_enabled: bool = False
    # 语音识别（DashScope paraformer 实时 ASR）。
    asr_model: str = "paraformer-realtime-v2"
    asr_timeout_seconds: float = Field(default=60, gt=0, le=120)
    agent_system_prompt: str = DEFAULT_AGENT_PROMPT
    agent_skills_dir: str = ""
    agent_mcp_connections_json: str = "[]"
    # Explicit opt-in for plain-HTTP MCP endpoints in production. Comma-separated
    # hostnames (optionally host:port); leave empty to require HTTPS.
    agent_mcp_allow_insecure_hosts: str = ""
    chat_conversation_page_limit: int = Field(default=100, ge=1, le=500)
    chat_message_page_limit: int = Field(default=200, ge=1, le=1000)
    chat_history_context_limit: int = Field(default=400, ge=2, le=5000)
    agent_stream_max_content_chars: int = Field(default=100_000, ge=1, le=5_000_000)
    agent_stream_max_reasoning_chars: int = Field(default=100_000, ge=1, le=5_000_000)
    agent_stream_max_tool_calls: int = Field(default=32, ge=1, le=1000)
    agent_stream_max_tool_payload_bytes: int = Field(default=65_536, ge=1024, le=10_000_000)
    # SSE comment frame interval while the model is silent. Keep this aligned
    # with docs/deployment.md and Nginx proxy_read_timeout.
    agent_stream_heartbeat_seconds: float = Field(default=15, gt=0, le=120)
    ai_stream_timeout_budget_seconds: float = Field(default=400, gt=0, le=3600)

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
        # Nginx allows 400s without upstream data. A single call plus all retries
        # must finish inside that window; heartbeats keep the connection alive
        # while the model is generating but cannot extend this failure budget.
        worst_case = (
            self.qwen_timeout_seconds * (self.qwen_max_retries + 1)
            + self.agent_stream_heartbeat_seconds
        )
        if worst_case > self.ai_stream_timeout_budget_seconds:
            raise ValueError(
                "QWEN_TIMEOUT_SECONDS * (QWEN_MAX_RETRIES + 1) + AGENT_STREAM_HEARTBEAT_SECONDS "
                f"= {worst_case:g}s exceeds AI_STREAM_TIMEOUT_BUDGET_SECONDS "
                f"({self.ai_stream_timeout_budget_seconds:g}s); align Nginx proxy_read_timeout "
                "and the documented AI streaming timeout budget"
            )
        return self


settings = Settings()
