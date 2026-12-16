package com.chronocloud.chronoflow.department.mapper;
import org.apache.ibatis.annotations.*;
@Mapper
public interface OrganizationCancellationMapper {
    @Select("SELECT id,code,name,disabled,cancelled_at IS NOT NULL AS cancelled FROM tenants WHERE code=#{code} AND department_model FOR UPDATE")
    Organization lock(@Param("code") String code);
    @Select("SELECT id FROM organizations WHERE tenant_id=#{tenant} AND parent_id IS NULL AND deleted_at IS NULL ORDER BY id LIMIT 1") Long root(@Param("tenant") long tenant);
    @Update("UPDATE department_accounts SET status='revoked',user_id=NULL,password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE tenant_id=#{tenant}") void revokeAccounts(@Param("tenant") long tenant);
    @Update("UPDATE tenant_administrator_identities SET status='revoked',user_id=NULL,password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE tenant_id=#{tenant}") void revokeTenantAdministrators(@Param("tenant") long tenant);
    @Insert("INSERT INTO audit_logs(actor_admin_id,actor_kind,tenant_id,action,target_type,target_id,result,reason,created_at) VALUES(#{admin},'platform_admin',#{tenant},'organization.cancel','tenant',CAST(#{tenant} AS text),'success',#{reason},now())") void auditWithoutRoot(@Param("admin") long admin,@Param("tenant") long tenant,@Param("reason") String reason);
    // 注销前记录将失去组织身份的管理员，用于注销后发送站内通知。
    @Select("SELECT DISTINCT user_id FROM department_accounts WHERE tenant_id=#{tenant} AND user_id IS NOT NULL AND role IN ('primary','admin')") java.util.List<Long> managerUsers(@Param("tenant") long tenant);
    @Update("UPDATE organization_content SET deleted=true,updated_at=now() WHERE tenant_id=#{tenant} AND NOT deleted") void hideContent(@Param("tenant") long tenant);
    @Delete("DELETE FROM organization_content_audiences WHERE tenant_id=#{tenant}") void removeAudiences(@Param("tenant") long tenant);
    @Insert("INSERT INTO organization_notifications(user_id,tenant_id,department_id,message) VALUES(#{user},#{tenant},#{root},#{message})")
    void notify(@Param("user") long user,@Param("tenant") long tenant,@Param("root") long root,@Param("message") String message);
    @Update("UPDATE tenants SET disabled=true,cancelled_at=now() WHERE id=#{tenant}") void cancel(@Param("tenant") long tenant);
    @Insert("INSERT INTO department_audits(actor_admin_id,tenant_id,department_id,action,target_id,result,detail) VALUES(#{admin},#{tenant},#{root},'organization.cancel',#{tenant},'success',jsonb_build_object('reason',#{reason}))")
    void audit(@Param("admin") long admin,@Param("tenant") long tenant,@Param("root") long root,@Param("reason") String reason);
    record Organization(long id,String code,String name,boolean disabled,boolean cancelled) {}
}
