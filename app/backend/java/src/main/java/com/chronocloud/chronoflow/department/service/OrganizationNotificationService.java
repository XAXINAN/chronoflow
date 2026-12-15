package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.department.mapper.OrganizationNotificationMapper;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * 站内通知的读取与已读标记。
 *
 * <p>此前控制器直接注入 MyBatis mapper，分页校验与「未找到」语义都散落在控制器里，
 * 且控制器依赖持久层类型。这里把业务规则收进服务层，控制器只做协议转换；
 * 响应仍复用 mapper 记录类型，与部门审计等既有接口保持一致。
 */
@Service
public class OrganizationNotificationService {
    private final OrganizationNotificationMapper mapper;

    public OrganizationNotificationService(OrganizationNotificationMapper mapper) {
        this.mapper = mapper;
    }

    public List<OrganizationNotificationMapper.Notification> list(long user, Long before, int limit) {
        DepartmentPage page = new DepartmentPage(before, limit);
        return mapper.list(user, page.before(), page.limit());
    }

    public void markRead(long user, long id) {
        if (mapper.markRead(user, id) == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "通知不存在");
    }
}
