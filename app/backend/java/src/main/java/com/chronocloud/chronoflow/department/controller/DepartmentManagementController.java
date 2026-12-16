package com.chronocloud.chronoflow.department.controller;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import com.chronocloud.chronoflow.department.service.DepartmentManagementService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class DepartmentManagementController {
    private final DepartmentManagementService service;
    public DepartmentManagementController(DepartmentManagementService service) { this.service = service; }
    @PostMapping("/platform/organizations")
    public Map<String,Object> createOrganization(@AuthenticationPrincipal AdminPrincipal admin, @Valid @RequestBody TenantName r) {
        if(r.department_name()!=null || r.personnel_number()!=null || r.initial_password()!=null) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST,"创建租户不再创建一级部门，请先创建租户并指定租户管理员");
        return service.createEmptyTenant(admin, r.name());
    }
    @PostMapping("/department-admin/organizations/{tenant}/departments")
    public Map<String,Object> createRoot(@AuthenticationPrincipal Long user,@PathVariable long tenant,@Valid @RequestBody CreateDepartment body) { return service.createRootDepartment(user,tenant,body.name(),body.personnel_number(),body.initial_password()); }
    @GetMapping("/department-admin/departments")
    public List<DepartmentManagementMapper.ManagedDepartment> departments(@AuthenticationPrincipal Long user) { return service.managed(user); }
    @PostMapping("/department-admin/organizations/{tenant}/departments/{parent}/children")
    public Map<String,Object> createDepartment(@AuthenticationPrincipal Long user, @PathVariable long tenant, @PathVariable long parent, @Valid @RequestBody CreateDepartment r) {
        return service.createDepartment(user, tenant, parent, r.name(), r.personnel_number(), r.initial_password());
    }
    @GetMapping("/department-admin/organizations/{tenant}/departments/{department}/accounts")
    public List<DepartmentManagementMapper.Account> accounts(@AuthenticationPrincipal Long user, @PathVariable long tenant, @PathVariable long department) { return service.accounts(user, tenant, department); }
    @PostMapping("/department-admin/organizations/{tenant}/departments/{department}/accounts")
    public Map<String,Object> createAccount(@AuthenticationPrincipal Long user, @PathVariable long tenant, @PathVariable long department, @Valid @RequestBody CreateAccount r) {
        return service.createAccount(user, tenant, department, r.personnel_number(), r.initial_password(), r.administrator());
    }
    public record TenantName(@NotBlank @Size(min=2,max=80) String name, String department_name, String personnel_number, String initial_password) {}
    public record CreateDepartment(@NotBlank @Size(max=80) String name, @NotBlank @Size(max=40) String personnel_number,
        @NotBlank @Size(max=72) String initial_password) {}
    public record CreateAccount(@NotBlank @Size(max=40) String personnel_number, @NotBlank @Size(max=72) String initial_password, boolean administrator) {}
}
