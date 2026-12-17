package com.chronocloud.chronoflow.fileimport.service;

import com.chronocloud.chronoflow.fileimport.model.ParsedScheduleItem;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 日程文本行解析器。纯函数、无外部依赖，方便单元测试。
 *
 * 输入两种形态：
 * 1. 表格行（Excel 或 docx 表格）：先识别表头列语义，再逐行提取；
 * 2. 纯文本行（docx/pdf/ocr 提取的段落）：逐行识别时间、地点、备注等字段。
 */
public final class ScheduleTextParser {

    private final ObjectMapperHolder mapperHolder;
    private final ZoneId zone;

    public ScheduleTextParser(ObjectMapperHolder mapperHolder, ZoneId zone) {
        this.mapperHolder = mapperHolder;
        this.zone = zone;
    }

    /** 轻量构造器，仅供测试：默认时区、独立 ObjectMapper。 */
    public static ScheduleTextParser create() {
        return new ScheduleTextParser(new ObjectMapperHolder(), ZoneId.systemDefault());
    }

    // ---- 表头关键词到字段名的映射 ----
    private static final List<String[]> HEADER_RULES = List.of(
            new String[]{"title", "标题", "名称", "主题", "课程", "课名", "活动", "事件", "会议主题"},
            new String[]{"start", "开始", "开始时间", "起始", "上课", "开会", "起始时间"},
            new String[]{"end", "结束", "结束时间", "下课", "散会", "截止", "终止"},
            new String[]{"date", "日期", "上课日期", "日期时间"},
            new String[]{"place", "地点", "教室", "会议室", "场地", "位置"},
            new String[]{"notes", "备注", "老师", "教师", "讲师", "说明", "要求", "内容"},
            new String[]{"recurrence", "重复", "周期", "循环"},
            new String[]{"reminder", "提醒"});

    private static final Pattern FULL_DATE_TIME = Pattern.compile(
            "(\\d{4})\\s*[-/.年]\\s*(\\d{1,2})\\s*[-/.月]\\s*(\\d{1,2})\\s*日?\\s*(?:周[一二三四五六日天]|星期[一二三四五六日天]|礼拜[一二三四五六日天])?\\s*(\\d{1,2}):(\\d{2})");
    /** 空格分隔的“年 月 日 时:分”（部分通知类 PDF 提取出的日期即此形态）。 */
    private static final Pattern SPACE_DATE_TIME = Pattern.compile(
            "(\\d{4})\\s+(\\d{1,2})\\s+(\\d{1,2})\\s+(\\d{1,2}):(\\d{2})");
    private static final Pattern MONTH_DAY_TIME = Pattern.compile(
            "(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日?\\s*(?:周[一二三四五六日天]|星期[一二三四五六日天]|礼拜[一二三四五六日天])?\\s*(\\d{1,2}):(\\d{2})");
    private static final Pattern DATE_ONLY = Pattern.compile("(\\d{4})\\s*[-/.年]\\s*(\\d{1,2})\\s*[-/.月]\\s*(\\d{1,2})\\s*日?");
    private static final Pattern MONTH_DAY_ONLY = Pattern.compile("(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日?");
    private static final Pattern TIME_RANGE = Pattern.compile(
            "(\\d{1,2}):(\\d{2})\\s*[-~至到]\\s*(\\d{1,2}):(\\d{2})");
    private static final Pattern TIME_ONLY = Pattern.compile("(?<!\\d)(\\d{1,2}):(\\d{2})(?!\\d)");
    /** 中文时间：[时段]H点[M分|半|一刻]，如“上午9点”“下午2点30分”“9点半”“9点一刻”。 */
    private static final Pattern CHINESE_TIME = Pattern.compile(
            "(上午|下午|中午|晚上|凌晨|早上|傍晚|晚)?\\s*(\\d{1,2})\\s*点\\s*(?:(\\d{1,2})\\s*分|(半)|(一刻))?");
    private static final Pattern PLACE_PREFIX = Pattern.compile("(?:地点|教室|会议室|场地|位置)\\s*[:：]\\s*(\\S.*)");
    private static final Pattern AT_PLACE = Pattern.compile("@(\\S[^，。；;\\s]*)");
    private static final Pattern NOTES_PREFIX = Pattern.compile("(?:备注|老师|教师|讲师|说明|要求)\\s*[:：]\\s*(\\S.*)");
    private static final Pattern REMINDER = Pattern.compile("提前\\s*(\\d+)\\s*(分钟|小时)(?:钟头)?\\s*(?:提醒|通知)?");
    /** 时间段标签（开始时间/结束时间/考试时间/活动时间/签到时间/截止时间/时段…），解析后从标题中剥离。
     *  复合标签可带可选冒号；裸“时间/日期”仅在带冒号时剥离，避免误伤“时间管理”等标题。 */
    private static final Pattern TIME_LABEL = Pattern.compile(
            "(?:开始时间|结束时间|起始时间|考试时间|考试时段|活动时间|签到时间|签退时间|报名时间|提交时间|上课时间|下课时间|开课时间|散会时间|开会时间|截止时间|截止日期|时段|时间段)\\s*[:：]?\\s*|(?:时间|日期)\\s*[:：]\\s*");
    /** “9:00开始”“11:00结束”中的开始/结束标记（仅多字词，避免单字误伤）。 */
    private static final Pattern START_END_MARK = Pattern.compile("(?:开始|结束|起始)");
    private static final Pattern EVERY_DAY = Pattern.compile("每\\s*日|每天");
    private static final Pattern EVERY_WEEK = Pattern.compile("每\\s*周|每个星期");
    private static final Pattern EVERY_MONTH = Pattern.compile("每\\s*月|每个月");

    /** 表格解析：rows 的每一行是单元格文本列表（去掉首列表头后仍含表头也可）。 */
    public List<ParsedScheduleItem> parseTable(List<List<String>> rows) {
        if (rows == null || rows.isEmpty()) return List.of();
        List<String> header = rows.getFirst();
        var columns = mapHeader(header);
        List<ParsedScheduleItem> items = new ArrayList<>();
        for (int i = 1; i < rows.size(); i++) {
            List<String> row = rows.get(i);
            if (row.stream().allMatch(cell -> cell == null || cell.isBlank())) continue;
            items.add(parseTableRow(i, row, columns));
        }
        return items;
    }

    private java.util.Map<String, Integer> mapHeader(List<String> header) {
        java.util.Map<String, Integer> columns = new java.util.LinkedHashMap<>();
        for (int i = 0; i < header.size(); i++) {
            String cell = header.get(i) == null ? "" : header.get(i).trim();
            if (cell.isEmpty()) continue;
            for (String[] rule : HEADER_RULES) {
                if (columns.containsKey(rule[0])) continue;
                for (int k = 1; k < rule.length; k++) {
                    if (cell.contains(rule[k])) {
                        columns.put(rule[0], i);
                        break;
                    }
                }
            }
        }
        // 弱匹配：含“时间”的列（考试时间/活动时间/上课时间…）默认当作开始时间（不含结束语义时）。
        if (!columns.containsKey("start")) {
            for (int i = 0; i < header.size(); i++) {
                String cell = header.get(i) == null ? "" : header.get(i).trim();
                if (cell.contains("时间") && !containsAny(cell, "结束", "下课", "散会", "截止", "终止")) {
                    columns.put("start", i);
                    break;
                }
            }
        }
        return columns;
    }

    private static boolean containsAny(String text, String... keywords) {
        for (String keyword : keywords) if (text.contains(keyword)) return true;
        return false;
    }

    private ParsedScheduleItem parseTableRow(int rowIndex, List<String> row, java.util.Map<String, Integer> columns) {
        String title = clean(cell(columns, row, "title"));
        String dateCell = clean(cell(columns, row, "date"));
        String startCell = clean(cell(columns, row, "start"));
        String endCell = clean(cell(columns, row, "end"));
        String place = firstNonNull(clean(cell(columns, row, "place")), extractPrefixed(cell(columns, row, "place")));
        String notes = firstNonNull(clean(cell(columns, row, "notes")), extractNotes(cell(columns, row, "notes")));
        String recurrenceCell = clean(cell(columns, row, "recurrence"));
        String reminderCell = firstNonNull(clean(cell(columns, row, "reminder")), reminderText(row));

        OffsetDateTime start = parseDateTime(dateCell, startCell);
        OffsetDateTime end = parseEndDateTime(start, dateCell, endCell);
        Integer reminder = parseReminder(reminderCell);
        JsonNode recurrence = parseRecurrenceText(firstNonNull(recurrenceCell, recurrenceText(row)));

        return build(rowIndex, title, start, end, place, notes, recurrence, reminder, dateCell);
    }

    /** 文本行解析：每行独立识别（常见于 docx/pdf/OCR 文本）。 */
    public List<ParsedScheduleItem> parseLines(List<String> lines) {
        List<ParsedScheduleItem> items = new ArrayList<>();
        if (lines == null) return items;
        LocalDate contextDate = null;
        String contextHeading = null;
        int index = 0;
        for (String raw : lines) {
            String line = raw == null ? "" : raw.trim();
            if (line.isEmpty()) continue;
            LocalDate full = findFullDate(line);
            if (full != null) contextDate = full;
            LocalDate base = full != null ? full : contextDate;
            if (!looksLikeScheduleLine(line, base)) {
                // 记录最近的标题/小节行，供无标题的日程行（如日期单独成行）继承。
                if (isHeadingLike(line)) contextHeading = line;
                continue;
            }
            items.add(parseTextLine(index++, line, base, contextHeading));
        }
        return items;
    }

    /** 含时间或日期的行才可能是日程行，避免把普通段落全部当成日程。 */
    private boolean looksLikeScheduleLine(String line, LocalDate base) {
        if (FULL_DATE_TIME.matcher(line).find()) return true;
        if (SPACE_DATE_TIME.matcher(line).find()) return true;
        if (MONTH_DAY_TIME.matcher(line).find()) return true;
        if (base != null && (TIME_RANGE.matcher(line).find() || TIME_ONLY.matcher(line).find()
                || CHINESE_TIME.matcher(line).find())) return true;
        // 仅有日期（无时间）的行：若剥离日期后仍有可作标题的文本，视为候选日程（时间默认 09:00）。
        // 用于通知/要求类文档里的截止日期（如“2026.12.20 前提交”）。
        if (DATE_ONLY.matcher(line).find() || MONTH_DAY_ONLY.matcher(line).find()) {
            String stripped = line.replaceAll("\\d{4}[-/.年]\\d{1,2}[-/.月]\\d{1,2}日?", " ")
                    .replaceAll("\\d{1,2}月\\d{1,2}日?", " ")
                    .replaceAll("[\\s\\d,.\\-/年月日号:：、，。；;（）()\\[\\]【】]+", " ").trim();
            return stripped.length() >= 2;
        }
        return false;
    }

    private ParsedScheduleItem parseTextLine(int index, String line, LocalDate baseDate, String contextHeading) {
        // 识别顺序：完整“日期+时间”→ “M月d日 时间” → 日期（行内或上下文）+ 时间区间/单时间。
        List<int[]> remove = new ArrayList<>();
        OffsetDateTime start = null;
        OffsetDateTime end = null;

        Matcher full = FULL_DATE_TIME.matcher(line);
        if (full.find()) {
            start = atDate(Integer.parseInt(full.group(1)), Integer.parseInt(full.group(2)),
                    Integer.parseInt(full.group(3)), full.group(4), full.group(5));
            remove.add(new int[]{full.start(), full.end()});
            // 结束时间：统一走 findEndTimeAfter，兼容跨天 M月d日、HH:MM、中文时间等表述。
            OffsetDateTime endDt = findEndTimeAfter(line, full.end(),
                    LocalDate.of(Integer.parseInt(full.group(1)), Integer.parseInt(full.group(2)),
                            Integer.parseInt(full.group(3))), remove);
            if (endDt != null) end = endDt;
        } else {
            Matcher sd = SPACE_DATE_TIME.matcher(line);
            if (sd.find()) {
                start = atDate(Integer.parseInt(sd.group(1)), Integer.parseInt(sd.group(2)),
                        Integer.parseInt(sd.group(3)), sd.group(4), sd.group(5));
                remove.add(new int[]{sd.start(), sd.end()});
                LocalDate sdDate = LocalDate.of(Integer.parseInt(sd.group(1)),
                        Integer.parseInt(sd.group(2)), Integer.parseInt(sd.group(3)));
                end = findEndTimeAfter(line, sd.end(), sdDate, remove);
            } else {
            Matcher md = MONTH_DAY_TIME.matcher(line);
            if (md.find()) {
                LocalDate date = inferYear(Integer.parseInt(md.group(1)), Integer.parseInt(md.group(2)));
                start = atTime(date, md.group(3), md.group(4));
                remove.add(new int[]{md.start(), md.end()});
                end = findEndTimeAfter(line, md.end(), date, remove);
            } else {
                LocalDate date = extractDate(line, remove);
                if (date == null) date = baseDate;
                if (date != null) {
                    // extractDate 已把首个日期记入 remove；取其结束位置，用于在其后寻找结束时间/日期。
                    int dateEnd = remove.isEmpty() ? 0 : remove.get(remove.size() - 1)[1];
                    Matcher range = TIME_RANGE.matcher(line);
                    if (range.find()) {
                        start = atTime(date, range.group(1), range.group(2));
                        end = atTime(date, range.group(3), range.group(4));
                        remove.add(new int[]{range.start(), range.end()});
                    } else {
                        Matcher only = TIME_ONLY.matcher(line);
                        if (only.find()) {
                            start = atTime(date, only.group(1), only.group(2));
                            remove.add(new int[]{only.start(), only.end()});
                            end = findEndTimeAfter(line, only.end(), date, remove);
                        } else {
                            Matcher ct = CHINESE_TIME.matcher(line);
                            if (ct.find()) {
                                int[] hm = parseChineseTime(ct);
                                start = atTime(date, String.valueOf(hm[0]), String.valueOf(hm[1]));
                                remove.add(new int[]{ct.start(), ct.end()});
                                end = findEndTimeAfter(line, ct.end(), date, remove);
                            }
                        }
                    }
                    // 仅有日期、无具体时间：按 09:00 兜底，使截止日期类条目也能生成预览供用户修改。
                    if (start == null) {
                        start = atTime(date, "9", "0");
                        end = findEndTimeAfter(line, dateEnd, date, remove);
                    }
                }
            }
            }
        }

        String title = removeSpans(line, remove);
        String place = extractPrefixed(line);
        String notes = extractNotes(line);
        Integer reminder = parseReminder(line);
        JsonNode recurrence = parseRecurrenceText(line);

        // 从剩余文本剥离字段前缀与标记，剩下的作为标题。
        String candidate = title.replaceAll(PLACE_PREFIX.pattern(), "")
                .replaceAll(NOTES_PREFIX.pattern(), "")
                .replaceAll(AT_PLACE.pattern(), "")
                .replaceAll("(?:" + REMINDER.pattern() + ")", "")
                .replace("每天", "").replace("每日", "")
                .replace("每周", "").replace("每月", "")
                .replaceAll("[\\|｜,，、;；：:\\s\\-~－—]+$", "")
                .replaceAll("^[\\|｜,，、;；：:\\s\\-~－—]+", "")
                .replaceAll("[（）()\\s]+$", "")
                .replaceAll("\\s+", " ")
                .trim();
        // 剥离时间段标签（开始时间/考试时间/活动时间…）与“开始/结束”标记：
        // 仅当剥离后仍有内容（说明行里有真正的活动名称）时才剥，避免把“活动时间：日期”这样的整行清空。
        String withoutLabel = candidate.replaceAll(TIME_LABEL.pattern(), "")
                .replaceAll("(?:" + START_END_MARK.pattern() + ")", "")
                .replaceAll("\\s+", " ").trim();
        if (!withoutLabel.isEmpty()) candidate = withoutLabel;
        // 提炼主要任务：取首个分句（句号/分号/逗号前），剥离章节序号与“学号 姓名”等占位文本。
        if (!candidate.isEmpty()) {
            // 不在半角句点处切分，避免截断 .rar/.docx 等文件名。
            // 注意：candidate 若仅由分隔符组成，split 会返回空数组，需判空。
            String[] parts = candidate.split("[。；;，,][\\s]*");
            String firstClause = parts.length > 0 ? parts[0].trim() : "";
            if (firstClause.length() >= 2) candidate = firstClause;
            candidate = candidate.replaceFirst("^[一二三四五六七八九十]+[、.．]\\s*", "")
                    .replaceFirst("^\\d+[.．、]\\s*", "")
                    .replaceFirst("^[（(]\\d+[)）]\\s*", "")
                    .replaceAll("学号\\s*姓名", "")
                    // 去掉文件名片段（xxx.rar/.docx/.pdf 等，不含空格的连续串）。
                    .replaceAll("\\S*\\.(?:rar|zip|7z|docx?|pdf|xlsx?|pptx?|jpe?g|png|bmp|txt)", "")
                    .replaceAll("\\s+", " ")
                    .trim();
            // 在“以 ”（交付说明分隔，如“源代码文件以 学号…提交”）处截断，保留前面的核心名词。
            int cut = candidate.indexOf("以 ");
            if (cut < 0) cut = candidate.indexOf("以　");
            if (cut > 0) candidate = candidate.substring(0, cut).trim();
            // 剥离尾部多余动作词/虚词（提交、前、时、的…），反复剥到稳定。
            String prev;
            do {
                prev = candidate;
                candidate = candidate.replaceFirst("(?:提交|交给|截止|之前|日前|前|时|的|等|至|于)$", "").trim();
            } while (!candidate.equals(prev) && !candidate.isEmpty());
        }
        // 标题仅剩标点/破折号（日期单独成行、无任务文字）时，继承最近的小节标题作为日程名称。
        if (candidate.isEmpty() || !candidate.codePoints().anyMatch(c ->
                (c >= 0x4E00 && c <= 0x9FFF) || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z'))) {
            String heading = cleanHeading(contextHeading);
            if (heading != null) candidate = heading;
        }
        if (place == null) {
            Matcher at = AT_PLACE.matcher(line);
            if (at.find()) place = at.group(1);
        }

        return build(index, clean(candidate.isEmpty() ? null : candidate), start, end, place, notes, recurrence,
                reminder, null);
    }

    private ParsedScheduleItem build(int index, String title, OffsetDateTime start, OffsetDateTime end,
                                     String place, String notes, JsonNode recurrence, Integer reminder,
                                     String dateCell) {
        List<String> errors = new ArrayList<>();
        if (title == null || title.isBlank()) errors.add("标题缺失");
        if (title != null && title.length() > 200) {
            errors.add("标题超过 200 字");
            title = title.substring(0, 200);
        }
        if (start == null) errors.add("开始时间未识别");
        if (start != null && end != null && end.isBefore(start)) errors.add("结束时间早于开始时间");
        if (start == null && dateCell != null && !dateCell.isBlank()) {
            // 日期列存在但没有时间，无法构成时刻。
            errors.add("缺少具体时间（" + dateCell + "）");
        }
        if (notes != null && notes.length() > 4000) notes = notes.substring(0, 4000);
        return new ParsedScheduleItem(index, title, start, end, place, notes, recurrence, reminder,
                List.copyOf(errors));
    }

    /** 表格行按表头列名取单元格。 */
    private String cell(java.util.Map<String, Integer> columns, List<String> row, String key) {
        Integer idx = columns.get(key);
        return idx == null || idx >= row.size() ? null : row.get(idx);
    }

    // ---- 时间解析辅助 ----

    /** 日期列与时间列的组合：任一单元格含完整“日期+时间”则直接取，否则日期列出日期、时间列出时刻。 */
    private OffsetDateTime parseDateTime(String dateCell, String timeCell) {
        OffsetDateTime fromTime = parseDateTimeText(timeCell);
        if (fromTime != null) return fromTime;
        LocalDate date = extractDate(dateCell == null ? "" : dateCell, new ArrayList<>());
        if (date == null) date = extractDate(timeCell == null ? "" : timeCell, new ArrayList<>());
        if (date == null) return null;
        Matcher time = TIME_ONLY.matcher(timeCell == null ? "" : timeCell);
        if (time.find()) return atTime(date, time.group(1), time.group(2));
        return null;
    }

    /** 在 from 位置之后寻找结束时间（同日）：优先“M月d日 HH:MM”（跨天），再按时间区间/单时间。 */
    private OffsetDateTime findEndTimeAfter(String line, int from, LocalDate date, List<int[]> remove) {
        if (line == null || date == null) return null;
        Matcher mdEnd = MONTH_DAY_TIME.matcher(line);
        if (mdEnd.find(from)) {
            LocalDate endDate = inferYear(Integer.parseInt(mdEnd.group(1)), Integer.parseInt(mdEnd.group(2)));
            remove.add(new int[]{mdEnd.start(), mdEnd.end()});
            return atTime(endDate, mdEnd.group(3), mdEnd.group(4));
        }
        Matcher range = TIME_RANGE.matcher(line);
        if (range.find(from)) {
            remove.add(new int[]{range.start(), range.end()});
            return atTime(date, range.group(3), range.group(4));
        }
        Matcher only = TIME_ONLY.matcher(line);
        if (only.find(from)) {
            int spanStart = only.start();
            while (spanStart > from && " -~－—~至到".indexOf(line.charAt(spanStart - 1)) >= 0) spanStart--;
            remove.add(new int[]{spanStart, only.end()});
            return atTime(date, only.group(1), only.group(2));
        }
        Matcher ct = CHINESE_TIME.matcher(line);
        if (ct.find(from)) {
            int[] hm = parseChineseTime(ct);
            int spanStart = ct.start();
            while (spanStart > from && " -~－—~至到".indexOf(line.charAt(spanStart - 1)) >= 0) spanStart--;
            remove.add(new int[]{spanStart, ct.end()});
            return atTime(date, String.valueOf(hm[0]), String.valueOf(hm[1]));
        }
        // 日期区间结束：区间分隔符（—/-/~/至/到）后跟一个日期（无时间），如“11月20日—12月20日”。
        Matcher dEnd = MONTH_DAY_ONLY.matcher(line);
        if (dEnd.find(from)) {
            int sep = dEnd.start();
            while (sep > from && " -~－—至到".indexOf(line.charAt(sep - 1)) >= 0) sep--;
            if (sep < dEnd.start()) {
                LocalDate endDate = inferYear(Integer.parseInt(dEnd.group(1)), Integer.parseInt(dEnd.group(2)));
                remove.add(new int[]{sep, dEnd.end()});
                return atTime(endDate, "9", "0");
            }
        }
        Matcher dEndFull = DATE_ONLY.matcher(line);
        if (dEndFull.find(from)) {
            int sep = dEndFull.start();
            while (sep > from && " -~－—至到".indexOf(line.charAt(sep - 1)) >= 0) sep--;
            if (sep < dEndFull.start()) {
                LocalDate endDate = LocalDate.of(Integer.parseInt(dEndFull.group(1)),
                        Integer.parseInt(dEndFull.group(2)), Integer.parseInt(dEndFull.group(3)));
                remove.add(new int[]{sep, dEndFull.end()});
                return atTime(endDate, "9", "0");
            }
        }
        return null;
    }

    /** 把中文时间匹配（上午/下午/H点/M分|半|一刻）转成 24 小时制的 {时, 分}。 */
    private int[] parseChineseTime(Matcher m) {
        String period = m.group(1);
        int h = Integer.parseInt(m.group(2));
        int min = 0;
        if (m.group(3) != null) min = Integer.parseInt(m.group(3));
        else if (m.group(4) != null) min = 30;
        else if (m.group(5) != null) min = 15;
        if (period != null && (period.equals("下午") || period.equals("晚上")
                || period.equals("傍晚") || period.equals("晚")) && h < 12) h += 12;
        if (h > 23) h = 23;
        if (min > 59) min = 0;
        return new int[]{h, min};
    }

    /** 判断是否为小节标题行（含章节序号或较短的中文标题），用于给无标题日程行提供名称。 */
    private boolean isHeadingLike(String line) {
        if (line == null || line.length() > 30) return false;
        boolean hasCjk = line.codePoints().anyMatch(c -> c >= 0x4E00 && c <= 0x9FFF);
        if (!hasCjk) return false;
        if (line.matches("^[一二三四五六七八九十]+[、.．].*") || line.matches("^\\d+[.．、].*")
                || line.matches("^[（(]\\d+[)）].*")) return true;
        return line.length() <= 15 && !line.endsWith("。") && !line.endsWith(".");
    }

    /** 把小节标题剥离章节序号，取首个分句作为日程名称。 */
    private String cleanHeading(String heading) {
        if (heading == null || heading.isBlank()) return null;
        String h = heading.trim().replaceFirst("^[一二三四五六七八九十]+[、.．]\\s*", "")
                .replaceFirst("^\\d+[.．、]\\s*", "")
                .replaceFirst("^[（(]\\d+[)）]\\s*", "");
        String first = h.split("[。；;，,\\.][\\s]*")[0].trim();
        return first.isEmpty() ? null : first;
    }

    /** 提取行内日期（yyyy-MM-dd 或 M月d日）；命中的 span 记入 spans 供标题剥离。 */
    private LocalDate extractDate(String line, List<int[]> spans) {
        if (line == null || line.isEmpty()) return null;
        Matcher full = DATE_ONLY.matcher(line);
        if (full.find()) {
            spans.add(new int[]{full.start(), full.end()});
            try {
                return LocalDate.of(Integer.parseInt(full.group(1)), Integer.parseInt(full.group(2)),
                        Integer.parseInt(full.group(3)));
            } catch (java.time.DateTimeException ignored) { }
        }
        Matcher md = MONTH_DAY_ONLY.matcher(line);
        if (md.find()) {
            spans.add(new int[]{md.start(), md.end()});
            return inferYear(Integer.parseInt(md.group(1)), Integer.parseInt(md.group(2)));
        }
        return null;
    }

    /** 把已识别的时间/日期片段从文本中移除（替换为空格），剩余部分作为标题来源。 */
    private static String removeSpans(String text, List<int[]> spans) {
        if (spans == null || spans.isEmpty()) return text;
        spans.sort((a, b) -> Integer.compare(b[0], a[0]));
        StringBuilder builder = new StringBuilder(text);
        for (int[] span : spans) {
            if (span[0] >= 0 && span[1] <= builder.length() && span[1] > span[0]) {
                builder.replace(span[0], span[1], " ");
            }
        }
        return builder.toString();
    }

    private OffsetDateTime parseEndDateTime(OffsetDateTime start, String dateCell, String endCell) {
        OffsetDateTime end = parseDateTimeText(endCell);
        if (end != null) return end;
        if (endCell != null && start != null) {
            Matcher only = TIME_ONLY.matcher(endCell);
            if (only.find()) {
                return atDate(start.getYear(), start.getMonthValue(), start.getDayOfMonth(),
                        only.group(1), only.group(2));
            }
        }
        return null;
    }

    /** 解析一段文本里的首个日期时间（完整或月日形式）。 */
    private OffsetDateTime parseDateTimeText(String text) {
        if (text == null || text.isBlank()) return null;
        Matcher full = FULL_DATE_TIME.matcher(text);
        if (full.find()) {
            return atDate(Integer.parseInt(full.group(1)), Integer.parseInt(full.group(2)),
                    Integer.parseInt(full.group(3)), full.group(4), full.group(5));
        }
        Matcher md = MONTH_DAY_TIME.matcher(text);
        if (md.find()) {
            LocalDate date = inferYear(Integer.parseInt(md.group(1)), Integer.parseInt(md.group(2)));
            return atTime(date, md.group(3), md.group(4));
        }
        return null;
    }

    private LocalDate findFullDate(String line) {
        Matcher matcher = Pattern.compile("(\\d{4})\\s*[-/.年]\\s*(\\d{1,2})\\s*[-/.月]\\s*(\\d{1,2})\\s*日?").matcher(line);
        if (matcher.find()) {
            try {
                return LocalDate.of(Integer.parseInt(matcher.group(1)), Integer.parseInt(matcher.group(2)),
                        Integer.parseInt(matcher.group(3)));
            } catch (Exception ignored) { }
        }
        return null;
    }

    /** 无年份的“12月16日”：取今天之后最近的一次（今年或明年）。 */
    private LocalDate inferYear(int month, int day) {
        LocalDate today = LocalDate.now(zone);
        try {
            LocalDate candidate = LocalDate.of(today.getYear(), month, day);
            if (!candidate.isBefore(today)) return candidate;
            return LocalDate.of(today.getYear() + 1, month, day);
        } catch (java.time.DateTimeException exception) {
            // 2月29日等无效日期：尝试落在明年。
            try { return LocalDate.of(today.getYear() + 1, month, day); }
            catch (Exception ignored) { return today; }
        }
    }

    private OffsetDateTime atDate(int year, int month, int day, String hour, String minute) {
        return atDate(year, month, day, Integer.parseInt(hour), Integer.parseInt(minute));
    }

    private OffsetDateTime atDate(int year, int month, int day, int hour, int minute) {
        try {
            return OffsetDateTime.ofInstant(
                    LocalDateTime.of(year, month, day, hour, minute).atZone(zone).toInstant(),
                    zone.getRules().getOffset(java.time.Instant.now()));
        } catch (java.time.DateTimeException exception) {
            return null;
        }
    }

    private OffsetDateTime atTime(LocalDate date, String hour, String minute) {
        return atDate(date.getYear(), date.getMonthValue(), date.getDayOfMonth(),
                Integer.parseInt(hour), Integer.parseInt(minute));
    }

    private Integer parseReminder(String text) {
        if (text == null) return null;
        Matcher matcher = REMINDER.matcher(text);
        if (!matcher.find()) return null;
        try {
            int value = Integer.parseInt(matcher.group(1));
            if ("小时".equals(matcher.group(2))) value *= 60;
            if (value > 0 && value <= 525600) return value;
        } catch (Exception ignored) { }
        return null;
    }

    private String reminderText(List<String> row) {
        for (String cell : row) {
            if (cell != null && REMINDER.matcher(cell).find()) return cell;
        }
        return null;
    }

    private String recurrenceText(List<String> row) {
        for (String cell : row) {
            if (cell != null && (EVERY_DAY.matcher(cell).find() || EVERY_WEEK.matcher(cell).find()
                    || EVERY_MONTH.matcher(cell).find())) return cell;
        }
        return null;
    }

    /**
     * 重复规则识别：每日/每周/每月。
     * “工作日重复”在本期按“每日”入库（现有规则不支持工作日语义），用户可在预览中改。
     */
    private JsonNode parseRecurrenceText(String text) {
        if (text == null || text.isBlank()) return null;
        boolean day = EVERY_DAY.matcher(text).find() || text.contains("工作日");
        boolean week = EVERY_WEEK.matcher(text).find();
        boolean month = EVERY_MONTH.matcher(text).find();
        if (!day && !week && !month) return null;
        ObjectNode rule = mapperHolder.get().createObjectNode();
        rule.put("interval", 1);
        rule.put("unit", week ? "week" : month ? "month" : "day");
        rule.put("end_type", "count");
        rule.put("end_value", 100);
        return rule;
    }

    // ---- 字符串辅助 ----

    private String extractPrefixed(String cell) {
        if (cell == null) return null;
        Matcher matcher = PLACE_PREFIX.matcher(cell);
        return matcher.find() ? clean(stripInlineReminder(matcher.group(1))) : null;
    }

    /** 地点值后面可能跟着“提前X分钟提醒”等其他字段标记，一并截掉。 */
    private static String stripInlineReminder(String value) {
        return value == null ? value : REMINDER.matcher(value).replaceAll("").trim();
    }

    private String extractNotes(List<String> row) {
        for (String cell : row) {
            String extracted = extractNotes(cell);
            if (extracted != null) return extracted;
        }
        return null;
    }

    private String extractNotes(String cell) {
        if (cell == null) return null;
        Matcher matcher = NOTES_PREFIX.matcher(cell);
        return matcher.find() ? clean(matcher.group(1)) : null;
    }

    private String extractNotesFromLine(String line) {
        return extractNotes(line);
    }

    private static String clean(String value) {
        if (value == null) return null;
        String trimmed = value.trim().replaceAll("^[\\|｜\\s]+|[\\|｜\\s]+$", "")
                .replaceAll("\\s+", " ");
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String firstNonNull(String primary, String fallback) {
        return primary != null ? primary : fallback;
    }

    /** 持有一个共享 ObjectMapper，避免解析器直接依赖 Spring 上下文。 */
    public static final class ObjectMapperHolder {
        private final com.fasterxml.jackson.databind.ObjectMapper mapper =
                new com.fasterxml.jackson.databind.ObjectMapper();
        public com.fasterxml.jackson.databind.ObjectMapper get() { return mapper; }
    }
}
