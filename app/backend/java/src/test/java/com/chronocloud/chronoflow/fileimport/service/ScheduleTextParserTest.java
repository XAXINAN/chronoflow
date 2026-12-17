package com.chronocloud.chronoflow.fileimport.service;

import static org.junit.jupiter.api.Assertions.*;

import com.chronocloud.chronoflow.fileimport.model.ParsedScheduleItem;
import java.util.List;
import org.junit.jupiter.api.Test;

class ScheduleTextParserTest {

    private final ScheduleTextParser parser = ScheduleTextParser.create();

    @Test void parsesTableWithHeaderColumns() {
        List<List<String>> rows = List.of(
                List.of("课程名称", "日期", "开始", "结束", "教室", "老师", "提醒"),
                List.of("高等数学", "2026-12-16", "09:00", "10:40", "A-101", "王老师", "提前30分钟"),
                List.of("大学英语", "2026-12-17", "14:00", "15:40", "B-203", "李老师", ""));
        List<ParsedScheduleItem> items = parser.parseTable(rows);

        assertEquals(2, items.size());
        ParsedScheduleItem first = items.get(0);
        assertEquals("高等数学", first.title());
        assertEquals("2026-12-16T09:00", first.start_at().toLocalDateTime().toString());
        assertEquals("2026-12-16T10:40", first.end_at().toLocalDateTime().toString());
        assertEquals("A-101", first.place_name());
        assertEquals("王老师", first.notes());
        assertEquals(30, first.reminder_minutes());
        assertTrue(first.errors().isEmpty());
        assertEquals("2026-12-17T14:00", items.get(1).start_at().toLocalDateTime().toString());
    }

    @Test void marksRowsMissingTitleOrTime() {
        List<List<String>> rows = List.of(
                List.of("标题", "开始时间", "结束时间"),
                List.of("", "2026-12-16 09:00", "2026-12-16 10:00"),
                List.of("班会", "", ""));
        List<ParsedScheduleItem> items = parser.parseTable(rows);

        assertTrue(items.get(0).errors().contains("标题缺失"));
        assertTrue(items.get(1).errors().stream().anyMatch(error -> error.contains("开始时间未识别")
                || error.contains("缺少具体时间")));
    }

    @Test void parsesTextLineWithFullDateTimeAndRange() {
        List<ParsedScheduleItem> items = parser.parseLines(List.of(
                "2026年12月20日 09:00-11:00 项目评审会 地点：3号会议室 提前1小时提醒"));
        assertEquals(1, items.size());
        ParsedScheduleItem item = items.getFirst();
        assertEquals("项目评审会", item.title());
        assertEquals("2026-12-20T09:00", item.start_at().toLocalDateTime().toString());
        assertEquals("2026-12-20T11:00", item.end_at().toLocalDateTime().toString());
        assertEquals("3号会议室", item.place_name());
        assertEquals(60, item.reminder_minutes());
        assertTrue(item.errors().isEmpty());
    }

    @Test void parsesChineseDateWithoutYearUsingNextOccurrence() {
        List<ParsedScheduleItem> items = parser.parseLines(List.of("12月20日 19:00 聚餐"));
        assertEquals(1, items.size());
        // 无年份时取不早于今天的最近一次（今年 12 月或明年）。
        assertTrue(items.getFirst().start_at().getMonthValue() == 12 && items.getFirst().start_at().getDayOfMonth() == 20);
        assertNotNull(items.getFirst().title());
    }

    @Test void parsesRecurrenceKeywords() {
        assertNotNull(parser.parseLines(List.of("2026-12-20 09:00 晨会 每天")).getFirst().recurrence());
        List<ParsedScheduleItem> weekly = parser.parseLines(List.of("2026-12-20 09:00 周会 每周"));
        assertEquals("week", weekly.getFirst().recurrence().path("unit").asText());
        assertEquals(1, weekly.getFirst().recurrence().path("interval").asInt());
    }

    @Test void skipsNonScheduleLines() {
        List<ParsedScheduleItem> items = parser.parseLines(List.of(
                "第一章 绪论",
                "本文介绍时纪流系统的整体设计。",
                "2026-12-21 10:00 团队站会"));
        assertEquals(1, items.size());
        assertEquals("团队站会", items.getFirst().title());
    }

    @Test void marksEndBeforeStart() {
        List<ParsedScheduleItem> items = parser.parseLines(List.of(
                "2026-12-20 11:00-09:00 倒排日程"));
        assertTrue(items.getFirst().errors().contains("结束时间早于开始时间"));
    }

    @Test void monthDayLineCapturesEndTimeRange() {
        // “M月d日 HH:MM-HH:MM”形式（Word 文档常见）：之前结束时间丢失，现在应取到同日结束。
        List<ParsedScheduleItem> items = parser.parseLines(List.of("12月20日 09:00-11:00 班会"));
        assertEquals(1, items.size());
        ParsedScheduleItem item = items.getFirst();
        assertEquals("2026-12-20T09:00", item.start_at().toLocalDateTime().toString());
        assertEquals("2026-12-20T11:00", item.end_at().toLocalDateTime().toString());
        assertEquals("班会", item.title());
    }

    @Test void monthDayLineCapturesCrossDayEnd() {
        // “M月d日 HH:MM -- M月d日 HH:MM”跨天区间：结束日期应取到第二个日期。
        List<ParsedScheduleItem> items = parser.parseLines(List.of("12月25日 14:00 -- 12月30日 16:00 评教"));
        assertEquals(1, items.size());
        ParsedScheduleItem item = items.getFirst();
        assertEquals("2026-12-25T14:00", item.start_at().toLocalDateTime().toString());
        assertEquals("2026-12-30T16:00", item.end_at().toLocalDateTime().toString());
    }

    @Test void dateOnlyDeadlineLineUsesDefaultTime() {
        // 仅日期、无时间（截止日期类）：默认 09:00 生成预览。
        List<ParsedScheduleItem> items = parser.parseLines(List.of("提交实验报告 2026.12.20 前"));
        assertEquals(1, items.size());
        assertNotNull(items.getFirst().start_at());
        assertEquals("2026-12-20T09:00", items.getFirst().start_at().toLocalDateTime().toString());
    }

    @Test void chineseTimeAmPmRange() {
        // “上午9点-下午5点”：时段+点，跨 AM/PM 区间。
        List<ParsedScheduleItem> items = parser.parseLines(List.of("12月25日 上午9点-下午5点 评审会"));
        assertEquals(1, items.size());
        ParsedScheduleItem item = items.getFirst();
        assertEquals("2026-12-25T09:00", item.start_at().toLocalDateTime().toString());
        assertEquals("2026-12-25T17:00", item.end_at().toLocalDateTime().toString());
        assertEquals("评审会", item.title());
    }

    @Test void chineseTimeHalfAndMinutes() {
        // “上午9点半”→09:30；“下午2点30分”→14:30。
        ParsedScheduleItem a = parser.parseLines(List.of("12月25日 上午9点半 班会")).getFirst();
        assertEquals("2026-12-25T09:30", a.start_at().toLocalDateTime().toString());
        ParsedScheduleItem b = parser.parseLines(List.of("2026年12月25日 下午2点30分 课程")).getFirst();
        assertEquals("2026-12-25T14:30", b.start_at().toLocalDateTime().toString());
    }

    @Test void dateRangeWithDashSeparator() {
        // 日期区间“2026年11月20日—12月20日”（无时间）：start/end 都取到，标题剥离“活动时间：”。
        List<ParsedScheduleItem> items = parser.parseLines(List.of("活动时间：2026年11月20日—12月20日"));
        assertEquals(1, items.size());
        ParsedScheduleItem item = items.getFirst();
        assertEquals("2026-11-20T09:00", item.start_at().toLocalDateTime().toString());
        assertEquals("2026-12-20T09:00", item.end_at().toLocalDateTime().toString());
        assertEquals("活动时间", item.title());
    }

    @Test void labeledStartEndTimesKeepActivityTitle() {
        // “开始时间：9:00 结束时间：11:00 期末考试”：时间标签剥离，标题保留活动名“期末考试”。
        List<ParsedScheduleItem> items = parser.parseLines(List.of("12月20日 开始时间：9:00 结束时间：11:00 期末考试"));
        assertEquals(1, items.size());
        ParsedScheduleItem item = items.getFirst();
        assertEquals("2026-12-20T09:00", item.start_at().toLocalDateTime().toString());
        assertEquals("2026-12-20T11:00", item.end_at().toLocalDateTime().toString());
        assertEquals("期末考试", item.title());
    }

    @Test void dateOnlyCellWithTimeColumnStillParses() {
        List<List<String>> rows = List.of(
                List.of("名称", "日期", "时间"),
                List.of("考试", "2026/12/25", "8:30"));
        List<ParsedScheduleItem> items = parser.parseTable(rows);
        assertEquals(1, items.size());
        assertEquals("2026-12-25T08:30", items.getFirst().start_at().toLocalDateTime().toString());
    }
}
