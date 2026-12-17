package com.chronocloud.chronoflow.fileimport.service;

import com.aliyuncs.DefaultAcsClient;
import com.aliyuncs.IAcsClient;
import com.aliyuncs.http.MethodType;
import com.aliyuncs.profile.DefaultProfile;
import com.aliyuncs.profile.IClientProfile;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * 阿里云 OCR 客户端（通用文字识别）。仅在配置了 AccessKey 后启用；
 * 未配置时图片解析返回 422 并提示，其余格式不受影响。
 */
@Component
public class AliyunOcrClient {

    private final String accessKeyId;
    private final String accessKeySecret;
    private final String endpoint;

    public AliyunOcrClient(
            @Value("${chronoflow.file-import.ocr.access-key-id:}") String accessKeyId,
            @Value("${chronoflow.file-import.ocr.access-key-secret:}") String accessKeySecret,
            @Value("${chronoflow.file-import.ocr.endpoint:ocr.cn-hangzhou.aliyuncs.com}") String endpoint) {
        this.accessKeyId = accessKeyId == null ? "" : accessKeyId.trim();
        this.accessKeySecret = accessKeySecret == null ? "" : accessKeySecret.trim();
        this.endpoint = endpoint == null || endpoint.isBlank() ? "ocr.cn-hangzhou.aliyuncs.com" : endpoint.trim();
    }

    public boolean configured() {
        return !accessKeyId.isEmpty() && !accessKeySecret.isEmpty();
    }

    /**
     * 识别图片文字并按行返回。图片不持久存储，仅一次性请求体。
     */
    public String recognize(byte[] imageBytes) {
        if (!configured()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "图片 OCR 未配置（chronoflow.file-import.ocr.*），无法解析图片文件");
        }
        try {
            IClientProfile profile = DefaultProfile.getProfile("cn-hangzhou", accessKeyId, accessKeySecret);
            IAcsClient client = new DefaultAcsClient(profile);
            var request = new com.aliyuncs.CommonRequest();
            request.setSysMethod(MethodType.POST);
            request.setSysDomain(endpoint);
            request.setSysVersion("2019-12-30");
            request.setSysAction("RecognizeBasic");
            request.putQueryParameter("body", Base64.getEncoder().encodeToString(imageBytes));
            var response = client.getCommonResponse(request);
            return response.getData();
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "图片 OCR 识别失败：" + exception.getMessage());
        }
    }

    /** 将 OCR 响应 JSON 中可见的文本行粗提为行列表（结构宽松，尽力而为）。 */
    static java.util.List<String> linesFromOcr(String ocrJson) {
        java.util.List<String> lines = new java.util.ArrayList<>();
        if (ocrJson == null || ocrJson.isBlank()) return lines;
        try {
            com.fasterxml.jackson.databind.JsonNode root =
                    new com.fasterxml.jackson.databind.ObjectMapper().readTree(ocrJson);
            collectLines(root, lines);
        } catch (Exception ignored) {
            for (String raw : ocrJson.split("\\\\n|\\n")) {
                if (!raw.isBlank()) lines.add(raw.trim());
            }
        }
        return lines;
    }

    private static void collectLines(com.fasterxml.jackson.databind.JsonNode node, java.util.List<String> lines) {
        if (node == null) return;
        if (node.isTextual()) {
            String text = node.asText();
            for (String part : text.split("\\\\n|\\n")) {
                String trimmed = part.trim();
                if (!trimmed.isEmpty() && trimmed.length() > 1) lines.add(trimmed);
            }
        } else if (node.isArray() || node.isObject()) {
            node.forEach(child -> collectLines(child, lines));
        }
    }
}
