package com.chronocloud.chronoflow.platform.service;

import com.chronocloud.chronoflow.auth.service.AdminTokenVersions;
import com.chronocloud.chronoflow.common.security.PasswordHash;

import com.chronocloud.chronoflow.platform.repository.PlatformTenantRepository;

import com.chronocloud.chronoflow.platform.model.PlatformRequests.*;

import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@org.springframework.stereotype.Service
public class PlatformTenantService {
    private final PlatformTenantRepository repository;
    private final com.fasterxml.jackson.databind.ObjectMapper mapper;
    private final AdminTokenVersions adminTokenVersions;
    private static final char[] CODE_CHARS="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".toCharArray();
    public PlatformTenantService(PlatformTenantRepository repository,com.fasterxml.jackson.databind.ObjectMapper mapper,AdminTokenVersions adminTokenVersions) { this.repository=repository; this.mapper=mapper; this.adminTokenVersions=adminTokenVersions; }

    
    public Map<String,Object> tenants(String q,String status,int page,int size,
            AdminPrincipal admin) {
        platform(admin); if(!List.of("all","active","disabled").contains(status)) throw bad("状态筛选无效");
        if(page<1||size<1||size>200) throw bad("分页参数无效");
        return repository.tenants(q,status,page,size);
    }

    
    @Transactional
    public Map<String,Object> createTenant(TenantRequest body,AdminPrincipal admin) {
        platform(admin); String name=body.name().strip();
        Integer duplicate=repository.tenantNameCount(name);
        if(duplicate!=null&&duplicate>0) throw new ResponseStatusException(HttpStatus.CONFLICT,"租户名称已存在");
        String code=generateCode(), slug="tenant-"+DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC).format(java.time.Instant.now())+"-"+java.util.UUID.randomUUID().toString().replace("-","").substring(0,8);
        long id;
        try { id=repository.createTenant(name,slug,code); }
        catch(org.springframework.dao.DataIntegrityViolationException e) { throw new ResponseStatusException(HttpStatus.CONFLICT,"租户名称或 ID 冲突，请重试"); }
        audit(admin,"tenant.create","tenant",id,id,null,Map.of("code",code,"name",name)); return repository.tenant(id);
    }

    
    public Map<String,Object> tenantDetail(long tenantId,AdminPrincipal admin) {
        platform(admin); Map<String,Object> out=repository.tenant(tenantId);
        out.put("admins",repository.tenantAdmins(tenantId));
        out.put("pending_requests",repository.pendingRequests(tenantId));
        out.put("bound_persons",repository.boundPersons(tenantId));
        return out;
    }

    
    @Transactional
    public Map<String,Object> tenantStatus(long tenantId,TenantStatusRequest body,AdminPrincipal admin) {
        platform(admin); repository.lockTenantForStatus(tenantId); Map<String,Object> row=repository.tenant(tenantId);
        if(repository.cancelled(tenantId)) throw new ResponseStatusException(HttpStatus.CONFLICT,"组织已注销，不能修改状态");
        boolean before=(Boolean)row.get("disabled");
        repository.changeTenantStatus(tenantId,body.disabled());
        // 停用租户必须同时撤销该租户全部管理员令牌，重新启用后旧令牌不得复活（第 55 项）。
        if(body.disabled()) adminTokenVersions.invalidateAllForTenant(tenantId);
        audit(admin,"tenant.status_change","tenant",tenantId,tenantId,body.reason(),Map.of("before",before,"after",body.disabled()));
        return repository.tenant(tenantId);
    }

    
    @Transactional
    public Map<String,Object> assignTenantAdmin(long tenantId,FirstAdminRequest body,AdminPrincipal admin) {
        platform(admin); repository.tenant(tenantId);
        if (repository.departmentModel(tenantId)) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该组织使用部门账号管理，请通过部门身份管理管理员");
        boolean existing=body.existing_username()!=null&&!body.existing_username().isBlank();
        boolean create=body.new_username()!=null&&!body.new_username().isBlank();
        if(existing==create) throw bad("请指定已有管理员账号或新建账号其中之一");
        long targetId; String username;
        if(existing) {
            var rows=repository.lockAdminByUsername(body.existing_username().strip());
            if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"管理员账号不存在"); Object[] r=rows.getFirst();
            if((Boolean)r[2]) throw new ResponseStatusException(HttpStatus.CONFLICT,"该账号已停用");
            if(r[3]!=null) throw new ResponseStatusException(HttpStatus.CONFLICT,"该账号已归属其他租户");
            if("super_admin".equals(r[4])) throw new ResponseStatusException(HttpStatus.CONFLICT,"平台管理员不能直接转为租户管理员");
            targetId=(Long)r[0]; username=(String)r[1]; repository.assignAdmin(tenantId,targetId);
        } else {
            if(body.initial_password()==null||body.initial_password().isBlank()) throw bad("新建租户管理员必须设置初始密码（至少 12 位）");
            username=body.new_username().strip();
            if(username.length()<3||username.length()>80) throw bad("管理员用户名长度须为 3 到 80 个字符");
            try { targetId=repository.createTenantAdmin(username,PasswordHash.encode(body.initial_password()),tenantId); }
            catch(org.springframework.dao.DuplicateKeyException e) { throw new ResponseStatusException(HttpStatus.CONFLICT,"管理员账号已存在"); }
        }
        repository.ensureTenantAdminPerson(tenantId,targetId,username);
        audit(admin,"admin.create","admin",targetId,tenantId,null,Map.of("role","tenant_admin","username",username));
        return adminOut(targetId,username,"tenant_admin",tenantId,false);
    }

    
    public List<Map<String,Object>> admins(AdminPrincipal admin) {
        platform(admin); return repository.admins();
    }

    
    @Transactional
    public Map<String,Object> createAdmin(ManagerRequest body,AdminPrincipal admin) {
        platform(admin); String username=body.username().strip();
        if(body.password()==null||body.password().isBlank()) throw bad("请设置初始密码（至少 12 位）");
        long id;
        try { id=repository.createPlatformAdmin(username,PasswordHash.encode(body.password())); }
        catch(org.springframework.dao.DuplicateKeyException e) { throw new ResponseStatusException(HttpStatus.CONFLICT,"管理员账号已存在"); }
        audit(admin,"admin.create","admin",id,null,null,Map.of("role","super_admin","username",username)); return adminOut(id,username,"super_admin",null,false);
    }

    
    @Transactional
    public Map<String,Object> adminStatus(long adminId,PlatformAdminStatusRequest body,AdminPrincipal admin) {
        platform(admin);
        // Serialize competing disable operations before checking the number of remaining platform admins.
        if (body.disabled()) repository.lockPlatformAdmins();
        var rows=repository.lockAdmin(adminId);
        if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"管理员不存在"); Object[] r=rows.getFirst();
        if(adminId==admin.id()&&body.disabled()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"不能停用当前登录的账号");
        if("super_admin".equals(r[1])&&body.disabled()) { Integer count=repository.otherActiveAdmins(adminId); if(count==null||count==0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"必须保留至少一个可用的平台管理员"); }
        repository.changeAdminStatus(adminId,body.disabled());
        // 停用管理员账号必须在同一事务内撤销其既有令牌（第 55 项）。
        if(body.disabled()) adminTokenVersions.invalidateAll(adminId);
        audit(admin,"admin.status_change","admin",adminId,(Long)r[2],body.reason(),Map.of("role",r[1],"disabled",body.disabled()));
        return adminOut(adminId,(String)r[0],(String)r[1],(Long)r[2],body.disabled());
    }

    
    public Map<String,Object> auditList(Long tenant_id,String action,
            int page,int size,AdminPrincipal admin) {
        platform(admin); if(page<1||size<1) throw bad("分页参数无效"); int limit=Math.min(size,200);
        return repository.auditList(tenant_id,action,page,size,limit);
    }

    private Map<String,Object> adminOut(long id,String username,String role,Long tenantId,boolean disabled) { Map<String,Object> out=new LinkedHashMap<>(); out.put("id",id); out.put("username",username); out.put("role",role); out.put("tenant_id",tenantId); out.put("disabled",disabled); return out; }
    private void audit(AdminPrincipal admin,String action,String type,long target,Long tenant,String reason,Map<String,Object> detail) {
        try { String serialized=detail==null?null:mapper.writeValueAsString(detail); repository.recordAudit(admin.id(),action,type,target,tenant,reason,serialized); }
        catch(Exception e) { throw new IllegalStateException("audit write failed",e); }
    }
    private String generateCode() {
        SecureRandom random=new SecureRandom(); for(int attempt=0;attempt<50;attempt++) { StringBuilder code=new StringBuilder("T"); for(int i=0;i<7;i++) code.append(CODE_CHARS[random.nextInt(CODE_CHARS.length)]); Integer count=repository.codeCount(code.toString()); if(count==null||count==0)return code.toString(); }
        throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,"无法生成租户 ID，请重试");
    }
    private void platform(AdminPrincipal admin) { if(admin==null||!"super_admin".equals(admin.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可执行此操作"); }
    private ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,reason); }
}
