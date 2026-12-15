package com.chronocloud.chronoflow.department.mapper;

import org.apache.ibatis.annotations.*;

@Mapper
public interface DepartmentRoleMapper {
    @Select("SELECT id,role,status,user_id FROM department_accounts WHERE id=#{account} AND tenant_id=#{tenant} AND department_id=#{department} FOR UPDATE")
    Account lockAccount(@Param("tenant") long tenant, @Param("department") long department, @Param("account") long account);
    @Select("SELECT id,role,status,user_id FROM department_accounts WHERE tenant_id=#{tenant} AND department_id=#{department} AND role='primary' AND status <> 'revoked' FOR UPDATE")
    Account lockPrimary(@Param("tenant") long tenant, @Param("department") long department);
    @Update("UPDATE department_accounts SET role=#{role},updated_at=now() WHERE id=#{account}")
    void changeRole(@Param("account") long account, @Param("role") String role);
    @Select("SELECT phone FROM users WHERE id=#{user} AND NOT disabled FOR UPDATE")
    String lockPhone(@Param("user") long user);
    @Insert("INSERT INTO organization_notifications(user_id,tenant_id,department_id,message) VALUES(#{user},#{tenant},#{department},#{message})")
    void notifyUser(@Param("user") long user,@Param("tenant") long tenant,@Param("department") long department,@Param("message") String message);
    @Insert("INSERT INTO department_audits(actor_user_id,actor_admin_id,tenant_id,department_id,action,target_id,result,detail) VALUES(#{user,jdbcType=BIGINT},#{admin,jdbcType=BIGINT},#{tenant},#{department},'primary.recover',#{next},'success',jsonb_build_object('previous_account_id',#{previous},'reason',#{reason}))")
    void recoveryAudit(@Param("user") Long user,@Param("admin") Long admin,@Param("tenant") long tenant,@Param("department") long department,@Param("previous") long previous,@Param("next") long next,@Param("reason") String reason);
    @Insert("INSERT INTO department_audits(actor_admin_id,tenant_id,department_id,action,target_id,result,detail) VALUES(#{admin},#{tenant},#{department},'primary.recovery_admin_create',#{account},'success',jsonb_build_object('reason',#{reason}))")
    void recoveryAdminAudit(@Param("admin") long admin,@Param("tenant") long tenant,@Param("department") long department,@Param("account") long account,@Param("reason") String reason);
    record Account(long id, String role, String status, Long userId) {}
}
