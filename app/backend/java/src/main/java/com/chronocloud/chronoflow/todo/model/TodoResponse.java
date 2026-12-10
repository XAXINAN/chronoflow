package com.chronocloud.chronoflow.todo.model;

import java.time.OffsetDateTime;

public record TodoResponse(long id, long user_id, String title, boolean completed, OffsetDateTime due_at,
                      String place_name, Double latitude, Double longitude) {}
