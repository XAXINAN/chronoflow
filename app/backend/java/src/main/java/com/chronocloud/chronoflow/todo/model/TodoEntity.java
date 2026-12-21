package com.chronocloud.chronoflow.todo.model;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.OffsetDateTime;

@TableName("todos")
public class TodoEntity {
    @TableId(type = IdType.AUTO)
    public Long id;
    public Long userId;
    public Boolean completed;
    public OffsetDateTime dueAt;
    public String protectedPayload;
    public OffsetDateTime createdAt;
}
