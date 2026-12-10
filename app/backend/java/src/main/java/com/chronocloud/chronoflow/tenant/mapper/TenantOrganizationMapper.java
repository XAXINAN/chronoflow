package com.chronocloud.chronoflow.tenant.mapper;

import com.chronocloud.chronoflow.tenant.repository.TenantOrganizationRepository.OrganizationRow;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface TenantOrganizationMapper {
    String SUMMARY = "SELECT o.id,o.parent_id,o.name,o.disabled,COUNT(m.id) AS member_count,COUNT(m.id) FILTER(WHERE m.role='manager') AS manager_count FROM organizations o LEFT JOIN organization_memberships m ON m.organization_id=o.id ";
    @Select(SUMMARY + "WHERE o.tenant_id=#{tenant} GROUP BY o.id ORDER BY o.id")
    List<Summary> list(@Param("tenant") long tenant);
    @Select(SUMMARY + "WHERE o.id=#{id} AND o.tenant_id=#{tenant} GROUP BY o.id")
    Summary summary(@Param("tenant") long tenant, @Param("id") long id);
    @Select("SELECT id FROM tenants WHERE id=#{tenant} FOR UPDATE")
    Long lockTenant(@Param("tenant") long tenant);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO organizations(tenant_id,parent_id,name,disabled,created_at,updated_at) VALUES (#{tenant},#{parent,jdbcType=BIGINT},#{name},false,now(),now()) RETURNING id", affectData=true)
    long create(@Param("tenant") long tenant, @Param("parent") Long parent, @Param("name") String name);
    @Select("SELECT id,parent_id,name,disabled FROM organizations WHERE id=#{id} AND tenant_id=#{tenant}")
    OrganizationRow find(@Param("tenant") long tenant, @Param("id") long id);
    @Select("SELECT disabled FROM organizations WHERE id=#{id} AND tenant_id=#{tenant}")
    Boolean disabled(@Param("tenant") long tenant, @Param("id") long id);
    @Select("<script>SELECT count(*) FROM organizations WHERE tenant_id=#{tenant} AND name=#{name}<if test='exclude != null'> AND id&lt;&gt;#{exclude}</if></script>")
    int nameCount(@Param("tenant") long tenant, @Param("name") String name, @Param("exclude") Long exclude);
    @Select("WITH RECURSIVE tree(id) AS (SELECT id FROM organizations WHERE id=#{id} AND tenant_id=#{tenant} UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_id=t.id WHERE o.tenant_id=#{tenant}) SELECT id FROM tree")
    List<Long> descendants(@Param("tenant") long tenant, @Param("id") long id);
    @Update("UPDATE organizations SET name=#{name},updated_at=now() WHERE id=#{id}")
    void rename(@Param("id") long id, @Param("name") String name);
    @Update("UPDATE organizations SET parent_id=#{parent,jdbcType=BIGINT},updated_at=now() WHERE id=#{id}")
    void move(@Param("id") long id, @Param("parent") Long parent);
    @Update("UPDATE organizations SET disabled=#{disabled},updated_at=now() WHERE id=#{id}")
    void changeStatus(@Param("id") long id, @Param("disabled") boolean disabled);
    @Select("SELECT count(*) FROM organizations WHERE parent_id=#{id}")
    int childCount(@Param("id") long id);
    @Select("SELECT count(*) FROM organization_memberships WHERE organization_id=#{id}")
    int memberCount(@Param("id") long id);
    record Summary(long id, Long parentId, String name, boolean disabled, long memberCount, long managerCount) {}
}
