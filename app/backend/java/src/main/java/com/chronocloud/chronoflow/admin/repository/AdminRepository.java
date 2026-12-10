package com.chronocloud.chronoflow.admin.repository;

import com.chronocloud.chronoflow.admin.mapper.AdminMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Repository;

@Repository
public class AdminRepository {
    private final AdminMapper mapper;
    public AdminRepository(AdminMapper mapper) { this.mapper = mapper; }
    public List<LoginRow> loginRows(String username) { return mapper.loginRows(username); }
    public List<Object[]> tenantForLogin(long id) { return mapper.tenantForLogin(id).stream().map(t -> new Object[]{t.id(),t.code(),t.name(),t.disabled(),t.legacy()}).toList(); }
    public List<Map<String,Object>> tenantForProfile(long id) { return mapper.tenantForProfile(id).stream().map(t -> {
        Map<String,Object> out = new LinkedHashMap<>(); out.put("id",t.id()); out.put("code",t.code()); out.put("name",t.name()); return out;
    }).toList(); }
    public Map<String,Object> admins(int page,int size) {
        int total=mapper.adminCount();
        List<Map<String,Object>> items=mapper.admins(size,(long)(page-1)*size).stream().map(a -> {
            Map<String,Object> out = new LinkedHashMap<>(); out.put("id",a.id()); out.put("username",a.username()); out.put("role",a.role()); out.put("tenant_id",a.tenantId()); out.put("disabled",a.disabled()); return out;
        }).toList();
        return Map.of("total",total,"items",items);
    }
    public Map<String,Object> users(int page,int size) {
        int total=mapper.userCount();
        List<Map<String,Object>> items=mapper.users(size,(long)(page-1)*size).stream().map(u -> {
            Map<String,Object> out = new LinkedHashMap<>(); out.put("id",u.id()); out.put("phone",u.phone()); out.put("disabled",u.disabled()); out.put("created_at",u.createdAt()); return out;
        }).toList();
        return Map.of("total",total,"items",items);
    }
    public List<Boolean> lockUserStatus(long user) { return mapper.lockUserStatus(user); }
    public void changeUserStatus(long user, boolean disabled) { mapper.changeUserStatus(user,disabled); }
    public int subjectAttempts(String subject) { return mapper.subjectAttempts(subject); }
    public int ipAttempts(String ip) { return mapper.ipAttempts(ip); }
    public void recordAttempt(String subject, String ip) { mapper.recordAttempt(subject,ip); }
    public void advisoryLock(long key) { mapper.advisoryLock(key); }
    public void auditFailure(LoginRow admin) { mapper.auditFailure(admin.id(),"super_admin".equals(admin.role())?"platform_admin":"tenant_admin",admin.tenantId(),Long.toString(admin.id())); }
    public void audit(long actorId, String actorKind, Long tenantId, String action, String targetType, long targetId, String reason, String detailJson) {
        mapper.audit(actorId,actorKind,tenantId,action,targetType,Long.toString(targetId),reason,detailJson);
    }
    public record LoginRow(long id,String username,String passwordHash,String role,Long tenantId,boolean disabled) {}
}
