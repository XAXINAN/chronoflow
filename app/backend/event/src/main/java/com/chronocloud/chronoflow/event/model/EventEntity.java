package com.chronocloud.chronoflow.event.model;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.OffsetDateTime;

@TableName("events")
public class EventEntity {
    @TableId(type = IdType.AUTO)
    public Long id;
    public Long userId;
    public OffsetDateTime startAt;
    public OffsetDateTime endAt;
    public String recurrence;
    public Integer reminderMinutes;
    public String skippedDates;
    public String protectedPayload;
    public OffsetDateTime createdAt;
    public OffsetDateTime updatedAt;
}
