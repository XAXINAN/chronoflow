package com.chronocloud.chronoflow.event.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.event.domain.OccurrenceCalculator;
import com.chronocloud.chronoflow.event.domain.RecurrenceRule;
import com.chronocloud.chronoflow.event.model.EventData;
import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.repository.EventRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;

class EventOccurrenceTest {
    private final ObjectMapper json = new ObjectMapper();
    private final EventRepository repository = mock(EventRepository.class);
    private final EventService service = new EventService(repository, json, mock(AttachmentService.class));

    private boolean occurs(OffsetDateTime start, JsonNode rule, String date) {
        RecurrenceRule parsed = rule == null ? null : RecurrenceRule.parseStored(rule, start);
        return OccurrenceCalculator.isOccurrence(start, parsed, LocalDate.parse(date));
    }

    @Test void weeklyOccurrencesAlignWithStartDate() {
        ObjectNode rule = rule(1, "week", "count", json.getNodeFactory().numberNode(4));
        OffsetDateTime start = OffsetDateTime.parse("2026-12-08T09:30:00+08:00");
        assertTrue(occurs(start, rule, "2026-12-08"));
        assertTrue(occurs(start, rule, "2026-12-15"));
        assertFalse(occurs(start, rule, "2026-12-16"));
        assertFalse(occurs(start, rule, "2027-01-12"));
        assertFalse(occurs(start, rule, "2026-12-01"));
    }

    @Test void monthOccurrencesClampToShortMonths() {
        ObjectNode rule = rule(1, "month", "count", json.getNodeFactory().numberNode(4));
        OffsetDateTime start = OffsetDateTime.parse("2026-01-31T10:00:00Z");
        assertTrue(occurs(start, rule, "2026-02-28"));
        assertFalse(occurs(start, rule, "2026-03-30"));
        assertTrue(occurs(start, rule, "2026-03-31"));
    }

    @Test void dateEndedRuleRejectsDatesAfterEnd() {
        ObjectNode rule = rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-03"));
        OffsetDateTime start = OffsetDateTime.parse("2026-01-01T00:30:00+14:00");
        assertTrue(occurs(start, rule, "2026-01-03"));
        assertFalse(occurs(start, rule, "2026-01-04"));
    }

    @Test void timezoneOffsetDeterminesTheLocalStartDate() {
        ObjectNode rule = rule(1, "day", "count", json.getNodeFactory().numberNode(2));
        OffsetDateTime start = OffsetDateTime.parse("2026-01-01T00:30:00+14:00");
        assertFalse(occurs(start, rule, "2025-12-31"));
        assertTrue(occurs(start, rule, "2026-01-01"));
    }

    @Test void nonRecurringEventOnlyHasItsStartDate() {
        OffsetDateTime start = OffsetDateTime.parse("2026-01-01T00:30:00Z");
        assertTrue(occurs(start, null, "2026-01-01"));
        assertFalse(occurs(start, null, "2026-01-02"));
    }

    @Test void recurrenceEndBeforeStartIsRejectedWithFourHundredTwentyTwo() {
        var body = new EventRequest("title", OffsetDateTime.parse("2026-01-03T00:00:00+08:00"), null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-02")), null, null);
        var exception = assertThrows(ApiException.class, () -> service.create(1, body));
        assertEquals(ApiException.Kind.UNPROCESSABLE, exception.kind());
        verifyNoInteractions(repository);
    }

    @Test void timezoneEdgeIsComparedInTheOffsetsLocalDate() {
        var body = new EventRequest("title", OffsetDateTime.parse("2026-01-01T00:30:00+14:00"), null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2025-12-31")), null, null);
        var exception = assertThrows(ApiException.class, () -> service.create(1, body));
        assertEquals(ApiException.Kind.UNPROCESSABLE, exception.kind());

        when(repository.create(anyLong(), any(), any(), any())).thenReturn(5L);
        when(repository.find(eq(1L), eq(5L))).thenReturn(new EventData(5, 1, "title",
                OffsetDateTime.parse("2026-01-01T00:30:00+14:00"), null, "place", null, 0.0, 0.0,
                null, null, json.getNodeFactory().arrayNode()));
        var accepted = new EventRequest("title", OffsetDateTime.parse("2026-01-01T00:30:00+14:00"), null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-01")), null, null);
        assertEquals(5, service.create(1, accepted).id());
    }

    private ObjectNode rule(int interval, String unit, String endType, JsonNode endValue) {
        ObjectNode rule = json.createObjectNode();
        rule.put("interval", interval);
        rule.put("unit", unit);
        rule.put("end_type", endType);
        rule.set("end_value", endValue);
        return rule;
    }
}
