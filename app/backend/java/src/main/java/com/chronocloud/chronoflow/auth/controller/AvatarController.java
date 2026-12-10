package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.service.AvatarService;

import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.model.AvatarRequests.UploadRequest;
import com.chronocloud.chronoflow.auth.model.AvatarRequests.CompleteRequest;

@RestController
public class AvatarController {
    private final AvatarService service;
    public AvatarController(AvatarService service) { this.service=service; }
    @PostMapping("/auth/profile/avatar/upload-url")
    public Map<String,Object> start(@Valid @RequestBody UploadRequest body) { return service.start(userId(), body); }
    @PostMapping("/auth/profile/avatar/complete")
    public Map<String,Object> complete(@Valid @RequestBody CompleteRequest body) { return service.complete(userId(), body); }
    @DeleteMapping("/auth/profile/avatar")
    public Map<String,Object> delete() { return service.delete(userId()); }
    private long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) return id;
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Not authenticated");
    }
}
