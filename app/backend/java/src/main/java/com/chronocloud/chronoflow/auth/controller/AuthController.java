package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.model.AuthRequests.ConsentRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.EmailCodeRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.EmailCodeVerifyRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.OtpRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.OtpVerifyRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.PasswordLoginRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.PhoneChangeCodeRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.PhoneChangeVerifyRequest;
import com.chronocloud.chronoflow.auth.model.AuthResponses.ConsentResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.EmailVerifiedResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.MessageResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.PhoneChangeResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.TokenResponse;
import com.chronocloud.chronoflow.auth.service.AuthService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.OkResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AuthController {
    private final AuthService service;

    public AuthController(AuthService service) {
        this.service = service;
    }

    @PostMapping("/auth/request-code")
    public MessageResponse requestCode(@Valid @RequestBody OtpRequest body, HttpServletRequest request) {
        return service.requestCode(body, request.getRemoteAddr());
    }

    @PostMapping("/auth/phone-change/request-code")
    public MessageResponse requestPhoneChangeCode(@Valid @RequestBody PhoneChangeCodeRequest body,
            HttpServletRequest request) {
        return service.requestPhoneChangeCode(userId(), body, request.getRemoteAddr());
    }

    @PostMapping("/auth/phone-change/verify")
    public PhoneChangeResponse verifyPhoneChange(@Valid @RequestBody PhoneChangeVerifyRequest body) {
        return service.verifyPhoneChange(userId(), body);
    }

    @PostMapping("/auth/email/request-code")
    public MessageResponse requestEmailCode(@Valid @RequestBody EmailCodeRequest body,
            HttpServletRequest request) {
        return service.requestEmailCode(userId(), body, request.getRemoteAddr());
    }

    @PostMapping("/auth/email/verify")
    public EmailVerifiedResponse verifyEmailCode(@Valid @RequestBody EmailCodeVerifyRequest body) {
        return service.verifyEmailCode(userId(), body);
    }

    @PostMapping("/auth/verify")
    public TokenResponse verify(@Valid @RequestBody OtpVerifyRequest body) {
        return service.verify(body);
    }

    @PostMapping("/auth/password")
    public TokenResponse password(@Valid @RequestBody PasswordLoginRequest body, HttpServletRequest request) {
        return service.passwordLogin(body, request.getRemoteAddr());
    }

    @PostMapping("/auth/consent")
    public ConsentResponse consent(@Valid @RequestBody ConsentRequest body) {
        return service.recordConsent(userId(), body);
    }

    @PostMapping("/auth/logout")
    public OkResponse logout(HttpServletRequest request) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long)) throw unauthorized();
        return service.logout((String) auth.getCredentials(), (Jwt) request.getAttribute("chronoflow.jwt"));
    }

    private long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) return id;
        throw unauthorized();
    }

    private ApiException unauthorized() {
        return ApiException.unauthorized("Missing bearer token");
    }
}
