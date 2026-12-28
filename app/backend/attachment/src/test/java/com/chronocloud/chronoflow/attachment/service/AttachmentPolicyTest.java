package com.chronocloud.chronoflow.attachment.service;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class AttachmentPolicyTest {
    @Test void allowsImagesAndDocumentsOnly() {
        assertTrue(AttachmentPolicy.allowed("image/jpeg"));
        assertTrue(AttachmentPolicy.allowed("application/pdf"));
        assertTrue(AttachmentPolicy.allowed("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
        assertTrue(AttachmentPolicy.allowed(" text/plain "));
        assertFalse(AttachmentPolicy.allowed("image/svg+xml"));
        assertFalse(AttachmentPolicy.allowed("text/html"));
        assertFalse(AttachmentPolicy.allowed("application/zip"));
        assertFalse(AttachmentPolicy.allowed(null));
    }

    @Test void onlyPdfAndTextUseBrowserPreview() {
        assertTrue(AttachmentPolicy.browserPreviewable("application/pdf"));
        assertTrue(AttachmentPolicy.browserPreviewable("text/plain"));
        assertFalse(AttachmentPolicy.browserPreviewable("application/msword"));
        assertFalse(AttachmentPolicy.browserPreviewable("image/jpeg"));
    }

    @Test void derivesServerSideKeysAndExtensions() {
        assertEquals("jpg", AttachmentPolicy.extensionFor("image/jpeg"));
        assertEquals("pdf", AttachmentPolicy.extensionFor("application/pdf"));
        assertEquals("attachments/staging/7/upload-id.upload",
                AttachmentPolicy.stagingObjectKey(7, "upload-id"));
        assertEquals("attachments/users/7/upload-id.pdf",
                AttachmentPolicy.finalObjectKey(7, "upload-id", "application/pdf"));
    }

    @Test void sanitizesDisplayNamesWithoutPathsOrControlCharacters() {
        assertEquals("report.pdf", AttachmentPolicy.sanitizeFileName("../secret/report.pdf"));
        assertEquals("ab.txt", AttachmentPolicy.sanitizeFileName("a\"b.txt"));
        assertEquals("notes.txt", AttachmentPolicy.sanitizeFileName("notes.txt\r\n"));
        assertNull(AttachmentPolicy.sanitizeFileName("   "));
        assertNull(AttachmentPolicy.sanitizeFileName(".."));
        String longName = "x".repeat(300) + ".txt";
        assertEquals(AttachmentPolicy.MAX_FILE_NAME, AttachmentPolicy.sanitizeFileName(longName).length());
    }

    @Test void buildsRfc5987DownloadHeaders() {
        String header = AttachmentPolicy.contentDisposition("合同 2026.pdf");
        assertTrue(header.startsWith("attachment; filename=\""));
        assertTrue(header.contains("filename*=UTF-8''"));
        assertTrue(header.contains("%E5%90%88%E5%90%8C"));
    }

    @Test void enforcesSizeBounds() {
        assertTrue(AttachmentPolicy.validSize(1, 15_728_640));
        assertTrue(AttachmentPolicy.validSize(15_728_640, 15_728_640));
        assertFalse(AttachmentPolicy.validSize(0, 15_728_640));
        assertFalse(AttachmentPolicy.validSize(15_728_641, 15_728_640));
    }

    @Test void clampsConfiguredMaxBytesToFifteenMiB() {
        assertEquals(15 * 1024 * 1024, AttachmentPolicy.clampMaxBytes(30 * 1024 * 1024));
        assertEquals(15 * 1024 * 1024, AttachmentPolicy.clampMaxBytes(15 * 1024 * 1024));
        assertEquals(10 * 1024 * 1024, AttachmentPolicy.clampMaxBytes(10 * 1024 * 1024));
        assertEquals(AttachmentPolicy.MAX_BYTES, 15 * 1024 * 1024);
    }

    @Test void groupAttachmentsHaveFiftyMiBTotalBudget() {
        assertEquals(50 * 1024 * 1024, AttachmentPolicy.MAX_GROUP_TOTAL_BYTES);
    }
}
