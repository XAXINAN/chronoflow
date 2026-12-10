package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.department.mapper.OrganizationFeedbackMapper;
import com.chronocloud.chronoflow.department.service.OrganizationFeedbackService;
import com.chronocloud.chronoflow.department.service.DepartmentPage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
@RestController
public class OrganizationFeedbackController {
    private final OrganizationFeedbackService service;
    public OrganizationFeedbackController(OrganizationFeedbackService service) { this.service=service; }
    @PostMapping("/me/organization-feedback")
    public Map<String,Long> create(@AuthenticationPrincipal Long user,@Valid @RequestBody Create body) { return Map.of("id",service.create(user,body.account_id(),body.message())); }
    @GetMapping("/department-admin/organizations/{tenant}/feedback")
    public List<OrganizationFeedbackMapper.Feedback> list(@AuthenticationPrincipal Long user,@PathVariable long tenant,@RequestParam(required=false) Long before,@RequestParam(defaultValue="100") int limit) { return service.list(user,tenant,new DepartmentPage(before,limit)); }
    @PostMapping("/department-admin/organizations/{tenant}/feedback/{id}/resolve")
    public Map<String,Boolean> resolve(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long id,@Valid @RequestBody Resolution body) { service.resolve(user,tenant,id,body.resolution()); return Map.of("resolved",true); }
    public record Create(@Positive long account_id,@NotBlank @Size(max=4000) String message) {}
    public record Resolution(@NotBlank @Size(max=2000) String resolution) {}
}
