package com.chronocloud.chronoflow.attachment.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.aliyun.sdk.service.oss2.OSSClient;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentCleanupMapper;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

class AttachmentCleanupTest {
    private final AttachmentCleanupMapper mapper = mock(AttachmentCleanupMapper.class);
    private final ObjectStore storage = mock(ObjectStore.class);
    private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
    private final OSSClient client = mock(OSSClient.class);
    private AttachmentCleanup cleanup;

    @BeforeEach void setUp() {
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(storage.storageConfigured()).thenReturn(true);
        when(storage.storageClient()).thenReturn(client);
        when(storage.bucket()).thenReturn("bucket");
        when(mapper.deleteOrphans(any(), anyInt())).thenReturn(List.of());
        cleanup = new AttachmentCleanup(mapper, storage, manager);
        ReflectionTestUtils.setField(cleanup, "enabled", true);
        ReflectionTestUtils.setField(cleanup, "leaseSeconds", 300);
        ReflectionTestUtils.setField(cleanup, "batch", 10);
        ReflectionTestUtils.setField(cleanup, "orphanHours", 24);
        ReflectionTestUtils.setField(cleanup, "graceSeconds", 60);
    }

    @Test void deletesClaimedObjectAfterSuccess() {
        when(mapper.claimDue(300, 10)).thenReturn(List.of(new AttachmentCleanupMapper.Task(1, "a.pdf", 0)));
        cleanup.clean();
        verify(mapper).delete(1);
        verify(mapper, never()).retry(anyLong(), anyInt(), any());
    }

    @Test void schedulesRetryWhenStorageFails() {
        when(mapper.claimDue(300, 10)).thenReturn(List.of(new AttachmentCleanupMapper.Task(2, "b.pdf", 3)));
        when(client.deleteObject(any())).thenThrow(new RuntimeException("timeout"));
        cleanup.clean();
        verify(mapper).retry(eq(2L), eq(4), any());
        verify(mapper, never()).delete(anyLong());
    }

    @Test void neverDeletesAnObjectStillReferencedByAnAttachment() {
        when(mapper.claimDue(300, 10)).thenReturn(List.of(new AttachmentCleanupMapper.Task(3, "live.pdf", 0)));
        when(mapper.stillReferenced("live.pdf")).thenReturn(true);
        cleanup.clean();
        verify(mapper).dequeue("live.pdf");
        verify(client, never()).deleteObject(any());
    }

    @Test void queuesOrphanRowsReturnedByTheDelete() {
        when(mapper.deleteOrphans(any(), anyInt())).thenReturn(List.of("orphan.pdf"));
        when(mapper.claimDue(300, 10)).thenReturn(List.of());
        cleanup.clean();
        verify(mapper).queueCleanupAt(eq("orphan.pdf"), any());
    }

    @Test void cleanupPagesIntentOperationsWithTheConfiguredBatch() {
        when(mapper.claimDue(300, 10)).thenReturn(List.of());
        cleanup.clean();
        verify(mapper).queueExpiredIntents(any(), eq(10));
        verify(mapper).deleteExpiredIntents(any(), eq(10));
        verify(mapper).deleteCompletedIntents(any(), eq(10));
        verify(mapper).deleteOrphans(any(), eq(10));
    }

    @Test void doesNothingWhenDisabled() {
        ReflectionTestUtils.setField(cleanup, "enabled", false);
        cleanup.clean();
        verifyNoInteractions(mapper);
    }
}
