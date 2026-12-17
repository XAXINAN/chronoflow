package com.chronocloud.chronoflow.fileimport.controller;

import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.fileimport.service.ScheduleFileBatchService;
import com.chronocloud.chronoflow.fileimport.service.ScheduleFileParseService;
import jakarta.validation.Valid;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * 文件解析自动建日程。外部路径 /api/schedule/file/parse、/api/schedule/file/batchSave
 * （Nginx 剥离 /api 前缀后落到本服务）。
 */
@RestController
@RequestMapping("/schedule/file")
public class ScheduleFileController {

    private final ScheduleFileParseService parser;
    private final ScheduleFileBatchService batchService;

    public ScheduleFileController(ScheduleFileParseService parser, ScheduleFileBatchService batchService) {
        this.parser = parser;
        this.batchService = batchService;
    }

    /** 上传并解析文件；返回候选日程列表（含字段级错误标记）供用户预览修正。 */
    @PostMapping("/parse")
    public Map<String, Object> parse(@RequestParam("file") MultipartFile file) {
        userId();
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "未选择文件");
        }
        return describe(parser.parse(file.getOriginalFilename(), read(file)));
    }

    /**
     * base64 直传解析：客户端用 expo-file-system 读文件为 base64 后以 JSON 提交，
     * 绕开 multipart 上传在不同机型/URI 上的兼容性问题。
     */
    public record ParseBase64Body(String filename, String filetype, String base64) {}

    @PostMapping("/parseBase64")
    public Map<String, Object> parseBase64(@RequestBody ParseBase64Body body) {
        userId();
        if (body == null || body.base64() == null || body.base64().isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "未收到文件内容");
        }
        byte[] bytes;
        try {
            bytes = java.util.Base64.getDecoder().decode(body.base64().trim());
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "文件内容解码失败");
        }
        String name = body.filename() == null || body.filename().isBlank() ? "upload" : body.filename();
        return describe(parser.parse(name, bytes));
    }

    public record BatchSaveBody(@Valid List<EventRequest> items) {}

    /** 用户确认后的批量保存；失败条目单独返回，不中断整批。 */
    @PostMapping("/batchSave")
    public Map<String, Object> batchSave(@Valid @RequestBody BatchSaveBody body) {
        if (body == null || body.items() == null || body.items().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "没有可保存的日程");
        }
        return batchService.batchCreate(userId(), body.items());
    }

    private Map<String, Object> describe(ScheduleFileParseService.ParseResult result) {
        return Map.of(
                "file_name", result.file_name(),
                "file_type", result.file_type(),
                "total", result.items().size(),
                "items", result.items());
    }

    private static byte[] read(MultipartFile file) {
        try (InputStream in = file.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            in.transferTo(out);
            return out.toByteArray();
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "文件读取失败");
        }
    }

    private long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) return id;
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not authenticated");
    }
}
