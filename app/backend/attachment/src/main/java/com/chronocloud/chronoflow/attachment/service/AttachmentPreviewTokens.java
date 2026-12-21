package com.chronocloud.chronoflow.attachment.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Short-lived HMAC tokens used by browser-openable inline previews. */
@Component
public class AttachmentPreviewTokens {
    @Value("${ATTACHMENT_PREVIEW_TOKEN_TTL_SECONDS:300}") private int previewTtl;
    @Value("${chronoflow.jwt-secret:}") private String previewSecret;

    public String issue(long attachmentId) {
        long expires = Instant.now().getEpochSecond() + Math.max(60, previewTtl);
        String payload = attachmentId + "." + expires;
        return payload + "." + sign(payload);
    }

    public boolean valid(long attachmentId, String token) {
        if (token == null) return false;
        String[] parts = token.split("\\.");
        if (parts.length != 3 || !String.valueOf(attachmentId).equals(parts[0])) return false;
        long expires;
        try {
            expires = Long.parseLong(parts[1]);
        } catch (NumberFormatException exception) {
            return false;
        }
        if (Instant.now().getEpochSecond() > expires) return false;
        byte[] expected = sign(parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(expected, parts[2].getBytes(StandardCharsets.US_ASCII));
    }

    private String sign(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(previewSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("Could not sign preview token", exception);
        }
    }
}
