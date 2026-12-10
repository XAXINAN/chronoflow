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
    /**
     * 可见（只读）规则：租户管理员本人、没有任何组织归属的人员，或至少有一个组织在
     * 管理范围内的人员。列表、详情、导出与申请队列统一使用该规则。
     */
    String VISIBLE = """
        <if test='scope != null'>
        AND (p.id=#{own,jdbcType=BIGINT}
          OR NOT EXISTS(SELECT 1 FROM organization_memberships v WHERE v.person_id=p.id)
          OR EXISTS(SELECT 1 FROM organization_memberships v WHERE v.person_id=p.id AND v.organization_id IN
            <choose><when test='scope.isEmpty()'>(-1)</when><otherwise><foreach collection='scope' item='sid' open='(' close=')' separator=','>#{sid}</foreach></otherwise></choose>))
        </if>
        """;
    /**
     * 可修改规则：租户管理员本人、没有组织归属，或全部组织都在管理范围内。成员关系修改、
     * 绑定审核等写操作使用该规则，因此部分可见的人员不会出现“看得到却不能操作”的情况。
     */
    String WRITABLE = """
        <if test='scope != null'>
        AND (p.id=#{own,jdbcType=BIGINT}
          OR NOT EXISTS(SELECT 1 FROM organization_memberships v WHERE v.person_id=p.id)
          OR NOT EXISTS(SELECT 1 FROM organization_memberships v WHERE v.person_id=p.id AND v.organization_id NOT IN
            <choose><when test='scope.isEmpty()'>(0)</when><otherwise><foreach collection='scope' item='sid' open='(' close=')' separator=','>#{sid}</foreach></otherwise></choose>))
        </if>
        """;
    String PERSON_SELECT = "SELECT p.id,p.name,p.personnel_number,p.disabled,p.user_id,p.created_at,u.phone,u.disabled AS account_disabled,"
        + "(SELECT COUNT(*) FROM tenant_person_roles r WHERE r.person_id=p.id AND r.role='tenant_admin')>0 AS is_admin,"
        + "EXISTS(SELECT 1 FROM join_requests j WHERE j.person_id=p.id AND j.status='pending') AS pending "
        + "FROM tenant_persons p LEFT JOIN users u ON u.id=p.user_id ";
    String PERSON_FILTER = """
        WHERE p.tenant_id=#{tenant}
        <if test='q != null'>AND (p.name ILIKE #{q} OR p.personnel_number ILIKE #{q})</if>
        <if test='org != null'>AND EXISTS(SELECT 1 FROM organization_memberships m WHERE m.person_id=p.id AND m.organization_id=#{org})</if>
        <if test="binding == 'bound'">AND p.user_id IS NOT NULL</if>
        <if test="binding == 'unbound'">AND p.user_id IS NULL AND NOT EXISTS(SELECT 1 FROM join_requests j WHERE j.person_id=p.id AND j.status='pending')</if>
        <if test="binding == 'pending'">AND EXISTS(SELECT 1 FROM join_requests j WHERE j.person_id=p.id AND j.status='pending')</if>
        """;

    @Select("<script>SELECT p.id FROM tenant_persons p " + PERSON_FILTER + VISIBLE + " ORDER BY p.id LIMIT #{limit} OFFSET #{offset}</script>")
    List<Long> listPage(@Param("tenant") long tenant, @Param("q") String q, @Param("org") Long org,
            @Param("binding") String binding, @Param("scope") Set<Long> scope, @Param("own") Long own,
            @Param("limit") int limit, @Param("offset") long offset);

    @Select("<script>SELECT COUNT(*) FROM tenant_persons p " + PERSON_FILTER + VISIBLE + "</script>")
    int countPersons(@Param("tenant") long tenant, @Param("q") String q, @Param("org") Long org,
            @Param("binding") String binding, @Param("scope") Set<Long> scope, @Param("own") Long own);

    @Select("<script>SELECT p.id FROM tenant_persons p " + PERSON_FILTER + VISIBLE + " ORDER BY p.personnel_number,p.id</script>")
    List<Long> exportIds(@Param("tenant") long tenant, @Param("q") String q, @Param("org") Long org,
            @Param("binding") String binding, @Param("scope") Set<Long> scope, @Param("own") Long own);

    @Select("<script>SELECT EXISTS(SELECT 1 FROM tenant_persons p WHERE p.id=#{person} AND p.tenant_id=#{tenant}" + VISIBLE + ")</script>")
    boolean personVisible(@Param("tenant") long tenant, @Param("person") long person,
            @Param("scope") Set<Long> scope, @Param("own") Long own);

    @Select("<script>SELECT EXISTS(SELECT 1 FROM tenant_persons p WHERE p.id=#{person} AND p.tenant_id=#{tenant}" + WRITABLE + ")</script>")
    boolean personWritable(@Param("tenant") long tenant, @Param("person") long person,
            @Param("scope") Set<Long> scope, @Param("own") Long own);

    @Select("SELECT id FROM tenants WHERE id=#{tenant} FOR UPDATE")
    Long lockTenant(@Param("tenant") long tenant);

    @Select("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number}")
    int numberCount(@Param("tenant") long tenant, @Param("number") String number);

    @Select("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number} AND id<>#{person}")
    int otherNumberCount(@Param("tenant") long tenant, @Param("number") String number, @Param("person") long person);

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value = "INSERT INTO tenant_persons(tenant_id,personnel_number,name,disabled,created_at,updated_at) VALUES (#{tenant},#{number},#{name},false,now(),now()) RETURNING id", affectData = true)
    long insert(@Param("tenant") long tenant, @Param("number") Object number, @Param("name") Object name);

    @Select("SELECT personnel_number,name,disabled FROM tenant_persons WHERE id=#{person} AND tenant_id=#{tenant} FOR UPDATE")
    List<LockedPerson> lockPerson(@Param("tenant") long tenant, @Param("person") long person);

    @Update("UPDATE tenant_persons SET personnel_number=#{number},name=#{name},disabled=#{disabled},updated_at=now() WHERE id=#{person}")
    void update(@Param("person") long person, @Param("number") String number, @Param("name") String name, @Param("disabled") boolean disabled);

    @Select("SELECT COUNT(*) FROM organization_memberships WHERE person_id=#{person}")
    int membershipCount(@Param("person") long person);

    @Select("SELECT COUNT(*) FROM organization_memberships WHERE organization_id=#{org} AND person_id=#{person}")
    int organizationMembershipCount(@Param("org") long org, @Param("person") long person);

    @Insert("INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES (#{tenant},#{org},#{person},'member')")
    void addMembership(@Param("tenant") long tenant, @Param("org") long org, @Param("person") long person);

    @Select("SELECT personnel_number FROM tenant_persons WHERE tenant_id=#{tenant}")
    List<String> numbers(@Param("tenant") long tenant);

    @Select("SELECT id,parent_id,name,disabled FROM organizations WHERE tenant_id=#{tenant} ORDER BY id")
    List<Organization> organizations(@Param("tenant") long tenant);

    @Select("SELECT disabled FROM organizations WHERE id=#{id}")
    Boolean organizationDisabled(@Param("id") long id);

    @Select("SELECT id FROM tenant_persons WHERE tenant_id=#{tenant} AND personnel_number=#{number}")
    Long legacyAdminPerson(@Param("tenant") long tenant, @Param("number") String number);

    @Select("SELECT person_id FROM tenant_admin_persons WHERE tenant_id=#{tenant} AND admin_id=#{admin}")
    Long linkedAdminPerson(@Param("tenant") long tenant, @Param("admin") long admin);

    @Select("<script>" + PERSON_SELECT + "WHERE p.tenant_id=#{tenant} AND p.id IN <foreach collection='ids' item='id' open='(' close=')' separator=','>#{id}</foreach></script>")
    List<Person> persons(@Param("tenant") long tenant, @Param("ids") List<Long> ids);

    @Select("<script>SELECT m.id,m.person_id,m.organization_id,o.name,o.disabled,m.role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id IN <foreach collection='ids' item='id' open='(' close=')' separator=','>#{id}</foreach> ORDER BY o.id,m.id</script>")
    List<Membership> membershipsFor(@Param("ids") List<Long> ids);

    @Select(PERSON_SELECT + "WHERE p.id=#{id} AND p.tenant_id=#{tenant}")
    Person person(@Param("id") long id, @Param("tenant") long tenant);

    @Select("SELECT m.id,m.organization_id,o.name,o.disabled,m.role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id=#{id} ORDER BY o.id,m.id")
    List<Membership> memberships(@Param("id") long id);

    record LockedPerson(String number, String name, boolean disabled) {}
    record Organization(long id, Long parentId, String name, boolean disabled) {}
    record Person(long id, String name, String number, boolean disabled, Long userId, OffsetDateTime createdAt, String phone, Boolean accountDisabled, boolean admin, boolean pending) {}
    record Membership(long id, long personId, long organizationId, String name, boolean disabled, String role) {}
}
