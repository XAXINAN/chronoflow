package com.chronocloud.chronoflow.platform.service;

import com.chronocloud.chronoflow.auth.service.AdminTokenVersions;
import com.chronocloud.chronoflow.common.security.PasswordHash;

import com.chronocloud.chronoflow.platform.repository.PlatformManagementRepository;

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
public class PlatformManagementService {
    private final PlatformManagementRepository repository;
    private final com.fasterxml.jackson.databind.ObjectMapper mapper;
    private final AdminTokenVersions adminTokenVersions;
    public PlatformManagementService(PlatformManagementRepository repository,com.fasterxml.jackson.databind.ObjectMapper mapper,AdminTokenVersions adminTokenVersions) { this.repository=repository; this.mapper=mapper; this.adminTokenVersions=adminTokenVersions; }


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
        audit(admin,"admin.create","admin",id,null,Map.of("role","super_admin","username",username)); return adminOut(id,username,"super_admin",false);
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
        audit(admin,"admin.status_change","admin",adminId,body.reason(),Map.of("role",r[1],"disabled",body.disabled()));
        return adminOut(adminId,(String)r[0],(String)r[1],body.disabled());
    }


    public Map<String,Object> auditList(String action,
            int page,int size,AdminPrincipal admin) {
        platform(admin); if(page<1||size<1) throw bad("分页参数无效"); int limit=Math.min(size,200);
        return repository.auditList(action,page,size,limit);
    }

    private Map<String,Object> adminOut(long id,String username,String role,boolean disabled) { Map<String,Object> out=new LinkedHashMap<>(); out.put("id",id); out.put("username",username); out.put("role",role); out.put("disabled",disabled); return out; }
    private void audit(AdminPrincipal admin,String action,String type,long target,String reason,Map<String,Object> detail) {
        try { String serialized=detail==null?null:mapper.writeValueAsString(detail); repository.recordAudit(admin.id(),action,type,target,reason,serialized); }
        catch(Exception e) { throw new IllegalStateException("audit write failed",e); }
    }
    private void platform(AdminPrincipal admin) { if(admin==null||!"super_admin".equals(admin.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可执行此操作"); }
    private ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,reason); }
}
