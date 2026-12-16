package com.chronocloud.chronoflow.department.mapper;
import org.apache.ibatis.annotations.*;
@Mapper
public interface PlatformRecoveryMapper {
    @Select("SELECT count(*) FROM organizations d JOIN tenants t ON t.id=d.tenant_id WHERE t.code=#{code} AND d.parent_id IS NULL AND NOT d.disabled AND d.deleted_at IS NULL") int rootCount(@Param("code") String code);
    @Select("SELECT t.id AS tenant_id,t.code,t.name AS organization_name,d.id AS department_id,d.name AS department_name,COALESCE(d.public_department_id,d.id) AS public_department_id FROM tenants t JOIN organizations d ON d.tenant_id=t.id AND d.parent_id IS NULL AND NOT d.disabled AND d.deleted_at IS NULL WHERE t.code=#{code} AND t.department_model AND NOT t.disabled")
    Root root(@Param("code") String code);
    @Select("SELECT id FROM tenants WHERE code=#{code} AND department_model") Long tenantId(@Param("code") String code);
    record Root(long tenantId,String code,String organizationName,long departmentId,String departmentName,long publicDepartmentId){}
}
