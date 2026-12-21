package com.chronocloud.chronoflow.common.storage;

import com.aliyun.sdk.service.oss2.OSSClient;
import com.aliyun.sdk.service.oss2.PresignOptions;
import com.aliyun.sdk.service.oss2.credentials.StaticCredentialsProvider;
import com.aliyun.sdk.service.oss2.models.CopyObjectRequest;
import com.aliyun.sdk.service.oss2.models.GetObjectRequest;
import com.aliyun.sdk.service.oss2.models.PutObjectRequest;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Private OSS access shared by avatars and attachments. Keeping this in the
 * common storage package lets feature modules depend on one infrastructure
 * boundary instead of on each other.
 */
@Service
public class ObjectStore {
    private static final Logger log = LoggerFactory.getLogger(ObjectStore.class);
    @Value("${OSS_REGION:cn-hangzhou}") private String region;
    @Value("${OSS_ENDPOINT:}") private String endpoint;
    @Value("${OSS_BUCKET:}") private String bucket;
    @Value("${OSS_ACCESS_KEY_ID:}") private String accessKey;
    @Value("${OSS_ACCESS_KEY_SECRET:}") private String accessSecret;
    @Value("${OSS_SERVER_SIDE_ENCRYPTION:AES256}") private String objectEncryption = "AES256";
    @Value("${OSS_SERVER_SIDE_ENCRYPTION_KEY_ID:}") private String objectEncryptionKeyId = "";
    @Value("${AVATAR_READ_URL_TTL_SECONDS:900}") private int readTtl;
    @Value("${OSS_CONNECT_TIMEOUT_MS:5000}") private long connectTimeoutMs;
    @Value("${OSS_READ_WRITE_TIMEOUT_MS:10000}") private long readWriteTimeoutMs;

    @jakarta.annotation.PostConstruct
    public void validateObjectEncryption() {
        objectEncryption = objectEncryption.trim().toUpperCase(Locale.ROOT);
        objectEncryptionKeyId = objectEncryptionKeyId.trim();
        if (!Set.of("AES256", "KMS").contains(objectEncryption)
                || ("AES256".equals(objectEncryption) && !objectEncryptionKeyId.isEmpty())) {
            throw new IllegalStateException("OSS server-side encryption must be AES256 or KMS; key ID is only valid with KMS");
        }
    }

    public PutObjectRequest.Builder encryptObject(PutObjectRequest.Builder builder) {
        builder.serverSideEncryption(objectEncryption);
        if (!objectEncryptionKeyId.isEmpty()) builder.serverSideEncryptionKeyId(objectEncryptionKeyId);
        return builder;
    }

    public CopyObjectRequest.Builder encryptObject(CopyObjectRequest.Builder builder) {
        builder.serverSideEncryption(objectEncryption);
        if (!objectEncryptionKeyId.isEmpty()) builder.serverSideEncryptionKeyId(objectEncryptionKeyId);
        return builder;
    }

    /** Headers required by the presigned PUT; callers must send them to OSS unchanged. */
    public void addObjectEncryptionHeaders(Map<String, String> headers) {
        putHeader(headers, "x-oss-server-side-encryption", objectEncryption);
        if (!objectEncryptionKeyId.isEmpty()) {
            putHeader(headers, "x-oss-server-side-encryption-key-id", objectEncryptionKeyId);
        }
    }

    private static void putHeader(Map<String, String> headers, String name, String value) {
        headers.keySet().removeIf(key -> key.equalsIgnoreCase(name));
        headers.put(name, value);
    }

    public String avatarUrl(String key) {
        if (key == null || key.isBlank()) return null;
        String url = signedReadUrl(key, null, null, readTtl);
        if (url == null) log.warn("Could not sign avatar read URL");
        return url;
    }

    /** A stored object and the response headers its signed GET must carry. */
    public record ReadTarget(String key, String contentType, String contentDisposition) {}

    public String signedReadUrl(String key, String contentType, String contentDisposition, int ttlSeconds) {
        if (key == null || key.isBlank() || !storageConfigured()) return null;
        try (OSSClient client = storageClient()) {
            return signReadUrl(client, key, contentType, contentDisposition, ttlSeconds);
        } catch (Exception e) {
            log.warn("Could not sign object read URL: {}", e.getClass().getSimpleName());
            return null;
        }
    }

    /** Signs many private objects with a single client. */
    public Map<String, String> signedReadUrls(List<ReadTarget> targets, int ttlSeconds) {
        Map<String, String> urls = new LinkedHashMap<>();
        if (targets == null || targets.isEmpty() || !storageConfigured()) return urls;
        try (OSSClient client = storageClient()) {
            for (ReadTarget target : targets) {
                if (target == null || target.key() == null || target.key().isBlank()) continue;
                String url = signReadUrl(client, target.key(), target.contentType(),
                        target.contentDisposition(), ttlSeconds);
                if (url != null) urls.put(target.key(), url);
            }
        } catch (Exception e) {
            log.warn("Could not sign object read URLs: {}", e.getClass().getSimpleName());
        }
        return urls;
    }

    private String signReadUrl(OSSClient client, String key, String contentType, String contentDisposition,
            int ttlSeconds) {
        var request = GetObjectRequest.newBuilder().bucket(bucket).key(key);
        if (contentType != null && !contentType.isBlank()) request.responseContentType(contentType);
        if (contentDisposition != null && !contentDisposition.isBlank()) request.responseContentDisposition(contentDisposition);
        request.responseCacheControl("private, max-age=300");
        return client.presign(request.build(),
                PresignOptions.newBuilder().expiration(Duration.ofSeconds(Math.max(60, ttlSeconds))).build()).url();
    }

    /** Presigns a private PUT for either avatar or attachment staging. */
    public PresignedUpload presignPut(String key, String contentType, int contentLength, int ttlSeconds) {
        if (!storageConfigured()) throw new IllegalStateException("Object storage is not configured");
        int ttl = Math.max(60, ttlSeconds);
        OffsetDateTime expiresAt = OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(ttl);
        try (OSSClient client = storageClient()) {
            var request = encryptObject(PutObjectRequest.newBuilder().bucket(bucket).key(key)
                    .contentType(contentType).contentLength(contentLength)).build();
            var signed = client.presign(request,
                    PresignOptions.newBuilder().expiration(Duration.ofSeconds(ttl)).build());
            Map<String, String> headers = new LinkedHashMap<>(signed.signedHeaders().orElse(Map.of()));
            headers.putIfAbsent("Content-Type", contentType);
            addObjectEncryptionHeaders(headers);
            return new PresignedUpload(signed.url(), headers, expiresAt);
        } catch (Exception exception) {
            throw new IllegalStateException("Could not presign object upload", exception);
        }
    }

    public record PresignedUpload(String url, Map<String, String> headers, OffsetDateTime expiresAt) {}

    public boolean storageConfigured() {
        return !bucket.isBlank() && !accessKey.isBlank() && !accessSecret.isBlank();
    }

    public String bucket() { return bucket; }

    public OSSClient storageClient() {
        if (!storageConfigured()) throw new IllegalStateException("Object storage is not configured");
        var builder = OSSClient.newBuilder().region(region)
                .credentialsProvider(new StaticCredentialsProvider(accessKey, accessSecret));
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
}
