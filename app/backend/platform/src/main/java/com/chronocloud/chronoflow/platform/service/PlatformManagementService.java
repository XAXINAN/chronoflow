package com.chronocloud.chronoflow.platform.service;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.auth.service.AdminTokenVersions;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.PasswordHash;
import com.chronocloud.chronoflow.platform.model.PlatformRequests.ManagerRequest;
import com.chronocloud.chronoflow.platform.model.PlatformRequests.PlatformAdminStatusRequest;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AdminResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AuditPageResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.PageResponse;
import com.chronocloud.chronoflow.platform.repository.PlatformManagementRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PlatformManagementService {
    private final PlatformManagementRepository repository;
    private final ObjectMapper mapper;
    private final AdminTokenVersions adminTokenVersions;

    public PlatformManagementService(PlatformManagementRepository repository, ObjectMapper mapper,
            AdminTokenVersions adminTokenVersions) {
        this.repository = repository;
        this.mapper = mapper;
        this.adminTokenVersions = adminTokenVersions;
    }

    public List<AdminResponse> admins(AdminPrincipal admin) {
        platform(admin);
        return repository.admins();
    }

    public PageResponse<AdminResponse> adminsPage(int page, int size, AdminPrincipal admin) {
        platform(admin);
        if (page < 1 || size < 1 || size > 200) throw ApiException.unprocessable("分页参数无效");
        return repository.adminsPage(page, size);
    }

    @Transactional
    public AdminResponse createAdmin(ManagerRequest body, AdminPrincipal admin) {
        platform(admin);
        String username = body.username().strip();
        if (body.password() == null || body.password().isBlank()) {
            throw bad("请设置初始密码（至少 12 位）");
        }
        long id;
        try {
            id = repository.createPlatformAdmin(username, PasswordHash.encode(body.password()));
        } catch (DuplicateKeyException e) {
            throw ApiException.conflict("管理员账号已存在");
        }
        audit(admin, "admin.create", "admin", id, null, Map.of("role", "super_admin", "username", username));
        return new AdminResponse(id, username, "super_admin", false);
    }

    @Transactional
    public AdminResponse adminStatus(long adminId, PlatformAdminStatusRequest body, AdminPrincipal admin) {
        platform(admin);
        if (body.disabled()) repository.lockPlatformAdmins();
        var rows = repository.lockAdmin(adminId);
        if (rows.isEmpty()) throw ApiException.notFound("管理员不存在");
        var row = rows.getFirst();
        if (adminId == admin.id() && body.disabled()) {
            throw ApiException.badRequest("不能停用当前登录的账号");
        }
        if ("super_admin".equals(row.role()) && body.disabled()) {
            if (repository.otherActiveAdmins(adminId) == 0) {
                throw ApiException.badRequest("必须保留至少一个可用的平台管理员");
            }
        }
        repository.changeAdminStatus(adminId, body.disabled());
        if (body.disabled()) adminTokenVersions.invalidateAll(adminId);
        audit(admin, "admin.status_change", "admin", adminId, body.reason(),
                Map.of("role", row.role(), "disabled", body.disabled()));
        return new AdminResponse(adminId, row.username(), row.role(), body.disabled());
    }

    public AuditPageResponse auditList(String action, int page, int size, AdminPrincipal admin) {
        platform(admin);
        if (page < 1 || size < 1) throw bad("分页参数无效");
        int limit = Math.min(size, 200);
        return repository.auditList(action, page, limit);
    }

    private void audit(AdminPrincipal admin, String action, String type, long target, String reason,
            Map<String, Object> detail) {
        try {
            String serialized = detail == null ? null : mapper.writeValueAsString(detail);
            repository.recordAudit(admin.id(), action, type, target, reason, serialized);
        } catch (Exception e) {
            throw new IllegalStateException("audit write failed", e);
        }
    }

    private void platform(AdminPrincipal admin) {
        if (admin == null || !"super_admin".equals(admin.role())) {
            throw ApiException.forbidden("仅平台管理员可执行此操作");
        }
    }

    private ApiException bad(String reason) {
        return ApiException.unprocessable(reason);
    }
}
