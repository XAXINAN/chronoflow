package com.chronocloud.chronoflow.tenant.mapper;

import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface TenantAccessMapper {
    String ADMIN_PERSON = "COALESCE((SELECT person_id FROM tenant_admin_persons WHERE tenant_id=#{tenant} AND admin_id=#{admin}),"
        + "(SELECT p.id FROM tenant_persons p WHERE p.tenant_id=#{tenant} AND p.personnel_number='admin-'||#{admin} LIMIT 1))";

    @Select("SELECT disabled,(is_legacy OR department_model) AS is_legacy FROM tenants WHERE id=#{tenant}")
    List<TenantState> tenantState(@Param("tenant") long tenant);
    @Select("SELECT id FROM tenants WHERE id=#{tenant} FOR UPDATE")
    Long lockTenant(@Param("tenant") long tenant);
    @Select("SELECT " + ADMIN_PERSON)
    Long adminPerson(@Param("tenant") long tenant, @Param("admin") long admin);
    @Select("SELECT id FROM tenant_persons WHERE tenant_id=#{tenant} AND user_id IS NOT NULL AND id=" + ADMIN_PERSON)
    Long boundAdminPerson(@Param("tenant") long tenant, @Param("admin") long admin);
    @Select("SELECT count(*) FROM tenant_person_roles WHERE tenant_id=#{tenant} AND person_id=#{person} AND role='tenant_admin'")
    int tenantAdminCount(@Param("tenant") long tenant, @Param("person") long person);
    @Select("SELECT count(*) FROM organization_memberships WHERE tenant_id=#{tenant} AND person_id=#{person} AND role='manager'")
    int managerCount(@Param("tenant") long tenant, @Param("person") long person);
    @Select("WITH RECURSIVE roots(id) AS (SELECT organization_id FROM organization_memberships WHERE tenant_id=#{tenant} AND person_id=#{person} AND role='manager'), tree(id) AS (SELECT id FROM roots UNION SELECT o.id FROM organizations o JOIN tree t ON o.parent_id=t.id WHERE o.tenant_id=#{tenant}) SELECT id FROM tree")
    List<Long> managedOrganizations(@Param("tenant") long tenant, @Param("person") long person);
    @Select("SELECT id FROM organizations WHERE id=#{id} AND tenant_id=#{tenant}")
    List<Long> organization(@Param("tenant") long tenant, @Param("id") long id);
    @Insert("INSERT INTO audit_logs(actor_admin_id,actor_kind,tenant_id,action,target_type,target_id,result,reason,detail,created_at) VALUES (#{admin},#{actorKind},#{tenant},#{action},#{targetType},#{targetId},'success',#{reason,jdbcType=VARCHAR},CAST(#{detail,jdbcType=VARCHAR} AS json),now())")
    void audit(@Param("admin") long admin, @Param("actorKind") String actorKind, @Param("tenant") long tenant,
               @Param("action") String action, @Param("targetType") String targetType, @Param("targetId") String targetId,
               @Param("reason") String reason, @Param("detail") String detail);
    record TenantState(boolean disabled, boolean legacy) {}
}
