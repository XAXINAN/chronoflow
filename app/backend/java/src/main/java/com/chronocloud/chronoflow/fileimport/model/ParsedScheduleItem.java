package com.chronocloud.chronoflow.fileimport.model;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.OffsetDateTime;
import java.util.List;

/** 单条解析出的候选日程；errors 非空表示该条存在校验问题，前端应标红供用户修正。 */
public record ParsedScheduleItem(
        int row_index,
        String title,
        OffsetDateTime start_at,
        OffsetDateTime end_at,
        String place_name,
        String notes,
        JsonNode recurrence,
        Integer reminder_minutes,
        List<String> errors) {
}
