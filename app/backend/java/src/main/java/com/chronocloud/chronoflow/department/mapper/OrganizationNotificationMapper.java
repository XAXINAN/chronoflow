package com.chronocloud.chronoflow.department.mapper;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;
@Mapper
public interface OrganizationNotificationMapper {
    @Select("<script>SELECT n.id,t.name AS organization_name,d.name AS department_name,n.message,n.created_at,n.read_at FROM organization_notifications n JOIN tenants t ON t.id=n.tenant_id JOIN organizations d ON d.id=n.department_id WHERE n.user_id=#{user} <if test='before != null'>AND n.id &lt; #{before}</if> ORDER BY n.id DESC LIMIT #{limit}</script>")
    List<Notification> list(@Param("user") long user,@Param("before") Long before,@Param("limit") int limit);
    @Update("UPDATE organization_notifications SET read_at=COALESCE(read_at,now()) WHERE id=#{id} AND user_id=#{user}") int markRead(@Param("user") long user,@Param("id") long id);
    record Notification(long id,String organizationName,String departmentName,String message,OffsetDateTime createdAt,OffsetDateTime readAt) {}
}
