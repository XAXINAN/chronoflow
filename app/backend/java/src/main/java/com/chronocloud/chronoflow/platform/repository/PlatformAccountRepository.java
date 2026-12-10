package com.chronocloud.chronoflow.platform.repository;

import com.chronocloud.chronoflow.platform.mapper.PlatformAccountMapper;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@org.springframework.stereotype.Repository
public class PlatformAccountRepository {
    private final PlatformAccountMapper mapper;
    public PlatformAccountRepository(PlatformAccountMapper mapper) { this.mapper=mapper; }
    public Map<String,Object> list(String q, String status, int page, int size) {
        String text=q==null||q.isBlank()?null:q.strip();
        Long id=text!=null&&text.matches("\\d{1,18}")?Long.parseLong(text):null;
        String term=text==null?null:"%"+text+"%";
        int total=mapper.count(term,id,status);
        var items=mapper.list(term,id,status,size,(long)(page-1)*size).stream().map(user -> {
            var item=basic(user);
            item.put("tenants",mapper.tenants(user.id()).stream().map(t -> Map.of("code",t.code()==null?"":t.code(),"name",t.name(),"disabled",t.disabled())).toList());
            return item;
        }).toList();
        return Map.of("total",total,"items",items);
    }
    public Map<String,Object> detail(long userId) {
        var user=mapper.find(userId);
        if(user==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"用户不存在");
        var item=basic(user);
        item.put("real_name_verified",mapper.verified(userId));
        item.put("tenants",mapper.tenantDetails(userId).stream().map(t -> {
            Map<String,Object> value=new LinkedHashMap<>();
            value.put("id",t.id()); value.put("code",t.code()); value.put("name",t.name()); value.put("disabled",t.disabled());
            value.put("person_name",t.personName()); value.put("personnel_number",t.personnelNumber()); return value;
        }).toList());
        item.put("status_history",mapper.statusHistory(Long.toString(userId)).stream().map(a -> {
            Map<String,Object> value=new LinkedHashMap<>(); value.put("id",a.id()); value.put("actor_kind",a.actorKind());
            value.put("action",a.action()); value.put("target_type",a.targetType()); value.put("target_id",a.targetId());
            value.put("result",a.result()); value.put("reason",a.reason()); value.put("detail",a.detail()); value.put("created_at",a.createdAt()); return value;
        }).toList());
        return item;
    }
    public Boolean lockStatus(long userId) { return mapper.lockStatus(userId); }
    public void changeStatus(long userId, boolean disabled) { mapper.changeStatus(userId,disabled); }
    public void recordStatusChange(long adminId, long userId, String reason, String detail) { mapper.recordStatusChange(adminId,Long.toString(userId),reason,detail,OffsetDateTime.now(ZoneOffset.UTC)); }
    private Map<String,Object> basic(PlatformAccountMapper.UserRow user) {
        String phone=user.phone(); Map<String,Object> item=new LinkedHashMap<>();
        item.put("id",user.id()); item.put("phone_masked",mask(phone));
        item.put("nickname",user.nickname()==null?phone.substring(Math.max(0,phone.length()-4))+"用户":user.nickname());
        item.put("disabled",user.disabled()); item.put("created_at",user.createdAt()); return item;
    }
    private String mask(String value) { return value==null?"":value.length()<7?"***":value.substring(0,3)+"****"+value.substring(value.length()-4); }
}
