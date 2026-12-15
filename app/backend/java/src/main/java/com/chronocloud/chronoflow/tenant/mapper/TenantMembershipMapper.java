package com.chronocloud.chronoflow.tenant.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface TenantMembershipMapper {
    String IN_SCOPE = "IN <choose><when test='scope.isEmpty()'>(-1)</when><otherwise><foreach collection='scope' item='sid' open='(' close=')' separator=','>#{sid}</foreach></otherwise></choose>";
    String NOT_IN_SCOPE = "NOT IN <choose><when test='scope.isEmpty()'>(-1)</when><otherwise><foreach collection='scope' item='sid' open='(' close=')' separator=','>#{sid}</foreach></otherwise></choose>";
    String MEMBERSHIP_SELECT = "SELECT m.id,m.person_id,p.name AS person_name,p.personnel_number,p.user_id,m.organization_id,o.name AS organization_name,m.role "
        + "FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id JOIN tenant_persons p ON p.id=m.person_id ";
    String MEMBERSHIP_FILTER = "WHERE m.tenant_id=#{tenant}"
        + "<if test='org != null'> AND m.organization_id=#{org}</if>"
        + "<if test='person != null'> AND m.person_id=#{person}</if>"
        + "<if test=\"role != 'all'\"> AND m.role=#{role}</if>"
        + "<if test='scope != null'> AND m.organization_id " + IN_SCOPE + "</if>";
    String REQUEST_SELECT = "SELECT j.id,j.person_id,p.name AS person_name,p.personnel_number,j.user_id,j.status,j.created_at,j.reviewed_at,j.decision_note,"
        + "a.username AS reviewer,u.phone,u.nickname,u.created_at AS user_created_at,"
        + "COALESCE((SELECT jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'disabled',o.disabled) ORDER BY o.id) "
        + "FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id=p.id"
        + "<if test='scope != null'> AND m.organization_id " + IN_SCOPE + "</if>),'[]'::jsonb)::text AS organizations_json "
        + "FROM join_requests j JOIN tenant_persons p ON p.id=j.person_id LEFT JOIN users u ON u.id=j.user_id "
        + "LEFT JOIN admin_accounts a ON a.id=j.reviewed_by_admin_id ";
    String REQUEST_FILTER = "WHERE j.tenant_id=#{tenant}"
        + "<if test=\"status != 'all'\"> AND j.status=#{status}</if>"
        + "<if test='scope != null'> AND EXISTS(SELECT 1 FROM organization_memberships v WHERE v.person_id=p.id AND v.organization_id " + IN_SCOPE + ")"
        + "<if test=\"status == 'pending'\"> AND NOT EXISTS(SELECT 1 FROM organization_memberships v WHERE v.person_id=p.id AND v.organization_id " + NOT_IN_SCOPE + ")</if></if>";

    @Select("<script>" + MEMBERSHIP_SELECT + MEMBERSHIP_FILTER + " ORDER BY o.id,p.personnel_number,m.id LIMIT #{limit} OFFSET #{offset}</script>")
    List<Membership> list(@Param("tenant") long tenant,@Param("org") Long org,@Param("person") Long person,
            @Param("role") String role,@Param("scope") Set<Long> scope,@Param("limit") int limit,@Param("offset") long offset);

    @Select("<script>SELECT COUNT(*) FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id JOIN tenant_persons p ON p.id=m.person_id "
            + MEMBERSHIP_FILTER + "</script>")
    int listCount(@Param("tenant") long tenant,@Param("org") Long org,@Param("person") Long person,
            @Param("role") String role,@Param("scope") Set<Long> scope);

    @Select("SELECT disabled FROM organizations WHERE id=#{org}") Boolean organizationDisabled(@Param("org") long org);
    @Select("SELECT COUNT(*) FROM organization_memberships WHERE organization_id=#{org} AND person_id=#{person}") int membershipCount(@Param("org") long org,@Param("person") long person);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES (#{tenant},#{org},#{person},#{role}) RETURNING id",affectData=true) long add(@Param("tenant") long tenant,@Param("org") long org,@Param("person") long person,@Param("role") String role);
    @Select("SELECT person_id,organization_id,role FROM organization_memberships WHERE id=#{id} AND tenant_id=#{tenant} FOR UPDATE") List<LockedMembership> lockMembership(@Param("id") long id,@Param("tenant") long tenant);
    @Select("SELECT person_id,organization_id FROM organization_memberships WHERE id=#{id} AND tenant_id=#{tenant} FOR UPDATE") List<LockedMembershipDelete> lockMembershipForDelete(@Param("id") long id,@Param("tenant") long tenant);
    @Update("UPDATE organization_memberships SET role=#{role} WHERE id=#{id}") void changeRole(@Param("id") long id,@Param("role") String role);
    @Delete("DELETE FROM organization_memberships WHERE id=#{id}") void remove(@Param("id") long id);

    @Select("<script>" + REQUEST_SELECT + REQUEST_FILTER + " ORDER BY j.id DESC LIMIT #{limit} OFFSET #{offset}</script>")
    List<RequestRow> requests(@Param("tenant") long tenant,@Param("status") String status,@Param("scope") Set<Long> scope,
            @Param("limit") int limit,@Param("offset") long offset);
    @Select("<script>SELECT COUNT(*) FROM join_requests j JOIN tenant_persons p ON p.id=j.person_id " + REQUEST_FILTER + "</script>")
    int requestCount(@Param("tenant") long tenant,@Param("status") String status,@Param("scope") Set<Long> scope);
    @Select("<script>" + REQUEST_SELECT + " WHERE j.id=#{id} AND j.tenant_id=#{tenant} ORDER BY j.id</script>")
    List<RequestRow> requestRows(@Param("id") long id,@Param("tenant") long tenant,@Param("scope") Set<Long> scope);

    @Select("SELECT person_id,user_id,status FROM join_requests WHERE id=#{id} AND tenant_id=#{tenant} FOR UPDATE") List<LockedRequest> lockRequest(@Param("id") long id,@Param("tenant") long tenant);
    @Select("SELECT id FROM users WHERE id=#{user} FOR UPDATE") Long lockUser(@Param("user") long user);
    @Select("SELECT disabled,user_id FROM tenant_persons WHERE id=#{person} AND tenant_id=#{tenant} FOR UPDATE") List<LockedPerson> lockPerson(@Param("person") long person,@Param("tenant") long tenant);
    @Select("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=#{tenant} AND user_id=#{user}") int bindingCount(@Param("tenant") long tenant,@Param("user") long user);
    @Update("UPDATE tenant_persons SET user_id=#{user},updated_at=now() WHERE id=#{person} AND user_id IS NULL") int bind(@Param("person") long person,@Param("user") long user);
    @Update("UPDATE join_requests SET status=#{status},reviewed_at=now(),reviewed_by_admin_id=#{admin},decision_note=#{note,jdbcType=VARCHAR} WHERE id=#{id}") void finishReview(@Param("id") long id,@Param("status") String status,@Param("admin") long admin,@Param("note") String note);

    record Membership(long id,long personId,String personName,String personnelNumber,Long userId,long organizationId,String organizationName,String role) {}
    record LockedMembership(long personId,long organizationId,String role) {}
    record LockedMembershipDelete(long personId,long organizationId) {}
    record RequestRow(long id,long personId,String personName,String personnelNumber,Long userId,String status,OffsetDateTime createdAt,OffsetDateTime reviewedAt,String decisionNote,String reviewer,String phone,String nickname,OffsetDateTime userCreatedAt,String organizationsJson) {}
    record LockedRequest(long personId,long userId,String status) {}
    record LockedPerson(boolean disabled,Long userId) {}
}
