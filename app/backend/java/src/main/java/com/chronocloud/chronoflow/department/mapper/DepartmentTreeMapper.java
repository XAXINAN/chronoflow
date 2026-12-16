package com.chronocloud.chronoflow.department.mapper;
import org.apache.ibatis.annotations.*;
@Mapper
public interface DepartmentTreeMapper {
    @Select("SELECT id,parent_id,name FROM organizations WHERE tenant_id=#{tenant} AND id=#{id} AND deleted_at IS NULL AND NOT disabled FOR UPDATE")
    Department lock(@Param("tenant") long tenant,@Param("id") long id);
    @Select("WITH RECURSIVE tree(id) AS (SELECT id FROM organizations WHERE tenant_id=#{tenant} AND id=#{id} UNION SELECT d.id FROM organizations d JOIN tree t ON d.parent_id=t.id WHERE d.tenant_id=#{tenant} AND d.deleted_at IS NULL) SELECT EXISTS(SELECT 1 FROM tree WHERE id=#{target})")
    boolean isDescendant(@Param("tenant") long tenant,@Param("id") long id,@Param("target") long target);
    @Select("SELECT EXISTS(SELECT 1 FROM organizations WHERE tenant_id=#{tenant} AND parent_id=#{id} AND deleted_at IS NULL)")
    boolean hasChildren(@Param("tenant") long tenant,@Param("id") long id);
    @Update("UPDATE organizations SET parent_id=#{parent,jdbcType=BIGINT},updated_at=now() WHERE tenant_id=#{tenant} AND id=#{id}")
    void move(@Param("tenant") long tenant,@Param("id") long id,@Param("parent") Long parent);
    @Update("UPDATE organizations SET disabled=true,deleted_at=now(),updated_at=now() WHERE tenant_id=#{tenant} AND id=#{id}")
    void delete(@Param("tenant") long tenant,@Param("id") long id);
    @Update("UPDATE organization_content SET deleted=true,updated_at=now() WHERE tenant_id=#{tenant} AND NOT deleted AND id IN (SELECT content_id FROM organization_content_audiences WHERE tenant_id=#{tenant} AND department_id=#{id}) AND NOT EXISTS(SELECT 1 FROM organization_content_audiences a WHERE a.content_id=organization_content.id AND a.department_id<>#{id})")
    void hideExclusiveContent(@Param("tenant") long tenant,@Param("id") long id);
    @Delete("DELETE FROM organization_content_audiences WHERE tenant_id=#{tenant} AND department_id=#{id}")
    void removeAudiences(@Param("tenant") long tenant,@Param("id") long id);
    @Update("UPDATE department_accounts SET status='revoked',user_id=NULL,password_hash=NULL,password_expires_at=NULL,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE tenant_id=#{tenant} AND department_id=#{id}")
    void revokeAccounts(@Param("tenant") long tenant,@Param("id") long id);
    @Insert("INSERT INTO department_audits(actor_user_id,tenant_id,department_id,action,target_id,result,detail) VALUES(#{user},#{tenant},#{department},#{action},#{target},'success',CAST(#{detail} AS jsonb))")
    void audit(@Param("user") long user,@Param("tenant") long tenant,@Param("department") long department,@Param("action") String action,@Param("target") long target,@Param("detail") String detail);
    record Department(long id,Long parentId,String name) {}
}
