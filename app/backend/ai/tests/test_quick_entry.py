import base64
import io
import unittest
import zipfile
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from app.routers.quick_entry import quick_entry
from app.schemas.quick_entry import InputFile, QuickEntryInput
from app.services.document_extraction import document_text, pdf_text_and_needs_images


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
        with patch('app.services.quick_entry_service.llm_provider', return_value=provider):
            result = await quick_entry(body, user=None)
        self.assertEqual(result.title, '开会')
        self.assertEqual(result.place_name, '教室')
        self.assertIn('地点：教室', str(calls))

    async def test_multiple_events_keep_legacy_first_item(self):
        class Model:
            async def ainvoke(self, messages):
                return SimpleNamespace(content='{"items":[{"title":"会议","time":"2027-01-01T09:00"},{"title":"复盘","time":"2027-01-02"}]}')
        provider = SimpleNamespace(create_chat_model=lambda: Model())
        with patch('app.services.quick_entry_service.llm_provider', return_value=provider):
            result = await quick_entry(QuickEntryInput(kind='event', text='两条日程', local_now='2026-12-31T17:56:00+08:00'), user=None)
        self.assertEqual(result.title, '会议')
        self.assertEqual([(item.title, item.time) for item in result.items], [('会议', '2027-01-01T09:00'), ('复盘', '2027-01-02')])

    async def test_tomorrow_without_time_preserves_date(self):
        class Model:
            async def ainvoke(self, messages):
                return SimpleNamespace(content='{"title":"帮学生看挑战杯PPT","time":""}')
        provider = SimpleNamespace(create_chat_model=lambda: Model())
        with patch('app.services.quick_entry_service.llm_provider', return_value=provider):
            result = await quick_entry(QuickEntryInput(kind='event', text='明天帮学生看挑战杯PPT', local_now='2026-12-31T17:56:00+08:00'), user=None)
            ambiguous = await quick_entry(QuickEntryInput(kind='event', text='明天或者后天开会', local_now='2026-12-31T17:56:00+08:00'), user=None)
        self.assertEqual(result.time, '2027-01-01')
        self.assertEqual(ambiguous.time, '')

    async def test_pdf_image_and_text_share_one_model_call(self):
        calls = []
        class Model:
            async def ainvoke(self, messages):
                calls.append(messages)
                return SimpleNamespace(content='{"title":"会议"}')
        provider = SimpleNamespace(create_vision_model=lambda: Model())
        body = QuickEntryInput(kind='event', text='明天开会', files=[
            InputFile(name='通知.pdf', mime_type='application/pdf', data=encoded(b'%PDF-test')),
            InputFile(name='照片.png', mime_type='image/png', data=encoded(b'\x89PNG\r\n\x1a\nexample')),
        ], local_now='2026-12-17T12:00:00+08:00')
        with patch('app.services.quick_entry_service.llm_provider', return_value=provider), \
             patch('app.services.document_extraction.pdf_text_and_needs_images', return_value=('', True)), \
             patch('app.services.document_extraction.render_pdf_pages', return_value=[encoded(b'page')]):
            result = await quick_entry(body, user=None)
        self.assertEqual(result.title, '会议')
        self.assertEqual(len(calls), 1)
        content = calls[0][0].content
        self.assertEqual([part['type'] for part in content], ['text', 'image_url', 'image_url'])
        self.assertEqual(content[1]['image_url']['url'], 'data:image/jpeg;base64,' + encoded(b'page'))

    async def test_legacy_office_and_image_use_one_model_call(self):
        calls = []
        class Model:
            async def ainvoke(self, messages):
                calls.append(messages)
                return SimpleNamespace(content='{"title":"开会"}')
        provider = SimpleNamespace(create_vision_model=lambda: Model())
        body = QuickEntryInput(kind='event', text='明天', files=[
            InputFile(name='通知.doc', mime_type='application/msword', data=encoded(b'legacy')),
            InputFile(name='照片.png', mime_type='image/png', data=encoded(b'\x89PNG\r\n\x1a\nexample')),
        ], local_now='2026-12-17T12:00:00+08:00')
        with patch('app.services.quick_entry_service.llm_provider', return_value=provider), \
             patch('app.services.document_extraction.office_pdf', return_value=b'%PDF-converted') as convert, \
             patch('app.services.document_extraction.pdf_text_and_needs_images', return_value=('地点：教室', False)):
            result = await quick_entry(body, user=None)
        self.assertEqual(result.title, '开会')
        convert.assert_called_once_with('通知.doc', b'legacy')
        self.assertEqual(len(calls), 1)
        self.assertEqual([part['type'] for part in calls[0][0].content], ['text', 'text', 'image_url'])
        self.assertIn('地点：教室', calls[0][0].content[1]['text'])

    async def test_office_conversion_failure_rejects_request(self):
        body = QuickEntryInput(kind='todo', files=[InputFile(name='a.doc', mime_type='application/msword', data=encoded(b'bad'))], local_now='2026-12-17T12:00:00+08:00')
        with patch('app.services.document_extraction.office_pdf', side_effect=ValueError('文件转换失败')):
            with self.assertRaises(HTTPException) as error:
                await quick_entry(body, user=None)
        self.assertEqual(error.exception.status_code, 422)

    async def test_office_text_and_embedded_image_share_request(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            archive.writestr('word/document.xml', '<document><t>明天会议</t></document>')
            archive.writestr('word/media/image1.png', b'\x89PNG\r\n\x1a\nexample')
        calls = []
        class Model:
            async def ainvoke(self, messages):
                calls.append(messages)
                return SimpleNamespace(content='{"title":"会议"}')
        body = QuickEntryInput(kind='event', text='补充', files=[InputFile(name='通知.docx', mime_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document', data=encoded(buffer.getvalue()))], local_now='2026-12-17T12:00:00+08:00')
        with patch('app.services.quick_entry_service.llm_provider', return_value=SimpleNamespace(create_vision_model=lambda: Model())):
            await quick_entry(body, user=None)
        self.assertEqual(len(calls), 1)
        content = calls[0][0].content
        self.assertEqual([part['type'] for part in content], ['text', 'image_url', 'text'])
        self.assertIn('明天会议', content[-1]['text'])

    async def test_presentation_includes_rendered_slide_even_with_text(self):
        calls = []
        class Model:
            async def ainvoke(self, messages):
                calls.append(messages)
                return SimpleNamespace(content='{"title":"项目会议"}')
        body = QuickEntryInput(kind='event', text='周四', files=[InputFile(name='议程.pptx', mime_type='application/vnd.openxmlformats-officedocument.presentationml.presentation', data=encoded(b'pptx'))], local_now='2026-12-17T12:00:00+08:00')
        provider = SimpleNamespace(create_vision_model=lambda: Model())
        with patch('app.services.quick_entry_service.llm_provider', return_value=provider), \
             patch('app.services.document_extraction.office_pdf', return_value=b'%PDF'), \
             patch('app.services.document_extraction.pdf_text_and_needs_images', return_value=('项目会议', False)), \
             patch('app.services.document_extraction.render_pdf_pages', return_value=[encoded(b'slide')]):
            await quick_entry(body, user=None)
        content = calls[0][0].content
        self.assertEqual([part['type'] for part in content], ['text', 'image_url', 'text'])
        self.assertIn('项目会议', content[-1]['text'])

    async def test_missing_model_configuration_returns_clear_error(self):
        provider = SimpleNamespace(create_chat_model=lambda: (_ for _ in ()).throw(RuntimeError('missing credentials')))
        body = QuickEntryInput(kind='event', text='明天开会', local_now='2026-12-17T12:00:00+08:00')
        with patch('app.services.quick_entry_service.llm_provider', return_value=provider):
            with self.assertRaises(HTTPException) as error:
                await quick_entry(body, user=None)
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual(error.exception.detail, '智能识别服务尚未配置')

    async def test_invalid_image_rejected_before_model(self):
        body = QuickEntryInput(kind='todo', files=[InputFile(name='a.png', mime_type='image/png', data=encoded(b'not an image'))], local_now='2026-12-17T12:00:00+08:00')
        with self.assertRaises(HTTPException) as error:
            await quick_entry(body, user=None)
        self.assertEqual(error.exception.status_code, 422)

    def test_pdf_page_with_text_and_image_keeps_visual_content(self):
        from pypdf import PdfWriter
        from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject, NumberObject
        writer = PdfWriter()
        page = writer.add_blank_page(width=200, height=200)
        image = DecodedStreamObject()
        image.set_data(b'\xff\x00\x00')
        image.update({NameObject('/Type'): NameObject('/XObject'), NameObject('/Subtype'): NameObject('/Image'), NameObject('/Width'): NumberObject(1), NameObject('/Height'): NumberObject(1), NameObject('/ColorSpace'): NameObject('/DeviceRGB'), NameObject('/BitsPerComponent'): NumberObject(8)})
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica')})
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): writer._add_object(font)}), NameObject('/XObject'): DictionaryObject({NameObject('/Im1'): writer._add_object(image)})})
        content = DecodedStreamObject()
        content.set_data(b'BT /F1 12 Tf 10 100 Td (Meeting) Tj ET q 10 0 0 10 10 10 cm /Im1 Do Q')
        page[NameObject('/Contents')] = writer._add_object(content)
        buffer = io.BytesIO()
        writer.write(buffer)
        text, needs_images = pdf_text_and_needs_images(buffer.getvalue())
        self.assertIn('Meeting', text)
        self.assertTrue(needs_images)

    def test_long_text_is_rejected_instead_of_silently_truncated(self):
        with self.assertRaisesRegex(ValueError, '文件文字过长'):
            document_text('说明.txt', b'a' * 100_001)

    def test_office_text_and_expansion_limit(self):
        def make_zip(content):
            buffer = io.BytesIO()
            with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
                archive.writestr('word/document.xml', content)
            return buffer.getvalue()
        self.assertIn('会议', document_text('通知.docx', make_zip('<document><t>会议</t></document>')))
        with self.assertRaises(ValueError):
            document_text('通知.docx', make_zip('<x>' + 'a' * 10_000_001 + '</x>'))

    def test_office_embedded_images_skips_unsupported_formats(self):
        from app.services.document_extraction import office_embedded_images
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            archive.writestr('word/media/image1.png', b'\x89PNG\r\n\x1a\nexample')
            archive.writestr('word/media/image2.emf', b'\x01\x00\x00\x00\x20\x45\x4d\x46')
            archive.writestr('word/media/image3.jpg', b'\xff\xd8\xff\xe0example')
        images = office_embedded_images('通知.docx', buffer.getvalue())
        self.assertEqual([mime for mime, _ in images], ['image/png', 'image/jpeg'])

    def test_pdf_page_cap_is_unified_at_thirty(self):
        from pypdf import PdfWriter
        from app.services.document_extraction import MAX_PDF_PAGES
        self.assertEqual(MAX_PDF_PAGES, 30)
        writer = PdfWriter()
        for _ in range(MAX_PDF_PAGES + 1):
            writer.add_blank_page(width=200, height=200)
        buffer = io.BytesIO()
        writer.write(buffer)
        with self.assertRaisesRegex(ValueError, '超过 30 页'):
            pdf_text_and_needs_images(buffer.getvalue())

    def test_render_pdf_pages_uses_unified_page_cap(self):
        from pypdf import PdfWriter
        from app.services import document_extraction as de
        writer = PdfWriter()
        for _ in range(15):
            writer.add_blank_page(width=200, height=200)
        buffer = io.BytesIO()
        writer.write(buffer)
        # 15 pages is within the unified 30-page cap, so the page guard must not fire;
        # pdftoppm is absent here, so patch it out and assert the conversion error.
        with patch('app.services.document_extraction.subprocess.run', side_effect=FileNotFoundError('pdftoppm')):
            with self.assertRaises(ValueError) as error:
                de.render_pdf_pages(buffer.getvalue())
        self.assertIn('无法转换 PDF 页面', str(error.exception))
