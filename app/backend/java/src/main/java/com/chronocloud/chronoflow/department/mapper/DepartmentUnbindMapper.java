package com.chronocloud.chronoflow.department.mapper;

import org.apache.ibatis.annotations.*;

@Mapper
public interface DepartmentUnbindMapper {
    @Select("SELECT person_id,tenant_id FROM department_accounts WHERE id=#{account} AND user_id=#{user} AND status='active'")
    Owner ownedPerson(@Param("account") long account, @Param("user") long user);
    @Select("SELECT id FROM tenants WHERE id=#{tenant} FOR UPDATE")
    Long lockOrganization(@Param("tenant") long tenant);
    @Select("SELECT id FROM tenant_persons WHERE id=#{person} FOR UPDATE")
    Long lockPerson(@Param("person") long person);
    @Select("SELECT id,tenant_id,department_id,role FROM department_accounts WHERE id=#{account} AND user_id=#{user} AND status='active' FOR UPDATE")
    OwnedAccount lockAccount(@Param("account") long account, @Param("user") long user);
    @Select("SELECT phone FROM users WHERE id=#{user} FOR UPDATE")
    String lockPhone(@Param("user") long user);
    @Update("UPDATE department_accounts SET user_id=NULL,status='pending',password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE id=#{account}")
    void unbind(@Param("account") long account);
    // 同一人在同一部门只会绑定一条部门账号，本账号即为其在该部门的唯一身份。
    record Owner(long personId, long tenantId) {}
    record OwnedAccount(long id, long tenantId, long departmentId, String role) {}
}
