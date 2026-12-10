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
    public Map<String,Object> createOrganization(@AuthenticationPrincipal AdminPrincipal admin, @Valid @RequestBody CreateOrganization r) {
        return service.createOrganization(admin, r.name(), r.department_name(), r.personnel_number(), r.initial_password());
    }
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
    public record CreateOrganization(@NotBlank @Size(max=80) String name, @NotBlank @Size(max=80) String department_name,
        @NotBlank @Size(max=40) String personnel_number, @NotBlank @Size(max=72) String initial_password) {}
    public record CreateDepartment(@NotBlank @Size(max=80) String name, @NotBlank @Size(max=40) String personnel_number,
        @NotBlank @Size(max=72) String initial_password) {}
    public record CreateAccount(@NotBlank @Size(max=40) String personnel_number, @NotBlank @Size(max=72) String initial_password, boolean administrator) {}
}
