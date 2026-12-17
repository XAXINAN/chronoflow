package com.chronocloud.chronoflow.fileimport.service;

import com.chronocloud.chronoflow.fileimport.model.ParsedScheduleItem;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * 文件解析调度：前置校验（后缀/空/大小）通过后，直接把文件 base64 交给 Python AI 服务
 * （千问 qwen-doc-turbo 文件理解）一次调用完成解析+抽取。原文件字节仅在内存中处理，不落盘。
 * 任意关卡失败即抛 ResponseStatusException 熔断，不再吞错继续调用大模型。
 */
@Service
public class ScheduleFileParseService {

    static final long MAX_FILE_BYTES = 200L * 1024 * 1024;

    static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            "xlsx", "xls", "docx", "doc", "pdf", "png", "jpg", "jpeg", "bmp");

    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();

    @Value("${chronoflow.ai-service-url:http://127.0.0.1:8000}")
    private String aiServiceUrl;

    public record ParseResult(String file_name, String file_type, List<ParsedScheduleItem> items) {}

    public ParseResult parse(String fileName, byte[] bytes) {
        String extension = extension(fileName);
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "不支持的文件类型：" + extension + "（支持 xlsx/xls/docx/doc/pdf/jpg/png/bmp）");
        }
        if (bytes == null || bytes.length == 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "文件内容为空");
        }
        if (bytes.length > MAX_FILE_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "文件大小超过 200MB 上限");
        }
        List<ParsedScheduleItem> items = llmExtract(fileName, extension, bytes);
        if (items.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "未能从文件中识别出任何日程（可检查文件是否包含标题与时间信息）");
        }
        return new ParseResult(fileName, extension, items);
    }

    /** 调用 Python AI 服务 /schedule/extract，千问文件理解从文件抽取日程。失败即熔断。 */
    private List<ParsedScheduleItem> llmExtract(String fileName, String extension, byte[] bytes) {
        try {
            String b64 = Base64.getEncoder().encodeToString(bytes);
            String taskId = "fimp-" + System.currentTimeMillis();
            String body = json.writeValueAsString(java.util.Map.of(
                    "task_id", taskId, "filename", fileName, "filetype", extension, "base64", b64));
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(aiServiceUrl.replaceAll("/$", "") + "/schedule/extract"))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .timeout(java.time.Duration.ofSeconds(120))
                    .POST(HttpRequest.BodyPublishers.ofString(body, java.nio.charset.StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                String detail = response.body();
                if (detail != null && detail.length() > 200) detail = detail.substring(0, 200);
                System.out.println("[parse] llm failed taskId=" + taskId + " status=" + response.statusCode() + " body=" + detail);
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "文档解析失败：" + detail);
            }
            JsonNode root = json.readTree(response.body());
            JsonNode arr = root.path("items");
            if (!arr.isArray()) return List.of();
            List<ParsedScheduleItem> items = new ArrayList<>();
            int idx = 0;
            for (JsonNode node : arr) {
                String title = textOrNull(node, "title");
                OffsetDateTime start = parseOffset(textOrNull(node, "start_at"));
                OffsetDateTime end = parseOffset(textOrNull(node, "end_at"));
                String place = textOrNull(node, "place_name");
                String notes = textOrNull(node, "notes");
                Integer reminder = node.has("reminder_minutes") && node.get("reminder_minutes").canConvertToInt()
                        ? node.get("reminder_minutes").asInt() : null;
                List<String> errors = new ArrayList<>();
                if (title == null || title.isBlank()) errors.add("标题缺失");
                if (start == null) errors.add("开始时间未识别");
                if (start != null && end != null && end.isBefore(start)) errors.add("结束时间早于开始时间");
                items.add(new ParsedScheduleItem(idx++, title, start, end, place, notes, null, reminder,
                        List.copyOf(errors)));
            }
            System.out.println("[parse] llm returned " + items.size() + " items taskId=" + taskId);
            return items;
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            System.out.println("[parse] llm exception: " + e.getMessage());
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "文档解析失败：" + e.getMessage());
        }
    }

    private static OffsetDateTime parseOffset(String value) {
        if (value == null || value.isBlank() || "null".equals(value)) return null;
        try {
            return OffsetDateTime.parse(value);
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private static String textOrNull(JsonNode node, String field) {
        JsonNode child = node.get(field);
        if (child == null || child.isNull()) return null;
        String value = child.asText();
        return value == null || value.isBlank() || "null".equals(value) ? null : value.trim();
    }

    static String extension(String fileName) {
        if (fileName == null) return "";
        int dot = fileName.lastIndexOf('.');
        if (dot < 0 || dot == fileName.length() - 1) return "";
        return fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }
}
