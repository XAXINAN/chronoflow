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
import java.util.List;
import java.util.Map;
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
        if (key == null || key.isBlank()) return null;
        String url = signedReadUrl(key, null, null, readTtl);
        if (url == null) log.warn("Could not sign avatar read URL");
        return url;
    }

    /** A stored object and the response headers its signed GET must carry. */
    public record ReadTarget(String key, String contentType, String contentDisposition) {}

    /**
     * Signs one private object for a short-lived GET. Signing is local (no OSS
     * request), but a client is still built; batch callers should use
     * {@link #signedReadUrls(List, int)} instead.
     */
    public String signedReadUrl(String key, String contentType, String contentDisposition, int ttlSeconds) {
        if (key == null || key.isBlank() || !storageConfigured()) return null;
        try (OSSClient client = storageClient()) {
            return signReadUrl(client, key, contentType, contentDisposition, ttlSeconds);
        } catch (Exception e) {
            log.warn("Could not sign object read URL: {}", e.getClass().getSimpleName());
            return null;
        }
    }

    /**
     * Signs many private objects with a single client. List responses embed up
     * to five attachments per item, so signing each URL with its own client
     * would make one page build hundreds of HTTP clients.
     */
    public Map<String, String> signedReadUrls(List<ReadTarget> targets, int ttlSeconds) {
        Map<String, String> urls = new java.util.LinkedHashMap<>();
        if (targets == null || targets.isEmpty() || !storageConfigured()) return urls;
        try (OSSClient client = storageClient()) {
            for (ReadTarget target : targets) {
                if (target == null || target.key() == null || target.key().isBlank()) continue;
                String url = signReadUrl(client, target.key(), target.contentType(), target.contentDisposition(), ttlSeconds);
                if (url != null) urls.put(target.key(), url);
            }
        } catch (Exception e) {
            log.warn("Could not sign object read URLs: {}", e.getClass().getSimpleName());
        }
        return urls;
    }

    private String signReadUrl(OSSClient client, String key, String contentType, String contentDisposition, int ttlSeconds) {
        var request = GetObjectRequest.newBuilder().bucket(bucket).key(key);
        if (contentType != null && !contentType.isBlank()) request.responseContentType(contentType);
        if (contentDisposition != null && !contentDisposition.isBlank()) request.responseContentDisposition(contentDisposition);
        request.responseCacheControl("private, max-age=300");
        return client.presign(request.build(),
                PresignOptions.newBuilder().expiration(Duration.ofSeconds(Math.max(60, ttlSeconds))).build()).url();
    }

    public boolean storageConfigured() { return !bucket.isBlank() && !accessKey.isBlank() && !accessSecret.isBlank(); }
    public String bucket() { return bucket; }
    public OSSClient storageClient() {
        if (!storageConfigured()) throw new IllegalStateException("Object storage is not configured");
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
