package com.chronocloud.chronoflow.todo.model;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.OffsetDateTime;
import java.util.List;

@TableName("todos")
public class TodoEntity {
    @TableId(type = IdType.AUTO)
    public Long id;
    public Long userId;
    public String title;
    public Boolean completed;
    public OffsetDateTime dueAt;
    public String placeName;
    public Double latitude;
    public Double longitude;
    public OffsetDateTime createdAt;

    public TodoResponse response() {
        return new TodoResponse(id, userId, title, completed, dueAt, placeName, latitude, longitude, List.of());
    }
}
