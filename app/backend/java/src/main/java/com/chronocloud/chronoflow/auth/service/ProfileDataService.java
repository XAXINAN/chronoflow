package com.chronocloud.chronoflow.auth.service;

import com.aliyun.sdk.service.oss2.OSSClient;
import com.aliyun.sdk.service.oss2.PresignOptions;
import com.aliyun.sdk.service.oss2.credentials.StaticCredentialsProvider;
import com.aliyun.sdk.service.oss2.models.GetObjectRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class ProfileDataService {
    private static final Logger log = LoggerFactory.getLogger(ProfileDataService.class);
    @Value("${OSS_REGION:cn-hangzhou}") private String region;
    @Value("${OSS_ENDPOINT:}") private String endpoint;
    @Value("${OSS_BUCKET:}") private String bucket;
    @Value("${OSS_ACCESS_KEY_ID:}") private String accessKey;
    @Value("${OSS_ACCESS_KEY_SECRET:}") private String accessSecret;
    @Value("${AVATAR_READ_URL_TTL_SECONDS:900}") private int readTtl;
    @Value("${OSS_CONNECT_TIMEOUT_MS:5000}") private long connectTimeoutMs;
    @Value("${OSS_READ_WRITE_TIMEOUT_MS:10000}") private long readWriteTimeoutMs;
    @Value("${REALNAME_DATA_KEY:}") private String dataKey;
    @Value("${ALIYUN_CLOUDAUTH_ACCESS_KEY_ID:}") private String cloudKey;
    @Value("${ALIYUN_CLOUDAUTH_ACCESS_KEY_SECRET:}") private String cloudSecret;
    @Value("${ALIYUN_CLOUDAUTH_SCENE_ID:0}") private long sceneId;

    public boolean realNameConfigured() {
        return !cloudKey.isBlank() && !cloudSecret.isBlank() && sceneId != 0 && !dataKey.isBlank();
    }

    public String avatarUrl(String key) {
        if (key == null || key.isBlank() || bucket.isBlank() || accessKey.isBlank() || accessSecret.isBlank()) return null;
        try {
            var builder = OSSClient.newBuilder().region(region)
                    .credentialsProvider(new StaticCredentialsProvider(accessKey, accessSecret));
            if (!endpoint.isBlank()) builder.endpoint(endpoint);
            limits(builder);
            try (OSSClient client = builder.build()) {
                return client.presign(GetObjectRequest.newBuilder().bucket(bucket).key(key).build(),
                        PresignOptions.newBuilder().expiration(Duration.ofSeconds(readTtl)).build()).url();
            }
        } catch (Exception e) {
            log.warn("Could not sign avatar read URL: {}", e.getClass().getSimpleName());
            return null;
        }
    }

    boolean storageConfigured() { return !bucket.isBlank() && !accessKey.isBlank() && !accessSecret.isBlank(); }
    String bucket() { return bucket; }
    OSSClient storageClient() {
        if (!storageConfigured()) throw new IllegalStateException("Avatar storage is not configured");
        var builder = OSSClient.newBuilder().region(region).credentialsProvider(new StaticCredentialsProvider(accessKey, accessSecret));
        if (!endpoint.isBlank()) builder.endpoint(endpoint);
        limits(builder);
        return builder.build();
    }

    /** Bounded object-storage calls so a slow store cannot pin request threads. */
    private void limits(com.aliyun.sdk.service.oss2.OSSClientBuilder builder) {
        builder.connectTimeout(Duration.ofMillis(Math.max(100, connectTimeoutMs)))
                .readWriteTimeout(Duration.ofMillis(Math.max(100, readWriteTimeoutMs)))
                .retryMaxAttempts(2);
    }

    // Compatible with Python cryptography's Fernet wire format. Verify MAC before decrypting.
    public String decrypt(String token) throws Exception {
        byte[] key = Base64.getUrlDecoder().decode(dataKey);
        byte[] data = Base64.getUrlDecoder().decode(token);
        if (key.length != 32 || data.length < 73 || data[0] != (byte) 0x80) throw new IllegalArgumentException("Invalid encrypted identity");
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(Arrays.copyOfRange(key, 0, 16), "HmacSHA256"));
        if (!MessageDigest.isEqual(mac.doFinal(Arrays.copyOf(data, data.length - 32)), Arrays.copyOfRange(data, data.length - 32, data.length)))
            throw new IllegalArgumentException("Invalid encrypted identity signature");
        Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(Arrays.copyOfRange(key, 16, 32), "AES"), new IvParameterSpec(data, 9, 16));
        return new String(cipher.doFinal(data, 25, data.length - 57), StandardCharsets.UTF_8);
    }

    public String encrypt(String value) throws Exception {
        byte[] key = Base64.getUrlDecoder().decode(dataKey);
        if (key.length != 32) throw new IllegalArgumentException("Invalid identity key");
        byte[] iv = new byte[16];
        new java.security.SecureRandom().nextBytes(iv);
        Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(Arrays.copyOfRange(key, 16, 32), "AES"), new IvParameterSpec(iv));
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
