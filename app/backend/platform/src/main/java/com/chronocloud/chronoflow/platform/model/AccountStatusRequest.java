package com.chronocloud.chronoflow.platform.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record AccountStatusRequest(@NotNull Boolean disabled, @NotBlank @Size(min=2,max=500) String reason) {}
