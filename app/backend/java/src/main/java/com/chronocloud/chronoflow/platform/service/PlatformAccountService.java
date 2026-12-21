package com.chronocloud.chronoflow.platform.service;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.auth.service.UserTokenVersions;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.platform.model.AccountStatusRequest;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountDetailResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountStatusResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.LegacyUserResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.PageResponse;
import com.chronocloud.chronoflow.platform.repository.PlatformAccountRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PlatformAccountService {
    private final PlatformAccountRepository repository;
    private final ObjectMapper mapper;
    private final UserTokenVersions tokenVersions;

    public PlatformAccountService(PlatformAccountRepository repository, ObjectMapper mapper,
            UserTokenVersions tokenVersions) {
        this.repository = repository;
        this.mapper = mapper;
        this.tokenVersions = tokenVersions;
    }

    public PageResponse<AccountResponse> list(String q, String status, int page, int size, AdminPrincipal admin) {
        requirePlatform(admin);
        if (!List.of("all", "active", "disabled").contains(status) || page < 1 || size < 1 || size > 200) {
            throw ApiException.unprocessable("查询参数无效");
        }
        return repository.list(q, status, page, size);
    }

    public AccountDetailResponse detail(long userId, AdminPrincipal admin) {
        requirePlatform(admin);
        return repository.detail(userId);
    }

    @Transactional
    public AccountStatusResponse changeStatus(long userId, AccountStatusRequest body, AdminPrincipal admin) {
        requirePlatform(admin);
        Boolean before = repository.lockStatus(userId);
        if (before == null) throw ApiException.notFound("用户不存在");
        repository.changeStatus(userId, body.disabled());
        if (body.disabled()) tokenVersions.invalidateAll(userId);
        try {
            String detail = mapper.writeValueAsString(Map.of("before", before, "after", body.disabled()));
            repository.recordStatusChange(admin.id(), userId, body.reason(), detail);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("audit serialization failed", e);
        }
        return new AccountStatusResponse(userId, body.disabled());
    }

    public PageResponse<LegacyUserResponse> legacyUsers(int page, int size, AdminPrincipal admin) {
        requirePlatform(admin);
        if (page < 1 || size < 1 || size > 200) throw ApiException.unprocessable("分页参数无效");
        return repository.legacyUsers(page, size);
    }

    private void requirePlatform(AdminPrincipal admin) {
        if (admin == null || !"super_admin".equals(admin.role())) {
            throw ApiException.forbidden("仅平台管理员可执行此操作");
        }
    }
}
