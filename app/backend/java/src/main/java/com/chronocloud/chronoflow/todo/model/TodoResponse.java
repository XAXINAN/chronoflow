package com.chronocloud.chronoflow.todo.model;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import java.time.OffsetDateTime;
import java.util.List;

public record TodoResponse(long id, long user_id, String title, boolean completed, OffsetDateTime due_at,
                      String place_name, Double latitude, Double longitude,
                      List<AttachmentView> attachments) {
    public TodoResponse withAttachments(List<AttachmentView> values) {
        return new TodoResponse(id, user_id, title, completed, due_at, place_name, latitude, longitude, values);
    }
}
