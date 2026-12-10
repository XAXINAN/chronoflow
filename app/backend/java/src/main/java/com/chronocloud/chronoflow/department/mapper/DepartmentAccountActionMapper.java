package com.chronocloud.chronoflow.department.mapper;
import org.apache.ibatis.annotations.*;
@Mapper
public interface DepartmentAccountActionMapper {
    @Select("SELECT person_id FROM department_accounts WHERE id=#{account} AND tenant_id=#{tenant} AND department_id=#{department}")
    Long person(@Param("tenant") long tenant,@Param("department") long department,@Param("account") long account);
    @Select("SELECT id FROM tenant_persons WHERE id=#{person} FOR UPDATE") Long lockPerson(@Param("person") long person);
    @Select("SELECT id,role,status FROM department_accounts WHERE tenant_id=#{tenant} AND department_id=#{department} AND id=#{account} FOR UPDATE")
    Account lockAccount(@Param("tenant") long tenant,@Param("department") long department,@Param("account") long account);
    @Select("SELECT phone FROM users WHERE id=#{user} AND NOT disabled FOR UPDATE") String lockPhone(@Param("user") long user);
    @Update("UPDATE department_accounts SET password_hash=#{hash},password_expires_at=now()+interval '7 days',failed_attempts=0,locked_until=NULL,updated_at=now() WHERE id=#{account}")
    void reset(@Param("account") long account,@Param("hash") String hash);
    @Update("UPDATE department_accounts SET status='pending',user_id=NULL,password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE id=#{account}")
    void unbind(@Param("account") long account);
    @Update("UPDATE department_accounts SET status='revoked',user_id=NULL,password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE id=#{account}")
    void revoke(@Param("account") long account);
    record Account(long id,String role,String status) {}
}
