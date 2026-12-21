package com.chronocloud.chronoflow.auth.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record ChronoflowNumberRequest(
        @NotBlank @Pattern(regexp = "[A-Za-z0-9_]{6,20}", message = "时纪号须为 6 至 20 位字母、数字或下划线") String number) {}
