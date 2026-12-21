package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.model.RealNameRequest;
import com.chronocloud.chronoflow.auth.model.RealNameResponses.ResultResponse;
import com.chronocloud.chronoflow.auth.model.RealNameResponses.StartResponse;
import com.chronocloud.chronoflow.auth.service.RealNameService;
import com.chronocloud.chronoflow.common.error.ApiException;
import jakarta.validation.Valid;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class RealNameController {
    private final RealNameService service;

    public RealNameController(RealNameService service) {
        this.service = service;
    }

    @PostMapping("/auth/realname")
    public StartResponse start(@Valid @RequestBody RealNameRequest body) throws Exception {
        return service.start(userId(), body);
    }

    @GetMapping("/auth/realname/result")
    public ResultResponse result() {
        return service.result(userId());
    }

    private long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) return id;
        throw ApiException.unauthorized("Not authenticated");
    }
}
