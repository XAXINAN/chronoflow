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
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class EventOccurrenceTest {
    private final ObjectMapper json = new ObjectMapper();
    private final EventRepository repository = mock(EventRepository.class);
    private final AttachmentService attachments = mock(AttachmentService.class);
    private final EventService service = new EventService(repository, json, attachments);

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
        var body = new EventRequest("title", OffsetDateTime.parse("2026-01-03T00:00:00+08:00"), null, null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-02")), null, null);
        var exception = assertThrows(ApiException.class, () -> service.create(1, body));
        assertEquals(ApiException.Kind.UNPROCESSABLE, exception.kind());
        verifyNoInteractions(repository);
    }

    @Test void timezoneEdgeIsComparedInTheOffsetsLocalDate() {
        var body = new EventRequest("title", OffsetDateTime.parse("2026-01-01T00:30:00+14:00"), null, null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2025-12-31")), null, null);
        var exception = assertThrows(ApiException.class, () -> service.create(1, body));
        assertEquals(ApiException.Kind.UNPROCESSABLE, exception.kind());

        when(repository.create(anyLong(), any(), any(), any())).thenReturn(5L);
        when(repository.find(eq(1L), eq(5L))).thenReturn(new EventData(5, 1, "title",
                OffsetDateTime.parse("2026-01-01T00:30:00+14:00"), null, null, "place", null, 0.0, 0.0,
                null, null, json.getNodeFactory().arrayNode()));
        var accepted = new EventRequest("title", OffsetDateTime.parse("2026-01-01T00:30:00+14:00"), null, null,
                "place", null, 0.0, 0.0,
                rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-01")), null, null);
        assertEquals(5, service.create(1, accepted).id());
    }

    @Test void storedOffsetSurvivesTheDatabaseRoundTrip() throws Exception {
        OffsetDateTime created = OffsetDateTime.parse("2026-01-01T00:30:00+14:00");
        ObjectNode ruleNode = rule(1, "week", "count", json.getNodeFactory().numberNode(4));
        RecurrenceRule rule = RecurrenceRule.parse(ruleNode, created);
        JsonNode stored = json.readTree(RecurrenceRule.toStoredJson(json, rule, created));

        assertEquals("+14:00", stored.path("anchor_offset").asText());
        assertEquals("+14:00", RecurrenceRule.anchorOffset(stored).toString());
        assertFalse(RecurrenceRule.withoutAnchorOffset(stored).has("anchor_offset"));

        // PostgreSQL timestamptz readback is an instant, typically in UTC.
        OffsetDateTime readBack = created.toInstant().atOffset(ZoneOffset.UTC);
        OffsetDateTime restored = readBack.toInstant().atOffset(RecurrenceRule.anchorOffset(stored));
        assertEquals(created.toInstant(), restored.toInstant());
        assertEquals("+14:00", restored.getOffset().toString());
        assertEquals(LocalDate.parse("2026-01-01"), restored.toLocalDate());
        assertTrue(OccurrenceCalculator.isOccurrence(restored, rule, LocalDate.parse("2026-01-08")));
        assertFalse(OccurrenceCalculator.isOccurrence(restored, rule, LocalDate.parse("2026-01-07")));
    }

    @Test void earlyMorningPlusEightAnchorDoesNotDrift() throws Exception {
        OffsetDateTime created = OffsetDateTime.parse("2026-01-01T00:30:00+08:00");
        ObjectNode ruleNode = rule(1, "day", "count", json.getNodeFactory().numberNode(3));
        RecurrenceRule rule = RecurrenceRule.parse(ruleNode, created);
        JsonNode stored = json.readTree(RecurrenceRule.toStoredJson(json, rule, created));
        OffsetDateTime readBack = created.toInstant().atOffset(ZoneOffset.UTC);
        OffsetDateTime restored = readBack.toInstant().atOffset(RecurrenceRule.anchorOffset(stored));
        assertEquals(LocalDate.parse("2026-01-01"), restored.toLocalDate());
        assertTrue(OccurrenceCalculator.isOccurrence(restored, rule, LocalDate.parse("2026-01-02")));
        assertFalse(OccurrenceCalculator.isOccurrence(restored, rule, LocalDate.parse("2025-12-31")));
    }

    @Test void listFetchesAttachmentsInOneBatch() {
        when(repository.count(anyLong(), any(), any())).thenReturn(2L);
        when(repository.list(anyLong(), any(), any(), anyInt(), anyInt())).thenReturn(List.of(
                data(1), data(2)));
        when(attachments.viewsForEvents(anyLong(), anyList())).thenReturn(Map.of());
        service.list(1, null, null, null, null);
        verify(attachments).viewsForEvents(eq(1L), eq(List.of(1L, 2L)));
        verify(attachments, never()).viewsForEvent(anyLong(), anyLong());
    }

    @Test void eventRequiresAtLeastOneTimeAndEndCannotPrecedeStart() {
        var missing = new EventRequest("title", null, null, null, null, null, null, null, null, null, null);
        assertEquals(ApiException.Kind.UNPROCESSABLE,
                assertThrows(ApiException.class, () -> service.create(1, missing)).kind());

        var reversed = new EventRequest("title",
                OffsetDateTime.parse("2026-01-02T10:00:00+08:00"),
                OffsetDateTime.parse("2026-01-02T09:00:00+08:00"),
                null, null, null, null, null, null, null, null);
        assertEquals(ApiException.Kind.UNPROCESSABLE,
                assertThrows(ApiException.class, () -> service.create(1, reversed)).kind());
        verifyNoInteractions(repository);
    }

    @Test void endOnlyEventUsesEndTimeAsRecurrenceAnchor() {
        OffsetDateTime end = OffsetDateTime.parse("2026-01-05T18:00:00+08:00");
        when(repository.create(anyLong(), any(), any(), any())).thenReturn(6L);
        when(repository.find(eq(1L), eq(6L))).thenReturn(new EventData(6, 1, "title", null, end,
                null, null, null, null, null, null, null, json.getNodeFactory().arrayNode()));
        var body = new EventRequest("title", null, end, null, null, null, null, null,
                rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-05")), null, null);

        assertEquals(6, service.create(1, body).id());
        assertTrue(occurs(end, rule(1, "day", "date", json.getNodeFactory().textNode("2026-01-05")), "2026-01-05"));
    }

    private EventData data(long id) {
        return new EventData(id, 1, "title", OffsetDateTime.parse("2026-01-01T00:30:00Z"), null, null,
                null, null, null, null, null, null, json.getNodeFactory().arrayNode());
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
