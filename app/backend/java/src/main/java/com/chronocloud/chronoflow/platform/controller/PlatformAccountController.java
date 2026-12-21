package com.chronocloud.chronoflow.platform.controller;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.platform.model.AccountStatusRequest;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountDetailResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountStatusResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.PageResponse;
import com.chronocloud.chronoflow.platform.service.PlatformAccountService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class PlatformAccountController {
    private final PlatformAccountService service;

    public PlatformAccountController(PlatformAccountService service) {
        this.service = service;
    }

    @GetMapping("/platform/accounts")
    public PageResponse<AccountResponse> list(@RequestParam(required = false) String q,
            @RequestParam(defaultValue = "all") String status, @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int size, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.list(q, status, page, size, admin);
    }

    @GetMapping("/platform/accounts/{userId}")
    public AccountDetailResponse detail(@PathVariable long userId,
            @AuthenticationPrincipal AdminPrincipal admin) {
        return service.detail(userId, admin);
    }

    @PatchMapping("/platform/accounts/{userId}/status")
    public AccountStatusResponse changeStatus(@PathVariable long userId,
            @Valid @RequestBody AccountStatusRequest body, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.changeStatus(userId, body, admin);
    }
}
