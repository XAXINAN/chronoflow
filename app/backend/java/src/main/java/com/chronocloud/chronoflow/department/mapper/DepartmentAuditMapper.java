package com.chronocloud.chronoflow.department.mapper;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;
@Mapper
public interface DepartmentAuditMapper {
    @Select("<script>SELECT a.id,a.actor_user_id,a.actor_admin_id,a.department_id,d.name AS department_name,a.action,a.target_id,a.result,a.detail::text AS detail,a.created_at FROM department_audits a JOIN organizations d ON d.id=a.department_id WHERE a.tenant_id=#{tenant} <if test='before != null'>AND a.id &lt; #{before}</if> ORDER BY a.id DESC LIMIT #{limit}</script>")
    List<Audit> list(@Param("tenant") long tenant,@Param("before") Long before,@Param("limit") int limit);
    @Select("""
        <script>
        WITH RECURSIVE managed(id) AS (
          SELECT a.department_id FROM department_accounts a JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled
          JOIN organizations d ON d.id=a.department_id AND NOT d.disabled JOIN tenants t ON t.id=a.tenant_id AND NOT t.disabled
          WHERE a.tenant_id=#{tenant} AND a.user_id=#{user} AND a.status='active' AND a.role IN ('admin','primary')
          UNION SELECT d.id FROM tenant_administrator_identities ta JOIN tenants tt ON tt.id=ta.tenant_id JOIN tenant_persons tp ON tp.id=ta.person_id JOIN organizations d ON d.tenant_id=ta.tenant_id WHERE ta.tenant_id=#{tenant} AND ta.user_id=#{user} AND ta.status='active' AND NOT tt.disabled AND tt.cancelled_at IS NULL AND NOT tp.disabled AND NOT d.disabled AND d.deleted_at IS NULL
          UNION SELECT d.id FROM organizations d JOIN managed m ON d.parent_id=m.id WHERE d.tenant_id=#{tenant}
        )
        SELECT a.id,a.actor_user_id,a.actor_admin_id,a.department_id,d.name AS department_name,a.action,a.target_id,a.result,a.detail::text AS detail,a.created_at
        FROM department_audits a JOIN organizations d ON d.id=a.department_id JOIN managed m ON m.id=a.department_id WHERE a.tenant_id=#{tenant} <if test="before != null">AND a.id &lt; #{before}</if> ORDER BY a.id DESC LIMIT #{limit}
        </script>
        """)
    List<Audit> forManager(@Param("tenant") long tenant,@Param("user") long user,@Param("before") Long before,@Param("limit") int limit);
    record Audit(long id,Long actorUserId,Long actorAdminId,long departmentId,String departmentName,String action,Long targetId,String result,String detail,OffsetDateTime createdAt) {}
}
