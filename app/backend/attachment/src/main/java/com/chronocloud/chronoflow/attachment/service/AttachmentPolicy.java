package com.chronocloud.chronoflow.attachment.service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Pure attachment rules shared by the upload/complete path and by tests.
 *
 * <p>The content-type whitelist is also the security boundary: objects are
 * served from a private bucket with a signed GET, and documents carry
 * {@code Content-Disposition: attachment} so they download instead of
 * rendering inline. The bucket rejects response Content-Type overrides, so the
 * stored whitelisted type is kept. SVG/HTML are deliberately excluded.</p>
 */
public final class AttachmentPolicy {
    public static final int MAX_PER_ITEM = 5;
    public static final int MAX_FILE_NAME = 200;
    public static final int MAX_CONTENT_TYPE = 100;
    /** Hard ceiling for a single attachment (15 MiB), regardless of configuration. */
    public static final int MAX_BYTES = 15 * 1024 * 1024;
    /** Total budget for all attachments on one group event or group todo (50 MiB). */
    public static final int MAX_GROUP_TOTAL_BYTES = 50 * 1024 * 1024;

    private static final Map<String, String> EXTENSIONS = extensions();

    private AttachmentPolicy() {}

    private static Map<String, String> extensions() {
        Map<String, String> values = new LinkedHashMap<>();
        values.put("image/jpeg", "jpg");
        values.put("image/png", "png");
        values.put("image/webp", "webp");
        values.put("application/pdf", "pdf");
        values.put("application/msword", "doc");
        values.put("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx");
        values.put("application/vnd.ms-excel", "xls");
        values.put("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx");
        values.put("application/vnd.ms-powerpoint", "ppt");
        values.put("application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx");
        values.put("text/plain", "txt");
        return Map.copyOf(values);
    }

    /** Returns the server-chosen extension for an allowed type, or null. */
    public static String extensionFor(String contentType) {
        if (contentType == null) return null;
        return EXTENSIONS.get(contentType.trim().toLowerCase(java.util.Locale.ROOT));
    }

    public static boolean allowed(String contentType) {
        return extensionFor(contentType) != null;
    }

    public static boolean isImage(String contentType) {
        return "image/jpeg".equals(contentType) || "image/png".equals(contentType) || "image/webp".equals(contentType);
    }

    /**
     * PDF and plain text can be shown by a normal browser tab. Office files
     * have no reliable in-browser renderer, so they keep the download header.
     */
    public static boolean browserPreviewable(String contentType) {
        return "application/pdf".equals(contentType) || "text/plain".equals(contentType);
    }

    /** The final object key is derived from server values only. */
    public static String finalObjectKey(long userId, String uploadId, String contentType) {
        String extension = extensionFor(contentType);
        if (extension == null) throw new IllegalArgumentException("Unsupported attachment content type");
        return "attachments/users/" + userId + "/" + uploadId + "." + extension;
    }

    public static String stagingObjectKey(long userId, String uploadId) {
        return "attachments/staging/" + userId + "/" + uploadId + ".upload";
    }

    /**
     * Keeps a display name without path or control characters. Returns null
     * when nothing usable remains.
     */
    public static String sanitizeFileName(String name) {
        if (name == null) return null;
        String value = name.replace('\\', '/');
        int slash = value.lastIndexOf('/');
        if (slash >= 0) value = value.substring(slash + 1);
        StringBuilder cleaned = new StringBuilder(value.length());
        for (int index = 0; index < value.length(); index += 1) {
            char character = value.charAt(index);
            if (character < 0x20 || character == 0x7f) continue;
            if (character == '"' || character == '\'') continue;
            cleaned.append(character);
        }
        String trimmed = cleaned.toString().trim();
        if (trimmed.isEmpty() || ".".equals(trimmed) || "..".equals(trimmed)) return null;
        if (trimmed.codePointCount(0, trimmed.length()) > MAX_FILE_NAME) {
            int end = trimmed.offsetByCodePoints(0, MAX_FILE_NAME);
            trimmed = trimmed.substring(0, end);
        }
        return trimmed;
    }

    /** RFC 5987 disposition for a user-supplied display name. */
    public static String contentDisposition(String fileName) {
        String fallback = fileName == null ? "attachment" : fileName.replaceAll("[^A-Za-z0-9._ -]", "_");
        if (fallback.isBlank()) fallback = "attachment";
        String encoded = URLEncoder.encode(fileName == null ? "attachment" : fileName, StandardCharsets.UTF_8)
                .replace("+", "%20");
        return "attachment; filename=\"" + fallback + "\"; filename*=UTF-8''" + encoded;
    }

    /** Maximum value for the request's declared size. */
    public static boolean validSize(int size, int maxBytes) {
        return size > 0 && size <= maxBytes;
    }

    /** Clamps a configured limit to the 15 MiB hard ceiling (L-09). */
    public static int clampMaxBytes(int configured) {
        return Math.min(configured, MAX_BYTES);
    }
}
