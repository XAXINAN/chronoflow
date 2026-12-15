package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.department.mapper.OrganizationNotificationMapper;
import com.chronocloud.chronoflow.department.service.OrganizationNotificationService;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
@RestController
public class OrganizationNotificationController {
    private final OrganizationNotificationService notifications;
    public OrganizationNotificationController(OrganizationNotificationService notifications){this.notifications=notifications;}
    @GetMapping("/me/organization-notifications") public List<OrganizationNotificationMapper.Notification> list(@AuthenticationPrincipal Long user,@RequestParam(required=false) Long before,@RequestParam(defaultValue="100") int limit){return notifications.list(user,before,limit);}
    @PostMapping("/me/organization-notifications/{id}/read") public Map<String,Boolean> read(@AuthenticationPrincipal Long user,@PathVariable long id){notifications.markRead(user,id);return Map.of("read",true);}
}
