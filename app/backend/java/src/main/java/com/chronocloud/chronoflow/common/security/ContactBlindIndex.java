package com.chronocloud.chronoflow.common.security;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.Set;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Keyed lookup tokens. The independently managed key must not be shared with encryption. */
public final class ContactBlindIndex {
    private final SecretKeySpec key;

    public ContactBlindIndex(String encodedKey) {
        byte[] bytes;
        try { bytes = Base64.getDecoder().decode(encodedKey); }
        catch (RuntimeException e) { throw new IllegalArgumentException("Invalid contact index key encoding", e); }
        if (bytes.length != 32) throw new IllegalArgumentException("Contact index key must contain 32 bytes");
        this.key = new SecretKeySpec(bytes, "HmacSHA256");
        java.util.Arrays.fill(bytes, (byte) 0);
    }

    public String phone(String value) { return digest("phone-exact-v1", value); }
    public String email(String value) { return digest("email-exact-v1", value); }
    public String phoneFragment(String value) { return digest("phone-fragment-v1", value); }

    /**
     * Supports the existing administrator substring search, including one-character searches.
     * Equality and substring membership remain visible to someone who can read the index.
     */
    public Set<String> phoneFragments(String value) {
        if (value == null) throw new IllegalArgumentException("Contact value is required");
        int[] codepoints = value.codePoints().toArray();
        if (codepoints.length > 32) throw new IllegalArgumentException("Phone value is too long");
        Set<String> result = new LinkedHashSet<>();
        for (int start = 0; start < codepoints.length; start++) {
            for (int end = start + 1; end <= codepoints.length; end++) {
                result.add(phoneFragment(new String(codepoints, start, end - start)));
            }
        }
        return Set.copyOf(result);
    }

    private String digest(String domain, String value) {
        if (value == null) throw new IllegalArgumentException("Contact value is required");
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            byte[] domainBytes = domain.getBytes(StandardCharsets.UTF_8);
            byte[] valueBytes = value.getBytes(StandardCharsets.UTF_8);
            mac.update(ByteBuffer.allocate(4).putInt(domainBytes.length).array());
            mac.update(domainBytes);
            mac.update(ByteBuffer.allocate(4).putInt(valueBytes.length).array());
            return HexFormat.of().formatHex(mac.doFinal(valueBytes));
        } catch (GeneralSecurityException e) { throw new IllegalStateException("Contact index generation failed", e); }
    }
}
