package com.chronocloud.chronoflow.department.controller;

import com.chronocloud.chronoflow.department.mapper.OrganizationContentMapper;
import com.chronocloud.chronoflow.department.service.OrganizationContentService;
import com.chronocloud.chronoflow.department.service.DepartmentPage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class OrganizationContentController {
    private final OrganizationContentService service;
    public OrganizationContentController(OrganizationContentService service) { this.service=service; }
    @GetMapping("/department-admin/organizations/{tenant}/content")
    public List<OrganizationContentService.Managed> managed(@AuthenticationPrincipal Long user,@PathVariable long tenant,@RequestParam(required=false) Long before,@RequestParam(defaultValue="100") int limit) { return service.managed(user,tenant,new DepartmentPage(before,limit)); }
    @PostMapping("/department-admin/organizations/{tenant}/content")
    public Map<String,Long> create(@AuthenticationPrincipal Long user,@PathVariable long tenant,@Valid @RequestBody Draft body) { return Map.of("id",service.create(user,tenant,body.domain())); }
    @PutMapping("/department-admin/organizations/{tenant}/content/{id}")
    public Map<String,Boolean> update(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long id,@Valid @RequestBody Draft body) { service.update(user,tenant,id,body.domain()); return Map.of("updated",true); }
    @DeleteMapping("/department-admin/organizations/{tenant}/content/{id}")
    public Map<String,Boolean> delete(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long id) { service.delete(user,tenant,id); return Map.of("deleted",true); }
    @GetMapping("/me/organization-content")
    public List<OrganizationContentMapper.VisibleContent> visible(@AuthenticationPrincipal Long user,@RequestParam(required=false) Long before,@RequestParam(defaultValue="100") int limit) { return service.visible(user,new DepartmentPage(before,limit)); }
    @PutMapping("/me/organization-content/{id}/completion")
    public Map<String,Boolean> completion(@AuthenticationPrincipal Long user,@PathVariable long id,@Valid @RequestBody Completion body) { service.completion(user,id,body.completed()); return Map.of("completed",body.completed()); }
    public record Draft(@NotBlank @Pattern(regexp="event|todo") String kind,@NotBlank @Size(max=300) String title,@Size(max=10000) String notes,OffsetDateTime scheduled_at,@NotEmpty @Size(max=200) List<@NotNull @Positive Long> department_ids) {
        OrganizationContentService.Draft domain() { return new OrganizationContentService.Draft(kind,title,notes,scheduled_at,department_ids); }
    }
    public record Completion(@NotNull Boolean completed) {}
}
