package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.department.mapper.OrganizationNotificationMapper;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class OrganizationNotificationServiceTest {
    private final OrganizationNotificationMapper mapper = mock(OrganizationNotificationMapper.class);
    private final OrganizationNotificationService service = new OrganizationNotificationService(mapper);

    @Test
    void rejectsInvalidPaginationBeforeQueryingTheDatabase() {
        var error = assertThrows(ResponseStatusException.class, () -> service.list(1, null, 0));
        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        verifyNoInteractions(mapper);
    }

    @Test
    void delegatesValidatedPaginationToTheMapper() {
        when(mapper.list(7, 42L, 20)).thenReturn(List.<OrganizationNotificationMapper.Notification>of());
        assertEquals(List.of(), service.list(7, 42L, 20));
        verify(mapper).list(7, 42L, 20);
    }

    @Test
    void reportsMissingNotificationWhenMarkReadAffectsNoRow() {
        when(mapper.markRead(7, 99)).thenReturn(0);
        var error = assertThrows(ResponseStatusException.class, () -> service.markRead(7, 99));
        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
        assertEquals("通知不存在", error.getReason());
    }
}
