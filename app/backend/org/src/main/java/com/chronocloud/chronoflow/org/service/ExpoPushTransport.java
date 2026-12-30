package com.chronocloud.chronoflow.org.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** 通过 Expo Push API 向已注册设备发送系统通知。 */
@Component
public class ExpoPushTransport implements GroupPushTransport {
    private static final Logger log = LoggerFactory.getLogger(ExpoPushTransport.class);
    private static final int MAX_BATCH_SIZE = 100;
    private static final String GROUP_CHANNEL_ID = "chronoflow-groups-private";
    static final String NOTIFICATION_TITLE = "时纪流";
    static final String NOTIFICATION_BODY = "你有一条新的群组通知";

    private final HttpClient http;
    private final ObjectMapper json;
    private final URI endpoint;
    private final String accessToken;
    private final Duration timeout;
    private final boolean enabled;

    public ExpoPushTransport(
            ObjectMapper json,
            @Value("${chronoflow.group-push.api-url:https://exp.host/--/api/v2/push/send}") String apiUrl,
            @Value("${chronoflow.group-push.access-token:}") String accessToken,
            @Value("${chronoflow.group-push.enabled:true}") boolean enabled,
            @Value("${chronoflow.group-push.timeout-seconds:10}") int timeoutSeconds,
            @Value("${APP_ENV:development}") String appEnv) {
        this.json = json;
        this.enabled = enabled;
        this.endpoint = URI.create(apiUrl.trim());
        String scheme = endpoint.getScheme();
        if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) {
            throw new IllegalArgumentException("Expo push API URL must use http or https");
        }
        if ("production".equalsIgnoreCase(appEnv == null ? "" : appEnv.trim()) && !"https".equalsIgnoreCase(scheme)) {
            throw new IllegalArgumentException("Expo push API URL must use HTTPS in production");
        }
        this.accessToken = accessToken == null ? "" : accessToken.trim();
        int seconds = Math.max(2, Math.min(timeoutSeconds, 30));
        this.timeout = Duration.ofSeconds(seconds);
        this.http = HttpClient.newBuilder()
                .connectTimeout(this.timeout)
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    @Override
    public List<String> send(List<Message> messages) {
        if (!enabled || messages == null || messages.isEmpty()) return List.of();
        List<String> invalidTokens = new ArrayList<>();
        for (int start = 0; start < messages.size(); start += MAX_BATCH_SIZE) {
            int end = Math.min(start + MAX_BATCH_SIZE, messages.size());
            sendBatch(messages.subList(start, end), invalidTokens);
        }
        return invalidTokens;
    }

    private void sendBatch(List<Message> batch, List<String> invalidTokens) {
        try {
            List<Map<String, Object>> payload = new ArrayList<>(batch.size());
            for (Message message : batch) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("to", message.token());
                item.put("title", NOTIFICATION_TITLE);
                item.put("body", NOTIFICATION_BODY);
                item.put("sound", "default");
                item.put("channelId", GROUP_CHANNEL_ID);
                item.put("priority", "high");
                item.put("ttl", 86_400);
                item.put("data", message.data() == null ? Map.of() : message.data());
                payload.add(item);
            }
            HttpRequest.Builder request = HttpRequest.newBuilder(endpoint)
                    .timeout(timeout)
                    .header("Content-Type", "application/json; charset=utf-8")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload), StandardCharsets.UTF_8));
            if (!accessToken.isEmpty()) request.header("Authorization", "Bearer " + accessToken);
            HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
            String responseBody = response.body() == null ? "" : response.body();
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("Expo Push API returned HTTP {}: {}", response.statusCode(), preview(responseBody));
                return;
            }
            collectInvalidTokens(batch, responseBody, invalidTokens);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            log.warn("Expo Push API 请求被中断");
        } catch (Exception failure) {
            // 推送失败不能影响站内通知或业务事务，只记录必要信息并在下次启动/操作时重试。
            log.warn("Expo Push API 请求失败: {}", failure.getClass().getSimpleName());
        }
    }

    private void collectInvalidTokens(List<Message> batch, String responseBody, List<String> invalidTokens) {
        try {
            JsonNode rows = json.readTree(responseBody).path("data");
            if (!rows.isArray()) {
                log.warn("Expo Push API 返回格式异常");
                return;
            }
            int count = Math.min(batch.size(), rows.size());
            for (int index = 0; index < count; index++) {
                JsonNode ticket = rows.get(index);
                if (!"error".equalsIgnoreCase(ticket.path("status").asText())) continue;
                String errorCode = ticket.path("details").path("error").asText("");
                if ("DeviceNotRegistered".equals(errorCode)) {
                    invalidTokens.add(batch.get(index).token());
                }
                log.warn("Expo push ticket rejected tokenSuffix={} code={}",
                        suffix(batch.get(index).token()), errorCode.isBlank() ? "unknown" : errorCode);
            }
        } catch (Exception failure) {
            log.warn("Expo Push API 回执解析失败: {}", failure.getClass().getSimpleName());
        }
    }

    private static String preview(String value) {
        String singleLine = value.replaceAll("[\\r\\n\\t]+", " ").trim();
        return singleLine.length() > 300 ? singleLine.substring(0, 300) + "…" : singleLine;
    }

    private static String suffix(String token) {
        if (token == null || token.length() <= 6) return "…";
        return "…" + token.substring(token.length() - 6);
    }
}
