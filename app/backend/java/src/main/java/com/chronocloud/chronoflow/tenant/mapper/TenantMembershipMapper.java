package com.chronocloud.chronoflow.tenant.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface TenantMembershipMapper {
    @Select("""
        <script>SELECT m.id,m.person_id,p.name AS person_name,p.personnel_number,p.user_id,m.organization_id,o.name AS organization_name,m.role
        FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id JOIN tenant_persons p ON p.id=m.person_id WHERE m.tenant_id=#{tenant}
        <if test='org != null'>AND m.organization_id=#{org}</if><if test='person != null'>AND m.person_id=#{person}</if>
        <if test="role != 'all'">AND m.role=#{role}</if> ORDER BY o.id,p.personnel_number</script>
        """) List<Membership> list(@Param("tenant") long tenant,@Param("org") Long org,@Param("person") Long person,@Param("role") String role);
    @Select("SELECT disabled FROM organizations WHERE id=#{org}") Boolean organizationDisabled(@Param("org") long org);
    @Select("SELECT COUNT(*) FROM organization_memberships WHERE organization_id=#{org} AND person_id=#{person}") int membershipCount(@Param("org") long org,@Param("person") long person);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES (#{tenant},#{org},#{person},#{role}) RETURNING id",affectData=true) long add(@Param("tenant") long tenant,@Param("org") long org,@Param("person") long person,@Param("role") String role);
    @Select("SELECT person_id,organization_id,role FROM organization_memberships WHERE id=#{id} AND tenant_id=#{tenant} FOR UPDATE") List<LockedMembership> lockMembership(@Param("id") long id,@Param("tenant") long tenant);
    @Select("SELECT person_id,organization_id FROM organization_memberships WHERE id=#{id} AND tenant_id=#{tenant} FOR UPDATE") List<LockedMembershipDelete> lockMembershipForDelete(@Param("id") long id,@Param("tenant") long tenant);
    @Update("UPDATE organization_memberships SET role=#{role} WHERE id=#{id}") void changeRole(@Param("id") long id,@Param("role") String role);
    @Delete("DELETE FROM organization_memberships WHERE id=#{id}") void remove(@Param("id") long id);
    @Select("<script>SELECT j.id,j.person_id,j.user_id,j.status,j.created_at,j.reviewed_at,j.decision_note,a.username FROM join_requests j LEFT JOIN admin_accounts a ON a.id=j.reviewed_by_admin_id WHERE j.tenant_id=#{tenant}<if test=\"status != 'all'\"> AND j.status=#{status}</if> ORDER BY j.id DESC</script>") List<Request> requests(@Param("tenant") long tenant,@Param("status") String status);
    @Select("SELECT j.id,j.person_id,j.user_id,j.status,j.created_at,j.reviewed_at,j.decision_note,a.username FROM join_requests j LEFT JOIN admin_accounts a ON a.id=j.reviewed_by_admin_id WHERE j.id=#{id}") Request request(@Param("id") long id);
    @Select("SELECT person_id,user_id,status FROM join_requests WHERE id=#{id} AND tenant_id=#{tenant} FOR UPDATE") List<LockedRequest> lockRequest(@Param("id") long id,@Param("tenant") long tenant);
    @Select("SELECT organization_id FROM organization_memberships WHERE person_id=#{person}") List<Long> personOrganizations(@Param("person") long person);
    @Select("SELECT id FROM users WHERE id=#{user} FOR UPDATE") Long lockUser(@Param("user") long user);
    @Select("SELECT disabled,user_id FROM tenant_persons WHERE id=#{person} AND tenant_id=#{tenant} FOR UPDATE") List<LockedPerson> lockPerson(@Param("person") long person,@Param("tenant") long tenant);
    @Select("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=#{tenant} AND user_id=#{user}") int bindingCount(@Param("tenant") long tenant,@Param("user") long user);
    @Update("UPDATE tenant_persons SET user_id=#{user},updated_at=now() WHERE id=#{person} AND user_id IS NULL") int bind(@Param("person") long person,@Param("user") long user);
    @Update("UPDATE join_requests SET status=#{status},reviewed_at=now(),reviewed_by_admin_id=#{admin},decision_note=#{note,jdbcType=VARCHAR} WHERE id=#{id}") void finishReview(@Param("id") long id,@Param("status") String status,@Param("admin") long admin,@Param("note") String note);
    @Select("SELECT COUNT(*) FROM tenant_persons WHERE id=#{person} AND tenant_id=#{tenant}") int personCount(@Param("tenant") long tenant,@Param("person") long person);
    @Select("SELECT id FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number}") Long adminPerson(@Param("tenant") long tenant,@Param("number") String number);
    @Select("SELECT id,name,personnel_number FROM tenant_persons WHERE id=#{id}") Person person(@Param("id") long id);
    @Select("SELECT o.id,o.name,o.disabled FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id=#{id} ORDER BY o.id") List<Organization> organizations(@Param("id") long id);
    @Select("SELECT phone,nickname,created_at FROM users WHERE id=#{id}") User user(@Param("id") long id);
    record Membership(long id,long personId,String personName,String personnelNumber,Long userId,long organizationId,String organizationName,String role) {}
    record LockedMembership(long personId,long organizationId,String role) {}
    record LockedMembershipDelete(long personId,long organizationId) {}
    record Request(long id,long personId,Long userId,String status,OffsetDateTime createdAt,OffsetDateTime reviewedAt,String decisionNote,String username) {}
    record LockedRequest(long personId,long userId,String status) {}
    record LockedPerson(boolean disabled,Long userId) {}
    record Person(long id,String name,String personnelNumber) {}
    record Organization(long id,String name,boolean disabled) {}
    record User(String phone,String nickname,OffsetDateTime createdAt) {}
}
