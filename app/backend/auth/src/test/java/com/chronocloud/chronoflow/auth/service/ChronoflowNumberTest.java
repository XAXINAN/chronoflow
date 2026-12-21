package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.storage.ObjectStore;

import com.chronocloud.chronoflow.common.error.ApiException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.auth.model.ChronoflowNumberRequest;
import com.chronocloud.chronoflow.auth.model.ProfileRows.NumberProfile;
import com.chronocloud.chronoflow.auth.repository.ProfileRepository;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;


class ChronoflowNumberTest {
    private final ProfileRepository repository = mock(ProfileRepository.class);
    private final ProfileService service = new ProfileService(repository, mock(ObjectStore.class), mock(RealNameSupport.class), mock(AttachmentService.class), mock(com.chronocloud.chronoflow.common.security.ContactData.class));

    @Test void allowsFirstChangeAndReportsNextAvailableDate() {
        when(repository.lockNumber(1)).thenReturn(new NumberProfile("12345678", null));
        when(repository.claimNumber("new_number")).thenReturn(true);
        var result = service.updateChronoflowNumber(1, new ChronoflowNumberRequest("new_number"));
        assertEquals("new_number", result.chronoflow_number());
        assertNotNull(result.chronoflow_number_change_available_at());
        verify(repository).updateNumber(eq(1L), eq("new_number"), any(OffsetDateTime.class));
    }

    @Test void rejectsChangesDuringTheYearAndDoesNotConsumeSameNumber() {
        when(repository.lockNumber(1)).thenReturn(new NumberProfile("my_number", OffsetDateTime.now()));
        var cooling = assertThrows(ApiException.class,
                () -> service.updateChronoflowNumber(1, new ChronoflowNumberRequest("different")));
        assertEquals(ApiException.Kind.TOO_MANY_REQUESTS, cooling.kind());
        var unchanged = assertThrows(ApiException.class,
                () -> service.updateChronoflowNumber(1, new ChronoflowNumberRequest("my_number")));
        assertEquals(ApiException.Kind.BAD_REQUEST, unchanged.kind());
        verify(repository, never()).updateNumber(anyLong(), anyString(), any());
    }

    @Test void mapsUniqueIndexConflictToUserFacingConflict() {
        when(repository.lockNumber(1)).thenReturn(new NumberProfile("12345678", OffsetDateTime.now().minusYears(2)));
        when(repository.claimNumber("taken12")).thenReturn(true);
        doThrow(new DuplicateKeyException("duplicate")).when(repository).updateNumber(eq(1L), eq("taken12"), any());
        var error = assertThrows(ApiException.class,
                () -> service.updateChronoflowNumber(1, new ChronoflowNumberRequest("taken12")));
        assertEquals(ApiException.Kind.CONFLICT, error.kind());
    }
}
