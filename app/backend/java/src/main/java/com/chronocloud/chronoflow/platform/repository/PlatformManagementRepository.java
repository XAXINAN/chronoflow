package com.chronocloud.chronoflow.platform.repository;

import com.chronocloud.chronoflow.common.audit.AuditWriter;
import com.chronocloud.chronoflow.platform.mapper.PlatformManagementMapper;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AdminResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AuditPageResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AuditResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.PageResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.springframework.stereotype.Repository;

@Repository
public class PlatformManagementRepository {
    private final PlatformManagementMapper data;
    private final ObjectMapper json;
    private final AuditWriter audit;

    public PlatformManagementRepository(PlatformManagementMapper data, ObjectMapper json, AuditWriter audit) {
        this.data = data;
        this.json = json;
        this.audit = audit;
    }

    public List<AdminResponse> admins() { return data.admins().stream().map(this::adminOut).toList(); }

    public PageResponse<AdminResponse> adminsPage(int page, int size) {
        int total = data.adminCount();
        List<AdminResponse> items = data.adminPage(size, (long) (page - 1) * size)
                .stream().map(this::adminOut).toList();
        return new PageResponse<>(total, items);
    }

    public long createPlatformAdmin(String username, String hash) { return data.createPlatformAdmin(username, hash); }
    public void lockPlatformAdmins() { data.lockPlatformAdmins(); }
    public List<PlatformManagementMapper.LockedAdmin> lockAdmin(long id) { return data.lockAdmin(id); }
    public int otherActiveAdmins(long id) { return data.otherActiveAdmins(id); }
    public void changeAdminStatus(long id, boolean disabled) { data.changeAdminStatus(id, disabled); }

    public AuditPageResponse auditList(String action, int page, int limit) {
        int total = data.auditCount(action);
        List<AuditResponse> items = data.audits(action, limit, (long) (page - 1) * limit).stream().map(a -> {
            Object detail = null;
            if (a.detail() != null) {
                try { detail = json.readValue(a.detail(), Object.class); }
                catch (Exception ignored) { detail = null; }
            }
            return new AuditResponse(a.id(), a.createdAt(), a.actorAdminId(), a.actorKind(), a.action(),
                    a.targetType(), a.targetId(), a.result(), a.reason(), detail);
        }).toList();
        return new AuditPageResponse(total, items);
    }

    public void recordAudit(long actor, String action, String type, long target, String reason, String detail) {
        audit.write(actor, "platform_admin", action, type, Long.toString(target), "success", reason, detail);
    }

    private AdminResponse adminOut(PlatformManagementMapper.Admin admin) {
        return new AdminResponse(admin.id(), admin.username(), admin.role(), admin.disabled());
    }
}
