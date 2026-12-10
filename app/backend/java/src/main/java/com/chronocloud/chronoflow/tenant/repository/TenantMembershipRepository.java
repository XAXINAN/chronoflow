package com.chronocloud.chronoflow.tenant.repository;

import com.chronocloud.chronoflow.tenant.mapper.TenantMembershipMapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Repository;

@Repository
public class TenantMembershipRepository {
    private final TenantMembershipMapper mapper;
    private final ObjectMapper json;
    public TenantMembershipRepository(TenantMembershipMapper mapper,ObjectMapper json) { this.mapper=mapper; this.json=json; }

    public List<Map<String,Object>> list(long tenant,Long org,Long person,String role,Set<Long> scope,int limit,long offset) {
        return mapper.list(tenant,org,person,role,scope,limit,offset).stream().map(this::membershipOut).toList();
    }
    public int listCount(long tenant,Long org,Long person,String role,Set<Long> scope) { return mapper.listCount(tenant,org,person,role,scope); }
    public Boolean organizationDisabled(long org) { return mapper.organizationDisabled(org); }
    public int membershipCount(long org,long person) { return mapper.membershipCount(org,person); }
    public long add(long tenant,long org,long person,String role) { return mapper.add(tenant,org,person,role); }
    public List<Object[]> lockMembership(long id,long tenant) { return mapper.lockMembership(id,tenant).stream().map(m -> new Object[]{m.personId(),m.organizationId(),m.role()}).toList(); }
    public List<long[]> lockMembershipForDelete(long id,long tenant) { return mapper.lockMembershipForDelete(id,tenant).stream().map(m -> new long[]{m.personId(),m.organizationId()}).toList(); }
    public void changeRole(long id,String role) { mapper.changeRole(id,role); }
    public void remove(long id) { mapper.remove(id); }

    public Map<String,Object> requests(long tenant,String status,Set<Long> scope,int limit,long offset) {
        return page(mapper.requests(tenant,status,scope,limit,offset),mapper.requestCount(tenant,status,scope),scope);
    }
    public List<Object[]> lockRequest(long id,long tenant) { return mapper.lockRequest(id,tenant).stream().map(r -> new Object[]{r.personId(),r.userId(),r.status()}).toList(); }
    public boolean lockUser(long user) { return mapper.lockUser(user)!=null; }
    public List<Object[]> lockPerson(long person,long tenant) { return mapper.lockPerson(person,tenant).stream().map(p -> new Object[]{p.disabled(),p.userId()}).toList(); }
    public int bindingCount(long tenant,long user) { return mapper.bindingCount(tenant,user); }
    public int bind(long person,long user) { return mapper.bind(person,user); }
    public void finishReview(long id,String status,long admin,String note) { mapper.finishReview(id,status,admin,note); }

    /** 单条申请（审核响应）使用与列表相同的可见规则，避免响应泄露范围外人员信息。 */
    public Map<String,Object> request(long id,long tenant,Set<Long> scope) {
        var rows=mapper.requestRows(id,tenant,scope);
        if(rows.isEmpty()) return Map.of();
        return requestOut(rows.getFirst(),scope);
    }

    private Map<String,Object> page(List<TenantMembershipMapper.RequestRow> rows,int total,Set<Long> scope) {
        return new LinkedHashMap<>(Map.of("items",rows.stream().map(r -> requestOut(r,scope)).toList(),"total",total));
    }
    private Map<String,Object> membershipOut(TenantMembershipMapper.Membership m) {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",m.id()); out.put("person_id",m.personId()); out.put("person_name",m.personName());
        out.put("personnel_number",m.personnelNumber()); out.put("bound",m.userId()!=null); out.put("organization_id",m.organizationId()); out.put("organization_name",m.organizationName()); out.put("role",m.role()); return out;
    }
    private Map<String,Object> requestOut(TenantMembershipMapper.RequestRow r,Set<Long> scope) {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",r.id()); out.put("status",r.status()); out.put("created_at",r.createdAt().toString());
        out.put("reviewed_at",r.reviewedAt()==null?null:r.reviewedAt().toString()); out.put("decision_note",r.decisionNote()); out.put("reviewer",r.reviewer());
        Map<String,Object> p=new LinkedHashMap<>(); p.put("id",r.personId()); p.put("name",r.personName()); p.put("personnel_number",r.personnelNumber()); out.put("person",p);
        List<Map<String,Object>> orgs=parseOrganizations(r.organizationsJson()).stream().filter(o -> scope==null||scope.contains(((Number)o.get("id")).longValue())).toList();
        out.put("organizations",orgs); out.put("organizations_in_scope",orgs.stream().map(o -> Map.of("id",o.get("id"),"name",o.get("name"))).toList());
        Map<String,Object> applicant=new LinkedHashMap<>(); applicant.put("user_id",r.userId());
        if(r.userId()!=null) { String phone=r.phone()==null?"":r.phone(); applicant.put("phone_masked",phone.length()>=7?phone.substring(0,3)+"****"+phone.substring(phone.length()-4):"***");
            String nickname=r.nickname(); applicant.put("nickname",nickname==null||nickname.isBlank()?phone.substring(Math.max(0,phone.length()-4))+"用户":nickname); applicant.put("created_at",r.userCreatedAt()==null?null:r.userCreatedAt().toString()); }
        else { applicant.put("phone_masked",""); applicant.put("nickname",""); applicant.put("created_at",null); }
        out.put("applicant",applicant); return out;
    }
    private List<Map<String,Object>> parseOrganizations(String value) {
        if(value==null||value.isBlank()) return List.of();
        try { return json.readValue(value,new TypeReference<List<Map<String,Object>>>(){}); }
        catch(Exception e) { throw new IllegalStateException("join request organizations cannot be parsed",e); }
    }
}
