package com.chronocloud.chronoflow.admin.controller;

import com.chronocloud.chronoflow.admin.model.AdminRequests.AdminStatusRequest;
import com.chronocloud.chronoflow.admin.model.AdminRequests.LoginRequest;
import com.chronocloud.chronoflow.admin.model.AdminRequests.UserStatusRequest;
import com.chronocloud.chronoflow.admin.model.AdminResponses.LoginResponse;
import com.chronocloud.chronoflow.admin.model.AdminResponses.MeResponse;
import com.chronocloud.chronoflow.admin.service.AdminService;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.auth.service.AuthService;
import com.chronocloud.chronoflow.common.model.OkResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountStatusResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AdminResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.LegacyUserResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.PageResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AdminController {
    private final AdminService service;
    private final AuthService authService;

    public AdminController(AdminService service, AuthService authService) {
        this.service = service;
        this.authService = authService;
    }

    @PostMapping("/admin/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest body, HttpServletRequest request) {
        return service.login(body, request.getRemoteAddr());
    }

    @PostMapping("/admin/logout")
    public OkResponse logout(HttpServletRequest request) {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        return authService.logout((String) authentication.getCredentials(),
                (Jwt) request.getAttribute("chronoflow.jwt"));
    }

    @GetMapping("/admin/me")
    public MeResponse me(@AuthenticationPrincipal AdminPrincipal admin) {
        return service.me(admin);
    }

    @GetMapping("/admin/admins")
    public PageResponse<AdminResponse> admins(@RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int size, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.admins(page, size, admin);
    }

    @PostMapping("/admin/admins")
    public void legacyCreateAdmin(@AuthenticationPrincipal AdminPrincipal admin) {
        service.legacyCreateAdmin(admin);
    }

    @PatchMapping("/admin/admins/{adminId}/status")
    public AdminResponse updateAdminStatus(@PathVariable long adminId,
            @Valid @RequestBody AdminStatusRequest body, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.updateAdminStatus(adminId, body, admin);
    }

    @GetMapping("/admin/users")
    public PageResponse<LegacyUserResponse> users(@RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int size, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.users(page, size, admin);
    }

    @PatchMapping("/admin/users/{userId}/status")
    public AccountStatusResponse updateUserStatus(@PathVariable long userId,
            @Valid @RequestBody UserStatusRequest body, @AuthenticationPrincipal AdminPrincipal admin) {
        return service.updateUserStatus(userId, body, admin);
    }
}
