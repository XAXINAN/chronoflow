package com.chronocloud.chronoflow.auth.repository;

import com.chronocloud.chronoflow.auth.mapper.PersonalTenantMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Repository;

@Repository
public class PersonalTenantRepository {
    private final PersonalTenantMapper mapper;
    public PersonalTenantRepository(PersonalTenantMapper mapper) { this.mapper=mapper; }
    public List<Map<String,Object>> mine(Long userId) { return mapper.mine(userId).stream().map(p -> {
        Map<String,Object> item=new LinkedHashMap<>(); item.put("tenant_id",p.tenantId()); item.put("code",p.code()); item.put("name",p.tenantName());
        item.put("disabled",p.disabled()); item.put("person_name",p.personName()); item.put("personnel_number",p.personnelNumber()); item.put("tenant_roles",mapper.roles(p.id()));
        item.put("memberships",mapper.memberships(p.id()).stream().map(m -> {
            Map<String,Object> out=new LinkedHashMap<>(); out.put("organization_id",m.id()); out.put("organization_name",m.name()); out.put("organization_disabled",m.disabled()); out.put("role",m.role()); return out;
        }).toList()); return item;
    }).toList(); }
    public List<Map<String,Object>> requests(Long userId) { return mapper.requestIds(userId).stream().map(this::requestOut).toList(); }
    public Map<String,Object> requestOut(long id) {
        var r=mapper.request(id); Map<String,Object> out=new LinkedHashMap<>(); out.put("id",r.id()); out.put("status",r.status()); out.put("created_at",r.createdAt().toString());
        out.put("reviewed_at",r.reviewedAt()==null?null:r.reviewedAt().toString()); out.put("decision_note",r.decisionNote()); out.put("tenant_code",r.code()); out.put("tenant_name",r.name()); return out;
    }
    public List<String> lockRequestStatus(long id,long userId) { return mapper.lockRequestStatus(id,userId); }
    public void withdraw(long id) { mapper.withdraw(id); }
    public List<Object[]> lookupTenant(String code) { return mapper.lookupTenant(code).stream().map(t -> new Object[]{t.id(),t.code(),t.name()}).toList(); }
    public List<Map<String,Object>> lookupPerson(long tenant,String number) { return mapper.lookupPerson(tenant,number).stream().map(p -> {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",p.id()); out.put("name",p.name()); out.put("personnel_number",p.personnelNumber()); out.put("user_id",p.userId()); out.put("disabled",p.disabled()); return out;
    }).toList(); }
    public boolean hasPending(long person) { return mapper.pendingCount(person)>0; }
    public int bindingCount(long tenant,long userId) { return mapper.bindingCount(tenant,userId); }
    public List<String> organizationNames(long person) { return mapper.organizationNames(person); }
    public List<Object[]> lockTenantPerson(long tenantId,long personId) { return mapper.lockTenantPerson(tenantId,personId).stream().map(p -> new Object[]{p.code(),p.name(),p.tenantDisabled(),p.legacy(),p.tenantId(),p.personDisabled(),p.userId()}).toList(); }
    public List<long[]> lockPending(long personId) { return mapper.lockPending(personId).stream().map(p -> new long[]{p.id(),p.userId()}).toList(); }
    public long createRequest(long tenantId,long personId,long userId) { return mapper.createRequest(tenantId,personId,userId); }
    public void advisoryLock(long key) { mapper.advisoryLock(key); }
    public List<Object[]> throttleHistory(String subject) { var t=mapper.throttle(subject); return java.util.Collections.singletonList(new Object[]{t.last(),t.count()}); }
    public void recordLookup(String subject,String ip) { mapper.recordLookup(subject,ip); }
}
