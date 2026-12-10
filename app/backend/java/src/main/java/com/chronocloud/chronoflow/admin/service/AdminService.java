package com.chronocloud.chronoflow.admin.service;

import com.chronocloud.chronoflow.auth.service.UserTokenVersions;
import com.chronocloud.chronoflow.common.security.PasswordHash;
import com.chronocloud.chronoflow.platform.service.PlatformTenantService;

import com.chronocloud.chronoflow.platform.model.PlatformRequests;
import com.chronocloud.chronoflow.admin.repository.AdminRepository;

import com.chronocloud.chronoflow.admin.model.AdminRequests.*;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@org.springframework.stereotype.Service
public class AdminService {
    private final AdminRepository repository;
    private final JwtEncoder encoder;
    private final String jwtSecret;
    private final PlatformTenantService platformTenantService;
    private final UserTokenVersions tokenVersions;

    public AdminService(AdminRepository repository, JwtEncoder encoder, @Value("${chronoflow.jwt-secret}") String jwtSecret, PlatformTenantService platformTenantService, UserTokenVersions tokenVersions) {
        this.repository = repository;
        this.encoder = encoder;
        this.jwtSecret = jwtSecret;
        this.platformTenantService = platformTenantService;
        this.tokenVersions = tokenVersions;
    }

    
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public Map<String, Object> login(LoginRequest body, String remoteAddress) {
        String ip = remoteAddress == null ? "unknown" : remoteAddress;
        limitLogin(body.username(), ip);
        var rows = repository.loginRows(body.username());
        if (rows.isEmpty() || rows.getFirst().disabled() || !PasswordHash.verify(body.password(), rows.getFirst().passwordHash())) {
            if (!rows.isEmpty() && !rows.getFirst().disabled()) auditFailure(rows.getFirst());
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "账号或密码错误");
        }
        AdminRepository.LoginRow admin = rows.getFirst();
        if (!List.of("super_admin","tenant_admin").contains(admin.role()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"当前账号没有管理权限");
        Map<String, Object> tenant = null;
        if (admin.tenantId() != null) {
            var tenants = repository.tenantForLogin(admin.tenantId());
            if (tenants.isEmpty() || (boolean) tenants.getFirst()[3] || (boolean) tenants.getFirst()[4]) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "所属租户已停用，请联系平台管理员");
            }
            Object[] row = tenants.getFirst();
            tenant = Map.of("id", row[0], "code", row[1] == null ? "" : row[1], "name", row[2]);
        }
        Instant now = Instant.now();
        String token = encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(),
                JwtClaimsSet.builder().subject(Long.toString(admin.id())).claim("type", "admin").id(java.util.UUID.randomUUID().toString())
                        .issuedAt(now).expiresAt(now.plus(8, ChronoUnit.HOURS)).build())).getTokenValue();
        audit(admin.id(), admin.role(), admin.tenantId(), "admin.login", "admin", admin.id(), null, null);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("access_token", token);
        result.put("role", admin.role());
        result.put("workspace", "super_admin".equals(admin.role()) ? "platform" : (admin.tenantId()==null?"org_manager":"tenant"));
        result.put("tenant", tenant);
        return result;
    }

    
    public Map<String, Object> me(AdminPrincipal admin) {
        Map<String, Object> tenant = null;
        if (admin.tenantId() != null) {
            var rows = repository.tenantForProfile(admin.tenantId());
            if (!rows.isEmpty()) tenant = rows.getFirst();
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", admin.id());
        result.put("username", admin.username());
        result.put("role", admin.role());
        result.put("workspace", "super_admin".equals(admin.role()) ? "platform" : (admin.tenantId()==null?"org_manager":"tenant"));
        result.put("tenant", tenant);
        return result;
    }

    
    /** 旧管理员列表接口增加分页，避免无界返回；无仓库内消费者依赖数组形态。 */
    public Map<String, Object> admins(int page, int size, AdminPrincipal admin) {
        requirePlatform(admin);
        requirePaging(page, size);
        return repository.admins(page, size);
    }

    
    public void legacyCreateAdmin(AdminPrincipal admin) {
        requirePlatform(admin);
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Not Found");
    }

    
    public Map<String, Object> updateAdminStatus(long adminId, AdminStatusRequest body,
                                                  AdminPrincipal actor) {
        Map<String,Object> result = new LinkedHashMap<>(platformTenantService.adminStatus(adminId,
                new PlatformRequests.PlatformAdminStatusRequest(body.disabled(), body.reason()), actor));
        if (result.get("tenant_id") == null) result.put("tenant_id", "");
        return result;
    }

    
    public Map<String, Object> users(int page, int size, AdminPrincipal admin) {
        requirePlatform(admin);
        requirePaging(page, size);
        return repository.users(page, size);
    }

    
    @Transactional
    public Map<String, Object> updateUserStatus(long userId, UserStatusRequest body,
                                                 AdminPrincipal admin) {
        requirePlatform(admin);
        var rows = repository.lockUserStatus(userId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在");
        boolean before = rows.getFirst();
        repository.changeUserStatus(userId,body.disabled());
        // 与平台账号接口一致：停用用户必须在同一事务内撤销既有令牌（第 55 项）。
        if (body.disabled()) tokenVersions.invalidateAll(userId);
        audit(admin.id(), admin.role(), null, "user.status_change", "user", userId, body.reason(),
                Map.of("before", before, "after", body.disabled()));
        return Map.of("id", userId, "disabled", body.disabled());
    }

    private void limitLogin(String username, String ip) {
        String subject = digest("admin-login:" + username.toLowerCase(java.util.Locale.ROOT));
        String ipKey = digest("admin-login:" + ip);
        for(String key:java.util.stream.Stream.of("ip:"+ipKey,"subject:"+subject).sorted().toList()) {
            advisoryLock(key);
        }
        Integer attempts = repository.subjectAttempts(subject);
        Integer ipAttempts = repository.ipAttempts(ipKey);
        if ((attempts != null && attempts >= 10) || (ipAttempts != null && ipAttempts >= 30))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "登录尝试过于频繁，请稍后重试");
        repository.recordAttempt(subject,ipKey);
    }

    private void advisoryLock(String value) {
        try {
            long key=java.nio.ByteBuffer.wrap(java.security.MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))).getLong();
            repository.advisoryLock(key);
        } catch(Exception exception) { throw new IllegalStateException("login rate limit lock failed",exception); }
    }

    private void auditFailure(AdminRepository.LoginRow admin) { repository.auditFailure(admin); }

    private String digest(String value) {
        try {
            var mac = javax.crypto.Mac.getInstance("HmacSHA256");
            mac.init(new javax.crypto.spec.SecretKeySpec(jwtSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) { throw new IllegalStateException(exception); }
    }

    private void requirePaging(int page, int size) {
        if (page < 1 || size < 1 || size > 200) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "分页参数无效");
    }

    private void requirePlatform(AdminPrincipal admin) {
        if (!"super_admin".equals(admin.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅平台管理员可执行此操作");
    }

    private void audit(long actorId, String role, Long tenantId, String action, String targetType, long targetId,
                       String reason, Map<String, Object> detail) {
        try {
            String detailJson = detail == null ? null : new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(detail);
            repository.audit(actorId, "super_admin".equals(role) ? "platform_admin" : "tenant_admin", tenantId,
                    action, targetType, targetId, reason, detailJson);
        } catch (Exception exception) { throw new IllegalStateException("audit write failed", exception); }
    }

}
