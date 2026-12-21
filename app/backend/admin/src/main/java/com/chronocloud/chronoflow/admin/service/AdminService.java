package com.chronocloud.chronoflow.admin.service;

import com.chronocloud.chronoflow.admin.model.AdminLoginRow;
import com.chronocloud.chronoflow.admin.model.AdminRequests.AdminStatusRequest;
import com.chronocloud.chronoflow.admin.model.AdminRequests.LoginRequest;
import com.chronocloud.chronoflow.admin.model.AdminRequests.UserStatusRequest;
import com.chronocloud.chronoflow.admin.model.AdminResponses.LoginResponse;
import com.chronocloud.chronoflow.admin.model.AdminResponses.MeResponse;
import com.chronocloud.chronoflow.admin.repository.AdminRepository;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.auth.service.UserTokenVersions;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.PasswordHash;
import com.chronocloud.chronoflow.platform.model.AccountStatusRequest;
import com.chronocloud.chronoflow.platform.model.PlatformRequests.PlatformAdminStatusRequest;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountStatusResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AdminResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.LegacyUserResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.PageResponse;
import com.chronocloud.chronoflow.platform.service.PlatformAccountService;
import com.chronocloud.chronoflow.platform.service.PlatformManagementService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.stream.Stream;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminService {
    private final AdminRepository repository;
    private final JwtEncoder encoder;
    private final String jwtSecret;
    private final PlatformManagementService platformManagement;
    private final PlatformAccountService platformAccounts;
    private final UserTokenVersions tokenVersions;
    private final com.fasterxml.jackson.databind.ObjectMapper json;

    public AdminService(AdminRepository repository, JwtEncoder encoder,
            @Value("${chronoflow.jwt-secret}") String jwtSecret,
            PlatformManagementService platformManagement, PlatformAccountService platformAccounts,
            UserTokenVersions tokenVersions, com.fasterxml.jackson.databind.ObjectMapper json) {
        this.repository = repository;
        this.encoder = encoder;
        this.jwtSecret = jwtSecret;
        this.platformManagement = platformManagement;
        this.platformAccounts = platformAccounts;
        this.tokenVersions = tokenVersions;
        this.json = json;
    }

    @Transactional(noRollbackFor = ApiException.class)
    public LoginResponse login(LoginRequest body, String remoteAddress) {
        String ip = remoteAddress == null ? "unknown" : remoteAddress;
        limitLogin(body.username(), ip);
        var rows = repository.loginRows(body.username());
        if (rows.isEmpty() || rows.getFirst().disabled()
                || !PasswordHash.verify(body.password(), rows.getFirst().passwordHash())) {
            if (!rows.isEmpty() && !rows.getFirst().disabled()) auditFailure(rows.getFirst());
            throw ApiException.unauthorized("账号或密码错误");
        }
        AdminLoginRow admin = rows.getFirst();
        if (!"super_admin".equals(admin.role())) {
            throw ApiException.forbidden("当前账号没有管理权限");
        }
        Instant now = Instant.now();
        String token = encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(),
                JwtClaimsSet.builder().subject(Long.toString(admin.id())).claim("type", "admin")
                        .id(java.util.UUID.randomUUID().toString())
                        .issuedAt(now).expiresAt(now.plus(8, ChronoUnit.HOURS)).build())).getTokenValue();
        audit(admin.id(), admin.role(), "admin.login", "admin", admin.id(), null, null);
        return new LoginResponse(token, admin.role(), "platform");
    }

    public MeResponse me(AdminPrincipal admin) {
        return new MeResponse(admin.id(), admin.username(), admin.role(), "platform");
    }

    public PageResponse<AdminResponse> admins(int page, int size, AdminPrincipal admin) {
        return platformManagement.adminsPage(page, size, admin);
    }

    public void legacyCreateAdmin(AdminPrincipal admin) {
        if (admin == null || !"super_admin".equals(admin.role())) {
            throw ApiException.forbidden("仅平台管理员可执行此操作");
        }
        throw ApiException.notFound("Not Found");
    }

    public AdminResponse updateAdminStatus(long adminId, AdminStatusRequest body, AdminPrincipal actor) {
        return platformManagement.adminStatus(adminId,
                new PlatformAdminStatusRequest(body.disabled(), body.reason()), actor);
    }

    public PageResponse<LegacyUserResponse> users(int page, int size, AdminPrincipal admin) {
        return platformAccounts.legacyUsers(page, size, admin);
    }

    public AccountStatusResponse updateUserStatus(long userId, UserStatusRequest body, AdminPrincipal admin) {
        return platformAccounts.changeStatus(userId, new AccountStatusRequest(body.disabled(), body.reason()), admin);
    }

    private void limitLogin(String username, String ip) {
        String subject = digest("admin-login:" + username.toLowerCase(java.util.Locale.ROOT));
        String ipKey = digest("admin-login:" + ip);
        for (String key : Stream.of("ip:" + ipKey, "subject:" + subject).sorted().toList()) {
            advisoryLock(key);
        }
        int attempts = repository.subjectAttempts(subject);
        int ipAttempts = repository.ipAttempts(ipKey);
        if (attempts >= 10 || ipAttempts >= 30) {
            throw ApiException.tooManyRequests("登录尝试过于频繁，请稍后重试");
        }
        repository.recordAttempt(subject, ipKey);
    }

    private void advisoryLock(String value) {
        try {
            long key = java.nio.ByteBuffer.wrap(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8))).getLong();
            repository.advisoryLock(key);
        } catch (Exception exception) {
            throw new IllegalStateException("login rate limit lock failed", exception);
        }
    }

    private void auditFailure(AdminLoginRow admin) {
        repository.auditFailure(admin);
    }

    private String digest(String value) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(jwtSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    private void audit(long actorId, String role, String action, String targetType, long targetId,
                       String reason, java.util.Map<String, Object> detail) {
        try {
            String detailJson = detail == null ? null : json.writeValueAsString(detail);
            repository.audit(actorId, role, action, targetType, targetId, reason, detailJson);
        } catch (Exception exception) {
            throw new IllegalStateException("audit write failed", exception);
        }
    }
}
