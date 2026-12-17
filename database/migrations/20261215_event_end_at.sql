-- 文件解析自动建日程：为 events 增加可空的结束时间列。
-- 兼容说明：end_at 为 NULL 时表示沿用旧语义（仅开始时间）；旧客户端不传该字段时行为不变。
ALTER TABLE public.events ADD COLUMN end_at timestamp with time zone;

-- 结束时间不得早于开始时间（导入与手工创建共用约束）。
ALTER TABLE public.events
    ADD CONSTRAINT events_end_after_start CHECK (end_at IS NULL OR end_at >= start_at);
