package com.chronocloud.chronoflow.platform.controller;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.platform.model.PlatformRequests.ManagerRequest;
import com.chronocloud.chronoflow.platform.model.PlatformRequests.PlatformAdminStatusRequest;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AdminResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AuditPageResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.PageResponse;
import com.chronocloud.chronoflow.platform.service.PlatformManagementService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class PlatformManagementController {
    private final PlatformManagementService service;

    public PlatformManagementController(PlatformManagementService service) {
        this.service = service;
    }

    @GetMapping("/platform/admins")
    public PageResponse<AdminResponse> admins(@RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int size,
            @AuthenticationPrincipal AdminPrincipal admin) {
        return service.adminsPage(page, size, admin);
    }

    @PostMapping("/platform/admins")
    public AdminResponse createAdmin(@Valid @RequestBody ManagerRequest body,
            @AuthenticationPrincipal AdminPrincipal admin) {
        return service.createAdmin(body, admin);
    }

    @PatchMapping("/platform/admins/{adminId}/status")
    public AdminResponse adminStatus(@PathVariable long adminId,
            @Valid @RequestBody PlatformAdminStatusRequest body, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.adminStatus(adminId, body, admin);
    }

    @GetMapping("/platform/audit")
    public AuditPageResponse auditList(@RequestParam(required = false) String action,
            @RequestParam(name = "target_type", required = false) String targetType,
            @RequestParam(name = "target_id", required = false) String targetId,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "100") int size,
            @AuthenticationPrincipal AdminPrincipal admin) {
        return service.auditList(action, targetType, targetId, page, size, admin);
    }
}
