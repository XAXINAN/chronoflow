package com.chronocloud.chronoflow.todo.model;

import java.time.OffsetDateTime;
import java.util.List;

public record TodoRequest(String title, boolean completed, OffsetDateTime due_at, String place_name,
                        Double latitude, Double longitude, List<Integer> attachment_ids) {}
