package com.chronocloud.chronoflow.department.mapper;

import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
public interface DepartmentManagementMapper {
    @Select("SELECT count(*) FROM tenants WHERE name=#{name} AND NOT is_legacy") int tenantNameCount(@Param("name") String name);
    @Options(flushCache=Options.FlushCachePolicy.TRUE, useCache=false)
    @Select(value="INSERT INTO tenants(name,slug,code,disabled,is_legacy,department_model,created_at) VALUES(#{name},#{slug},#{code},false,false,true,now()) RETURNING id", affectData=true)
    long createOrganization(@Param("name") String name, @Param("slug") String slug, @Param("code") String code);

    @Insert("INSERT INTO audit_logs(actor_admin_id,actor_kind,tenant_id,action,target_type,target_id,result,created_at) VALUES(#{actor},'platform_admin',#{tenant},'tenant.create','tenant',CAST(#{tenant} AS text),'success',now())")
    void auditTenantCreate(@Param("actor") long actor,@Param("tenant") long tenant);

    @Select("SELECT id FROM tenants WHERE id=#{tenant} AND NOT disabled AND NOT is_legacy AND cancelled_at IS NULL FOR UPDATE")
    Long lockOrganization(@Param("tenant") long tenant);

    @Options(flushCache=Options.FlushCachePolicy.TRUE, useCache=false)
    @Select(value="INSERT INTO organizations(tenant_id,parent_id,name,disabled,created_at,updated_at,public_department_id) VALUES(#{tenant},#{parent,jdbcType=BIGINT},#{name},false,now(),now(),(SELECT COALESCE(MAX(COALESCE(public_department_id,id)),0)+1 FROM organizations WHERE tenant_id=#{tenant})) RETURNING id", affectData=true)
    long createDepartment(@Param("tenant") long tenant, @Param("parent") Long parent, @Param("name") String name);

    @Select("SELECT COALESCE(public_department_id,id) FROM organizations WHERE tenant_id=#{tenant} AND id=#{department}")
    Long publicDepartmentId(@Param("tenant") long tenant,@Param("department") long department);

    @Options(flushCache=Options.FlushCachePolicy.TRUE, useCache=false)
    @Select(value="INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES(#{tenant},#{number},#{number}) ON CONFLICT (tenant_id,personnel_number) DO UPDATE SET personnel_number=EXCLUDED.personnel_number RETURNING id", affectData=true)
    long ensurePerson(@Param("tenant") long tenant, @Param("number") String number);

    @Options(flushCache=Options.FlushCachePolicy.TRUE, useCache=false)
    @Select(value="INSERT INTO department_accounts(tenant_id,department_id,person_id,role,password_hash,password_expires_at) VALUES(#{tenant},#{department},#{person},#{role},#{hash},now()+interval '7 days') ON CONFLICT (department_id,person_id) DO UPDATE SET role=EXCLUDED.role,status='pending',user_id=NULL,password_hash=EXCLUDED.password_hash,password_expires_at=EXCLUDED.password_expires_at,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE department_accounts.status='revoked' RETURNING id", affectData=true)
    Long createAccount(@Param("tenant") long tenant, @Param("department") long department, @Param("person") long person, @Param("role") String role, @Param("hash") String hash);

    @Select("""
        WITH RECURSIVE managed(id) AS (
          SELECT a.department_id FROM department_accounts a
          JOIN organizations d ON d.id=a.department_id AND NOT d.disabled
          JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled
          JOIN tenants t ON t.id=a.tenant_id AND NOT t.disabled AND NOT t.is_legacy
          WHERE a.user_id=#{user} AND a.tenant_id=#{tenant} AND a.status='active'
            AND (a.role='primary' OR (NOT #{highRisk} AND a.role='admin'))
          UNION
          SELECT d.id FROM organizations d JOIN managed m ON d.parent_id=m.id
          WHERE d.tenant_id=#{tenant} AND NOT d.disabled
        ) SELECT EXISTS(SELECT 1 FROM managed WHERE id=#{department}) OR EXISTS(SELECT 1 FROM tenant_administrator_identities a JOIN tenants t ON t.id=a.tenant_id JOIN tenant_persons p ON p.id=a.person_id JOIN organizations d ON d.tenant_id=t.id WHERE a.tenant_id=#{tenant} AND a.user_id=#{user} AND a.status='active' AND NOT t.disabled AND t.cancelled_at IS NULL AND NOT p.disabled AND d.id=#{department} AND NOT d.disabled AND d.deleted_at IS NULL)
        """)
    boolean manages(@Param("user") long user, @Param("tenant") long tenant, @Param("department") long department, @Param("highRisk") boolean highRisk);

    @Select("""
        WITH RECURSIVE managed(id,tenant_id) AS (
          SELECT a.department_id,a.tenant_id FROM department_accounts a
          JOIN organizations d ON d.id=a.department_id AND NOT d.disabled
          JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled
          JOIN tenants t ON t.id=a.tenant_id AND NOT t.disabled AND NOT t.is_legacy
          WHERE a.user_id=#{user} AND a.status='active' AND a.role IN ('admin','primary')
          UNION
          SELECT d.id,d.tenant_id FROM tenant_administrator_identities a JOIN tenants t ON t.id=a.tenant_id JOIN tenant_persons p ON p.id=a.person_id JOIN organizations d ON d.tenant_id=t.id WHERE a.user_id=#{user} AND a.status='active' AND NOT t.disabled AND t.cancelled_at IS NULL AND NOT p.disabled AND NOT d.disabled AND d.deleted_at IS NULL
          UNION
          SELECT d.id,d.tenant_id FROM organizations d JOIN managed m ON d.parent_id=m.id AND d.tenant_id=m.tenant_id WHERE NOT d.disabled
        )
        SELECT d.tenant_id,t.code AS organization_code,t.name AS organization_name,d.id,d.parent_id,d.name,COALESCE(d.public_department_id,d.id) AS public_department_id,
          EXISTS(SELECT 1 FROM department_accounts a JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled WHERE a.user_id=#{user} AND a.tenant_id=d.tenant_id AND a.status='active' AND a.role='primary' AND a.department_id IN (
            WITH RECURSIVE ancestors(id,parent_id) AS (SELECT d.id,d.parent_id UNION ALL SELECT p.id,p.parent_id FROM organizations p JOIN ancestors x ON p.id=x.parent_id WHERE p.tenant_id=d.tenant_id AND NOT p.disabled) SELECT id FROM ancestors
          )) OR EXISTS(SELECT 1 FROM tenant_administrator_identities a JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled WHERE a.tenant_id=d.tenant_id AND a.user_id=#{user} AND a.status='active') AS high_risk
        FROM managed m JOIN organizations d ON d.id=m.id JOIN tenants t ON t.id=d.tenant_id ORDER BY t.name,d.id
        """)
    List<ManagedDepartment> managedDepartments(@Param("user") long user);

    @Select("""
        SELECT a.id,a.person_id,p.personnel_number,p.name,a.user_id,a.role,a.status,a.password_expires_at
        FROM department_accounts a JOIN tenant_persons p ON p.id=a.person_id
        WHERE a.tenant_id=#{tenant} AND a.department_id=#{department} ORDER BY a.id
        """)
    List<Account> accounts(@Param("tenant") long tenant, @Param("department") long department);

    @Insert("INSERT INTO department_audits(actor_user_id,actor_admin_id,tenant_id,department_id,action,target_id,result) VALUES(#{user,jdbcType=BIGINT},#{admin,jdbcType=BIGINT},#{tenant},#{department},#{action},#{target,jdbcType=BIGINT},'success')")
    void audit(@Param("user") Long user, @Param("admin") Long admin, @Param("tenant") long tenant, @Param("department") long department, @Param("action") String action, @Param("target") Long target);

    @Insert("INSERT INTO department_audits(actor_user_id,tenant_id,department_id,action,target_id,result) VALUES(#{user},#{tenant},#{department},#{action},#{target},'failure')")
    void auditFailure(@Param("user") long user,@Param("tenant") long tenant,@Param("department") long department,@Param("action") String action,@Param("target") long target);

    record ManagedDepartment(long tenantId, String organizationCode, String organizationName, long id, Long parentId, String name, long publicDepartmentId, boolean highRisk) {}
    record Account(long id, long personId, String personnelNumber, String name, Long userId, String role, String status, java.time.OffsetDateTime passwordExpiresAt) {}
}
