package com.chronocloud.chronoflow.event.model;

public record SkipResponse(long event_id, String date, boolean skipped) {}
