package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.model.NicknameRequest;
import com.chronocloud.chronoflow.auth.service.ProfileService;

import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class ProfileController {
    private final ProfileService service;
    public ProfileController(ProfileService service) { this.service = service; }

    @GetMapping("/auth/me")
    public Map<String,Object> me() { return service.me(userId()); }
    @DeleteMapping("/auth/account")
    public Map<String,Boolean> deleteAccount() { return service.deleteAccount(userId()); }
    @PatchMapping("/auth/profile/nickname")
    public Map<String,Object> updateNickname(@Valid @RequestBody NicknameRequest body) { return service.updateNickname(userId(), body); }

    private long userId() {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof Long id) return id;
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not authenticated");
    }
}
