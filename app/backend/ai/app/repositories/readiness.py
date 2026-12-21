from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.engine import Engine

READINESS_QUERIES = (
    "SELECT id, disabled FROM users WHERE 1=0",
    "SELECT token_hash, expires_at FROM revoked_user_tokens WHERE 1=0",
    "SELECT user_id, version FROM user_token_versions WHERE 1=0",
)


def check_identity_tables(engine: Engine) -> None:
    """Verify connectivity and the restricted AI role's required table grants."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
        for query in READINESS_QUERIES:
            connection.execute(text(query))
