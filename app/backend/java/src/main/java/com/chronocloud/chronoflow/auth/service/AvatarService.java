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
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

@org.springframework.stereotype.Service
public class AvatarService {
    private final AvatarMapper mapper;
    private final ProfileDataService storage;
    @Value("${AVATAR_UPLOAD_URL_TTL_SECONDS:300}") private int ttl;
    @Value("${AVATAR_MAX_UPLOAD_BYTES:5242880}") private int maxBytes;
    public AvatarService(AvatarMapper mapper, ProfileDataService storage) { this.mapper = mapper; this.storage = storage; }

    public Map<String,Object> start(long user, UploadRequest body) {
        if (!storage.storageConfigured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "头像存储尚未配置");
        if (!java.util.Set.of("image/jpeg", "image/png", "image/webp").contains(body.content_type())) throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "仅支持 JPEG、PNG 或 WebP 图片");
        if (body.size_bytes() > maxBytes) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "头像文件超过大小限制");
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

    @Transactional
    public Map<String,Object> complete(long user, CompleteRequest body) {
        var intents = mapper.lockIntent(body.upload_id(),user);
        if (intents.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"头像上传任务不存在");
        AvatarMapper.Intent intent = intents.getFirst();
        String oldKey = mapper.lockAvatar(user);
        if (intent.completed() != null) return avatarResponse(oldKey);
        if (OffsetDateTime.now(ZoneOffset.UTC).isAfter(intent.expires())) throw new ResponseStatusException(HttpStatus.GONE,"头像上传授权已过期，请重新选择图片");
        String key = "avatars/users/" + user + "/" + UUID.randomUUID().toString().replace("-","") + ".jpg";
        try (var client = storage.storageClient()) {
            Long size = client.getObjectMeta(GetObjectMetaRequest.newBuilder().bucket(storage.bucket()).key(intent.key()).build()).contentLength();
            if (size == null || size != intent.size() || size > maxBytes) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,"头像文件大小与上传授权不一致");
            byte[] data;
            try (var result = client.getObject(GetObjectRequest.newBuilder().bucket(storage.bucket()).key(intent.key()).build())) {
                data = result.body().readNBytes(maxBytes + 1);
            }
            if (data.length != intent.size()) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,"头像文件大小与上传授权不一致");
            byte[] jpeg = AvatarImage.normalize(data,maxBytes);
            client.putObject(PutObjectRequest.newBuilder().bucket(storage.bucket()).key(key).body(BinaryData.fromBytes(jpeg)).contentType("image/jpeg").cacheControl("private, max-age=300").build());
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCompletion(int status) {
                    if (status != STATUS_COMMITTED) {
                        try (var cleanup = storage.storageClient()) { cleanup.deleteObject(DeleteObjectRequest.newBuilder().bucket(storage.bucket()).key(key).build()); }
                        catch (Exception e) { org.slf4j.LoggerFactory.getLogger(AvatarService.class).error("Failed to delete uncommitted avatar ({})", e.getClass().getSimpleName()); }
                    }
                }
            });
            mapper.setAvatar(user,key);
            mapper.completeIntent(body.upload_id());
            queue(intent.key()); queue(oldKey);
            return avatarResponse(key);
        } catch (ResponseStatusException e) { throw e; }
        catch (Exception e) { throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"头像上传未完成或图片无法识别",e); }
    }

    @Transactional
    public Map<String,Object> delete(long user) {
        String old = mapper.lockAvatar(user);
        mapper.setAvatar(user,null); queue(old);
        return avatarResponse(null);
    }

    private void queue(String key) { if (key != null && !key.isBlank()) mapper.queueCleanup(key); }
    private Map<String,Object> avatarResponse(String key) { Map<String,Object> response = new LinkedHashMap<>(); response.put("avatar_url",storage.avatarUrl(key)); return response; }
}
