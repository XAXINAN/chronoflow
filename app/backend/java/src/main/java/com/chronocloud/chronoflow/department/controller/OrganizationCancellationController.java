package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.department.service.OrganizationCancellationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
@RestController
public class OrganizationCancellationController {
    private final OrganizationCancellationService service;
    public OrganizationCancellationController(OrganizationCancellationService service){this.service=service;}
    @PostMapping("/platform/organization-recovery/{code}/cancel") public Map<String,Boolean> cancel(@AuthenticationPrincipal AdminPrincipal admin,@PathVariable String code,@Valid @RequestBody Request body){service.cancel(admin,code,body.reason(),body.confirmed());return Map.of("cancelled",true);}
    public record Request(@NotBlank @Size(max=500) String reason,@NotNull Boolean confirmed){}
}
