import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.main import app
from app.routers import system as system_router
from app.services import system as system_service
from app.services.system import ReadinessResult


class ServiceSecurityTests(unittest.TestCase):
    def test_production_configuration_requires_secure_values(self):
        valid = dict(app_env='production', jwt_secret='test-production-key-with-32-characters', _env_file=None)
        for origins in ('', '*', 'http://example.com', 'https://example.com/path'):
            with self.subTest(origins=origins), self.assertRaises(ValidationError):
                Settings(**valid, cors_origins=origins)
        Settings(**valid, cors_origins='https://example.com')
        with self.assertRaises(ValidationError):
            Settings(app_env='production', jwt_secret='change-me', cors_origins='https://example.com', _env_file=None)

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
