package com.chronocloud.chronoflow.tenant.repository;

import com.chronocloud.chronoflow.tenant.mapper.TenantPersonMapper;
import java.util.ArrayList;
import java.util.HashSet;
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

    public List<Long> listPage(long tenant,String q,Long org,String binding,Set<Long> scope,Long own,int limit,long offset) {
        return mapper.listPage(tenant,term(q),org,binding,scope,own,limit,offset);
    }
    public int countPersons(long tenant,String q,Long org,String binding,Set<Long> scope,Long own) {
        return mapper.countPersons(tenant,term(q),org,binding,scope,own);
    }
    public List<Long> exportIds(long tenant,Set<Long> scope,Long own) {
        return mapper.exportIds(tenant,null,null,"all",scope,own);
    }
    public void lockTenant(long tenant) { mapper.lockTenant(tenant); }
    public int numberCount(long tenant,String number) { return mapper.numberCount(tenant,number); }
    public int otherNumberCount(long tenant,String number,long person) { return mapper.otherNumberCount(tenant,number,person); }
    public long insert(long tenant,Object number,Object name) { return mapper.insert(tenant,number,name); }
    public List<Object[]> lockPerson(long tenant,long person) { return mapper.lockPerson(tenant,person).stream().map(p -> new Object[]{p.number(),p.name(),p.disabled()}).toList(); }
    public void update(long person,String number,String name,boolean disabled) { mapper.update(person,number,name,disabled); }
    public int membershipCount(long person) { return mapper.membershipCount(person); }
    public int membershipCount(long org,long person) { return mapper.organizationMembershipCount(org,person); }
    public void addMembership(long tenant,long org,long person) { mapper.addMembership(tenant,org,person); }
    public List<String> numbers(long tenant) { return mapper.numbers(tenant); }
    public Boolean organizationDisabled(long id) { return mapper.organizationDisabled(id); }
    public boolean personVisible(long tenant,long person,Set<Long> scope,Long own) { return mapper.personVisible(tenant,person,scope,own); }
    public boolean personWritable(long tenant,long person,Set<Long> scope,Long own) { return mapper.personWritable(tenant,person,scope,own); }
    public Long adminPerson(long tenant,long adminId) {
        Long linked=mapper.linkedAdminPerson(tenant,adminId);
        if(linked!=null) return linked;
        // 迁移前建立的旧数据：仅当该编号人员已持有 tenant_admin 角色时才回退，避免把普通人员当成管理员。
        return mapper.legacyAdminPerson(tenant,"admin-"+adminId);
    }

    /** 组织索引：同时提供名称与完整路径两种定位方式，用于识别同名组织歧义。 */
    public OrganizationIndex organizations(long tenant) {
        Map<Long,TenantPersonMapper.Organization> byId=new LinkedHashMap<>();
        for(var o:mapper.organizations(tenant)) byId.put(o.id(),o);
        Map<String,List<Map<String,Object>>> byName=new LinkedHashMap<>();
        Map<String,List<Map<String,Object>>> byPath=new LinkedHashMap<>();
        for(var o:byId.values()) {
            Map<String,Object> item=item(o,path(o.id(),byId));
            byName.computeIfAbsent(o.name(),k->new ArrayList<>()).add(item);
            byPath.computeIfAbsent((String)item.get("path"),k->new ArrayList<>()).add(item);
        }
        return new OrganizationIndex(byName,byPath);
    }

    public Map<String,Object> person(long id,long tenant,Set<Long> scope) {
        var p=mapper.person(id,tenant); if(p==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"人员不存在");
        return personOut(p,memberships(List.of(id)).getOrDefault(id,List.of()),scope);
    }

    /** 批量读取人员详情与组织归属，避免逐行查询（N+1）。 */
    public Map<Long,Map<String,Object>> persons(long tenant,List<Long> ids,Set<Long> scope) {
        if(ids.isEmpty()) return Map.of();
        Map<Long,List<Map<String,Object>>> byPerson=memberships(ids);
        Map<Long,Map<String,Object>> out=new LinkedHashMap<>();
        for(var p:mapper.persons(tenant,ids)) out.put(p.id(),personOut(p,byPerson.getOrDefault(p.id(),List.of()),scope));
        return out;
    }

    private Map<Long,List<Map<String,Object>>> memberships(List<Long> ids) {
        Map<Long,List<Map<String,Object>>> grouped=new LinkedHashMap<>();
        for(var m:mapper.membershipsFor(ids)) {
            Map<String,Object> item=new LinkedHashMap<>();
            item.put("id",m.id()); item.put("organization_id",m.organizationId()); item.put("organization_name",m.name());
            item.put("organization_disabled",m.disabled()); item.put("role",m.role());
            grouped.computeIfAbsent(m.personId(),k->new ArrayList<>()).add(item);
        }
        return grouped;
    }

    private Map<String,Object> personOut(TenantPersonMapper.Person p,List<Map<String,Object>> memberships,Set<Long> scope) {
        Map<String,Object> out=new LinkedHashMap<>(); out.put("id",p.id()); out.put("name",p.name()); out.put("personnel_number",p.number());
        out.put("disabled",p.disabled()); out.put("bound",p.userId()!=null); out.put("binding_state",p.userId()!=null?"bound":p.pending()?"pending":"unbound");
        out.put("is_tenant_admin",p.admin()); out.put("created_at",p.createdAt()); Map<String,Object> account=null;
        if(p.userId()!=null) { account=new LinkedHashMap<>(); account.put("id",p.userId()); String phone=p.phone();
            account.put("phone_masked",phone==null?null:phone.length()>=7?phone.substring(0,3)+"****"+phone.substring(phone.length()-4):"***"); account.put("disabled",Boolean.TRUE.equals(p.accountDisabled())); }
        out.put("account",account);
        out.put("memberships",memberships.stream().filter(m -> scope==null||scope.contains((Long)m.get("organization_id"))).toList());
        return out;
    }

    private String term(String q) { return q==null||q.isBlank()?null:"%"+q.strip()+"%"; }

    private Map<String,Object> item(TenantPersonMapper.Organization organization,String path) {
        Map<String,Object> item=new LinkedHashMap<>();
        item.put("id",organization.id()); item.put("disabled",organization.disabled()); item.put("path",path);
        return item;
    }

    private String path(long id,Map<Long,TenantPersonMapper.Organization> byId) { return path(id,byId,new HashSet<>()); }
    private String path(long id,Map<Long,TenantPersonMapper.Organization> byId,Set<Long> visited) {
        var org=byId.get(id);
        if(org==null||!visited.add(id)) return "";
        String parent=org.parentId()==null?"":path(org.parentId(),byId,visited);
        return parent.isEmpty()?org.name():parent+"/"+org.name();
    }

    public record OrganizationIndex(Map<String,List<Map<String,Object>>> byName,Map<String,List<Map<String,Object>>> byPath) {}
}
