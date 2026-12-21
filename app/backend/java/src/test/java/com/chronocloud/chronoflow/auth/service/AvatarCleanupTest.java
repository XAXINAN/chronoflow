package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.storage.ObjectStore;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.aliyun.sdk.service.oss2.OSSClient;
import com.chronocloud.chronoflow.auth.mapper.AvatarCleanupMapper;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

/** Item 71: storage calls happen outside the transaction and retries are persisted. */
class AvatarCleanupTest {
    private final AvatarCleanupMapper mapper = mock(AvatarCleanupMapper.class);
    private final ObjectStore storage = mock(ObjectStore.class);
    private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
    private final OSSClient client = mock(OSSClient.class);
    private AvatarCleanup cleanup;

    @BeforeEach void setUp() {
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(storage.storageConfigured()).thenReturn(true);
        when(storage.storageClient()).thenReturn(client);
        when(storage.bucket()).thenReturn("bucket");
        cleanup = new AvatarCleanup(mapper, storage, manager);
        ReflectionTestUtils.setField(cleanup, "enabled", true);
        ReflectionTestUtils.setField(cleanup, "leaseSeconds", 300);
        ReflectionTestUtils.setField(cleanup, "batch", 10);
    }

    @Test void deletesTaskAfterSuccessfulStorageCall() {
        when(mapper.claimDue(300, 10)).thenReturn(List.of(new AvatarCleanupMapper.Task(1, "a.jpg", 0)));
        when(client.deleteObject(any())).thenReturn(null);
        cleanup.clean();
        verify(mapper).delete(1);
        verify(mapper, never()).retry(anyLong(), anyInt(), any());
    }

    @Test void schedulesRetryWhenStorageTimesOut() {
        when(mapper.claimDue(300, 10)).thenReturn(List.of(new AvatarCleanupMapper.Task(2, "b.jpg", 3)));
        when(client.deleteObject(any())).thenThrow(new RuntimeException("timeout"));
        cleanup.clean();
        verify(mapper).retry(eq(2L), eq(4), any());
        verify(mapper, never()).delete(anyLong());
    }

    @Test void schedulesRetryWhenProcessCannotCreateStorageClient() {
        when(mapper.claimDue(300, 10)).thenReturn(List.of(new AvatarCleanupMapper.Task(3, "c.jpg", 0)));
        when(storage.storageClient()).thenThrow(new IllegalStateException("interrupted"));
        cleanup.clean();
        verify(mapper).retry(eq(3L), eq(1), any());
    }

    @Test void claimsBeforeTouchingObjectStorageAndDoesNothingWithoutTasks() {
        when(mapper.claimDue(300, 10)).thenReturn(List.of());
        cleanup.clean();
        verify(storage, never()).storageClient();

        when(mapper.claimDue(300, 10)).thenReturn(List.of(new AvatarCleanupMapper.Task(4, "d.jpg", 0)));
        when(client.deleteObject(any())).thenReturn(null);
        cleanup.clean();
        InOrder order = inOrder(mapper, client);
        order.verify(mapper).claimDue(300, 10);
        order.verify(client).deleteObject(any());
    }

    @Test void disabledCleanupDoesNothing() {
        ReflectionTestUtils.setField(cleanup, "enabled", false);
        cleanup.clean();
        verifyNoInteractions(mapper, storage);
    }
}
