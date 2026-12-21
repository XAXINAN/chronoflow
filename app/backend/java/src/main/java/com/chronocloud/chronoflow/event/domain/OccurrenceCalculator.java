package com.chronocloud.chronoflow.event.domain;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;

/** Pure calendar occurrence rules shared by create, update and skip paths. */
public final class OccurrenceCalculator {
    private OccurrenceCalculator() {}

    public static boolean isOccurrence(OffsetDateTime startAt, RecurrenceRule rule, LocalDate date) {
        if (startAt == null || date == null) return false;
        LocalDate start = startAt.toLocalDate();
        if (date.isBefore(start)) return false;
        if (rule == null) return date.equals(start);
        int interval = rule.interval();
        if (interval < 1 || interval > 10000) return false;
        long index;
        switch (rule.unit()) {
            case "day" -> {
                long days = ChronoUnit.DAYS.between(start, date);
                if (days % interval != 0) return false;
                index = days / interval;
            }
            case "week" -> {
                long days = ChronoUnit.DAYS.between(start, date);
                long step = (long) interval * 7;
                if (days % step != 0) return false;
                index = days / step;
            }
            case "month" -> {
                long months = ChronoUnit.MONTHS.between(start.withDayOfMonth(1), date.withDayOfMonth(1));
                if (months < 0 || months % interval != 0) return false;
                index = months / interval;
                if (date.getDayOfMonth() != Math.min(start.getDayOfMonth(), date.lengthOfMonth())) return false;
            }
            case "year" -> {
                long months = ChronoUnit.MONTHS.between(start.withDayOfMonth(1), date.withDayOfMonth(1));
                long step = (long) interval * 12;
                if (months < 0 || months % step != 0) return false;
                index = months / step;
                if (date.getMonth() != start.getMonth()) return false;
                if (date.getDayOfMonth() != Math.min(start.getDayOfMonth(), date.lengthOfMonth())) return false;
            }
            default -> {
                return false;
            }
        }
        if ("date".equals(rule.endType())) return rule.endDate() != null && !date.isAfter(rule.endDate());
        if ("count".equals(rule.endType())) return rule.count() != null && index < rule.count();
        return true;
    }
}
