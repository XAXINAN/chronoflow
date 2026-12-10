package com.chronocloud.chronoflow.tenant.repository;

import com.chronocloud.chronoflow.tenant.mapper.TenantOrganizationMapper;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class TenantOrganizationRepository {
    private final TenantOrganizationMapper mapper;
    public TenantOrganizationRepository(TenantOrganizationMapper mapper) { this.mapper = mapper; }
    public List<Map<String,Object>> list(long tenant) { return mapper.list(tenant).stream().map(this::output).toList(); }
    public Map<String,Object> summary(long tenant, long id) { return output(mapper.summary(tenant,id)); }
    public void lockTenant(long tenant) { mapper.lockTenant(tenant); }
    public long create(long tenant, Long parent, String name) { return mapper.create(tenant,parent,name); }
    public OrganizationRow find(long tenant, long id) {
        var row=mapper.find(tenant,id);
        if(row==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"组织不存在");
        return row;
    }
    public Boolean disabled(long tenant, long id) { return mapper.disabled(tenant,id); }
    public boolean nameExists(long tenant, String name, Long exclude) { return mapper.nameCount(tenant,name,exclude)>0; }
    public Set<Long> descendants(long tenant, long id) { return new HashSet<>(mapper.descendants(tenant,id)); }
    public void rename(long id, String name) { mapper.rename(id,name); }
    public void move(long id, Long parent) { mapper.move(id,parent); }
    public void changeStatus(long id, boolean disabled) { mapper.changeStatus(id,disabled); }
    public boolean hasChildrenOrMembers(long id) { return mapper.childCount(id)>0 || mapper.memberCount(id)>0; }
    private Map<String,Object> output(TenantOrganizationMapper.Summary row) {
        Map<String,Object> result=new LinkedHashMap<>();
        result.put("id",row.id()); result.put("parent_id",row.parentId()); result.put("name",row.name());
        result.put("disabled",row.disabled()); result.put("member_count",row.memberCount()); result.put("manager_count",row.managerCount());
        return result;
    }
    public record OrganizationRow(long id, Long parentId, String name, boolean disabled) {}
}
