package com.chronocloud.chronoflow.department.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
public interface TenantAdministratorMapper {
    @Select("SELECT EXISTS(SELECT 1 FROM tenant_administrator_identities WHERE tenant_id=#{tenant})")
    boolean hasAny(@Param("tenant") long tenant);
    @Select("SELECT EXISTS(SELECT 1 FROM tenant_administrator_identities a JOIN tenants t ON t.id=a.tenant_id JOIN tenant_persons p ON p.id=a.person_id WHERE a.tenant_id=#{tenant} AND a.user_id=#{user} AND a.status='active' AND NOT t.disabled AND t.cancelled_at IS NULL AND NOT p.disabled)")
    boolean manages(@Param("user") long user, @Param("tenant") long tenant);
    @Select("SELECT EXISTS(SELECT 1 FROM tenant_administrator_identities a JOIN tenants t ON t.id=a.tenant_id JOIN tenant_persons p ON p.id=a.person_id WHERE a.user_id=#{user} AND a.status='active' AND NOT t.disabled AND t.cancelled_at IS NULL AND NOT p.disabled)")
    boolean managesAny(@Param("user") long user);
    @Select("SELECT a.tenant_id,t.code,t.name,p.personnel_number FROM tenant_administrator_identities a JOIN tenants t ON t.id=a.tenant_id JOIN tenant_persons p ON p.id=a.person_id WHERE a.user_id=#{user} AND a.status='active' AND NOT t.disabled AND t.cancelled_at IS NULL AND NOT p.disabled ORDER BY t.id")
    List<Identity> identities(@Param("user") long user);
    @Select("SELECT disabled FROM tenant_persons WHERE id=#{person} AND tenant_id=#{tenant} FOR UPDATE")
    Boolean personDisabled(@Param("tenant") long tenant,@Param("person") long person);
    @Select("SELECT a.id,p.personnel_number,a.status,a.user_id,a.password_expires_at FROM tenant_administrator_identities a JOIN tenant_persons p ON p.id=a.person_id WHERE a.tenant_id=#{tenant} ORDER BY a.id")
    List<Administrator> administrators(@Param("tenant") long tenant);
    @Insert("INSERT INTO audit_logs(actor_kind,tenant_id,action,target_type,target_id,result,detail,created_at) VALUES('personal_user',#{tenant},'tenant_administrator.claim','tenant_administrator',CAST(#{id} AS text),#{result},json_build_object('user_id',#{user}),now())")
    void auditClaim(@Param("user") long user,@Param("tenant") long tenant,@Param("id") long id,@Param("result") String result);
    @Options(flushCache=Options.FlushCachePolicy.TRUE, useCache=false)
    @Select(value="INSERT INTO tenant_administrator_identities(tenant_id,person_id,password_hash,password_expires_at) VALUES(#{tenant},#{person},#{hash},now()+interval '7 days') ON CONFLICT(tenant_id,person_id) DO UPDATE SET status='pending',user_id=NULL,password_hash=excluded.password_hash,password_expires_at=excluded.password_expires_at,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE tenant_administrator_identities.status='revoked' RETURNING id",affectData=true)
    Long create(@Param("tenant") long tenant,@Param("person") long person,@Param("hash") String hash);
    @Select("SELECT id,tenant_id,password_hash,password_expires_at,failed_attempts,locked_until,status FROM tenant_administrator_identities WHERE tenant_id=#{tenant} AND person_id=#{person} FOR UPDATE")
    Account lock(@Param("tenant") long tenant,@Param("person") long person);
    @Update("UPDATE tenant_administrator_identities SET status='revoked',user_id=NULL,password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE tenant_id=#{tenant} AND id=#{id} AND status <> 'revoked'")
    int revoke(@Param("tenant") long tenant,@Param("id") long id);
    @Select("SELECT count(*) FROM tenant_administrator_identities WHERE person_id=#{person} AND status='active' AND user_id<>#{user}")
    int conflictingBindings(@Param("person") long person,@Param("user") long user);
    @Update("UPDATE tenant_administrator_identities SET failed_attempts=#{failures},locked_until=#{until,jdbcType=TIMESTAMP_WITH_TIMEZONE},updated_at=now() WHERE id=#{id}")
    void failed(@Param("id") long id,@Param("failures") int failures,@Param("until") OffsetDateTime until);
    @Update("UPDATE tenant_administrator_identities SET status='active',user_id=#{user},password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE id=#{id}")
    void claim(@Param("id") long id,@Param("user") long user);
    record Administrator(long id,String personnelNumber,String status,Long userId,OffsetDateTime passwordExpiresAt) {}
    record Identity(long tenantId,String code,String name,String personnelNumber) {}
    record Account(long id,long tenantId,String passwordHash,OffsetDateTime passwordExpiresAt,int failedAttempts,OffsetDateTime lockedUntil,String status) {}
}
