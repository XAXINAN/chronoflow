package com.chronocloud.chronoflow.event.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record SkipRequest(@NotBlank @Pattern(regexp="^\\d{4}-\\d{2}-\\d{2}$") String date, Boolean skipped) {}
