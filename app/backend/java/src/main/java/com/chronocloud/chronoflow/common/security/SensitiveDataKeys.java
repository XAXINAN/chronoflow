package com.chronocloud.chronoflow.common.security;

import java.util.LinkedHashMap;

/** Parses explicit key identifiers; no implicit development or production key is generated. */
public final class SensitiveDataKeys {
    private SensitiveDataKeys() {}

    public static SensitiveDataCipher fromConfiguration(String active, String configured) {
        if (active == null || active.isBlank() || configured == null || configured.isBlank()) {
            throw new IllegalStateException("SENSITIVE_DATA_ACTIVE_KEY and SENSITIVE_DATA_KEYS are required");
        }
        var keys = new LinkedHashMap<String, String>();
        for (String entry : configured.split(",", -1)) {
            int separator = entry.indexOf('=');
            if (separator < 1 || separator == entry.length() - 1) {
                throw new IllegalStateException("Invalid SENSITIVE_DATA_KEYS configuration");
            }
            String id = entry.substring(0, separator).trim();
            String value = entry.substring(separator + 1).trim();
            if (keys.putIfAbsent(id, value) != null) {
                throw new IllegalStateException("Duplicate sensitive-data key identifier");
            }
        }
        try { return new SensitiveDataCipher(active.trim(), keys); }
        catch (IllegalArgumentException e) { throw new IllegalStateException("Invalid sensitive-data key configuration", e); }
    }

    public static ContactBlindIndex contactIndex(String encodedIndexKey, String configuredEncryptionKeys) {
        if (encodedIndexKey == null || encodedIndexKey.isBlank()) {
            throw new IllegalStateException("SENSITIVE_CONTACT_INDEX_KEY is required");
        }
        ContactBlindIndex index;
        byte[] contact = null;
        try {
            index = new ContactBlindIndex(encodedIndexKey);
            contact = java.util.Base64.getDecoder().decode(encodedIndexKey);
            for (String entry : configuredEncryptionKeys.split(",", -1)) {
                int separator = entry.indexOf('=');
                if (separator < 1) throw new IllegalArgumentException("Invalid encryption key entry");
                byte[] encryption = java.util.Base64.getDecoder().decode(entry.substring(separator + 1).trim());
                try {
                    if (java.security.MessageDigest.isEqual(contact, encryption)) {
                        throw new IllegalStateException("Contact index key must differ from every encryption key");
                    }
                } finally { java.util.Arrays.fill(encryption, (byte) 0); }
            }
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new IllegalStateException("Invalid contact index key configuration", e);
        } finally {
            if (contact != null) java.util.Arrays.fill(contact, (byte) 0);
        }
        return index;
    }
}
