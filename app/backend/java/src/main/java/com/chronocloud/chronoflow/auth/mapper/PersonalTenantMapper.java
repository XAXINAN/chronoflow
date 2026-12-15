package com.chronocloud.chronoflow.auth.mapper;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface PersonalTenantMapper {
    @Select("SELECT p.id,p.tenant_id,p.name AS person_name,p.personnel_number,t.code,t.name AS tenant_name,t.disabled FROM tenant_persons p JOIN tenants t ON t.id=p.tenant_id WHERE p.user_id=#{user} AND t.is_legacy=false ORDER BY p.id") List<Mine> mine(@Param("user") long user);
    @Select("SELECT role FROM tenant_person_roles WHERE person_id=#{id}") List<String> roles(@Param("id") long id);
    @Select("SELECT o.id,o.name,o.disabled,m.role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id=#{id} ORDER BY o.id") List<Membership> memberships(@Param("id") long id);
    @Select("SELECT id FROM join_requests WHERE user_id=#{user} ORDER BY id DESC LIMIT 50") List<Long> requestIds(@Param("user") long user);
    @Select("SELECT j.id,j.status,j.created_at,j.reviewed_at,j.decision_note,t.code,t.name FROM join_requests j JOIN tenants t ON t.id=j.tenant_id WHERE j.id=#{id}") Request request(@Param("id") long id);
    @Select("SELECT status FROM join_requests WHERE id=#{id} AND user_id=#{user} FOR UPDATE") List<String> lockRequestStatus(@Param("id") long id,@Param("user") long user);
    @Update("UPDATE join_requests SET status='withdrawn',reviewed_at=now() WHERE id=#{id}") void withdraw(@Param("id") long id);
    @Select("SELECT id,code,name FROM tenants WHERE code=#{code} AND disabled=false AND is_legacy=false AND department_model=false") List<Tenant> lookupTenant(@Param("code") String code);
    @Select("SELECT id,name,personnel_number,user_id,disabled FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number}") List<Person> lookupPerson(@Param("tenant") long tenant,@Param("number") String number);
    @Select("SELECT COUNT(*) FROM join_requests WHERE person_id=#{person} AND status='pending'") int pendingCount(@Param("person") long person);
    @Select("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=#{tenant} AND user_id=#{user}") int bindingCount(@Param("tenant") long tenant,@Param("user") long user);
    @Select("SELECT o.name FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id=#{person} ORDER BY o.id") List<String> organizationNames(@Param("person") long person);
    @Select("SELECT t.code,t.name,t.disabled AS tenant_disabled,(t.is_legacy OR t.department_model) AS is_legacy,p.tenant_id,p.disabled AS person_disabled,p.user_id FROM tenants t JOIN tenant_persons p ON p.tenant_id=t.id WHERE t.id=#{tenant} AND p.id=#{person} FOR UPDATE OF t,p") List<LockedPerson> lockTenantPerson(@Param("tenant") long tenant,@Param("person") long person);
    @Select("SELECT id,user_id FROM join_requests WHERE person_id=#{person} AND status='pending' FOR UPDATE") List<Pending> lockPending(@Param("person") long person);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO join_requests(tenant_id,person_id,user_id,status,created_at) VALUES (#{tenant},#{person},#{user},'pending',now()) RETURNING id",affectData=true) long createRequest(@Param("tenant") long tenant,@Param("person") long person,@Param("user") long user);
    @Select("SELECT pg_advisory_xact_lock(#{key})") String advisoryLock(@Param("key") long key);
    @Select("SELECT MAX(sent_at),COUNT(*) FILTER(WHERE sent_at>=now()-interval '1 hour') FROM verification_sends WHERE subject_key=#{subject}") Throttle throttle(@Param("subject") String subject);
    @Insert("INSERT INTO verification_sends(subject_key,ip_key,sent_at) VALUES (#{subject},#{ip},now())") void recordLookup(@Param("subject") String subject,@Param("ip") String ip);
    record Mine(long id,long tenantId,String personName,String personnelNumber,String code,String tenantName,boolean disabled) {}
    record Membership(long id,String name,boolean disabled,String role) {}
    record Request(long id,String status,OffsetDateTime createdAt,OffsetDateTime reviewedAt,String decisionNote,String code,String name) {}
    record Tenant(long id,String code,String name) {}
    record Person(long id,String name,String personnelNumber,Long userId,boolean disabled) {}
    record LockedPerson(String code,String name,boolean tenantDisabled,boolean legacy,long tenantId,boolean personDisabled,Long userId) {}
    record Pending(long id,long userId) {}
    record Throttle(Instant last,long count) {}
}
