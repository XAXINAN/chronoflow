package com.chronocloud.chronoflow.common.security;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Base64;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SensitiveDataCipherTest {
    private static final String KEY1 = Base64.getEncoder().encodeToString(new byte[32]);
    private static final String KEY2 = Base64.getEncoder().encodeToString(new byte[] {
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
        17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32
    });
    private static final SensitiveDataCipher.Context CONTEXT = new SensitiveDataCipher.Context("events", "notes", 7, "123");

    @Test void roundTripUsesFreshNonceAndSupportsUnicodeAndEmptyValues() {
        var cipher = new SensitiveDataCipher("v1", Map.of("v1", KEY1));
        String first = cipher.encrypt("私人信息 🔒", CONTEXT);
        String second = cipher.encrypt("私人信息 🔒", CONTEXT);
        assertNotEquals(first, second);
        assertEquals("私人信息 🔒", cipher.decrypt(first, CONTEXT));
        assertEquals("", cipher.decrypt(cipher.encrypt("", CONTEXT), CONTEXT));
        assertNull(cipher.encrypt(null, CONTEXT));
        assertNull(cipher.decrypt(null, CONTEXT));
    }

    @Test void rejectsTamperingAndWrongContext() {
        var cipher = new SensitiveDataCipher("v1", Map.of("v1", KEY1));
        String token = cipher.encrypt("private", CONTEXT);
        String[] parts = token.split("\\.");
        byte[] payload = Base64.getUrlDecoder().decode(parts[2]);
        payload[payload.length - 1] ^= 1;
        String modified = parts[0] + "." + parts[1] + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(payload);
        assertThrows(IllegalStateException.class, () -> cipher.decrypt(modified, CONTEXT));
        assertThrows(IllegalStateException.class, () -> cipher.decrypt(token, new SensitiveDataCipher.Context("events", "notes", 8, "123")));
        assertThrows(IllegalStateException.class, () -> cipher.decrypt(token, new SensitiveDataCipher.Context("events", "address", 7, "123")));
        assertThrows(IllegalStateException.class, () -> cipher.decrypt(token, new SensitiveDataCipher.Context("events", "notes", 7, "124")));
        assertThrows(IllegalStateException.class, () -> cipher.decrypt("plaintext", CONTEXT));
    }

    @Test void readsOldKeyAfterRotationAndFailsWhenKeyMissing() {
        var old = new SensitiveDataCipher("v1", Map.of("v1", KEY1));
        var rotated = new SensitiveDataCipher("v2", Map.of("v1", KEY1, "v2", KEY2));
        String token = old.encrypt("value", CONTEXT);
        assertEquals("value", rotated.decrypt(token, CONTEXT));
        assertTrue(rotated.encrypt("value", CONTEXT).startsWith("cf1.v2."));
        var withoutOldKey = new SensitiveDataCipher("v2", Map.of("v2", KEY2));
        assertThrows(IllegalStateException.class, () -> withoutOldKey.decrypt(token, CONTEXT));
    }

    @Test void rejectsBadKeyConfiguration() {
        assertThrows(IllegalArgumentException.class, () -> new SensitiveDataCipher("v1", Map.of()));
        assertThrows(IllegalArgumentException.class, () -> new SensitiveDataCipher("v1", Map.of("v1", "not-base64")));
        assertThrows(IllegalArgumentException.class, () -> new SensitiveDataCipher("v1", Map.of("v1", "YQ==")));
        assertThrows(IllegalArgumentException.class, () -> new SensitiveDataCipher("v.1", Map.of("v.1", KEY1)));
        assertThrows(IllegalArgumentException.class, () -> new SensitiveDataCipher("v1", Map.of("v1", KEY1, "v2", KEY1)));
    }
}
