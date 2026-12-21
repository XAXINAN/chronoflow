package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.storage.ObjectStore;

import com.chronocloud.chronoflow.common.error.ApiException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.aliyun.sdk.service.oss2.OSSClient;
import com.aliyun.sdk.service.oss2.models.GetObjectMetaResult;
import com.aliyun.sdk.service.oss2.models.GetObjectResult;
import com.chronocloud.chronoflow.auth.mapper.AvatarMapper;
import com.chronocloud.chronoflow.auth.model.AvatarRequests.CompleteRequest;
import java.io.ByteArrayInputStream;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;


/** Items 13/71: avatar completion state machine keeps storage I/O outside DB transactions. */
class AvatarServiceStateMachineTest {
    private final AvatarMapper mapper = mock(AvatarMapper.class);
    private final ObjectStore storage = mock(ObjectStore.class);
    private final AvatarProcessingBudget budget = mock(AvatarProcessingBudget.class);
    private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
    private final OSSClient client = mock(OSSClient.class);
    private AvatarService service;

    @BeforeEach void setUp() {
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(storage.avatarUrl(any())).thenReturn("https://cdn/avatar.jpg");
        when(storage.storageConfigured()).thenReturn(true);
        when(storage.storageClient()).thenReturn(client);
        when(storage.bucket()).thenReturn("bucket");
        when(storage.encryptObject(any(com.aliyun.sdk.service.oss2.models.PutObjectRequest.Builder.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        service = new AvatarService(mapper, storage, budget, manager);
        ReflectionTestUtils.setField(service, "ttl", 300);
        ReflectionTestUtils.setField(service, "maxBytes", 5_242_880);
        ReflectionTestUtils.setField(service, "orphanGraceSeconds", 3600);
        ReflectionTestUtils.setField(service, "cleanupGraceSeconds", 60);
    }

    @Test void alreadyCompletedIntentReturnsCurrentAvatarWithoutStorageAccess() {
        when(mapper.findIntent("upload-1", 1))
                .thenReturn(List.of(new AvatarMapper.Intent("staging", 10, OffsetDateTime.now().plusMinutes(5), OffsetDateTime.now())));
        when(mapper.avatar(1)).thenReturn("avatars/users/1/current.jpg");
        var response = service.complete(1, new CompleteRequest("upload-1"));
        assertEquals("https://cdn/avatar.jpg", response.avatar_url());
        verify(storage, never()).storageClient();
        verify(mapper, never()).setAvatar(anyLong(), any());
    }

    @Test void expiredIntentIsRejectedBeforeStorageAccess() {
        when(mapper.findIntent("upload-1", 1)).thenReturn(List.of(new AvatarMapper.Intent(
                "staging", 10, OffsetDateTime.now(ZoneOffset.UTC).minusSeconds(5), null)));
        var exception = assertThrows(ApiException.class,
                () -> service.complete(1, new CompleteRequest("upload-1")));
        assertEquals(ApiException.Kind.GONE, exception.kind());
        verify(storage, never()).storageClient();
    }

    @Test void commitsAfterStorageAndDefersStagingCleanupUntilAuthorizationExpiry() throws Exception {
        OffsetDateTime expiry = OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(5);
        byte[] source = {1, 2, 3};
        byte[] jpeg = {9, 8, 7};
        var intent = new AvatarMapper.Intent("avatars/staging/1/x.upload", source.length, expiry, null);
        when(mapper.findIntent("upload-1", 1)).thenReturn(List.of(intent));
        var meta = mock(GetObjectMetaResult.class);
        when(meta.contentLength()).thenReturn((long) source.length);
        when(client.getObjectMeta(any())).thenReturn(meta);
        var object = mock(GetObjectResult.class);
        when(object.body()).thenReturn(new ByteArrayInputStream(source));
        when(client.getObject(any())).thenReturn(object);
        when(budget.normalize(any(), eq(5_242_880))).thenReturn(jpeg);
        when(mapper.lockIntent("upload-1", 1)).thenReturn(List.of(intent));
        when(mapper.lockAvatar(1)).thenReturn("avatars/users/1/old.jpg");

        var response = service.complete(1, new CompleteRequest("upload-1"));

        assertEquals("https://cdn/avatar.jpg", response.avatar_url());
        ArgumentCaptor<String> keys = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<OffsetDateTime> times = ArgumentCaptor.forClass(OffsetDateTime.class);
        verify(mapper, times(3)).queueCleanupAt(keys.capture(), times.capture());
        boolean deferredStaging = false, immediateOld = false, orphanLease = false;
        for (int i = 0; i < keys.getAllValues().size(); i++) {
            String key = keys.getAllValues().get(i);
            OffsetDateTime when = times.getAllValues().get(i);
            if (key.equals("avatars/staging/1/x.upload")) {
                assertTrue(when.isAfter(expiry), "staging key must be deleted after its PUT authorization expires");
                deferredStaging = true;
            } else if (key.equals("avatars/users/1/old.jpg")) {
                assertTrue(when.isBefore(OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(1)));
                immediateOld = true;
            } else {
                assertTrue(key.startsWith("avatars/users/1/"));
                assertTrue(when.isAfter(OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(30)));
                orphanLease = true;
            }
        }
        assertTrue(deferredStaging && immediateOld && orphanLease);
        ArgumentCaptor<String> newKeys = ArgumentCaptor.forClass(String.class);
        verify(mapper).setAvatar(eq(1L), newKeys.capture());
        verify(mapper).dequeueCleanup(newKeys.getValue());
        assertTrue(newKeys.getValue().startsWith("avatars/users/1/"));
        verify(mapper).completeIntent("upload-1");
    }

    @Test void losingConcurrentCompletionDiscardsItsOwnObject() throws Exception {
        byte[] source = {1, 2, 3};
        var intent = new AvatarMapper.Intent("avatars/staging/1/x.upload", source.length,
                OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(5), null);
        when(mapper.findIntent("upload-1", 1)).thenReturn(List.of(intent));
        var meta = mock(GetObjectMetaResult.class);
        when(meta.contentLength()).thenReturn((long) source.length);
        when(client.getObjectMeta(any())).thenReturn(meta);
        var object = mock(GetObjectResult.class);
        when(object.body()).thenReturn(new ByteArrayInputStream(source));
        when(client.getObject(any())).thenReturn(object);
        when(budget.normalize(any(), anyInt())).thenReturn(new byte[]{7});
        when(mapper.lockIntent("upload-1", 1)).thenReturn(List.of(new AvatarMapper.Intent(
                "avatars/staging/1/x.upload", source.length, OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(5),
                OffsetDateTime.now(ZoneOffset.UTC))));
        when(mapper.avatar(1)).thenReturn("avatars/users/1/winner.jpg");

        var response = service.complete(1, new CompleteRequest("upload-1"));

        assertEquals("https://cdn/avatar.jpg", response.avatar_url());
        verify(mapper, never()).setAvatar(anyLong(), any());
        verify(client).deleteObject(any());
        ArgumentCaptor<String> discarded = ArgumentCaptor.forClass(String.class);
        verify(mapper).dequeueCleanup(discarded.capture());
        assertTrue(discarded.getValue().startsWith("avatars/users/1/"));
        assertNotEquals("winner.jpg", discarded.getValue().substring(discarded.getValue().lastIndexOf('/') + 1));
    }
}
