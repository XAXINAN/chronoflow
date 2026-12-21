package com.chronocloud.chronoflow.common.security;

import java.util.Set;

/** Operations shared by live contact writes and offline migration. */
public final class ContactData {
    private final SensitiveDataCipher cipher;
    private final ContactBlindIndex index;

    public ContactData(SensitiveDataCipher cipher, ContactBlindIndex index) {
        this.cipher = java.util.Objects.requireNonNull(cipher);
        this.index = java.util.Objects.requireNonNull(index);
    }

    public String encryptPhone(long userId, String phone) {
        return cipher.encrypt(phone, context("users", "phone", userId));
    }
    public String decryptPhone(long userId, String phone) {
        if (phone == null) throw new IllegalStateException("Encrypted phone is missing");
        return cipher.decrypt(phone, context("users", "phone", userId));
    }
    public String encryptEmail(long userId, String email) {
        return cipher.encrypt(email, context("email_bindings", "email", userId));
    }
    public String decryptEmail(long userId, String email) {
        return email == null ? null : cipher.decrypt(email, context("email_bindings", "email", userId));
    }
    public String encryptOutboxPhone(long id, String phone) {
        return cipher.encrypt(phone, context("sms_outbox", "phone", id));
    }
    public String decryptOutboxPhone(long id, String phone) {
        if (phone == null) throw new IllegalStateException("Encrypted outbox phone is missing");
        return cipher.decrypt(phone, context("sms_outbox", "phone", id));
    }
    public String phoneIndex(String phone) { return index.phone(phone); }
    public String emailIndex(String email) { return index.email(email); }
    public String phoneFragment(String fragment) { return index.phoneFragment(fragment); }
    public Set<String> phoneFragments(String phone) { return index.phoneFragments(phone); }

    private static SensitiveDataCipher.Context context(String table, String column, long userId) {
        // A user can own at most one phone and one bound email.
        return new SensitiveDataCipher.Context(table, column, userId, Long.toString(userId));
    }
}
