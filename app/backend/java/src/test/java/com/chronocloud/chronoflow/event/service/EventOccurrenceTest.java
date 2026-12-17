package com.chronocloud.chronoflow.event.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.repository.EventRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/** Items 68/69: timezone-aware recurrence and skip semantics. */
class EventOccurrenceTest {
    private final ObjectMapper json = new ObjectMapper();
    private final EventRepository repository = mock(EventRepository.class);
    private final EventService service = new EventService(repository, json, mock(AttachmentService.class));

    @Test void weeklyOccurrencesAlignWithStartDate() {
        ObjectNode rule = rule(1, "week", "count", json.getNodeFactory().numberNode(4));
        OffsetDateTime start = OffsetDateTime.parse("2026-12-08T09:30:00+08:00");
        assertTrue(EventService.isOccurrence(start, rule, LocalDate.parse("2026-12-08")));
        assertTrue(EventService.isOccurrence(start, rule, LocalDate.parse("2026-12-15")));
        assertFalse(EventService.isOccurrence(start, rule, LocalDate.parse("2026-12-16")));
        assertFalse(EventService.isOccurrence(start, rule, LocalDate.parse("2027-01-12")));
        assertFalse(EventService.isOccurrence(start, rule, LocalDate.parse("2026-12-01")));
    }

    @Test void monthOccurrencesClampToShortMonths() {
        ObjectNode rule = rule(1, "month", "count", json.getNodeFactory().numberNode(4));
        OffsetDateTime start = OffsetDateTime.parse("2026-01-31T10:00:00Z");
        assertTrue(EventService.isOccurrence(start, rule, LocalDate.parse("2026-02-28")));
        assertFalse(EventService.isOccurrence(start, rule, LocalDate.parse("2026-03-30")));
        assertTrue(EventService.isOccurrence(start, rule, LocalDate.parse("2026-03-31")));
    }

    @Test void dateEndedRuleRejectsDatesAfterEnd() {
        ObjectNode rule = rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-03"));
        OffsetDateTime start = OffsetDateTime.parse("2026-01-01T00:30:00+14:00");
        assertTrue(EventService.isOccurrence(start, rule, LocalDate.parse("2026-01-03")));
        assertFalse(EventService.isOccurrence(start, rule, LocalDate.parse("2026-01-04")));
    }

    @Test void timezoneOffsetDeterminesTheLocalStartDate() {
        ObjectNode rule = rule(1, "day", "count", json.getNodeFactory().numberNode(2));
        OffsetDateTime start = OffsetDateTime.parse("2026-01-01T00:30:00+14:00");
        assertFalse(EventService.isOccurrence(start, rule, LocalDate.parse("2025-12-31")));
        assertTrue(EventService.isOccurrence(start, rule, LocalDate.parse("2026-01-01")));
    }

    @Test void nonRecurringEventOnlyHasItsStartDate() {
        OffsetDateTime start = OffsetDateTime.parse("2026-01-01T00:30:00Z");
        assertTrue(EventService.isOccurrence(start, null, LocalDate.parse("2026-01-01")));
        assertFalse(EventService.isOccurrence(start, null, LocalDate.parse("2026-01-02")));
    }

    @Test void recurrenceEndBeforeStartIsRejectedWithFourHundredTwentyTwo() {
        var body = new EventRequest("title", OffsetDateTime.parse("2026-01-03T00:00:00+08:00"), null, null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-02")), null, null);
        var exception = assertThrows(ResponseStatusException.class, () -> service.create(1, body));
        assertEquals(422, exception.getStatusCode().value());
        verifyNoInteractions(repository);
    }

    @Test void timezoneEdgeIsComparedInTheOffsetsLocalDate() {
        var body = new EventRequest("title", OffsetDateTime.parse("2026-01-01T00:30:00+14:00"), null, null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2025-12-31")), null, null);
        var exception = assertThrows(ResponseStatusException.class, () -> service.create(1, body));
        assertEquals(422, exception.getStatusCode().value());

        when(repository.create(anyLong(), any(), any(), any())).thenReturn(5L);
        when(repository.find(eq(1L), eq(5L))).thenReturn(Map.of("id", 5));
        var accepted = new EventRequest("title", OffsetDateTime.parse("2026-01-01T00:30:00+14:00"), null, null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-01")), null, null);
        assertEquals(5, service.create(1, accepted).get("id"));
    }

    private ObjectNode rule(int interval, String unit, String endType, com.fasterxml.jackson.databind.JsonNode endValue) {
        ObjectNode rule = json.createObjectNode();
        rule.put("interval", interval);
        rule.put("unit", unit);
        rule.put("end_type", endType);
        rule.set("end_value", endValue);
        return rule;
    }
}
