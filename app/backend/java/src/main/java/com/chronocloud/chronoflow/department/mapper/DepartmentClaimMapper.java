package com.chronocloud.chronoflow.department.mapper;

import org.apache.ibatis.annotations.*;
import java.time.OffsetDateTime;

@Mapper
public interface DepartmentClaimMapper {
    @Select("SELECT id FROM tenants WHERE code=#{org} AND NOT disabled FOR UPDATE")
    Long lockTenant(@Param("org") String org);

    // Serialize claims for all department accounts belonging to the same organization person.
    @Select("SELECT p.id,p.user_id FROM tenant_persons p JOIN tenants t ON t.id=p.tenant_id WHERE t.code=#{org} AND p.personnel_number=#{number} AND NOT t.disabled AND NOT p.disabled FOR UPDATE OF p")
    Person lockPerson(@Param("org") String org, @Param("number") String number);

    @Select("SELECT a.id,a.tenant_id,a.department_id,a.password_hash,a.password_expires_at,a.failed_attempts,a.locked_until,a.status FROM department_accounts a JOIN organizations d ON d.id=a.department_id AND d.tenant_id=a.tenant_id WHERE a.person_id=#{person} AND COALESCE(d.public_department_id,d.id)=#{department} AND NOT d.disabled FOR UPDATE OF a")
    Account lockAccount(@Param("person") long person, @Param("department") long department);

    @Select("SELECT count(*) FROM department_accounts WHERE person_id=#{person} AND status='active' AND user_id<>#{user}")
    int conflictingBindings(@Param("person") long person, @Param("user") long user);

    @Update("UPDATE department_accounts SET failed_attempts=#{failures},locked_until=#{lockedUntil},updated_at=now() WHERE id=#{id}")
    void failed(@Param("id") long id, @Param("failures") int failures, @Param("lockedUntil") OffsetDateTime lockedUntil);

    @Update("UPDATE department_accounts SET status='active',user_id=#{user},password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE id=#{id}")
    void claim(@Param("id") long id, @Param("user") long user);

    @Select("SELECT a.id,t.id AS tenant_id,t.code AS organization_code,t.name AS organization_name,COALESCE(d.public_department_id,d.id) AS department_id,d.name AS department_name,p.personnel_number,a.role FROM department_accounts a JOIN tenants t ON t.id=a.tenant_id JOIN organizations d ON d.id=a.department_id JOIN tenant_persons p ON p.id=a.person_id WHERE a.user_id=#{user} AND a.status='active' ORDER BY t.name,d.id")
    java.util.List<Identity> identities(@Param("user") long user);

    /** 调用者/来源地址维度的整体限流，覆盖不存在目标的探测请求。 */
    @Select("SELECT pg_advisory_xact_lock(#{key})")
    String advisoryLock(@Param("key") long key);
    @Select("SELECT count(*) FROM claim_rate_limits WHERE user_id=#{user} AND created_at>=now()-interval '10 minutes'")
    int userAttempts(@Param("user") long user);
    @Select("SELECT count(*) FROM claim_rate_limits WHERE ip_key=#{ip} AND created_at>=now()-interval '10 minutes'")
    int ipAttempts(@Param("ip") String ip);
    @Insert("INSERT INTO claim_rate_limits(user_id,ip_key) VALUES(#{user},#{ip})")
    void recordAttempt(@Param("user") long user, @Param("ip") String ip);
    @Delete("DELETE FROM claim_rate_limits WHERE user_id=#{user} AND created_at<now()-interval '1 day'")
    int deleteOldAttempts(@Param("user") long user);

    record Identity(long id, long tenantId, String organizationCode, String organizationName, long departmentId, String departmentName, String personnelNumber, String role) {}
    record Person(long id, Long userId) {}
    @Insert("INSERT INTO department_audits(actor_user_id,tenant_id,department_id,action,target_id,result) VALUES (#{user},#{tenant},#{department},'account.claim',#{account},#{result})")
    void auditClaim(@Param("user") long user, @Param("tenant") long tenant, @Param("department") long department, @Param("account") long account, @Param("result") String result);

    record Account(long id, long tenantId, long departmentId, String passwordHash, OffsetDateTime passwordExpiresAt, int failedAttempts, OffsetDateTime lockedUntil, String status) {}
}
