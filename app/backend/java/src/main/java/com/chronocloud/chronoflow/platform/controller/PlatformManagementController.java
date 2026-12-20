package com.chronocloud.chronoflow.platform.controller;

import com.chronocloud.chronoflow.platform.service.PlatformManagementService;

import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.chronocloud.chronoflow.platform.model.PlatformRequests.*;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@RestController
public class PlatformManagementController {
    private final PlatformManagementService service;
    public PlatformManagementController(PlatformManagementService service) { this.service=service; }
    @GetMapping("/platform/admins")
    public List<Map<String,Object>> admins(@AuthenticationPrincipal AdminPrincipal admin) { return service.admins(admin); }
    @PostMapping("/platform/admins")
    public Map<String,Object> createAdmin(@Valid @RequestBody ManagerRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.createAdmin(body,admin); }
    @PatchMapping("/platform/admins/{adminId}/status")
    public Map<String,Object> adminStatus(@PathVariable long adminId,@Valid @RequestBody PlatformAdminStatusRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.adminStatus(adminId,body,admin); }
    @GetMapping("/platform/audit")
    public Map<String,Object> auditList(@RequestParam(required=false) String action,
            @RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="100") int size,@AuthenticationPrincipal AdminPrincipal admin) { return service.auditList(action,page,size,admin); }
}
