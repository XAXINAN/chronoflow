package com.chronocloud.chronoflow.platform.repository;

import com.chronocloud.chronoflow.platform.mapper.PlatformManagementMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class PlatformManagementRepository {
    private final PlatformManagementMapper data;
    private final ObjectMapper json;
    public PlatformManagementRepository(PlatformManagementMapper data, ObjectMapper json) { this.data=data; this.json=json; }

    public List<Map<String,Object>> admins() { return data.admins().stream().map(this::adminOut).toList(); }
    public long createPlatformAdmin(String username,String hash) { return data.createPlatformAdmin(username,hash); }
    public void lockPlatformAdmins() { data.lockPlatformAdmins(); }
    public List<Object[]> lockAdmin(long id) { return data.lockAdmin(id).stream().map(a -> new Object[]{a.username(),a.role(),a.disabled()}).toList(); }
    public int otherActiveAdmins(long id) { return data.otherActiveAdmins(id); }
    public void changeAdminStatus(long id,boolean disabled) { data.changeAdminStatus(id,disabled); }
    public Map<String,Object> auditList(String action,int page,int size,int limit) {
        int total=data.auditCount(action);
        List<Map<String,Object>> items=data.audits(action,limit,(page-1L)*limit).stream().map(a -> {
            Map<String,Object> item=new LinkedHashMap<>(); item.put("id",a.id()); item.put("created_at",a.createdAt());
            item.put("actor_admin_id",a.actorAdminId()); item.put("actor_kind",a.actorKind());
            item.put("action",a.action()); item.put("target_type",a.targetType()); item.put("target_id",a.targetId());
            item.put("result",a.result()); item.put("reason",a.reason());
            try { item.put("detail",a.detail()==null?null:json.readValue(a.detail(),Object.class)); } catch(Exception e) { item.put("detail",null); }
            return item;
        }).toList();
        return Map.of("total",total,"items",items);
    }
    public void recordAudit(long actor,String action,String type,long target,String reason,String detail) { data.recordAudit(actor,action,type,Long.toString(target),reason,detail); }
    private Map<String,Object> adminOut(PlatformManagementMapper.Admin admin) {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",admin.id()); out.put("username",admin.username()); out.put("role",admin.role());
        out.put("disabled",admin.disabled()); return out;
    }

}
