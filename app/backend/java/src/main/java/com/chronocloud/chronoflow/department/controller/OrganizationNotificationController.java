package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.department.mapper.OrganizationNotificationMapper;
import com.chronocloud.chronoflow.department.service.DepartmentPage;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
@RestController
public class OrganizationNotificationController {
    private final OrganizationNotificationMapper mapper;
    public OrganizationNotificationController(OrganizationNotificationMapper mapper){this.mapper=mapper;}
    @GetMapping("/me/organization-notifications") public List<OrganizationNotificationMapper.Notification> list(@AuthenticationPrincipal Long user,@RequestParam(required=false) Long before,@RequestParam(defaultValue="100") int limit){var page=new DepartmentPage(before,limit);return mapper.list(user,page.before(),page.limit());}
    @PostMapping("/me/organization-notifications/{id}/read") public Map<String,Boolean> read(@AuthenticationPrincipal Long user,@PathVariable long id){if(mapper.markRead(user,id)==0)throw new ResponseStatusException(HttpStatus.NOT_FOUND,"通知不存在");return Map.of("read",true);}
}
