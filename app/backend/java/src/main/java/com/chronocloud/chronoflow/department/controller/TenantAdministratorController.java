package com.chronocloud.chronoflow.department.controller;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.department.service.TenantAdministratorService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class TenantAdministratorController {
    private final TenantAdministratorService service;
    public TenantAdministratorController(TenantAdministratorService service){this.service=service;}
    @GetMapping("/platform/tenants/{tenant}/claimable-administrators")
    public Object administrators(@AuthenticationPrincipal AdminPrincipal admin,@PathVariable long tenant){return service.administrators(admin,tenant);}
    @PostMapping("/platform/tenants/{tenant}/claimable-administrators")
    public Map<String,Long> create(@AuthenticationPrincipal AdminPrincipal admin,@PathVariable long tenant,@Valid @RequestBody Create body){return Map.of("id",service.create(admin,tenant,body.personnel_number(),body.initial_password()));}
    @PostMapping("/platform/tenants/{tenant}/claimable-administrators/{id}/revoke")
    public Map<String,Boolean> revoke(@AuthenticationPrincipal AdminPrincipal admin,@PathVariable long tenant,@PathVariable long id,@Valid @RequestBody Reason body){service.revoke(admin,tenant,id,body.reason());return Map.of("revoked",true);}
    @GetMapping("/me/tenant-administrators")
    public Object identities(@AuthenticationPrincipal Long user){return service.identities(user);}
    @PostMapping("/me/tenant-administrators/claim")
    public Map<String,Boolean> claim(@AuthenticationPrincipal Long user,@Valid @RequestBody Claim body,HttpServletRequest request){service.claim(user,body.tenant_code(),body.personnel_number(),body.password(),request.getRemoteAddr());return Map.of("claimed",true);}
    record Reason(@NotBlank @Size(max=500) String reason) {}
    record Create(@NotBlank @Size(max=40) String personnel_number,@NotBlank @Size(max=72) String initial_password) {}
    record Claim(@NotBlank @Size(max=20) String tenant_code,@NotBlank @Size(max=40) String personnel_number,@NotBlank @Size(max=72) String password) {}
}
