package com.chronocloud.chronoflow.tenant.repository;

import com.chronocloud.chronoflow.tenant.mapper.TenantMembershipMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Repository;

@Repository
public class TenantMembershipRepository {
    private final TenantMembershipMapper mapper;
    public TenantMembershipRepository(TenantMembershipMapper mapper) { this.mapper=mapper; }
    public List<Map<String,Object>> list(long tenant,Long org,Long person,String role) { return mapper.list(tenant,org,person,role).stream().map(m -> {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",m.id()); out.put("person_id",m.personId()); out.put("person_name",m.personName());
        out.put("personnel_number",m.personnelNumber()); out.put("bound",m.userId()!=null); out.put("organization_id",m.organizationId()); out.put("organization_name",m.organizationName()); out.put("role",m.role()); return out;
    }).toList(); }
    public Boolean organizationDisabled(long org) { return mapper.organizationDisabled(org); }
    public int membershipCount(long org,long person) { return mapper.membershipCount(org,person); }
    public long add(long tenant,long org,long person,String role) { return mapper.add(tenant,org,person,role); }
    public List<Object[]> lockMembership(long id,long tenant) { return mapper.lockMembership(id,tenant).stream().map(m -> new Object[]{m.personId(),m.organizationId(),m.role()}).toList(); }
    public List<long[]> lockMembershipForDelete(long id,long tenant) { return mapper.lockMembershipForDelete(id,tenant).stream().map(m -> new long[]{m.personId(),m.organizationId()}).toList(); }
    public void changeRole(long id,String role) { mapper.changeRole(id,role); }
    public void remove(long id) { mapper.remove(id); }
    public List<Map<String,Object>> requests(long tenant,String status,Set<Long> scope) { return mapper.requests(tenant,status).stream().map(r -> joinOut(r,scope)).toList(); }
    public List<Object[]> lockRequest(long id,long tenant) { return mapper.lockRequest(id,tenant).stream().map(r -> new Object[]{r.personId(),r.userId(),r.status()}).toList(); }
    public List<Long> personOrganizations(long person) { return mapper.personOrganizations(person); }
    public boolean lockUser(long user) { return mapper.lockUser(user)!=null; }
    public List<Object[]> lockPerson(long person,long tenant) { return mapper.lockPerson(person,tenant).stream().map(p -> new Object[]{p.disabled(),p.userId()}).toList(); }
    public int bindingCount(long tenant,long user) { return mapper.bindingCount(tenant,user); }
    public int bind(long person,long user) { return mapper.bind(person,user); }
    public void finishReview(long id,String status,long admin,String note) { mapper.finishReview(id,status,admin,note); }
    public Map<String,Object> request(long id,long tenant,Set<Long> scope) { return joinOut(mapper.request(id),scope); }
    public int personCount(long tenant,long person) { return mapper.personCount(tenant,person); }
    public Long adminPerson(long tenant,long admin) { return mapper.adminPerson(tenant,"admin-"+admin); }
    private Map<String,Object> joinOut(TenantMembershipMapper.Request r,Set<Long> scope) {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",r.id()); out.put("status",r.status()); out.put("created_at",r.createdAt().toString());
        out.put("reviewed_at",r.reviewedAt()==null?null:r.reviewedAt().toString()); out.put("decision_note",r.decisionNote()); out.put("reviewer",r.username());
        var person=mapper.person(r.personId()); Map<String,Object> p=new LinkedHashMap<>(); p.put("id",person.id()); p.put("name",person.name()); p.put("personnel_number",person.personnelNumber()); out.put("person",p);
        List<Map<String,Object>> orgs=mapper.organizations(r.personId()).stream().filter(o -> scope==null||scope.contains(o.id())).map(o -> Map.<String,Object>of("id",o.id(),"name",o.name(),"disabled",o.disabled())).toList();
        out.put("organizations",orgs); out.put("organizations_in_scope",orgs.stream().map(o -> Map.of("id",o.get("id"),"name",o.get("name"))).toList());
        Map<String,Object> applicant=new LinkedHashMap<>(); applicant.put("user_id",r.userId());
        if(r.userId()!=null) { var user=mapper.user(r.userId()); if(user!=null) { String phone=user.phone(); applicant.put("phone_masked",phone.length()>=7?phone.substring(0,3)+"****"+phone.substring(phone.length()-4):"***");
            String nickname=user.nickname(); applicant.put("nickname",nickname==null||nickname.isBlank()?phone.substring(Math.max(0,phone.length()-4))+"用户":nickname); applicant.put("created_at",user.createdAt().toString()); }}
        else { applicant.put("phone_masked",""); applicant.put("nickname",""); applicant.put("created_at",null); }
        out.put("applicant",applicant); return out;
    }
}
