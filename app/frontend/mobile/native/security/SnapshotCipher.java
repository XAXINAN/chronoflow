package com.chronocloud.chronoflow.security;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class SnapshotCipher {
    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String PREFIX = "v1:";
    private static final String TAG = "ChronoFlowSnapshot";
    private static final int KEY_SIZE_BITS = 256;
    private static final int GCM_TAG_BITS = 128;
    private static final int IV_BYTES = 12;

    private SnapshotCipher() {}

    public static void write(SharedPreferences prefs, String preferenceKey, String plaintext,
                             String alias, boolean commit) {
        try {
            String encrypted = encrypt(alias, plaintext);
            SharedPreferences.Editor editor = prefs.edit().putString(preferenceKey, encrypted);
            if (commit) editor.commit();
            else editor.apply();
        } catch (Exception failure) {
            prefs.edit().remove(preferenceKey).commit();
            Log.e(TAG, "Unable to encrypt snapshot", failure);
            throw new IllegalStateException("snapshot encryption failed", failure);
        }
    }

    public static String read(SharedPreferences prefs, String preferenceKey, String alias) {
        String stored = prefs.getString(preferenceKey, null);
        if (stored == null || stored.isEmpty()) return stored;
        if (stored.startsWith(PREFIX)) {
            try {
                return decrypt(alias, stored);
            } catch (Exception failure) {
                prefs.edit().remove(preferenceKey).commit();
                deleteKey(alias);
                Log.e(TAG, "Unable to decrypt snapshot", failure);
                return null;
            }
        }
        String trimmed = stored.trim();
        if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
            prefs.edit().remove(preferenceKey).commit();
            return null;
        }
        try {
            write(prefs, preferenceKey, stored, alias, true);
            return stored;
        } catch (RuntimeException failure) {
            return null;
        }
    }

    private static String encrypt(String alias, String plaintext) throws Exception {
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.ENCRYPT_MODE, key(alias));
        cipher.updateAAD(alias.getBytes(StandardCharsets.UTF_8));
        byte[] iv = cipher.getIV();
        if (iv == null || iv.length != IV_BYTES) throw new IllegalStateException("unexpected GCM IV length");
        byte[] encrypted = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
        byte[] combined = new byte[iv.length + encrypted.length];
        System.arraycopy(iv, 0, combined, 0, iv.length);
        System.arraycopy(encrypted, 0, combined, iv.length, encrypted.length);
        return PREFIX + Base64.encodeToString(combined, Base64.NO_WRAP);
    }

    private static String decrypt(String alias, String payload) throws Exception {
        byte[] combined = Base64.decode(payload.substring(PREFIX.length()), Base64.NO_WRAP);
        if (combined.length <= IV_BYTES) throw new IllegalStateException("snapshot payload is truncated");
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.DECRYPT_MODE, key(alias), new GCMParameterSpec(GCM_TAG_BITS, combined, 0, IV_BYTES));
        cipher.updateAAD(alias.getBytes(StandardCharsets.UTF_8));
        byte[] plaintext = cipher.doFinal(combined, IV_BYTES, combined.length - IV_BYTES);
        return new String(plaintext, StandardCharsets.UTF_8);
    }

    private static synchronized SecretKey key(String alias) throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);
        KeyStore.Entry entry = keyStore.getEntry(alias, null);
        if (entry instanceof KeyStore.SecretKeyEntry) {
            return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
        }
        if (entry != null) throw new IllegalStateException("Keystore alias is not an AES key");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(KEY_SIZE_BITS)
                .setRandomizedEncryptionRequired(true)
                .build());
        return generator.generateKey();
    }

    private static synchronized void deleteKey(String alias) {
        try {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);
            if (keyStore.containsAlias(alias)) keyStore.deleteEntry(alias);
        } catch (Exception failure) {
            Log.w(TAG, "Unable to remove invalidated snapshot key", failure);
        }
    }
}
