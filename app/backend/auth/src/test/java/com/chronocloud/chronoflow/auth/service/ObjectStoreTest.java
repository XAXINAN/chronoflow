package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import java.net.URI;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ObjectStoreTest {
    @Test void signsPrivateAvatarWithoutContactingOss() {
        var service = new ObjectStore();
        ReflectionTestUtils.setField(service, "region", "cn-hangzhou");
        ReflectionTestUtils.setField(service, "endpoint", "");
        ReflectionTestUtils.setField(service, "bucket", "chronoflow-test");
        ReflectionTestUtils.setField(service, "accessKey", "test-key");
        ReflectionTestUtils.setField(service, "accessSecret", "test-secret");
        ReflectionTestUtils.setField(service, "readTtl", 900);
        String url = service.avatarUrl("avatars/users/123/image.jpg");
        assertNotNull(url);
        var uri = URI.create(url);
        assertEquals("https", uri.getScheme());
        assertTrue(uri.getHost().startsWith("chronoflow-test."));
        assertTrue(uri.getPath().endsWith("/avatars/users/123/image.jpg"));
        assertNotNull(uri.getRawQuery());
    }

    @Test void objectEncryptionAppliesToPutCopyAndSignedHeaders() throws Exception {
        var service = new ObjectStore();
        ReflectionTestUtils.setField(service, "region", "cn-hangzhou");
        ReflectionTestUtils.setField(service, "endpoint", "");
        ReflectionTestUtils.setField(service, "bucket", "chronoflow-test");
        ReflectionTestUtils.setField(service, "accessKey", "test-key");
        ReflectionTestUtils.setField(service, "accessSecret", "test-secret");
        service.validateObjectEncryption();
        var put = service.encryptObject(com.aliyun.sdk.service.oss2.models.PutObjectRequest.newBuilder()
                .bucket("chronoflow-test").key("staging/example").contentType("image/jpeg").contentLength(5)).build();
        var copy = service.encryptObject(com.aliyun.sdk.service.oss2.models.CopyObjectRequest.newBuilder()
                .bucket("chronoflow-test").key("final/example").sourceBucket("chronoflow-test").sourceKey("staging/example")).build();
        assertEquals("AES256", put.serverSideEncryption());
        assertEquals("AES256", copy.serverSideEncryption());
        try (var client = service.storageClient()) {
            var signed = client.presign(put, com.aliyun.sdk.service.oss2.PresignOptions.newBuilder().expiration(java.time.Duration.ofMinutes(5)).build());
            assertTrue(signed.signedHeaders().orElseThrow().entrySet().stream()
                    .anyMatch(e -> e.getKey().equalsIgnoreCase("x-oss-server-side-encryption") && e.getValue().equals("AES256")));
        }
        var headers = new java.util.LinkedHashMap<String, String>();
        headers.put("X-Oss-Server-Side-Encryption", "old");
        service.addObjectEncryptionHeaders(headers);
        assertEquals(1, headers.size());
        assertEquals("AES256", headers.get("x-oss-server-side-encryption"));
    }

    @Test void kmsCanUseAnExplicitKeyAndInvalidModesFail() {
        var service = new ObjectStore();
        ReflectionTestUtils.setField(service, "objectEncryption", "KMS");
        ReflectionTestUtils.setField(service, "objectEncryptionKeyId", "key-id");
        service.validateObjectEncryption();
        var headers = new java.util.LinkedHashMap<String, String>();
        service.addObjectEncryptionHeaders(headers);
        assertEquals("KMS", headers.get("x-oss-server-side-encryption"));
        assertEquals("key-id", headers.get("x-oss-server-side-encryption-key-id"));
        ReflectionTestUtils.setField(service, "objectEncryption", "AES256");
        assertThrows(IllegalStateException.class, service::validateObjectEncryption);
    }
}
