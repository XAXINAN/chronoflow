package com.chronocloud.chronoflow.tenant.controller;

import com.chronocloud.chronoflow.tenant.service.TenantOrganizationService;

import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.tenant.model.OrganizationRequests.CreateRequest;
import com.chronocloud.chronoflow.tenant.model.OrganizationRequests.PatchRequest;
import com.chronocloud.chronoflow.tenant.model.OrganizationRequests.StatusRequest;

@RestController
public class TenantOrganizationController {
    private final TenantOrganizationService service;
    public TenantOrganizationController(TenantOrganizationService service) { this.service = service; }

    @GetMapping("/tenant/orgs")
    public Map<String,Object> list(@AuthenticationPrincipal AdminPrincipal admin) { return service.list(admin); }
    @PostMapping("/tenant/orgs")
    public Map<String,Object> create(@Valid @RequestBody CreateRequest body, @AuthenticationPrincipal AdminPrincipal admin) { return service.create(body, admin); }
    @PatchMapping("/tenant/orgs/{orgId}")
    public Map<String,Object> update(@PathVariable long orgId, @Valid @RequestBody PatchRequest body, @AuthenticationPrincipal AdminPrincipal admin) { return service.update(orgId, body, admin); }
    @PatchMapping("/tenant/orgs/{orgId}/status")
    public Map<String,Object> status(@PathVariable long orgId, @Valid @RequestBody StatusRequest body, @AuthenticationPrincipal AdminPrincipal admin) { return service.status(orgId, body, admin); }

}
