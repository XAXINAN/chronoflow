package com.chronocloud.chronoflow.event.model;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;

public record EventRequest(@NotBlank @Size(max=200) String title, @NotNull OffsetDateTime start_at,
                           @Size(max=4000, message="备注长度不能超过 4000 个字符") String notes,
                           @NotBlank @Size(max=200) String place_name, @Size(max=500) String address,
                           @NotNull @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
                           @NotNull @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
                           JsonNode recurrence, @DecimalMin("0") @DecimalMax("525600") Integer reminder_minutes) {}
