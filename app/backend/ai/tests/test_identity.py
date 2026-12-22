import asyncio
import hashlib
import json
import unittest
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.dependencies import SessionInvalidError, session_invalid_handler, user_from_token


class IdentityTokenTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        with self.engine.begin() as connection:
            connection.execute(text('CREATE TABLE users (id INTEGER PRIMARY KEY, disabled BOOLEAN NOT NULL DEFAULT 0)'))
            connection.execute(text('CREATE TABLE revoked_user_tokens (token_hash VARCHAR(64) PRIMARY KEY, expires_at TIMESTAMP NOT NULL)'))
            connection.execute(text('CREATE TABLE user_token_versions (user_id INTEGER PRIMARY KEY, version BIGINT NOT NULL DEFAULT 0, updated_at TIMESTAMP)'))
            connection.execute(text('INSERT INTO users (id, disabled) VALUES (7, 0)'))
            connection.execute(text('INSERT INTO user_token_versions (user_id, version) VALUES (7, 2)'))
        self.Session = sessionmaker(bind=self.engine, expire_on_commit=False)

    def tearDown(self):
        self.engine.dispose()

    def token(self, *, user_id=7, version=2):
        payload = {
            'sub': str(user_id),
            'exp': datetime.now(timezone.utc) + timedelta(minutes=5),
            'type': 'user',
        }
        if version is not None:
            payload['ver'] = version
        return jwt.encode(payload, settings.jwt_secret, algorithm='HS256')

    def authenticate(self, token):
        with self.Session() as session:
            return user_from_token(authorization=f'Bearer {token}', db=session)

    def reject(self, token, status, detail):
        with self.assertRaises(HTTPException) as error:
            self.authenticate(token)
        self.assertEqual(error.exception.status_code, status)
        self.assertEqual(error.exception.detail, detail)

    def execute(self, statement, parameters=None):
        with self.Session.begin() as session:
            session.execute(text(statement), parameters or {})

    def test_token_version_is_read_from_user_token_versions(self):
        self.assertEqual(self.authenticate(self.token(version=2)).id, 7)
        with self.assertRaises(SessionInvalidError):
            self.authenticate(self.token(version=1))
        self.reject(self.token(version=None), 401, 'Invalid token')
        # Legacy uv: markers in the revocation ledger are no longer token versions.
        self.execute(
            "INSERT INTO revoked_user_tokens (token_hash, expires_at) VALUES ('uv:7:99', datetime('now', '+5 minutes'))"
        )
        self.assertEqual(self.authenticate(self.token(version=2)).id, 7)

    def test_stale_session_http_response_has_stable_code(self):
        response = asyncio.run(session_invalid_handler(None, SessionInvalidError()))
        self.assertEqual(response.status_code, 401)
        self.assertEqual(json.loads(response.body), {'detail': 'Invalid token', 'code': 'session_invalid'})

    def test_stale_session_handler_returns_code_to_http_client(self):
        app = FastAPI()
        app.add_exception_handler(SessionInvalidError, session_invalid_handler)

        @app.get('/session')
        def session():
            raise SessionInvalidError()

        response = TestClient(app).get('/session')
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()['code'], 'session_invalid')

    def test_legacy_tokens_are_version_zero(self):
        self.execute('UPDATE user_token_versions SET version = 0 WHERE user_id = 7')
        self.assertEqual(self.authenticate(self.token(version=None)).id, 7)
        self.assertEqual(self.authenticate(self.token(version=0)).id, 7)

    def test_revoked_token_is_rejected_until_expiry(self):
        token = self.token(version=2)
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        self.execute(
            "INSERT INTO revoked_user_tokens (token_hash, expires_at) VALUES (:token_hash, datetime('now', '+5 minutes'))",
            {'token_hash': token_hash},
        )
        self.reject(token, 401, 'Invalid token')
        self.execute(
            "UPDATE revoked_user_tokens SET expires_at = datetime('now', '-5 minutes') WHERE token_hash = :token_hash",
            {'token_hash': token_hash},
        )
        self.assertEqual(self.authenticate(token).id, 7)

    def test_disabled_takes_precedence_over_stale_version(self):
        self.execute('UPDATE users SET disabled = 1 WHERE id = 7')
        self.reject(self.token(version=1), 403, 'Account disabled')
        self.reject(self.token(version=2), 403, 'Account disabled')

    def test_missing_user_is_rejected(self):
        self.execute('DELETE FROM user_token_versions WHERE user_id = 7')
        self.execute('DELETE FROM users WHERE id = 7')
        self.reject(self.token(version=2), 401, 'User not found')

    def test_invalid_token_version_claim_is_rejected(self):
        self.reject(self.token(version='2'), 401, 'Invalid token')

    def test_database_failure_while_checking_revocation_returns_503(self):
        self.execute('DROP TABLE revoked_user_tokens')
        self.reject(self.token(version=2), 503, 'Authentication temporarily unavailable')

    def test_database_failure_while_reading_version_returns_503(self):
        self.execute('DROP TABLE user_token_versions')
        self.reject(self.token(version=2), 503, 'Authentication temporarily unavailable')
