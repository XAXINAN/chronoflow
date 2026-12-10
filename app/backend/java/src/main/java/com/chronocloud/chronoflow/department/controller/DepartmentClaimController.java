package com.chronocloud.chronoflow.department.controller;

import com.chronocloud.chronoflow.department.service.DepartmentClaimService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class DepartmentClaimController {
    private final DepartmentClaimService service;
    public DepartmentClaimController(DepartmentClaimService service) { this.service = service; }

    @GetMapping("/me/department-accounts")
    public java.util.List<com.chronocloud.chronoflow.department.mapper.DepartmentClaimMapper.Identity> identities(@AuthenticationPrincipal Long user) { return service.identities(user); }

    @PostMapping("/me/department-accounts/claim")
    public Map<String, Boolean> claim(@AuthenticationPrincipal Long user, @Valid @RequestBody ClaimRequest body, HttpServletRequest request) {
        service.claim(user, body.organization_id(), body.department_id(), body.personnel_number(), body.password(), request.getRemoteAddr());
        return Map.of("claimed", true);
    }

    public record ClaimRequest(@NotBlank @Size(max=20) String organization_id,
                               @Positive long department_id,
                               @NotBlank @Size(max=40) String personnel_number,
                               @NotBlank @Size(max=72) String password) {}
}
