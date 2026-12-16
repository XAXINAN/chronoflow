package com.chronocloud.chronoflow.platform.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface PlatformTenantMapper {
    String TENANT_SELECT = "SELECT t.id,t.code,t.name,t.disabled,t.created_at,t.department_model,"
        + "(SELECT COUNT(*) FROM tenant_persons p WHERE p.tenant_id=t.id) AS person_count,"
        + "(SELECT COUNT(*) FROM organizations o WHERE o.tenant_id=t.id) AS organization_count,"
        + "(SELECT a.username FROM admin_accounts a WHERE a.tenant_id=t.id AND a.role='tenant_admin' ORDER BY a.id LIMIT 1) AS primary_admin_username "
        + "FROM tenants t ";
    String TENANT_FILTER = "WHERE t.is_legacy=false"
        + "<if test='q != null'> AND (t.name LIKE #{q} OR t.code=#{code}) </if>"
        + "<if test=\"status == 'active'\"> AND t.disabled=false </if>"
        + "<if test=\"status == 'disabled'\"> AND t.disabled=true </if>";

    @Select("<script>" + TENANT_SELECT + TENANT_FILTER + " ORDER BY t.id DESC LIMIT #{limit} OFFSET #{offset}</script>")
    List<Tenant> tenants(@Param("q") String q, @Param("code") String code, @Param("status") String status,
            @Param("limit") int limit, @Param("offset") long offset);

    @Select("<script>SELECT COUNT(*) FROM tenants t " + TENANT_FILTER + "</script>")
    int tenantCount(@Param("q") String q, @Param("code") String code, @Param("status") String status);

    @Select(TENANT_SELECT + "WHERE t.id=#{id} AND t.is_legacy=false")
    Tenant tenant(@Param("id") long id);

    @Select("SELECT COUNT(*) FROM tenants WHERE name=#{name} AND is_legacy=false") int tenantNameCount(@Param("name") String name);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO tenants(name,slug,code,disabled,is_legacy,department_model,created_at) VALUES (#{name},#{slug},#{code},false,false,true,now()) RETURNING id", affectData=true)
    long createTenant(@Param("name") String name, @Param("slug") String slug, @Param("code") String code);
    @Select("SELECT id,username,role,tenant_id,disabled FROM admin_accounts WHERE tenant_id=#{id} ORDER BY id") List<Admin> tenantAdmins(@Param("id") long id);
    @Select("SELECT COUNT(*) FROM join_requests WHERE tenant_id=#{id} AND status='pending'") int pendingRequests(@Param("id") long id);
    @Select("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=#{id} AND user_id IS NOT NULL") int boundPersons(@Param("id") long id);
    @Update("UPDATE tenants SET disabled=#{disabled} WHERE id=#{id}") void changeTenantStatus(@Param("id") long id, @Param("disabled") boolean disabled);
    @Select("SELECT id,username,disabled,tenant_id,role FROM admin_accounts WHERE username=#{username} FOR UPDATE") List<LockedAdminByName> lockAdminByUsername(@Param("username") String username);
    @Update("UPDATE admin_accounts SET role='tenant_admin',tenant_id=#{tenant} WHERE id=#{id}") void assignAdmin(@Param("tenant") long tenant, @Param("id") long id);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO admin_accounts(username,password_hash,role,tenant_id,disabled) VALUES (#{username},#{hash},'tenant_admin',#{tenant},false) RETURNING id", affectData=true)
    long createTenantAdmin(@Param("username") String username, @Param("hash") String hash, @Param("tenant") long tenant);
    @Select("SELECT id,username,role,tenant_id,disabled FROM admin_accounts ORDER BY id") List<Admin> admins();
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO admin_accounts(username,password_hash,role,tenant_id,disabled) VALUES (#{username},#{hash},'super_admin',NULL,false) RETURNING id", affectData=true)
    long createPlatformAdmin(@Param("username") String username, @Param("hash") String hash);
    @Select("SELECT id FROM admin_accounts WHERE role='super_admin' ORDER BY id FOR UPDATE") List<Long> lockPlatformAdmins();
    @Select("SELECT username,role,tenant_id,disabled FROM admin_accounts WHERE id=#{id} FOR UPDATE") List<LockedAdmin> lockAdmin(@Param("id") long id);
    @Select("SELECT COUNT(*) FROM admin_accounts WHERE role='super_admin' AND disabled=false AND id<>#{id}") int otherActiveAdmins(@Param("id") long id);
    @Update("UPDATE admin_accounts SET disabled=#{disabled} WHERE id=#{id}") void changeAdminStatus(@Param("id") long id, @Param("disabled") boolean disabled);
    String AUDIT_FILTER = "<where><if test='tenant != null'>AND tenant_id=#{tenant}</if><if test='action != null and action != &quot;&quot;'>AND action=#{action}</if></where>";
    @Select("<script>SELECT COUNT(*) FROM audit_logs " + AUDIT_FILTER + "</script>") int auditCount(@Param("tenant") Long tenant, @Param("action") String action);
    @Select("<script>SELECT id,created_at,actor_admin_id,actor_kind,tenant_id,action,target_type,target_id,result,reason,detail::text FROM audit_logs " + AUDIT_FILTER + " ORDER BY id DESC LIMIT #{limit} OFFSET #{offset}</script>")
    List<Audit> audits(@Param("tenant") Long tenant, @Param("action") String action, @Param("limit") int limit, @Param("offset") long offset);
    @Insert("INSERT INTO audit_logs(actor_admin_id,actor_kind,tenant_id,action,target_type,target_id,result,reason,detail,created_at) VALUES (#{actor},'platform_admin',#{tenant,jdbcType=BIGINT},#{action},#{type},#{target},'success',#{reason,jdbcType=VARCHAR},CAST(#{detail,jdbcType=VARCHAR} AS json),now())")
    void recordAudit(@Param("actor") long actor, @Param("action") String action, @Param("type") String type, @Param("target") String target, @Param("tenant") Long tenant, @Param("reason") String reason, @Param("detail") String detail);
    @Select("SELECT id FROM tenants WHERE id=#{id} FOR UPDATE") Long lockTenantForStatus(@Param("id") long id);
    @Select("SELECT cancelled_at IS NOT NULL FROM tenants WHERE id=#{id}") Boolean cancelled(@Param("id") long id);
    @Select("SELECT department_model FROM tenants WHERE id=#{id}") Boolean departmentModel(@Param("id") long id);
    @Select("SELECT COUNT(*) FROM tenants WHERE code=#{code}") int codeCount(@Param("code") String code);

    // Explicit administator-to-person link, with a role-gated legacy fallback for pre-migration data.
    @Select("SELECT person_id FROM tenant_admin_persons WHERE tenant_id=#{tenant} AND admin_id=#{admin}")
    Long linkedAdminPerson(@Param("tenant") long tenant, @Param("admin") long admin);
    @Select("SELECT id FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number}")
    Long personByNumber(@Param("tenant") long tenant, @Param("number") String number);
    @Select("SELECT EXISTS(SELECT 1 FROM tenant_person_roles WHERE tenant_id=#{tenant} AND person_id=#{person} AND role='tenant_admin')")
    boolean hasTenantAdminRole(@Param("tenant") long tenant, @Param("person") long person);
    @Select("SELECT EXISTS(SELECT 1 FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number})")
    boolean personNumberExists(@Param("tenant") long tenant, @Param("number") String number);
    @Insert("INSERT INTO tenant_admin_persons(tenant_id,admin_id,person_id) VALUES(#{tenant},#{admin},#{person}) ON CONFLICT (admin_id) DO NOTHING")
    void linkAdminPerson(@Param("tenant") long tenant, @Param("admin") long admin, @Param("person") long person);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO tenant_persons(tenant_id,personnel_number,name,disabled) VALUES (#{tenant},#{number},#{name},false) RETURNING id", affectData=true)
    long createPerson(@Param("tenant") long tenant, @Param("number") String number, @Param("name") String name);
    @Insert("INSERT INTO tenant_person_roles(tenant_id,person_id,role) VALUES (#{tenant},#{person},'tenant_admin') ON CONFLICT (tenant_id,person_id,role) DO NOTHING")
    void addRole(@Param("tenant") long tenant, @Param("person") long person);

    record Tenant(long id,String code,String name,boolean disabled,OffsetDateTime createdAt,boolean departmentModel,long personCount,long organizationCount,String primaryAdminUsername) {}
    record Admin(long id,String username,String role,Long tenantId,boolean disabled) {}
    record LockedAdminByName(long id,String username,boolean disabled,Long tenantId,String role) {}
    record LockedAdmin(String username,String role,Long tenantId,boolean disabled) {}
    record Audit(long id,OffsetDateTime createdAt,Long actorAdminId,String actorKind,Long tenantId,String action,String targetType,String targetId,String result,String reason,String detail) {}
}
