package com.chronocloud.chronoflow.attachment.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.attachment.mapper.AttachmentCleanupMapper;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentMapper;
import com.chronocloud.chronoflow.attachment.model.AttachmentEntity;
import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.CompleteRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

class AttachmentUploadServiceTest {
    private final AttachmentMapper mapper = mock(AttachmentMapper.class);
    private final AttachmentCleanupMapper cleanups = mock(AttachmentCleanupMapper.class);
    private final ObjectStore storage = mock(ObjectStore.class);
    private final AttachmentViews views = mock(AttachmentViews.class);
    private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
    private AttachmentUploadService service;

    @BeforeEach void setUp() {
        service = new AttachmentUploadService(mapper, cleanups, storage, views, manager);
    }

    @Test void completedIntentIsAlreadyConsumedAndDoesNotMintAnAttachment() {
        when(storage.storageConfigured()).thenReturn(true);
        when(mapper.findByUpload(eq(1L), eq("upload-1"))).thenReturn(null);
        when(mapper.findIntent("upload-1", 1L)).thenReturn(List.of());
        when(mapper.completedIntentCount("upload-1", 1L)).thenReturn(1);

        var exception = assertThrows(ApiException.class,
                () -> service.completeUpload(1L, new CompleteRequest("upload-1")));
        assertEquals(ApiException.Kind.CONFLICT, exception.kind());
        verify(mapper, never()).create(anyLong(), any(), any(), any(), any(), anyInt());
    }

    @Test void missingIntentIsStillNotFound() {
        when(storage.storageConfigured()).thenReturn(true);
        when(mapper.findByUpload(eq(1L), eq("upload-2"))).thenReturn(null);
        when(mapper.findIntent("upload-2", 1L)).thenReturn(List.of());
        when(mapper.completedIntentCount("upload-2", 1L)).thenReturn(0);

        var exception = assertThrows(ApiException.class,
                () -> service.completeUpload(1L, new CompleteRequest("upload-2")));
        assertEquals(ApiException.Kind.NOT_FOUND, exception.kind());
    }

    @Test void repeatCompleteReturnsTheExistingAttachment() {
        when(storage.storageConfigured()).thenReturn(true);
        AttachmentEntity existing = new AttachmentEntity();
        existing.id = 7L;
        when(mapper.findByUpload(eq(1L), eq("upload-3"))).thenReturn(existing);
        AttachmentView view = new AttachmentView(7L, "a.pdf", "application/pdf", 100, false, null, null);
        when(views.views(anyList())).thenReturn(List.of(view));

        AttachmentView result = service.completeUpload(1L, new CompleteRequest("upload-3"));
        assertEquals(7L, result.id());
        verify(mapper, never()).create(anyLong(), any(), any(), any(), any(), anyInt());
    }
}
