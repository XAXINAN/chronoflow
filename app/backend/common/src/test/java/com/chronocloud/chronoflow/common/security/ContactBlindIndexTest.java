package com.chronocloud.chronoflow.common.security;

import static org.junit.jupiter.api.Assertions.*;
import java.util.Base64;
import org.junit.jupiter.api.Test;

class ContactBlindIndexTest {
    private static final String KEY = Base64.getEncoder().encodeToString(new byte[32]);

    @Test void separatesUsesAndKeysWhileRetainingExactEquality() {
        var first = new ContactBlindIndex(KEY);
        byte[] other = new byte[32]; other[0] = 1;
        var second = new ContactBlindIndex(Base64.getEncoder().encodeToString(other));
        assertEquals(first.phone("13800001234"), first.phone("13800001234"));
        assertNotEquals(first.phone("13800001234"), second.phone("13800001234"));
        assertNotEquals(first.phone("13800001234"), first.email("13800001234"));
        assertNotEquals(first.phone("13800001234"), first.phoneFragment("13800001234"));
    }

    @Test void indexesEverySubstringWithoutSplittingUnicode() {
        var index = new ContactBlindIndex(KEY);
        var fragments = index.phoneFragments("1📱23");
        assertTrue(fragments.contains(index.phoneFragment("📱2")));
        assertTrue(fragments.contains(index.phoneFragment("1📱23")));
        assertFalse(fragments.contains(index.phoneFragment("13")));
        assertTrue(index.phoneFragments("1".repeat(32)).size() <= 32);
        assertThrows(IllegalArgumentException.class, () -> index.phoneFragments("1".repeat(33)));
    }

    @Test void refusesMalformedKeys() {
        assertThrows(IllegalArgumentException.class, () -> new ContactBlindIndex("invalid"));
        assertThrows(IllegalArgumentException.class, () -> new ContactBlindIndex("YQ=="));
    }

    @Test void indexKeyMustBeIndependentOfEveryEncryptionKey() {
        byte[] other = new byte[32]; other[0] = 1;
        String indexKey = Base64.getEncoder().encodeToString(other);
        assertNotNull(SensitiveDataKeys.contactIndex(indexKey, "old=" + KEY));
        assertThrows(IllegalStateException.class, () -> SensitiveDataKeys.contactIndex(indexKey, "old=" + KEY + ",new=" + indexKey));
        assertThrows(IllegalStateException.class, () -> SensitiveDataKeys.contactIndex("", "old=" + KEY));
    }
}
