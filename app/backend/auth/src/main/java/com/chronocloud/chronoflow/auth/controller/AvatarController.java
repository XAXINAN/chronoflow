package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.model.AvatarRequests.CompleteRequest;
import com.chronocloud.chronoflow.auth.model.AvatarRequests.UploadRequest;
import com.chronocloud.chronoflow.auth.model.AvatarResponses.AvatarResponse;
import com.chronocloud.chronoflow.auth.service.AvatarService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.UploadTicketResponse;
import jakarta.validation.Valid;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AvatarController {
    private final AvatarService service;

    public AvatarController(AvatarService service) {
        this.service = service;
    }

    @PostMapping("/auth/profile/avatar/upload-url")
    public UploadTicketResponse start(@Valid @RequestBody UploadRequest body) {
        return service.start(userId(), body);
    }

    @PostMapping("/auth/profile/avatar/complete")
    public AvatarResponse complete(@Valid @RequestBody CompleteRequest body) {
        return service.complete(userId(), body);
    }

    @DeleteMapping("/auth/profile/avatar")
    public AvatarResponse delete() {
        return service.delete(userId());
    }

    private long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) return id;
        throw ApiException.unauthorized("Not authenticated");
    }
}
