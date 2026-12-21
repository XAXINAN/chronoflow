package com.chronocloud.chronoflow.auth.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Configuration and Fernet-compatible encryption used by real-name verification. */
@Service
public class RealNameSupport {
    @Value("${REALNAME_DATA_KEY:}") private String dataKey;
    @Value("${ALIYUN_CLOUDAUTH_ACCESS_KEY_ID:}") private String cloudKey;
    @Value("${ALIYUN_CLOUDAUTH_ACCESS_KEY_SECRET:}") private String cloudSecret;
    @Value("${ALIYUN_CLOUDAUTH_SCENE_ID:0}") private long sceneId;
    @Value("${ALIYUN_CLOUDAUTH_ENDPOINT:cloudauth.cn-shanghai.aliyuncs.com}") private String endpoint;
    @Value("${REALNAME_RETURN_URL:https://www.aliyun.com}") private String returnUrl;

    public boolean configured() {
        return !cloudKey.isBlank() && !cloudSecret.isBlank() && sceneId != 0 && !dataKey.isBlank();
    }

    public String accessKeyId() { return cloudKey; }
    public String accessKeySecret() { return cloudSecret; }
    public long sceneId() { return sceneId; }
    public String endpoint() { return endpoint; }
    public String returnUrl() { return returnUrl; }

    // Compatible with Python cryptography's Fernet wire format. Verify MAC before decrypting.
    public String decrypt(String token) throws Exception {
        byte[] key = Base64.getUrlDecoder().decode(dataKey);
        byte[] data = Base64.getUrlDecoder().decode(token);
        if (key.length != 32 || data.length < 73 || data[0] != (byte) 0x80) {
            throw new IllegalArgumentException("Invalid encrypted identity");
        }
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(Arrays.copyOfRange(key, 0, 16), "HmacSHA256"));
        if (!MessageDigest.isEqual(mac.doFinal(Arrays.copyOf(data, data.length - 32)),
                Arrays.copyOfRange(data, data.length - 32, data.length))) {
            throw new IllegalArgumentException("Invalid encrypted identity signature");
        }
        Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(Arrays.copyOfRange(key, 16, 32), "AES"),
                new IvParameterSpec(data, 9, 16));
        return new String(cipher.doFinal(data, 25, data.length - 57), StandardCharsets.UTF_8);
    }

    public String encrypt(String value) throws Exception {
        byte[] key = Base64.getUrlDecoder().decode(dataKey);
        if (key.length != 32) throw new IllegalArgumentException("Invalid identity key");
        byte[] iv = new byte[16];
        new SecureRandom().nextBytes(iv);
        Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(Arrays.copyOfRange(key, 16, 32), "AES"),
                new IvParameterSpec(iv));
        byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        var buffer = java.nio.ByteBuffer.allocate(25 + encrypted.length + 32);
        buffer.put((byte) 0x80).putLong(java.time.Instant.now().getEpochSecond()).put(iv).put(encrypted);
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(Arrays.copyOfRange(key, 0, 16), "HmacSHA256"));
        buffer.put(mac.doFinal(Arrays.copyOf(buffer.array(), buffer.position())));
        return Base64.getUrlEncoder().encodeToString(buffer.array());
    }

    public String identityFingerprint(String id) throws Exception {
        byte[] key = MessageDigest.getInstance("SHA-256").digest(dataKey.getBytes(StandardCharsets.US_ASCII));
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return java.util.HexFormat.of().formatHex(mac.doFinal(id.getBytes(StandardCharsets.US_ASCII)));
    }
}
