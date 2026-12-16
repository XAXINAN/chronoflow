package com.chronocloud.chronoflow.department.mapper;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;
@Mapper
public interface OrganizationFeedbackMapper {
    @Select("SELECT a.tenant_id,a.department_id FROM department_accounts a JOIN tenants t ON t.id=a.tenant_id AND NOT t.disabled JOIN organizations d ON d.id=a.department_id AND NOT d.disabled JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled WHERE a.id=#{account} AND a.user_id=#{user} AND a.status='active'")
    Scope ownedScope(@Param("user") long user,@Param("account") long account);
    @Options(flushCache=Options.FlushCachePolicy.TRUE,useCache=false)
    @Select(value="INSERT INTO organization_feedback(tenant_id,department_id,account_id,author_user_id,message) VALUES(#{tenant},#{department},#{account},#{user},#{message}) RETURNING id",affectData=true)
    long create(@Param("tenant") long tenant,@Param("department") long department,@Param("account") long account,@Param("user") long user,@Param("message") String message);
    @Select("""
        <script>
        WITH RECURSIVE managed(id) AS (
          SELECT a.department_id FROM department_accounts a JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled
          JOIN organizations d ON d.id=a.department_id AND NOT d.disabled JOIN tenants t ON t.id=a.tenant_id AND NOT t.disabled
          WHERE a.tenant_id=#{tenant} AND a.user_id=#{user} AND a.status='active' AND a.role IN ('admin','primary')
          UNION SELECT d.id FROM tenant_administrator_identities ta JOIN tenants tt ON tt.id=ta.tenant_id JOIN tenant_persons tp ON tp.id=ta.person_id JOIN organizations d ON d.tenant_id=ta.tenant_id WHERE ta.tenant_id=#{tenant} AND ta.user_id=#{user} AND ta.status='active' AND NOT tt.disabled AND tt.cancelled_at IS NULL AND NOT tp.disabled AND NOT d.disabled AND d.deleted_at IS NULL
          UNION SELECT d.id FROM organizations d JOIN managed m ON d.parent_id=m.id WHERE d.tenant_id=#{tenant} AND NOT d.disabled
        )
        SELECT f.id,f.tenant_id,f.department_id,d.name AS department_name,
        CASE WHEN f.author_user_id IS NULL THEN '已注销成员' ELSE p.personnel_number END AS personnel_number,
        f.message,f.status,f.resolution,f.created_at,f.resolved_at
        FROM organization_feedback f JOIN department_accounts a ON a.id=f.account_id JOIN tenant_persons p ON p.id=a.person_id JOIN organizations d ON d.id=f.department_id
        WHERE f.tenant_id=#{tenant} AND EXISTS(SELECT 1 FROM managed m WHERE m.id=f.department_id)
        <if test="before != null">AND f.id &lt; #{before}</if> ORDER BY f.id DESC LIMIT #{limit}
        </script>
        """)
    List<Feedback> list(@Param("tenant") long tenant,@Param("user") long user,@Param("before") Long before,@Param("limit") int limit);
    @Select("SELECT tenant_id,department_id FROM organization_feedback WHERE id=#{id} FOR UPDATE")
    Scope lock(@Param("id") long id);
    @Update("UPDATE organization_feedback SET status='resolved',resolution=#{resolution},resolved_by_user_id=#{user},resolved_at=now() WHERE id=#{id}")
    void resolve(@Param("id") long id,@Param("user") long user,@Param("resolution") String resolution);
    record Scope(long tenantId,long departmentId) {}
    record Feedback(long id,long tenantId,long departmentId,String departmentName,String personnelNumber,String message,String status,String resolution,OffsetDateTime createdAt,OffsetDateTime resolvedAt) {}
}
