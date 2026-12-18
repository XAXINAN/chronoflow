import unittest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from app.config import Settings
from app.main import app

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
