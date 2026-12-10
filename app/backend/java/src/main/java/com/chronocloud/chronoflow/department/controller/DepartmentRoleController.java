package com.chronocloud.chronoflow.department.controller;

import com.chronocloud.chronoflow.department.service.DepartmentRoleService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/department-admin/organizations/{tenant}/departments/{department}")
public class DepartmentRoleController {
    private final DepartmentRoleService service;
    public DepartmentRoleController(DepartmentRoleService service) { this.service=service; }
    @PatchMapping("/accounts/{account}/administrator")
    public Map<String,Boolean> administrator(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@PathVariable long account,@Valid @RequestBody Administrator body) {
        service.setAdministrator(user,tenant,department,account,body.administrator()); return Map.of("updated",true);
    }
    @PostMapping("/primary-transfer/{successor}/request-code")
    public Map<String,String> requestTransfer(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@PathVariable long successor,HttpServletRequest request) {
        return service.requestTransfer(user,tenant,department,successor,request.getRemoteAddr());
    }
    @PostMapping("/primary-transfer/{successor}")
    public Map<String,Boolean> transfer(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@PathVariable long successor,@Valid @RequestBody Code body) {
        service.transfer(user,tenant,department,successor,body.code()); return Map.of("transferred",true);
    }
    public record Administrator(@NotNull Boolean administrator) {}
    public record Code(@NotBlank @Size(max=16) String code) {}
}
