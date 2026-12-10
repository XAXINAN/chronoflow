package com.chronocloud.chronoflow.tenant.repository;

import com.chronocloud.chronoflow.tenant.mapper.TenantPersonMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class TenantPersonRepository {
    private final TenantPersonMapper mapper;
    public TenantPersonRepository(TenantPersonMapper mapper) { this.mapper=mapper; }
    public List<Long> listIds(long tenant,String q,Long org,String binding,Set<Long> scope,long adminId) {
        return mapper.listIds(tenant,q==null||q.isBlank()?null:"%"+q.strip()+"%",org,binding,scope,"admin-"+adminId);
    }
    public void lockTenant(long tenant) { mapper.lockTenant(tenant); }
    public int numberCount(long tenant,String number) { return mapper.numberCount(tenant,number); }
    public int otherNumberCount(long tenant,String number,long person) { return mapper.otherNumberCount(tenant,number,person); }
    public long insert(long tenant,Object number,Object name) { return mapper.insert(tenant,number,name); }
    public List<Object[]> lockPerson(long tenant,long person) { return mapper.lockPerson(tenant,person).stream().map(p -> new Object[]{p.number(),p.name(),p.disabled()}).toList(); }
    public void update(long person,String number,String name,boolean disabled) { mapper.update(person,number,name,disabled); }
    public List<Long> orderedIds(long tenant) { return mapper.orderedIds(tenant); }
    public int membershipCount(long person) { return mapper.membershipCount(person); }
    public int membershipCount(long org,long person) { return mapper.organizationMembershipCount(org,person); }
    public void addMembership(long tenant,long org,long person) { mapper.addMembership(tenant,org,person); }
    public List<String> numbers(long tenant) { return mapper.numbers(tenant); }
    public Map<String,List<Map<String,Object>>> organizations(long tenant) {
        Map<String,List<Map<String,Object>>> orgs=new LinkedHashMap<>();
        for(var o:mapper.organizations(tenant)) { Map<String,Object> item=new LinkedHashMap<>(); item.put("id",o.id()); item.put("disabled",o.disabled()); orgs.computeIfAbsent(o.name(),k->new ArrayList<>()).add(item); }
        return orgs;
    }
    public Boolean organizationDisabled(long id) { return mapper.organizationDisabled(id); }
    public boolean personExists(long tenant,long id) { return mapper.personExists(tenant,id); }
    public int outsideCount(long tenant,long id,Long own) { return mapper.outsideCount(tenant,id,own); }
    public Long adminPerson(long tenant,long admin) { return mapper.adminPerson(tenant,"admin-"+admin); }
    public Map<String,Object> person(long id,long tenant,Set<Long> scope) {
        var p=mapper.person(id,tenant); if(p==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"人员不存在");
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",p.id()); out.put("name",p.name()); out.put("personnel_number",p.number());
        out.put("disabled",p.disabled()); out.put("bound",p.userId()!=null); out.put("binding_state",p.userId()!=null?"bound":p.pending()?"pending":"unbound");
        out.put("is_tenant_admin",p.admin()); out.put("created_at",p.createdAt()); Map<String,Object> account=null;
        if(p.userId()!=null) { account=new LinkedHashMap<>(); account.put("id",p.userId()); String phone=p.phone();
            account.put("phone_masked",phone==null?null:phone.length()>=7?phone.substring(0,3)+"****"+phone.substring(phone.length()-4):"***"); account.put("disabled",Boolean.TRUE.equals(p.accountDisabled())); }
        out.put("account",account); var memberships=mapper.memberships(id).stream().filter(m -> scope==null||scope.contains(m.organizationId())).map(m -> {
            Map<String,Object> item=new LinkedHashMap<>(); item.put("id",m.id()); item.put("organization_id",m.organizationId()); item.put("organization_name",m.name()); item.put("organization_disabled",m.disabled()); item.put("role",m.role()); return item;
        }).toList(); out.put("memberships",memberships); return out;
    }
}
