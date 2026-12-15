package com.chronocloud.chronoflow.tenant.controller;

import com.chronocloud.chronoflow.tenant.service.TenantMembershipService;

import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.chronocloud.chronoflow.tenant.model.MembershipRequests.*;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@RestController
public class TenantMembershipController {
    private final TenantMembershipService service;
    public TenantMembershipController(TenantMembershipService service) { this.service=service; }
    @GetMapping("/tenant/memberships")
    public Map<String,Object> list(@RequestParam(required=false) Long organization_id, @RequestParam(required=false) Long person_id,
            @RequestParam(defaultValue="all") String role, @RequestParam(defaultValue="1") int page,
            @RequestParam(defaultValue="50") int size, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.list(organization_id,person_id,role,page,size,admin);
    }
    @PostMapping("/tenant/memberships")
    public Map<String,Object> add(@Valid @RequestBody MembershipRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.add(body,admin); }
    @PatchMapping("/tenant/memberships/{membershipId}")
    public Map<String,Object> update(@PathVariable long membershipId,@Valid @RequestBody MembershipPatchRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.update(membershipId,body,admin); }
    @DeleteMapping("/tenant/memberships/{membershipId}")
    public Map<String,Boolean> remove(@PathVariable long membershipId,@AuthenticationPrincipal AdminPrincipal admin) { return service.remove(membershipId,admin); }
    @GetMapping("/tenant/join-requests")
    public Map<String,Object> requests(@RequestParam(defaultValue="pending") String status,@RequestParam(defaultValue="1") int page,
            @RequestParam(defaultValue="50") int size,@AuthenticationPrincipal AdminPrincipal admin) { return service.requests(status,page,size,admin); }
    @PostMapping("/tenant/join-requests/{requestId}/approve")
    public Map<String,Object> approve(@PathVariable long requestId,@Valid @RequestBody(required=false) ReviewRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.approve(requestId,body,admin); }
    @PostMapping("/tenant/join-requests/{requestId}/reject")
    public Map<String,Object> reject(@PathVariable long requestId,@Valid @RequestBody(required=false) ReviewRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.reject(requestId,body,admin); }
}
