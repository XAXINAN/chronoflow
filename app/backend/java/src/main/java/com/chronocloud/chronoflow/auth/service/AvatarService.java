package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.AvatarMapper;

import com.chronocloud.chronoflow.auth.model.AvatarRequests.UploadRequest;
import com.chronocloud.chronoflow.auth.model.AvatarRequests.CompleteRequest;

import com.aliyun.sdk.service.oss2.PresignOptions;
import com.aliyun.sdk.service.oss2.models.*;
import com.aliyun.sdk.service.oss2.transport.BinaryData;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Avatar upload/complete state machine.
 *
 * <p>Object-storage calls never run inside a database transaction: the intent is
 * read first, the object is downloaded/normalized/uploaded without locks, and a
 * short transaction then re-locks the intent to commit the state change. A
 * compensation cleanup row is written before the upload so an interrupted
 * process cannot leave an orphan object behind.</p>
 */
@org.springframework.stereotype.Service
public class AvatarService {
    private static final Logger log = LoggerFactory.getLogger(AvatarService.class);
    private final AvatarMapper mapper;
    private final ProfileDataService storage;
    private final AvatarProcessingBudget budget;
    private final TransactionTemplate transactions;
    @Value("${AVATAR_UPLOAD_URL_TTL_SECONDS:300}") private int ttl;
    @Value("${AVATAR_MAX_UPLOAD_BYTES:5242880}") private int maxBytes;
    @Value("${AVATAR_ORPHAN_GRACE_SECONDS:3600}") private int orphanGraceSeconds;
    @Value("${AVATAR_CLEANUP_GRACE_SECONDS:60}") private int cleanupGraceSeconds;

    public AvatarService(AvatarMapper mapper, ProfileDataService storage, AvatarProcessingBudget budget,
            PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.storage = storage;
        this.budget = budget;
        this.transactions = new TransactionTemplate(manager);
    }

    public Map<String,Object> start(long user, UploadRequest body) {
        if (!storage.storageConfigured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "头像存储尚未配置");
        if (!java.util.Set.of("image/jpeg", "image/png", "image/webp").contains(body.content_type())) throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "仅支持 JPEG、PNG 或 WebP 图片");
        if (body.size_bytes() <= 0 || body.size_bytes() > maxBytes) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "头像文件超过大小限制");
        String id = UUID.randomUUID().toString(), key = "avatars/staging/" + user + "/" + id + ".upload";
        OffsetDateTime expiry = OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(ttl);
        try (var client = storage.storageClient()) {
            var request = PutObjectRequest.newBuilder().bucket(storage.bucket()).key(key).contentType(body.content_type()).contentLength(body.size_bytes()).build();
            var signed = client.presign(request, PresignOptions.newBuilder().expiration(Duration.ofSeconds(ttl)).build());
            Map<String,String> headers = new LinkedHashMap<>(signed.signedHeaders().orElse(Map.of()));
            headers.putIfAbsent("Content-Type", body.content_type());
            mapper.createIntent(id,user,key,body.size_bytes(),expiry);
            return Map.of("upload_id",id,"upload_url",signed.url(),"method","PUT","headers",headers,"expires_at",expiry.toString(),"max_bytes",maxBytes);
        } catch (Exception e) { throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"无法创建头像上传授权",e); }
    }

    public Map<String,Object> complete(long user, CompleteRequest body) {
        var found = mapper.findIntent(body.upload_id(), user);
        if (found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"头像上传任务不存在");
        AvatarMapper.Intent intent = found.getFirst();
        if (intent.completed() != null) return avatarResponse(mapper.avatar(user));
        if (OffsetDateTime.now(ZoneOffset.UTC).isAfter(intent.expires())) throw new ResponseStatusException(HttpStatus.GONE,"头像上传授权已过期，请重新选择图片");

        String key = "avatars/users/" + user + "/" + UUID.randomUUID().toString().replace("-","") + ".jpg";
        // Compensation marker: if this process dies before the commit below, the
        // uploaded object is deleted after the orphan grace period.
        mapper.queueCleanupAt(key, OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(Math.max(1, orphanGraceSeconds)));
        try (var client = storage.storageClient()) {
            Long size = client.getObjectMeta(GetObjectMetaRequest.newBuilder().bucket(storage.bucket()).key(intent.key()).build()).contentLength();
            if (size == null || size != intent.size() || size > maxBytes) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,"头像文件大小与上传授权不一致");
            byte[] data;
            try (var result = client.getObject(GetObjectRequest.newBuilder().bucket(storage.bucket()).key(intent.key()).build())) {
                data = result.body().readNBytes(maxBytes + 1);
            }
            if (data.length != intent.size()) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,"头像文件大小与上传授权不一致");
            byte[] jpeg = budget.normalize(data,maxBytes);
            client.putObject(PutObjectRequest.newBuilder().bucket(storage.bucket()).key(key).body(BinaryData.fromBytes(jpeg)).contentType("image/jpeg").cacheControl("private, max-age=300").build());
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"头像上传未完成或图片无法识别",exception);
        }

        Boolean committed = transactions.execute(status -> {
            var intents = mapper.lockIntent(body.upload_id(), user);
            if (intents.isEmpty()) return false;
            AvatarMapper.Intent locked = intents.getFirst();
            if (locked.completed() != null) return false;
            if (OffsetDateTime.now(ZoneOffset.UTC).isAfter(locked.expires())) {
                throw new ResponseStatusException(HttpStatus.GONE,"头像上传授权已过期，请重新选择图片");
            }
            String oldKey = mapper.lockAvatar(user);
            mapper.setAvatar(user,key);
            mapper.completeIntent(body.upload_id());
            mapper.dequeueCleanup(key);
            // The staging PUT URL remains usable until expiry, so defer deletion
            // until after the signed authorization can no longer create objects.
            queueAt(locked.key(), locked.expires().plusSeconds(Math.max(1, cleanupGraceSeconds)));
            queueAt(oldKey, OffsetDateTime.now(ZoneOffset.UTC));
            return true;
        });
        if (!Boolean.TRUE.equals(committed)) {
            // Lost a concurrent completion: discard our object and report the winner.
            deleteQuietly(key);
            return avatarResponse(mapper.avatar(user));
        }
        return avatarResponse(key);
    }

    @Transactional
    public Map<String,Object> delete(long user) {
        String old = mapper.lockAvatar(user);
        mapper.setAvatar(user,null);
        queueAt(old, OffsetDateTime.now(ZoneOffset.UTC));
        return avatarResponse(null);
    }

    private void queueAt(String key, OffsetDateTime when) {
        if (key != null && !key.isBlank()) mapper.queueCleanupAt(key, when);
    }

    private void deleteQuietly(String key) {
        try (var client = storage.storageClient()) {
            client.deleteObject(DeleteObjectRequest.newBuilder().bucket(storage.bucket()).key(key).build());
            mapper.dequeueCleanup(key);
        } catch (Exception exception) {
            log.warn("Could not discard superseded avatar object; relying on queued cleanup ({})", exception.getClass().getSimpleName());
        }
    }

    private Map<String,Object> avatarResponse(String key) { Map<String,Object> response = new LinkedHashMap<>(); response.put("avatar_url",storage.avatarUrl(key)); return response; }
}
