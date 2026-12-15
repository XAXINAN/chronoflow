package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.department.service.DepartmentRecoveryService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
@RestController
public class DepartmentRecoveryController {
    private final DepartmentRecoveryService service;
    public DepartmentRecoveryController(DepartmentRecoveryService service){this.service=service;}
    @PostMapping("/department-admin/organizations/{tenant}/departments/{department}/primary-recovery/{successor}/request-code")
    public Map<String,String> request(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@PathVariable long successor,@Valid @RequestBody Reason body,HttpServletRequest request){return service.request(user,tenant,department,successor,body.reason(),request.getRemoteAddr());}
    @PostMapping("/department-admin/organizations/{tenant}/departments/{department}/primary-recovery/{successor}")
    public Map<String,Boolean> recover(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@PathVariable long successor,@Valid @RequestBody Recover body){service.recover(user,tenant,department,successor,body.reason(),body.code(),body.confirmed());return Map.of("recovered",true);}
    @GetMapping("/platform/organization-recovery/{code}")
    public Map<String,Object> rootDetails(@AuthenticationPrincipal AdminPrincipal admin,@PathVariable String code){return service.rootDetails(admin,code);}
    @PostMapping("/platform/organizations/{tenant}/departments/{department}/recovery-admin")
    public Map<String,Long> createAdministrator(@AuthenticationPrincipal AdminPrincipal admin,@PathVariable long tenant,@PathVariable long department,@Valid @RequestBody CreateAdmin body){return Map.of("account_id",service.createRootAdministrator(admin,tenant,department,body.personnel_number(),body.initial_password(),body.reason(),body.confirmed()));}
    @PostMapping("/platform/organizations/{tenant}/departments/{department}/primary-recovery/{successor}")
    public Map<String,Boolean> root(@AuthenticationPrincipal AdminPrincipal admin,@PathVariable long tenant,@PathVariable long department,@PathVariable long successor,@Valid @RequestBody RootRecover body){service.recoverRoot(admin,tenant,department,successor,body.reason(),body.confirmed());return Map.of("recovered",true);}
    public record Reason(@NotBlank @Size(max=500) String reason){}
    public record Recover(@NotBlank @Size(max=500) String reason,@NotBlank @Size(max=16) String code,@NotNull Boolean confirmed){}
    public record CreateAdmin(@NotBlank @Size(max=40) String personnel_number,@NotBlank @Size(max=72) String initial_password,@NotBlank @Size(max=500) String reason,@NotNull Boolean confirmed){}
    public record RootRecover(@NotBlank @Size(max=500) String reason,@NotNull Boolean confirmed){}
}
