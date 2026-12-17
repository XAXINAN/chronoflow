import base64
import io
import unittest
import zipfile
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from app.routers.quick_entry import InputFile, QuickEntryInput, document_text, quick_entry


def encoded(data):
    return base64.b64encode(data).decode()


class QuickEntryTests(unittest.IsolatedAsyncioTestCase):
    async def test_text_and_document_are_sent_as_one_draft(self):
        calls = []
        class Model:
            async def ainvoke(self, messages):
                calls.append(messages)
                return SimpleNamespace(content='{"title":"开会","time":"2026-12-18T15:00","notes":"","place_name":"教室","address":""}')
        provider = SimpleNamespace(create_chat_model=lambda: Model())
        body = QuickEntryInput(kind='event', text='明天下午开会', files=[InputFile(name='通知.txt', mime_type='text/plain', data=encoded('地点：教室'.encode()))], local_now='2026-12-17T12:00:00+08:00')
        with patch('app.routers.quick_entry.llm_provider', return_value=provider):
            result = await quick_entry(body, user=None)
        self.assertEqual(result.title, '开会')
        self.assertEqual(result.place_name, '教室')
        self.assertIn('地点：教室', str(calls))

    async def test_invalid_image_rejected_before_model(self):
        body = QuickEntryInput(kind='todo', files=[InputFile(name='a.png', mime_type='image/png', data=encoded(b'not an image'))], local_now='2026-12-17T12:00:00+08:00')
        with self.assertRaises(HTTPException) as error:
            await quick_entry(body, user=None)
        self.assertEqual(error.exception.status_code, 422)

    def test_office_text_and_expansion_limit(self):
        def make_zip(content):
            buffer = io.BytesIO()
            with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
                archive.writestr('word/document.xml', content)
            return buffer.getvalue()
        self.assertIn('会议', document_text('通知.docx', make_zip('<document><t>会议</t></document>')))
        with self.assertRaises(ValueError):
            document_text('通知.docx', make_zip('<x>' + 'a' * 10_000_001 + '</x>'))
