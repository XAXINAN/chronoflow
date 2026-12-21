"""Disposable-PostgreSQL contract smoke test for Java auth/todos + Python AI.

Run only against a disposable PostgreSQL database. Requires the Python backend venv
so psycopg and PyJWT are available, plus both API processes already running.
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from urllib.parse import urlparse
from datetime import datetime, timedelta, timezone

import jwt
import psycopg


JAVA_API = os.environ.get("JAVA_API_BASE_URL", "http://127.0.0.1:8081").rstrip("/")
PYTHON_API = os.environ.get("PYTHON_API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
TEST_DATABASE_URL = os.environ["TEST_DATABASE_URL"]
JWT_SECRET = os.environ["JWT_SECRET"]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


# libpq 会优先采用这些环境变量，可能把连接重定向到 URL 校验之外的主机或库。
_REDIRECTING_LIBPQ_ENV = (
    "PGHOSTADDR", "PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD",
    "PGSERVICE", "PGSERVICEFILE", "PGOPTIONS", "PGCONNECT_TIMEOUT",
)


def reject_libpq_environment_override() -> None:
    present = [name for name in _REDIRECTING_LIBPQ_ENV if os.environ.get(name)]
    if present:
        raise SystemExit(
            "Refusing to run with libpq environment overrides that can redirect the connection: "
            + ", ".join(present) + "; unset them and pass the target only through the URLs"
        )


def validate_test_targets() -> None:
    for name, value in (("JAVA_API_BASE_URL", JAVA_API), ("PYTHON_API_BASE_URL", PYTHON_API)):
        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"} or parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
            raise SystemExit(f"{name} must point to a loopback test service; refusing {value!r}")
    parsed_db = urlparse(TEST_DATABASE_URL)
    if (parsed_db.scheme not in {"postgres", "postgresql"}
            or parsed_db.hostname not in {"127.0.0.1", "localhost", "::1"}
            or not parsed_db.path.lstrip("/").endswith("_test") or parsed_db.query or parsed_db.fragment):
        raise SystemExit("TEST_DATABASE_URL must point to a loopback database ending in _test, without query parameters or fragments")


def request(base: str, method: str, path: str, payload=None, token: str | None = None):
    body = None if payload is None else json.dumps(payload).encode()
    headers = {"Content-Type": "application/json"} if body is not None else {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(base + path, data=body, headers=headers, method=method)
    try:
        with HTTP.open(req, timeout=10) as response:
            return response.status, json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read() or b"{}")


def login(phone: str) -> dict:
    status, code = request(JAVA_API, "POST", "/auth/request-code", {"phone": phone})
    assert status == 200 and code.get("development_code"), (status, code)
    challenge = {
        "phone": phone,
        "code": code["development_code"],
        "age_confirmed": True,
        "legal_policy_version": "migration-smoke",
    }
    wrong_code = "999999" if challenge["code"] != "999999" else "999998"
    status, error = request(JAVA_API, "POST", "/auth/verify", {**challenge, "code": wrong_code})
    assert status == 401 and error.get("detail") == "验证码错误", (status, error)
    status, result = request(JAVA_API, "POST", "/auth/verify", challenge)
    assert status == 200, (status, result)
    status, replay = request(JAVA_API, "POST", "/auth/verify", challenge)
    assert status == 401 and replay.get("detail") == "验证码无效或已过期", (status, replay)
    return result


def main() -> None:
    reject_libpq_environment_override()
    validate_test_targets()
    health = request(JAVA_API, "GET", "/health")
    assert health == (200, {"status": "ok"}), health
    status, ready = request(JAVA_API, "GET", "/ready")
    assert status == 200 and ready.get("postgresql", {}).get("ok"), (status, ready)

    suffix = str(time.time_ns())[-10:]
    first = login("1" + suffix)
    token1 = first["access_token"]
    claims = jwt.decode(token1, JWT_SECRET, algorithms=["HS256"])
    assert claims["sub"] == str(first["user"]["id"]) and "exp" in claims
    assert claims.get("type") == "user"
    ai_probe = {"kind": "todo", "text": "", "files": [], "local_now": datetime.now(timezone.utc).isoformat()}
    assert request(PYTHON_API, "POST", "/ai/quick-entry", ai_probe)[0] == 401
    # An authenticated empty request fails validation before any model call.
    ai_status, ai_result = request(PYTHON_API, "POST", "/ai/quick-entry", ai_probe, token1)
    assert ai_status == 422 and ai_result.get("detail") == "请输入内容或添加文件", (ai_status, ai_result)

    due_at = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    status, todo = request(JAVA_API, "POST", "/todos", {
        "title": "migration smoke todo",
        "completed": False,
        "due_at": due_at,
        "place_name": "test location",
        "latitude": 30.25,
        "longitude": 120.17,
    }, token1)
    assert status == 200 and todo["user_id"] == first["user"]["id"], (status, todo)
    status, updated = request(JAVA_API, "PATCH", f"/todos/{todo['id']}", {"completed": True}, token1)
    assert status == 200 and updated["title"] == todo["title"] and updated["completed"], (status, updated)
    status, cleared = request(JAVA_API, "PATCH", f"/todos/{todo['id']}", {"due_at": None}, token1)
    assert status == 200 and cleared["due_at"] is None, (status, cleared)

    second = login("2" + suffix)
    token2 = second["access_token"]
    assert request(JAVA_API, "GET", "/todos", token=token2) == (200, [])
    assert request(JAVA_API, "DELETE", f"/todos/{todo['id']}", token=token2) == (
        404, {"detail": "Todo not found"}
    )
    assert request(JAVA_API, "GET", "/todos")[0] == 401
    assert request(JAVA_API, "POST", "/auth/logout", token=token1) == (200, {"ok": True})
    assert request(JAVA_API, "GET", "/todos", token=token1)[0] == 401
    assert request(PYTHON_API, "POST", "/ai/quick-entry", ai_probe, token1)[0] == 401

    with psycopg.connect(TEST_DATABASE_URL) as database:
        database.execute("UPDATE users SET disabled = true WHERE id = %s", (second["user"]["id"],))
    disabled_status, disabled = request(JAVA_API, "GET", "/todos", token=token2)
    assert disabled_status == 403 and disabled.get("detail") == "Account disabled" and disabled.get("code") == "account_disabled", (disabled_status, disabled)
    assert request(PYTHON_API, "POST", "/ai/quick-entry", ai_probe, token2)[0] == 403
    print("PASS: Java/PostgreSQL auth, todo and Python AI identity contracts (OTP, HS256, shared revocation/disabled checks, isolation, patch, 404).")


if __name__ == "__main__":
    main()
