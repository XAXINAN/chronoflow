package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.model.ChronoflowNumberRequest;
import com.chronocloud.chronoflow.auth.model.ChronoflowNumberResponse;
import com.chronocloud.chronoflow.auth.model.NicknameRequest;
import com.chronocloud.chronoflow.auth.model.NicknameResponse;
import com.chronocloud.chronoflow.auth.model.ProfileResponse;
import com.chronocloud.chronoflow.auth.service.ProfileService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.OkResponse;
import jakarta.validation.Valid;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ProfileController {
    private final ProfileService service;

    public ProfileController(ProfileService service) {
        this.service = service;
    }

    @GetMapping("/auth/me")
    public ProfileResponse me() {
        return service.me(userId());
    }

    @DeleteMapping("/auth/account")
    public OkResponse deleteAccount() {
        return service.deleteAccount(userId());
    }

    @PatchMapping("/auth/profile/nickname")
    public NicknameResponse updateNickname(@Valid @RequestBody NicknameRequest body) {
        return service.updateNickname(userId(), body);
    }

    @PatchMapping("/auth/profile/chronoflow-number")
    public ChronoflowNumberResponse updateChronoflowNumber(@Valid @RequestBody ChronoflowNumberRequest body) {
        return service.updateChronoflowNumber(userId(), body);
    }

    private long userId() {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof Long id) return id;
        throw ApiException.unauthorized("Not authenticated");
    }
}
