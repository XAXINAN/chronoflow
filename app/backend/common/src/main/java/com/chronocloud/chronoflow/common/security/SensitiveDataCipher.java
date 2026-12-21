package com.chronocloud.chronoflow.common.security;

import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Authenticated encryption for database values. Key storage and migration are the caller's responsibility. */
public final class SensitiveDataCipher {
    private static final int NONCE_BYTES = 12;
    private static final int TAG_BYTES = 16;
    private static final String FORMAT = "cf1";
    private final Map<String, SecretKeySpec> keys;
    private final String activeKey;
    private final SecureRandom random = new SecureRandom();

    /** Keys are independently generated 32-byte AES keys, encoded as standard Base64. */
    public SensitiveDataCipher(String activeKey, Map<String, String> encodedKeys) {
        Objects.requireNonNull(activeKey, "activeKey");
        Objects.requireNonNull(encodedKeys, "encodedKeys");
        var parsed = new LinkedHashMap<String, SecretKeySpec>();
        encodedKeys.forEach((id, encoded) -> {
            if (id == null || !id.matches("[A-Za-z0-9_-]{1,32}")) {
                throw new IllegalArgumentException("Invalid encryption key identifier");
            }
            byte[] bytes;
            try { bytes = Base64.getDecoder().decode(encoded); }
            catch (RuntimeException e) { throw new IllegalArgumentException("Invalid encryption key encoding", e); }
            if (bytes.length != 32) throw new IllegalArgumentException("Encryption keys must contain 32 bytes");
            for (var existing : parsed.values()) {
                if (java.security.MessageDigest.isEqual(existing.getEncoded(), bytes)) {
                    java.util.Arrays.fill(bytes, (byte) 0);
                    throw new IllegalArgumentException("Encryption key identifiers must use distinct keys");
                }
            }
            parsed.put(id, new SecretKeySpec(bytes, "AES"));
            java.util.Arrays.fill(bytes, (byte) 0);
        });
        if (!parsed.containsKey(activeKey)) throw new IllegalArgumentException("Active encryption key is missing");
        this.keys = Map.copyOf(parsed);
        this.activeKey = activeKey;
    }

    /** The immutable context identifies the data's owner, record, and purpose. */
    public record Context(String table, String column, long ownerId, String recordId) {
        public Context {
            if (table == null || table.isBlank() || column == null || column.isBlank()
                    || recordId == null || recordId.isBlank() || ownerId <= 0) {
                throw new IllegalArgumentException("Invalid encryption context");
            }
        }
        private byte[] bytes() {
            try {
                var buffer = new ByteArrayOutputStream();
                var out = new DataOutputStream(buffer);
                for (String part : new String[] {"chronoflow-sensitive-data-v1", table, column, Long.toString(ownerId), recordId}) {
                    byte[] bytes = part.getBytes(StandardCharsets.UTF_8);
                    out.writeInt(bytes.length);
                    out.write(bytes);
                }
                return buffer.toByteArray();
            } catch (IOException e) { throw new IllegalStateException(e); }
        }
    }

    public String encrypt(String value, Context context) {
        if (value == null) return null;
        Objects.requireNonNull(context, "context");
        try {
            byte[] nonce = new byte[NONCE_BYTES];
            random.nextBytes(nonce);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, keys.get(activeKey), new GCMParameterSpec(TAG_BYTES * 8, nonce));
            cipher.updateAAD(context.bytes());
            byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] combined = new byte[nonce.length + encrypted.length];
            System.arraycopy(nonce, 0, combined, 0, nonce.length);
            System.arraycopy(encrypted, 0, combined, nonce.length, encrypted.length);
            return FORMAT + "." + activeKey + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(combined);
        } catch (GeneralSecurityException e) { throw new IllegalStateException("Sensitive data encryption failed", e); }
    }

    public String decrypt(String token, Context context) {
        if (token == null) return null;
        Objects.requireNonNull(context, "context");
        try {
            String[] parts = token.split("\\.", -1);
            if (parts.length != 3 || !FORMAT.equals(parts[0])) throw new IllegalArgumentException("Invalid encrypted value format");
            SecretKeySpec key = keys.get(parts[1]);
            if (key == null) throw new IllegalArgumentException("Unknown encryption key identifier");
            byte[] combined = Base64.getUrlDecoder().decode(parts[2]);
            if (combined.length < NONCE_BYTES + TAG_BYTES) throw new IllegalArgumentException("Invalid encrypted value length");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BYTES * 8, combined, 0, NONCE_BYTES));
            cipher.updateAAD(context.bytes());
            return new String(cipher.doFinal(combined, NONCE_BYTES, combined.length - NONCE_BYTES), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("Sensitive data decryption failed", e);
        }
    }
}
