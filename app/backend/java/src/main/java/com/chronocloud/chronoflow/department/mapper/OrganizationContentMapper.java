package com.chronocloud.chronoflow.department.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
public interface OrganizationContentMapper {
    @Options(flushCache=Options.FlushCachePolicy.TRUE, useCache=false)
    @Select(value="INSERT INTO organization_content(tenant_id,kind,title,notes,scheduled_at,creator_user_id) VALUES(#{tenant},#{kind},#{title},#{notes,jdbcType=VARCHAR},#{time,jdbcType=TIMESTAMP_WITH_TIMEZONE},#{user}) RETURNING id",affectData=true)
    long create(@Param("tenant") long tenant,@Param("kind") String kind,@Param("title") String title,@Param("notes") String notes,@Param("time") OffsetDateTime time,@Param("user") long user);
    @Insert("INSERT INTO organization_content_audiences(tenant_id,content_id,department_id) VALUES(#{tenant},#{content},#{department})")
    void addAudience(@Param("tenant") long tenant,@Param("content") long content,@Param("department") long department);
    @Select("SELECT id,tenant_id,kind,title,notes,scheduled_at,created_at,updated_at FROM organization_content WHERE id=#{content} AND tenant_id=#{tenant} AND NOT deleted FOR UPDATE")
    Content lock(@Param("tenant") long tenant,@Param("content") long content);
    @Select("SELECT department_id FROM organization_content_audiences WHERE tenant_id=#{tenant} AND content_id=#{content} ORDER BY department_id")
    List<Long> audience(@Param("tenant") long tenant,@Param("content") long content);
    @Update("UPDATE organization_content SET kind=#{kind},title=#{title},notes=#{notes,jdbcType=VARCHAR},scheduled_at=#{time,jdbcType=TIMESTAMP_WITH_TIMEZONE},updated_at=now() WHERE id=#{content}")
    void update(@Param("content") long content,@Param("kind") String kind,@Param("title") String title,@Param("notes") String notes,@Param("time") OffsetDateTime time);
    @Delete("DELETE FROM organization_content_audiences WHERE content_id=#{content}")
    void clearAudience(@Param("content") long content);
    @Update("UPDATE organization_content SET deleted=true,updated_at=now() WHERE id=#{content}")
    void delete(@Param("content") long content);
    @Select("""
        <script>
        WITH RECURSIVE managed(id) AS (
          SELECT a.department_id FROM department_accounts a JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled
          JOIN organizations d ON d.id=a.department_id AND NOT d.disabled JOIN tenants t ON t.id=a.tenant_id AND NOT t.disabled
          WHERE a.tenant_id=#{tenant} AND a.user_id=#{user} AND a.status='active' AND a.role IN ('admin','primary')
          UNION SELECT d.id FROM tenant_administrator_identities ta JOIN tenants tt ON tt.id=ta.tenant_id JOIN tenant_persons tp ON tp.id=ta.person_id JOIN organizations d ON d.tenant_id=ta.tenant_id WHERE ta.tenant_id=#{tenant} AND ta.user_id=#{user} AND ta.status='active' AND NOT tt.disabled AND tt.cancelled_at IS NULL AND NOT tp.disabled AND NOT d.disabled AND d.deleted_at IS NULL
          UNION SELECT d.id FROM organizations d JOIN managed m ON d.parent_id=m.id WHERE d.tenant_id=#{tenant} AND NOT d.disabled
        )
        SELECT c.id,c.tenant_id,c.kind,c.title,c.notes,c.scheduled_at,c.created_at,c.updated_at
        FROM organization_content c WHERE c.tenant_id=#{tenant} AND NOT c.deleted
        AND EXISTS(SELECT 1 FROM organization_content_audiences a WHERE a.content_id=c.id)
        AND NOT EXISTS(SELECT 1 FROM organization_content_audiences a WHERE a.content_id=c.id AND NOT EXISTS(SELECT 1 FROM managed m WHERE m.id=a.department_id))
        <if test="before != null">AND c.id &lt; #{before}</if> ORDER BY c.id DESC LIMIT #{limit}
        </script>
        """)
    List<Content> byScope(@Param("tenant") long tenant,@Param("user") long user,@Param("before") Long before,@Param("limit") int limit);
    @Select("""
        <script>
        SELECT DISTINCT c.id,c.tenant_id,t.name AS organization_name,c.kind,c.title,c.notes,c.scheduled_at,c.created_at,c.updated_at,
            EXISTS(SELECT 1 FROM organization_todo_completions x WHERE x.content_id=c.id AND x.user_id=#{user}) AS completed
        FROM organization_content c
        JOIN tenants t ON t.id=c.tenant_id AND NOT t.disabled AND NOT t.is_legacy
        JOIN organization_content_audiences v ON v.content_id=c.id AND v.tenant_id=c.tenant_id
        JOIN organizations d ON d.id=v.department_id AND d.tenant_id=v.tenant_id AND NOT d.disabled
        JOIN department_accounts a ON a.tenant_id=v.tenant_id AND a.department_id=v.department_id AND a.status='active' AND a.user_id=#{user}
        JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled
        WHERE NOT c.deleted <if test="before != null">AND c.id &lt; #{before}</if> ORDER BY c.id DESC LIMIT #{limit}
        </script>
        """)
    List<VisibleContent> visible(@Param("user") long user,@Param("before") Long before,@Param("limit") int limit);
    @Select("SELECT tenant_id FROM organization_content WHERE id=#{content} AND NOT deleted")
    Long tenantForContent(@Param("content") long content);
    @Select("""
        SELECT EXISTS(SELECT 1 FROM organization_content c JOIN tenants t ON t.id=c.tenant_id AND NOT t.disabled AND NOT t.is_legacy
        JOIN organization_content_audiences v ON v.content_id=c.id AND v.tenant_id=c.tenant_id
        JOIN organizations d ON d.id=v.department_id AND NOT d.disabled
        JOIN department_accounts a ON a.tenant_id=v.tenant_id AND a.department_id=v.department_id AND a.status='active' AND a.user_id=#{user}
        JOIN tenant_persons p ON p.id=a.person_id AND NOT p.disabled
        WHERE c.id=#{content} AND c.kind='todo' AND NOT c.deleted)
        """)
    boolean canComplete(@Param("user") long user,@Param("content") long content);
    @Insert("INSERT INTO organization_todo_completions(content_id,user_id) VALUES(#{content},#{user}) ON CONFLICT DO NOTHING")
    void complete(@Param("content") long content,@Param("user") long user);
    @Delete("DELETE FROM organization_todo_completions WHERE content_id=#{content} AND user_id=#{user}")
    void uncomplete(@Param("content") long content,@Param("user") long user);
    record Content(long id,long tenantId,String kind,String title,String notes,OffsetDateTime scheduledAt,OffsetDateTime createdAt,OffsetDateTime updatedAt) {}
    record VisibleContent(long id,long tenantId,String organizationName,String kind,String title,String notes,OffsetDateTime scheduledAt,OffsetDateTime createdAt,OffsetDateTime updatedAt,boolean completed) {}
}
