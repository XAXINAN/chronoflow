package com.chronocloud.chronoflow.platform.controller;

import com.chronocloud.chronoflow.platform.service.PlatformTenantService;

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
public class PlatformTenantController {
    private final PlatformTenantService service;
    public PlatformTenantController(PlatformTenantService service) { this.service=service; }
    @GetMapping("/platform/tenants")
    public Map<String,Object> tenants(@RequestParam(required=false) String q,@RequestParam(defaultValue="all") String status,
            @RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="50") int size,@AuthenticationPrincipal AdminPrincipal admin) { return service.tenants(q,status,page,size,admin); }
    @PostMapping("/platform/tenants")
    public Map<String,Object> createTenant(@Valid @RequestBody TenantRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.createTenant(body,admin); }
    @GetMapping("/platform/tenants/{tenantId}")
    public Map<String,Object> tenantDetail(@PathVariable long tenantId,@AuthenticationPrincipal AdminPrincipal admin) { return service.tenantDetail(tenantId,admin); }
    @PatchMapping("/platform/tenants/{tenantId}/status")
    public Map<String,Object> tenantStatus(@PathVariable long tenantId,@Valid @RequestBody TenantStatusRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.tenantStatus(tenantId,body,admin); }
    @PostMapping("/platform/tenants/{tenantId}/admin")
    public Map<String,Object> assignTenantAdmin(@PathVariable long tenantId,@Valid @RequestBody FirstAdminRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.assignTenantAdmin(tenantId,body,admin); }
    @GetMapping("/platform/admins")
    public List<Map<String,Object>> admins(@AuthenticationPrincipal AdminPrincipal admin) { return service.admins(admin); }
    @PostMapping("/platform/admins")
    public Map<String,Object> createAdmin(@Valid @RequestBody ManagerRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.createAdmin(body,admin); }
    @PatchMapping("/platform/admins/{adminId}/status")
    public Map<String,Object> adminStatus(@PathVariable long adminId,@Valid @RequestBody PlatformAdminStatusRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.adminStatus(adminId,body,admin); }
    @GetMapping("/platform/audit")
    public Map<String,Object> auditList(@RequestParam(required=false) Long tenant_id,@RequestParam(required=false) String action,
            @RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="100") int size,@AuthenticationPrincipal AdminPrincipal admin) { return service.auditList(tenant_id,action,page,size,admin); }
}
