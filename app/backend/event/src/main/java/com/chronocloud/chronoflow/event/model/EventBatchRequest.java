package com.chronocloud.chronoflow.event.model;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

public record EventBatchRequest(
        @NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{16,100}") String request_id,
        @NotNull @Size(min = 1, max = 20) List<@NotNull @Valid EventBatchItem> events) {}
