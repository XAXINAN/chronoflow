package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushDeviceEntity;
import com.chronocloud.chronoflow.org.model.GroupRequests.PushDeviceRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 管理用户主动授权的 Expo 推送设备令牌。 */
@Service
public class GroupPushDeviceService {
    private static final Pattern EXPO_TOKEN = Pattern.compile(
            "^Expo(?:nent)?PushToken\\[[A-Za-z0-9._~-]{8,200}]$");

    private final GroupMapper mapper;

    public GroupPushDeviceService(GroupMapper mapper) {
        this.mapper = mapper;
    }

    @Transactional
    public void register(long userId, PushDeviceRequest request) {
        String platform = normalizePlatform(request.platform());
        String token = normalizeToken(request.device_token());
        PushDeviceEntity device = new PushDeviceEntity();
        device.userId = userId;
        device.platform = platform;
        device.deviceToken = token;
        device.tokenHash = tokenHash(token);
        // token_hash 全局唯一：同一台设备切换账号时，令牌归属最新登录用户。
        mapper.upsertPushDevice(device);
    }

    @Transactional
    public void unregister(long userId, PushDeviceRequest request) {
        String token = normalizeToken(request.device_token());
        mapper.deletePushDevice(userId, tokenHash(token));
    }

    static String normalizePlatform(String value) {
        String platform = value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
        if (!"android".equals(platform) && !"ios".equals(platform)) {
            throw ApiException.unprocessable("推送平台只能是 Android 或 iOS");
        }
        return platform;
    }

    static String normalizeToken(String value) {
        String token = value == null ? "" : value.trim();
        if (!EXPO_TOKEN.matcher(token).matches()) {
            throw ApiException.unprocessable("推送设备令牌无效");
        }
        return token;
    }

    static String tokenHash(String token) {
        String normalized = token == null ? "" : token.trim();
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(normalized.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 unavailable", exception);
        }
    }
}
