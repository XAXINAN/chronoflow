package com.chronocloud.chronoflow.tenant.controller;

import com.chronocloud.chronoflow.tenant.service.TenantPersonService;

import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.chronocloud.chronoflow.tenant.model.PersonRequests.*;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@RestController
public class TenantPersonController {
    private final TenantPersonService service;
    public TenantPersonController(TenantPersonService service) { this.service=service; }
    @GetMapping("/tenant/persons")
    public Map<String,Object> list(@RequestParam(required=false) String q, @RequestParam(required=false) Long organization_id,
            @RequestParam(defaultValue="all") String binding, @RequestParam(defaultValue="1") int page,
            @RequestParam(defaultValue="50") int size, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.list(q,organization_id,binding,page,size,admin);
    }
    @GetMapping("/tenant/persons/{personId}")
    public Map<String,Object> detail(@PathVariable long personId,@AuthenticationPrincipal AdminPrincipal admin) { return service.detail(personId,admin); }
    @PostMapping("/tenant/persons")
    public Map<String,Object> create(@Valid @RequestBody PersonRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.create(body,admin); }
    @PatchMapping("/tenant/persons/{personId}")
    public Map<String,Object> update(@PathVariable long personId,@Valid @RequestBody PersonPatchRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.update(personId,body,admin); }
    @GetMapping("/tenant/persons/export")
    public Map<String,String> export(@AuthenticationPrincipal AdminPrincipal admin) { return service.export(admin); }
    @PostMapping("/tenant/persons/import/preview")
    public Map<String,Object> previewImport(@Valid @RequestBody ImportRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.previewImport(body,admin); }
    @PostMapping("/tenant/persons/import")
    public Map<String,Object> commitImport(@Valid @RequestBody ImportRequest body,@AuthenticationPrincipal AdminPrincipal admin) { return service.commitImport(body,admin); }
}
