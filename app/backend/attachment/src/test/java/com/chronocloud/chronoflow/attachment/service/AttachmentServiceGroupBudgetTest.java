package com.chronocloud.chronoflow.attachment.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.attachment.mapper.AttachmentCleanupMapper;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentMapper;
import com.chronocloud.chronoflow.attachment.model.AttachmentEntity;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class AttachmentServiceGroupBudgetTest {
    private static final int MB = 1024 * 1024;

    private final AttachmentMapper mapper = mock(AttachmentMapper.class);
    private final AttachmentCleanupMapper cleanups = mock(AttachmentCleanupMapper.class);
    private final ObjectStore storage = mock(ObjectStore.class);
    private final AttachmentViews views = mock(AttachmentViews.class);
    private final AttachmentPreviewTokens previewTokens = mock(AttachmentPreviewTokens.class);
    private AttachmentService service;

    @BeforeEach void setUp() {
        service = new AttachmentService(mapper, cleanups, storage, views, previewTokens, List.of());
    }

    @Test void seriesReplacementCountsRetainedOccurrenceAttachments() {
        AttachmentEntity occurrence = attachment(10L, 30 * MB);
        occurrence.groupEventId = 7L;
        occurrence.occurrenceDate = LocalDate.of(2026, 12, 5);
        AttachmentEntity requested = attachment(20L, 25 * MB);

        when(mapper.lockAllByIds(List.of(20L))).thenReturn(List.of(requested));
        when(mapper.forGroupEventLinks(List.of(7L))).thenReturn(List.of(occurrence));
        when(mapper.listGroupEventIdsForAttachment(20L)).thenReturn(List.of());

        ApiException exception = assertThrows(ApiException.class,
                () -> service.bindToGroupEventSeries(1L, 7L, List.of(20)));

        assertEquals(ApiException.Kind.UNPROCESSABLE, exception.kind());
        verify(mapper, never()).clearGroupEventSeriesLinks(anyLong());
        verify(mapper, never()).linkGroupEvent(anyLong(), any(), anyLong(), anyInt());
    }

    @Test void occurrenceReplacementExcludesReplacedLinksFromBudget() {
        LocalDate date = LocalDate.of(2026, 12, 5);
        AttachmentEntity series = attachment(10L, 30 * MB);
        series.groupEventId = 7L;
        AttachmentEntity oldOccurrence = attachment(11L, 30 * MB);
        oldOccurrence.groupEventId = 7L;
        oldOccurrence.occurrenceDate = date;
        AttachmentEntity requested = attachment(12L, 20 * MB);

        when(mapper.lockAllByIds(List.of(12L))).thenReturn(List.of(requested));
        when(mapper.forGroupEventLinks(List.of(7L))).thenReturn(List.of(series, oldOccurrence));
        when(mapper.forGroupEventOccurrence(7L, date)).thenReturn(List.of(oldOccurrence));
        when(mapper.listGroupEventIdsForAttachment(12L)).thenReturn(List.of());
        when(mapper.isAttachmentReferenced(11L)).thenReturn(true);

        assertDoesNotThrow(() -> service.bindToGroupEventOccurrence(1L, 7L, date, List.of(12)));
        verify(mapper).deleteGroupEventOccurrenceLinks(7L, date);
        verify(mapper).linkGroupEvent(7L, date, 12L, 0);
    }

    @Test void groupEventDuplicateLinkIsCountedOnceAgainstBudget() {
        LocalDate date = LocalDate.of(2026, 12, 5);
        AttachmentEntity shared = attachment(10L, 45 * MB);
        shared.groupEventId = 7L;
        AttachmentEntity occurrenceLink = attachment(10L, 45 * MB);
        occurrenceLink.groupEventId = 7L;
        occurrenceLink.occurrenceDate = date;

        when(mapper.lockAllByIds(List.of(10L))).thenReturn(List.of(shared));
        when(mapper.forGroupEventLinks(List.of(7L))).thenReturn(List.of(shared, occurrenceLink));
        when(mapper.forGroupEventOccurrence(7L, date)).thenReturn(List.of(occurrenceLink));
        when(mapper.listGroupEventIdsForAttachment(10L)).thenReturn(List.of(7L));
        when(mapper.isAttachmentReferenced(10L)).thenReturn(true);

        assertDoesNotThrow(() -> service.bindToGroupEventOccurrence(1L, 7L, date, List.of(10)));
    }

    @Test void followingSplitCanReuseSourceEventAttachments() {
        AttachmentEntity sourceAttachment = attachment(10L, 20 * MB);
        sourceAttachment.userId = 99L;
        sourceAttachment.groupEventId = 7L;

        when(mapper.lockAllByIds(List.of(10L))).thenReturn(List.of(sourceAttachment));
        when(mapper.listGroupEventIdsForAttachment(10L)).thenReturn(List.of(7L));

        assertDoesNotThrow(() -> service.bindFollowingGroupEvent(1L, 7L, 8L, List.of(10)));
        verify(mapper).linkGroupEvent(8L, null, 10L, 0);
    }

    @Test void seriesReplacementDropsOldOccurrenceLinksBeforeBudgetCheck() {
        AttachmentEntity oldSeries = attachment(10L, 30 * MB);
        oldSeries.groupEventId = 7L;
        AttachmentEntity oldOccurrence = attachment(11L, 30 * MB);
        oldOccurrence.groupEventId = 7L;
        oldOccurrence.occurrenceDate = LocalDate.of(2026, 12, 5);
        AttachmentEntity requested = attachment(12L, 40 * MB);

        when(mapper.lockAllByIds(List.of(12L))).thenReturn(List.of(requested));
        when(mapper.forGroupEventLinks(List.of(7L))).thenReturn(List.of(oldSeries, oldOccurrence));
        when(mapper.listGroupEventIdsForAttachment(12L)).thenReturn(List.of());
        when(mapper.isAttachmentReferenced(10L)).thenReturn(false);
        when(mapper.isAttachmentReferenced(11L)).thenReturn(false);

        assertDoesNotThrow(() -> service.replaceGroupEventSeries(1L, 7L, List.of(12)));
        verify(mapper).clearGroupEventLinks(7L);
        verify(mapper).linkGroupEvent(7L, null, 12L, 0);
        verify(mapper).delete(10L, 1L);
        verify(mapper).delete(11L, 1L);
    }

    @Test void seriesUpdateWithoutAttachmentFieldKeepsSeriesAndDropsOccurrenceOverrides() {
        AttachmentEntity occurrence = attachment(11L, 30 * MB);
        occurrence.groupEventId = 7L;
        occurrence.occurrenceDate = LocalDate.of(2026, 12, 5);

        when(mapper.forGroupEventLinks(List.of(7L))).thenReturn(List.of(occurrence));
        when(mapper.isAttachmentReferenced(11L)).thenReturn(false);

        assertDoesNotThrow(() -> service.replaceGroupEventSeries(1L, 7L, null));

        verify(mapper).clearGroupEventOccurrenceLinks(7L);
        verify(mapper, never()).clearGroupEventLinks(anyLong());
        verify(mapper, never()).linkGroupEvent(anyLong(), any(), anyLong(), anyInt());
        verify(mapper).delete(11L, 1L);
    }

    @Test void groupTodoReplacementExcludesRemovedAttachmentsFromBudget() {
        AttachmentEntity existing = attachment(10L, 40 * MB);
        existing.groupTodoId = 9L;
        AttachmentEntity requested = attachment(20L, 45 * MB);

        when(mapper.lockAllByIds(List.of(20L))).thenReturn(List.of(requested));
        when(mapper.bindGroupTodo(20L, 9L)).thenReturn(1);
        when(mapper.forGroupTodo(9L)).thenReturn(List.of(existing));

        assertDoesNotThrow(() -> service.bindToGroupTodo(1L, 9L, List.of(20)));
        verify(mapper).bindGroupTodo(20L, 9L);
        verify(mapper).delete(10L, 1L);
    }

    @Test void groupTodoRequestsOverFiftyMegabytesAreRejected() {
        List<AttachmentEntity> requested = List.of(
                attachment(20L, 14 * MB), attachment(21L, 14 * MB),
                attachment(22L, 14 * MB), attachment(23L, 14 * MB));

        when(mapper.lockAllByIds(List.of(20L, 21L, 22L, 23L))).thenReturn(requested);

        ApiException exception = assertThrows(ApiException.class,
                () -> service.bindToGroupTodo(1L, 9L, List.of(20, 21, 22, 23)));

        assertEquals(ApiException.Kind.UNPROCESSABLE, exception.kind());
        verify(mapper, never()).bindGroupTodo(anyLong(), anyLong());
    }

    @Test void groupTodoBudgetDeduplicatesAnAttachmentAlreadyOnTheTodo() {
        AttachmentEntity existing = attachment(10L, 45 * MB);
        existing.groupTodoId = 9L;

        when(mapper.lockAllByIds(List.of(10L))).thenReturn(List.of(existing));
        when(mapper.forGroupTodo(9L)).thenReturn(List.of(existing));

        assertDoesNotThrow(() -> service.bindToGroupTodo(1L, 9L, List.of(10)));
        verify(mapper, never()).bindGroupTodo(anyLong(), anyLong());
    }

    private static AttachmentEntity attachment(long id, int sizeBytes) {
        AttachmentEntity attachment = new AttachmentEntity();
        attachment.id = id;
        attachment.userId = 1L;
        attachment.sizeBytes = sizeBytes;
        attachment.objectKey = "attachments/users/1/" + id + ".bin";
        return attachment;
    }
}
