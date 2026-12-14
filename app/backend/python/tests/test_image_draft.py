import base64
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.routers.image_draft import ImageDraftInput, image_draft


class ImageDraftTests(unittest.IsolatedAsyncioTestCase):
    async def test_multiple_drafts_are_returned_without_writes(self):
        class Model:
            async def ainvoke(self, _messages):
                return SimpleNamespace(content='{"items":[{"title":"会议","time":"2026-12-20T09:00","notes":""},{"title":"提交材料","time":"","notes":"待确认"}]}')
        provider = SimpleNamespace(create_vision_model=lambda: Model())
        body = ImageDraftInput(kind='event', image_base64=base64.b64encode(b'\x89PNG\r\n\x1a\nexample').decode(), mime_type='image/png', local_now='2026-12-14T12:00:00+08:00')
        with patch('app.routers.image_draft.llm_provider', return_value=provider):
            result = await image_draft(body, user=None)
        self.assertEqual([item.title for item in result.items], ['会议', '提交材料'])
        self.assertEqual(result.items[1].time, '')
