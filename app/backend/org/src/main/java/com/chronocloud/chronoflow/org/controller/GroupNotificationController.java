package com.chronocloud.chronoflow.org.controller;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.OkResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.org.model.GroupResponses.NotificationView;
import com.chronocloud.chronoflow.org.service.GroupNotificationService;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/groups/notifications")
public class GroupNotificationController {
    private final GroupNotificationService service;

    public GroupNotificationController(GroupNotificationService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<NotificationView>> list(
            @RequestParam(defaultValue = "false") boolean unread_only,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<NotificationView> page = service.list(userId(), unread_only, limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    @PostMapping("/{notificationId}/read")
    public OkResponse markRead(@PathVariable long notificationId) {
        service.markRead(userId(), notificationId);
        return new OkResponse(true);
    }

    @PostMapping("/read-all")
    public OkResponse markAllRead() {
        service.markAllRead(userId());
        return new OkResponse(true);
    }

    private static long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long id)) {
            throw ApiException.unauthorized("Missing bearer token");
        }
        return id;
    }
}
