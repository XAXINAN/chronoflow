import unittest
from unittest.mock import patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.main import app, unhandled_exception_handler
from app.routers import system as system_router
from app.services import system as system_service
from app.services.system import ReadinessResult


class ServiceSecurityTests(unittest.TestCase):
    def test_production_configuration_requires_secure_values(self):
        valid = dict(
            app_env='production',
            jwt_secret='test-production-key-with-32-characters',
            database_url='postgresql+psycopg://chronoflow_ai:prod-db-password@postgres:5432/chronoflow',
            _env_file=None,
        )
        for origins in ('', '*', 'http://example.com', 'https://example.com/path'):
            with self.subTest(origins=origins), self.assertRaises(ValidationError):
                Settings(**valid, cors_origins=origins)
        Settings(**valid, cors_origins='https://example.com')
        with self.assertRaises(ValidationError):
            Settings(app_env='production', jwt_secret='change-me', cors_origins='https://example.com', database_url=valid['database_url'], _env_file=None)

    def test_production_configuration_rejects_development_database(self):
        base = dict(
            app_env='production',
            jwt_secret='test-production-key-with-32-characters',
            cors_origins='https://example.com',
            _env_file=None,
        )
        # The built-in development URL (owner role + dev password on loopback) is refused.
        with self.assertRaises(ValidationError):
            Settings(**base, database_url='postgresql+psycopg://chronoflow:chronoflow_dev@127.0.0.1:5433/chronoflow')
        # The owner/superuser role is refused even with a non-dev password.
        with self.assertRaises(ValidationError):
            Settings(**base, database_url='postgresql+psycopg://chronoflow:some-password@postgres:5432/chronoflow')
        # Empty, development and placeholder passwords are refused.
        for password in ('', 'chronoflow_dev', 'replace-with-ai-db-password', 'change-me'):
            with self.subTest(password=password), self.assertRaises(ValidationError):
                Settings(**base, database_url=f'postgresql+psycopg://chronoflow_ai:{password}@postgres:5432/chronoflow')
        # PGPASSWORD 方案：URL 中不含密码（production 由 compose 注入 PGPASSWORD）是允许的。
        Settings(**base, database_url='postgresql+psycopg://chronoflow_ai@postgres:5432/chronoflow')
        # A non-PostgreSQL driver is refused.
        with self.assertRaises(ValidationError):
            Settings(**base, database_url='sqlite:///tmp/chronoflow.db')

    def test_quick_entry_requires_authentication_and_disables_caching(self):
        with TestClient(app) as client:
            response = client.post('/ai/quick-entry', json={})
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.headers['cache-control'], 'no-store')
            self.assertEqual(client.get('/health').status_code, 200)

    def test_readiness_service_returns_degraded_result_instead_of_raising(self):
        class BrokenEngine:
            def connect(self):
                raise RuntimeError('database unavailable')

        with patch('app.database.engine', BrokenEngine()):
            result = system_service.readiness()
        self.assertFalse(result.ok)
        self.assertEqual(result.payload, {'status': 'degraded', 'postgresql': {'ok': False}})

    def test_ready_router_translates_unavailable_database_to_503(self):
        degraded = ReadinessResult(False, {'status': 'degraded', 'postgresql': {'ok': False}})
        with patch.object(system_router, 'readiness', return_value=degraded):
            with self.assertRaises(HTTPException) as error:
                system_router.ready()
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual(error.exception.detail, {'status': 'degraded', 'postgresql': {'ok': False}})

    def test_unhandled_exception_response_is_not_cached(self):
        app = FastAPI()
        app.add_exception_handler(Exception, unhandled_exception_handler)

        @app.get('/boom')
        def boom():
            raise RuntimeError('unexpected')

        with TestClient(app, raise_server_exceptions=False) as client:
            response = client.get('/boom')
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.headers['cache-control'], 'no-store')
        self.assertEqual(response.json(), {'detail': 'Internal Server Error'})
