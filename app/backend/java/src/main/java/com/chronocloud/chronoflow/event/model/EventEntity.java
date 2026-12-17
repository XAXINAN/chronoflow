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
    public String title;
    public OffsetDateTime startAt;
    /** 结束时间；NULL 表示沿用旧语义（仅开始时间）。 */
    public OffsetDateTime endAt;
    public String notes;
    public String placeName;
    public String address;
    public Double latitude;
    public Double longitude;
    public String recurrence;
    public Integer reminderMinutes;
    public String skippedDates;
    public OffsetDateTime createdAt;
    public OffsetDateTime updatedAt;
}
