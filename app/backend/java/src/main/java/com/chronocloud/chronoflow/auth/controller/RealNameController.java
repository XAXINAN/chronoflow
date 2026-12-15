package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.model.RealNameRequest;
import com.chronocloud.chronoflow.auth.service.RealNameService;

import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class RealNameController {
    private final RealNameService service;
    public RealNameController(RealNameService service) { this.service=service; }
    @PostMapping("/auth/realname")
    public Map<String,Object> start(@Valid @RequestBody RealNameRequest body) throws Exception { return service.start(userId(),body); }
    @GetMapping("/auth/realname/result")
    public Map<String,Object> result() { return service.result(userId()); }
    private long userId() {
        var auth=SecurityContextHolder.getContext().getAuthentication();
        if(auth!=null && auth.getPrincipal() instanceof Long id) return id;
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Not authenticated");
    }
}
