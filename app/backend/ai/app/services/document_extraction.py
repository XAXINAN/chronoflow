from __future__ import annotations

import asyncio
import base64
import binascii
import io
import logging
import re
import subprocess
import tempfile
from pathlib import Path
import zipfile
from xml.etree import ElementTree

from ..schemas.quick_entry import InputFile

OFFICE_EXTENSIONS = {'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'}

# Single page cap shared by text extraction and page rendering (TR-AI-02): a PDF
# with more pages than this is rejected up front instead of silently truncating.
MAX_PDF_PAGES = 30


class DocumentExtractionError(Exception):
    """A single uploaded file could not be converted into model content."""


def document_text(name: str, data: bytes) -> str:
    suffix = name.lower().rsplit('.', 1)[-1]
    if suffix == 'txt':
        for encoding in ('utf-8-sig', 'gb18030'):
            try:
                text = data.decode(encoding)
                if len(text) > 100_000:
                    raise ValueError('文件文字过长，请缩小范围后重试')
                return text
            except UnicodeDecodeError:
                pass
        raise ValueError('文本编码无法识别')
    if suffix == 'pdf':
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted or len(reader.pages) > MAX_PDF_PAGES:
            raise ValueError(f'暂不支持加密或超过 {MAX_PDF_PAGES} 页的 PDF')
        text = '\n'.join(page.extract_text() or '' for page in reader.pages)
        if len(text) > 100_000:
            raise ValueError('文件文字过长，请缩小范围后重试')
        return text
    if suffix in ('docx', 'xlsx', 'pptx'):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = [item for item in archive.infolist() if re.match(r'^(word/document|xl/sharedStrings|xl/worksheets/sheet\d+|ppt/slides/slide\d+)\.xml$', item.filename)]
            if len(entries) > 50 or sum(item.file_size for item in entries) > 10_000_000:
                raise ValueError('文件内容过大')
            parts = []
            for item in entries:
                root = ElementTree.fromstring(archive.read(item))
                parts.extend(node.text for node in root.iter() if node.text and node.tag.rsplit('}', 1)[-1] in ('t', 'v'))
            text = ' '.join(parts)
            if len(text) > 100_000:
                raise ValueError('文件文字过长，请缩小范围后重试')
            return text
    raise ValueError('暂不支持识别此文件格式，可转换为 PDF、Office 新格式或文本')


def office_embedded_images(name: str, data: bytes) -> list[tuple[str, str]]:
    """Keep embedded raster images alongside extracted Office text."""
    prefix = {'docx': 'word/media/', 'xlsx': 'xl/media/', 'pptx': 'ppt/media/'}[name.lower().rsplit('.', 1)[-1]]
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = [entry for entry in archive.infolist() if entry.filename.startswith(prefix) and not entry.is_dir()]
        if len(entries) > 10 or sum(entry.file_size for entry in entries) > 7_500_000:
            raise ValueError('文件内图片过多或过大')
        result = []
        for entry in entries:
            raw = archive.read(entry)
            if raw.startswith(b'\xff\xd8\xff'):
                mime = 'image/jpeg'
            elif raw.startswith(b'\x89PNG\r\n\x1a\n'):
                mime = 'image/png'
            elif raw.startswith(b'RIFF') and raw[8:12] == b'WEBP':
                mime = 'image/webp'
            else:
                # Vector/legacy drawing formats (EMF/WMF/SVG/TIFF) cannot be rendered
                # by the vision model; skip them and keep the surrounding text instead
                # of rejecting the whole document (TR-AI-02).
                continue
            result.append((mime, base64.b64encode(raw).decode('ascii')))
        return result


def pdf_text_and_needs_images(data: bytes) -> tuple[str, bool]:
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted or len(reader.pages) > MAX_PDF_PAGES:
        raise ValueError(f'暂不支持加密或超过 {MAX_PDF_PAGES} 页的 PDF')
    if not reader.pages:
        raise ValueError('PDF 没有页面')
    pages = [page.extract_text() or '' for page in reader.pages]
    text = '\n'.join(pages)
    if len(text) > 100_000:
        raise ValueError('文件文字过长，请缩小范围后重试')
    # A page may contain a short text label and a scanned diagram; keep both.
    needs_images = any(not page_text.strip() or len(page.images) > 0 for page, page_text in zip(reader.pages, pages))
    return text, needs_images


def office_pdf(name: str, data: bytes) -> bytes:
    """Convert an Office file to PDF in an isolated, disposable user profile."""
    extension = name.lower().rsplit('.', 1)[-1]
    if extension not in OFFICE_EXTENSIONS:
        raise ValueError('不支持此文件格式')
    with tempfile.TemporaryDirectory(prefix='chronoflow-office-') as directory:
        folder = Path(directory)
        source = folder / f'input.{extension}'
        source.write_bytes(data)
        profile = (folder / 'profile').as_uri()
        try:
            subprocess.run(['libreoffice', '-env:UserInstallation=' + profile, '--headless', '--convert-to', 'pdf', '--outdir', directory, str(source)], check=True, timeout=60, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            output = folder / 'input.pdf'
            if not output.is_file() or output.stat().st_size > 15_000_000:
                raise ValueError('文件转换失败或转换结果过大')
            return output.read_bytes()
        except (FileNotFoundError, subprocess.SubprocessError) as exc:
            raise ValueError('文件转换失败，请检查文件格式后重试') from exc


def render_pdf_pages(data: bytes) -> list[str]:
    """Render scanned PDFs as images for the vision model; never perform OCR here."""
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted or len(reader.pages) > MAX_PDF_PAGES:
        raise ValueError(f'暂不支持加密或超过 {MAX_PDF_PAGES} 页的 PDF')
    if not reader.pages:
        raise ValueError('PDF 没有页面')
    with tempfile.TemporaryDirectory(prefix='chronoflow-pdf-') as directory:
        source = Path(directory) / 'input.pdf'
        source.write_bytes(data)
        try:
            subprocess.run(['pdftoppm', '-jpeg', '-r', '100', '-scale-to', '1600', '-jpegopt', 'quality=80', str(source), str(Path(directory) / 'page')], check=True, timeout=45, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except (FileNotFoundError, subprocess.SubprocessError) as exc:
            raise ValueError('无法转换 PDF 页面，请稍后重试') from exc
        pages = sorted(Path(directory).glob('page-*.jpg'))
        if len(pages) != len(reader.pages):
            raise ValueError('PDF 页面转换不完整')
        images = [page.read_bytes() for page in pages]
        if sum(len(image) for image in images) > 7_500_000:
            raise ValueError('转换后的 PDF 页面过大')
        return [base64.b64encode(image).decode('ascii') for image in images]


async def extract_file_content(item: InputFile) -> tuple[list[dict], bool]:
    """Turn one uploaded file into prompt content parts and an image flag."""
    parts: list[dict] = []
    has_image = False
    try:
        data = base64.b64decode(item.data, validate=True)
        if len(data) > 7_500_000:
            raise ValueError('文件过大')
        if item.mime_type in ('image/jpeg', 'image/png', 'image/webp'):
            valid = (item.mime_type == 'image/jpeg' and data.startswith(b'\xff\xd8\xff')) or (item.mime_type == 'image/png' and data.startswith(b'\x89PNG\r\n\x1a\n')) or (item.mime_type == 'image/webp' and data.startswith(b'RIFF') and data[8:12] == b'WEBP')
            if not valid:
                raise ValueError('图片格式不正确')
            has_image = True
            parts.append({'type': 'image_url', 'image_url': {'url': f'data:{item.mime_type};base64,{item.data}'}})
            return parts, has_image
        if item.mime_type == 'application/pdf':
            if not data.startswith(b'%PDF-'):
                raise ValueError('PDF 格式不正确')
            extracted, needs_images = await asyncio.to_thread(pdf_text_and_needs_images, data)
            if extracted.strip():
                parts.append({'type': 'text', 'text': f'文件 {item.name} 的内容（仅供识别）：\n{extracted}'})
            if needs_images:
                pages = await asyncio.to_thread(render_pdf_pages, data)
                has_image = True
                parts.extend({'type': 'image_url', 'image_url': {'url': f'data:image/jpeg;base64,{page}'}} for page in pages)
            return parts, has_image
        suffix = item.name.lower().rsplit('.', 1)[-1]
        if suffix in {'ppt', 'pptx'}:
            # Preserve slide layouts, tables and charts, not just text runs.
            pdf = await asyncio.to_thread(office_pdf, item.name, data)
            extracted, _ = await asyncio.to_thread(pdf_text_and_needs_images, pdf)
            pages = await asyncio.to_thread(render_pdf_pages, pdf)
            has_image = True
            parts.extend({'type': 'image_url', 'image_url': {'url': f'data:image/jpeg;base64,{page}'}} for page in pages)
        else:
            if suffix in {'doc', 'xls'}:
                extracted = ''
            else:
                extracted = await asyncio.to_thread(document_text, item.name, data)
            embedded = await asyncio.to_thread(office_embedded_images, item.name, data) if suffix in {'docx', 'xlsx'} else []
            if embedded:
                has_image = True
                parts.extend({'type': 'image_url', 'image_url': {'url': f'data:{mime};base64,{encoded}'}} for mime, encoded in embedded)
            if not extracted.strip() and not embedded and suffix in OFFICE_EXTENSIONS:
                pdf = await asyncio.to_thread(office_pdf, item.name, data)
                extracted, needs_images = await asyncio.to_thread(pdf_text_and_needs_images, pdf)
                if needs_images:
                    pages = await asyncio.to_thread(render_pdf_pages, pdf)
                    has_image = True
                    parts.extend({'type': 'image_url', 'image_url': {'url': f'data:image/jpeg;base64,{page}'}} for page in pages)
        if extracted.strip():
            parts.append({'type': 'text', 'text': f'文件 {item.name} 的内容（仅供识别）：\n{extracted}'})
        elif suffix not in OFFICE_EXTENSIONS:
            raise ValueError('文件中没有可识别的内容')
        return parts, has_image
    except (ValueError, binascii.Error, zipfile.BadZipFile, ElementTree.ParseError) as exc:
        raise DocumentExtractionError(f'{item.name}：{exc}') from exc
    except Exception as exc:
        logging.getLogger(__name__).warning('Document extraction failed: %s', type(exc).__name__)
        raise DocumentExtractionError(f'{item.name}：文件无法识别，请检查格式') from exc
