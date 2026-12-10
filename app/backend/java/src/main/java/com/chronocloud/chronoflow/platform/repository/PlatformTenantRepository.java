package com.chronocloud.chronoflow.platform.repository;

import com.chronocloud.chronoflow.platform.mapper.PlatformTenantMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class PlatformTenantRepository {
    private final PlatformTenantMapper data;
    private final ObjectMapper json;
    public PlatformTenantRepository(PlatformTenantMapper data, ObjectMapper json) { this.data=data; this.json=json; }
    public List<Map<String,Object>> tenants(String q,String status) {
        String term=q==null||q.isBlank()?null:q.strip();
        return data.tenants(term==null?null:"%"+term+"%",term==null?null:term.toUpperCase(Locale.ROOT),status).stream().map(this::tenantRow).toList();
    }
    public void lockTenantForStatus(long id) { data.lockTenantForStatus(id); }
    public boolean cancelled(long id) { return Boolean.TRUE.equals(data.cancelled(id)); }
    public boolean departmentModel(long id) { return Boolean.TRUE.equals(data.departmentModel(id)); }
    public int tenantNameCount(String name) { return data.tenantNameCount(name); }
    public long createTenant(String name,String slug,String code) { return data.createTenant(name,slug,code); }
    public List<Map<String,Object>> tenantAdmins(long id) { return data.tenantAdmins(id).stream().map(this::adminOut).toList(); }
    public int pendingRequests(long id) { return data.pendingRequests(id); }
    public int boundPersons(long id) { return data.boundPersons(id); }
    public void changeTenantStatus(long id,boolean disabled) { data.changeTenantStatus(id,disabled); }
    public List<Object[]> lockAdminByUsername(String username) { return data.lockAdminByUsername(username).stream().map(a -> new Object[]{a.id(),a.username(),a.disabled(),a.tenantId(),a.role()}).toList(); }
    public void assignAdmin(long tenantId,long targetId) { data.assignAdmin(tenantId,targetId); }
    public long createTenantAdmin(String username,String hash,long tenantId) { return data.createTenantAdmin(username,hash,tenantId); }
    public List<Map<String,Object>> admins() { return data.admins().stream().map(this::adminOut).toList(); }
    public long createPlatformAdmin(String username,String hash) { return data.createPlatformAdmin(username,hash); }
    public void lockPlatformAdmins() { data.lockPlatformAdmins(); }
    public List<Object[]> lockAdmin(long id) { return data.lockAdmin(id).stream().map(a -> new Object[]{a.username(),a.role(),a.tenantId(),a.disabled()}).toList(); }
    public int otherActiveAdmins(long id) { return data.otherActiveAdmins(id); }
    public void changeAdminStatus(long id,boolean disabled) { data.changeAdminStatus(id,disabled); }
    public Map<String,Object> auditList(Long tenantId,String action,int page,int size,int limit) {
        int total=data.auditCount(tenantId,action);
        List<Map<String,Object>> items=data.audits(tenantId,action,limit,(page-1L)*limit).stream().map(a -> {
            Map<String,Object> item=new LinkedHashMap<>(); item.put("id",a.id()); item.put("created_at",a.createdAt());
            item.put("actor_admin_id",a.actorAdminId()); item.put("actor_kind",a.actorKind()); item.put("tenant_id",a.tenantId());
            item.put("action",a.action()); item.put("target_type",a.targetType()); item.put("target_id",a.targetId());
            item.put("result",a.result()); item.put("reason",a.reason());
            try { item.put("detail",a.detail()==null?null:json.readValue(a.detail(),Object.class)); } catch(Exception e) { item.put("detail",null); }
            return item;
        }).toList();
        return Map.of("total",total,"items",items);
    }
    public void recordAudit(long actor,String action,String type,long target,Long tenant,String reason,String detail) { data.recordAudit(actor,action,type,Long.toString(target),tenant,reason,detail); }
    public int codeCount(String code) { return data.codeCount(code); }
    public Map<String,Object> tenant(long id) {
        var row=data.tenant(id); if(row==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"租户不存在"); return tenantRow(row);
    }
    private Map<String,Object> tenantRow(PlatformTenantMapper.Tenant tenant) {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",tenant.id()); out.put("code",tenant.code()); out.put("name",tenant.name());
        out.put("disabled",tenant.disabled()); out.put("created_at",tenant.createdAt()); out.put("person_count",data.personCount(tenant.id()));
        out.put("organization_count",data.organizationCount(tenant.id())); out.put("primary_admin_username",data.primaryAdmin(tenant.id())); return out;
    }
    private Map<String,Object> adminOut(PlatformTenantMapper.Admin admin) {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",admin.id()); out.put("username",admin.username()); out.put("role",admin.role());
        out.put("tenant_id",admin.tenantId()); out.put("disabled",admin.disabled()); return out;
    }
    public void ensureTenantAdminPerson(long tenantId,long adminId,String username) {
        String number="admin-"+adminId; Long personId=data.personId(tenantId,number);
        if(personId==null) personId=data.createPerson(tenantId,number,username);
        data.addRole(tenantId,personId);
    }
}
