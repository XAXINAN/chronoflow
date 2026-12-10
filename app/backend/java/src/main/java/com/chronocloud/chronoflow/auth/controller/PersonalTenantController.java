package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.service.PersonalTenantService;

import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import com.chronocloud.chronoflow.auth.model.PersonalTenantRequests.LookupRequest;
import com.chronocloud.chronoflow.auth.model.PersonalTenantRequests.JoinRequest;

@RestController
public class PersonalTenantController {
    private final PersonalTenantService service;
    public PersonalTenantController(PersonalTenantService service) { this.service=service; }

    @PostMapping("/me/tenants/lookup")
    public Map<String,Object> lookup(@Valid @RequestBody LookupRequest body, @AuthenticationPrincipal Long userId) { return service.lookup(body,userId); }
    @PostMapping("/me/tenants/join")
    public Map<String,Object> join(@Valid @RequestBody JoinRequest body, @AuthenticationPrincipal Long userId) { return service.join(body,userId); }
    @GetMapping("/me/tenants")
    public List<Map<String,Object>> mine(@AuthenticationPrincipal Long userId) { return service.mine(userId); }
    @GetMapping("/me/tenants/requests")
    public List<Map<String,Object>> requests(@AuthenticationPrincipal Long userId) { return service.requests(userId); }
    @PostMapping("/me/tenants/requests/{requestId}/withdraw")
    public Map<String,Object> withdraw(@PathVariable long requestId,@AuthenticationPrincipal Long userId) { return service.withdraw(requestId,userId); }
}
