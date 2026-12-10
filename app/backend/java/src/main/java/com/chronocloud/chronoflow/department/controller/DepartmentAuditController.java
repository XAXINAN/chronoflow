package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.department.mapper.DepartmentAuditMapper;
import com.chronocloud.chronoflow.department.service.DepartmentAuditService;
import com.chronocloud.chronoflow.department.service.DepartmentPage;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
@RestController
public class DepartmentAuditController {
    private final DepartmentAuditService service;
    public DepartmentAuditController(DepartmentAuditService service){this.service=service;}
    @GetMapping("/department-admin/organizations/{tenant}/audit") public List<DepartmentAuditMapper.Audit> manager(@AuthenticationPrincipal Long user,@PathVariable long tenant,@RequestParam(required=false) Long before,@RequestParam(defaultValue="100") int limit){return service.forManager(user,tenant,new DepartmentPage(before,limit));}
    @GetMapping("/platform/organization-recovery/{code}/audit") public List<DepartmentAuditMapper.Audit> platform(@AuthenticationPrincipal AdminPrincipal admin,@PathVariable String code,@RequestParam(required=false) Long before,@RequestParam(defaultValue="100") int limit){return service.forPlatform(admin,code,new DepartmentPage(before,limit));}
}
