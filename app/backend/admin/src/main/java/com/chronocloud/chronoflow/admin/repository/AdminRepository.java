package com.chronocloud.chronoflow.admin.repository;

import com.chronocloud.chronoflow.admin.mapper.AdminMapper;
import com.chronocloud.chronoflow.admin.model.AdminLoginRow;
import com.chronocloud.chronoflow.common.audit.AuditWriter;
import java.util.List;
import org.springframework.stereotype.Repository;

@Repository
public class AdminRepository {
    private final AdminMapper mapper;
    private final AuditWriter audit;

    public AdminRepository(AdminMapper mapper, AuditWriter audit) {
        this.mapper = mapper;
        this.audit = audit;
    }

    public List<AdminLoginRow> loginRows(String username) { return mapper.loginRows(username); }
    public int subjectAttempts(String subject) { return mapper.subjectAttempts(subject); }
    public int ipAttempts(String ip) { return mapper.ipAttempts(ip); }
    public void recordAttempt(String subject, String ip) { mapper.recordAttempt(subject, ip); }
    public void advisoryLock(long key) { mapper.advisoryLock(key); }
    public void auditFailure(AdminLoginRow admin) {
        audit.write(admin.id(), "platform_admin", "admin.login", "admin", Long.toString(admin.id()),
                "failure", "login failed", null);
    }
    public void audit(long actorId, String actorKind, String action, String targetType, long targetId,
                      String reason, String detailJson) {
        audit.write(actorId, actorKind, action, targetType, Long.toString(targetId), "success",
                reason, detailJson);
    }
}
