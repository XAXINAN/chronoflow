package com.chronocloud.chronoflow.platform.service;

import com.chronocloud.chronoflow.auth.service.UserTokenVersions;
import com.chronocloud.chronoflow.platform.model.AccountStatusRequest;
import com.chronocloud.chronoflow.platform.repository.PlatformAccountRepository;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@Service
public class PlatformAccountService {
    private final PlatformAccountRepository repository;
    private final com.fasterxml.jackson.databind.ObjectMapper mapper;
    private final UserTokenVersions tokenVersions;
    public PlatformAccountService(PlatformAccountRepository repository, com.fasterxml.jackson.databind.ObjectMapper mapper, UserTokenVersions tokenVersions) { this.repository = repository; this.mapper = mapper; this.tokenVersions = tokenVersions; }

    public Map<String,Object> list(String q, String status, int page, int size, AdminPrincipal admin) {
        requirePlatform(admin);
        if (!List.of("all", "active", "disabled").contains(status) || page < 1 || size < 1 || size > 200)
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "查询参数无效");
        return repository.list(q, status, page, size);
    }
    public Map<String,Object> detail(long userId, AdminPrincipal admin) {
        requirePlatform(admin);
        return repository.detail(userId);
    }
    @Transactional
    public Map<String,Object> changeStatus(long userId, AccountStatusRequest body, AdminPrincipal admin) {
        requirePlatform(admin);
        Boolean before = repository.lockStatus(userId);
        if (before == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在");
        repository.changeStatus(userId, body.disabled());
        // 停用必须使既有令牌失效；否则重新启用后停用期间未过期的令牌会恢复可用（第 55 项）。
        if (body.disabled()) tokenVersions.invalidateAll(userId);
        try {
            String detail = mapper.writeValueAsString(Map.of("before", before, "after", body.disabled()));
            repository.recordStatusChange(admin.id(), userId, body.reason(), detail);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("audit serialization failed", e);
        }
        return Map.of("id", userId, "disabled", body.disabled());
    }
    private void requirePlatform(AdminPrincipal admin) {
        if (admin == null || !"super_admin".equals(admin.role()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅平台管理员可执行此操作");
    }
}
