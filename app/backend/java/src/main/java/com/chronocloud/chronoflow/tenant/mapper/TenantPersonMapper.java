package com.chronocloud.chronoflow.tenant.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface TenantPersonMapper {
    @Select("""
        <script>SELECT DISTINCT p.id FROM tenant_persons p LEFT JOIN organization_memberships m ON m.person_id=p.id WHERE p.tenant_id=#{tenant}
        <if test='q != null'>AND (p.name ILIKE #{q} OR p.personnel_number ILIKE #{q})</if>
        <if test='org != null'>AND m.organization_id=#{org}</if>
        <if test='scope != null'>AND (m.organization_id IS NULL OR p.personnel_number=#{admin}
          <if test='!scope.isEmpty()'>OR m.organization_id IN <foreach collection='scope' item='id' open='(' close=')' separator=','>#{id}</foreach></if>)</if>
        <if test="binding == 'bound'">AND p.user_id IS NOT NULL</if>
        <if test="binding == 'unbound'">AND p.user_id IS NULL AND NOT EXISTS(SELECT 1 FROM join_requests j WHERE j.person_id=p.id AND j.status='pending')</if>
        <if test="binding == 'pending'">AND EXISTS(SELECT 1 FROM join_requests j WHERE j.person_id=p.id AND j.status='pending')</if>
        ORDER BY p.id</script>
        """)
    List<Long> listIds(@Param("tenant") long tenant,@Param("q") String q,@Param("org") Long org,@Param("binding") String binding,@Param("scope") Set<Long> scope,@Param("admin") String admin);
    @Select("SELECT id FROM tenants WHERE id=#{tenant} FOR UPDATE") Long lockTenant(@Param("tenant") long tenant);
    @Select("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number}") int numberCount(@Param("tenant") long tenant,@Param("number") String number);
    @Select("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number} AND id<>#{person}") int otherNumberCount(@Param("tenant") long tenant,@Param("number") String number,@Param("person") long person);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO tenant_persons(tenant_id,personnel_number,name,disabled,created_at,updated_at) VALUES (#{tenant},#{number},#{name},false,now(),now()) RETURNING id",affectData=true) long insert(@Param("tenant") long tenant,@Param("number") Object number,@Param("name") Object name);
    @Select("SELECT personnel_number,name,disabled FROM tenant_persons WHERE id=#{person} AND tenant_id=#{tenant} FOR UPDATE") List<LockedPerson> lockPerson(@Param("tenant") long tenant,@Param("person") long person);
    @Update("UPDATE tenant_persons SET personnel_number=#{number},name=#{name},disabled=#{disabled},updated_at=now() WHERE id=#{person}") void update(@Param("person") long person,@Param("number") String number,@Param("name") String name,@Param("disabled") boolean disabled);
    @Select("SELECT id FROM tenant_persons WHERE tenant_id=#{tenant} ORDER BY personnel_number") List<Long> orderedIds(@Param("tenant") long tenant);
    @Select("SELECT COUNT(*) FROM organization_memberships WHERE person_id=#{person}") int membershipCount(@Param("person") long person);
    @Select("SELECT COUNT(*) FROM organization_memberships WHERE organization_id=#{org} AND person_id=#{person}") int organizationMembershipCount(@Param("org") long org,@Param("person") long person);
    @Insert("INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES (#{tenant},#{org},#{person},'member')") void addMembership(@Param("tenant") long tenant,@Param("org") long org,@Param("person") long person);
    @Select("SELECT personnel_number FROM tenant_persons WHERE tenant_id=#{tenant}") List<String> numbers(@Param("tenant") long tenant);
    @Select("SELECT id,name,disabled FROM organizations WHERE tenant_id=#{tenant} ORDER BY id") List<Organization> organizations(@Param("tenant") long tenant);
    @Select("SELECT disabled FROM organizations WHERE id=#{id}") Boolean organizationDisabled(@Param("id") long id);
    @Select("SELECT EXISTS(SELECT 1 FROM tenant_persons WHERE id=#{id} AND tenant_id=#{tenant})") boolean personExists(@Param("tenant") long tenant,@Param("id") long id);
    @Select("SELECT COUNT(*) FROM organization_memberships m WHERE m.person_id=#{id} AND NOT EXISTS(WITH RECURSIVE roots(id) AS (SELECT organization_id FROM organization_memberships WHERE tenant_id=#{tenant} AND person_id=#{own,jdbcType=BIGINT} AND role='manager'), tree(id) AS (SELECT id FROM roots UNION SELECT o.id FROM organizations o JOIN tree t ON o.parent_id=t.id WHERE o.tenant_id=#{tenant}) SELECT 1 FROM tree WHERE id=m.organization_id)") int outsideCount(@Param("tenant") long tenant,@Param("id") long id,@Param("own") Long own);
    @Select("SELECT id FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number}") Long adminPerson(@Param("tenant") long tenant,@Param("number") String number);
    @Select("SELECT p.id,p.name,p.personnel_number,p.disabled,p.user_id,p.created_at,u.phone,u.disabled AS account_disabled,(SELECT COUNT(*) FROM tenant_person_roles r WHERE r.person_id=p.id AND r.role='tenant_admin')>0 AS is_admin,EXISTS(SELECT 1 FROM join_requests j WHERE j.person_id=p.id AND j.status='pending') AS pending FROM tenant_persons p LEFT JOIN users u ON u.id=p.user_id WHERE p.id=#{id} AND p.tenant_id=#{tenant}") Person person(@Param("id") long id,@Param("tenant") long tenant);
    @Select("SELECT m.id,m.organization_id,o.name,o.disabled,m.role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id=#{id} ORDER BY o.id") List<Membership> memberships(@Param("id") long id);
    record LockedPerson(String number,String name,boolean disabled) {}
    record Organization(long id,String name,boolean disabled) {}
    record Person(long id,String name,String number,boolean disabled,Long userId,OffsetDateTime createdAt,String phone,Boolean accountDisabled,boolean admin,boolean pending) {}
    record Membership(long id,long organizationId,String name,boolean disabled,String role) {}
}
