package com.chronocloud.chronoflow.auth.controller;

import com.chronocloud.chronoflow.auth.service.AuthService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.model.AuthRequests.*;

@RestController
public class AuthController {
    private final AuthService service;
    private final com.chronocloud.chronoflow.department.service.PersonalPasswordService passwords;
    public AuthController(AuthService service, com.chronocloud.chronoflow.department.service.PersonalPasswordService passwords) { this.service = service; this.passwords = passwords; }
    @PostMapping("/auth/request-code")
    public Map<String,Object> requestCode(@Valid @RequestBody OtpRequest body, HttpServletRequest request) { return service.requestCode(body,request.getRemoteAddr()); }
    @PostMapping("/auth/phone-change/request-code")
    public Map<String,Object> requestPhoneChangeCode(@Valid @RequestBody PhoneChangeCodeRequest body, HttpServletRequest request) { return service.requestPhoneChangeCode(userId(),body,request.getRemoteAddr()); }
    @PostMapping("/auth/phone-change/verify")
    public Map<String,Object> verifyPhoneChange(@Valid @RequestBody PhoneChangeVerifyRequest body) { return service.verifyPhoneChange(userId(),body); }
    @PostMapping("/auth/email/request-code")
    public Map<String,Object> requestEmailCode(@Valid @RequestBody EmailCodeRequest body, HttpServletRequest request) { return service.requestEmailCode(userId(),body,request.getRemoteAddr()); }
    @PostMapping("/auth/email/verify")
    public Map<String,Object> verifyEmailCode(@Valid @RequestBody EmailCodeVerifyRequest body) { return service.verifyEmailCode(userId(),body); }
    @PostMapping("/auth/verify")
    public Map<String,Object> verify(@Valid @RequestBody OtpVerifyRequest body) { return service.verify(body); }
    @PostMapping("/auth/password")
    public Map<String,Object> password(@Valid @RequestBody PasswordLoginRequest body, HttpServletRequest request) {
        if (!body.age_confirmed() || body.legal_policy_version().isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请确认年龄声明并同意当前用户协议和隐私政策");
        var authenticated = passwords.authenticateUser(body.phone(), body.password(), request.getRemoteAddr());
        return service.passwordLogin(body, authenticated.userId(), authenticated.version());
    }
    @PostMapping("/auth/consent")
    public Map<String,Object> consent(@Valid @RequestBody ConsentRequest body) { return service.recordConsent(userId(), body); }
    @PostMapping("/auth/logout")
    public Map<String,Boolean> logout(HttpServletRequest request) {
        Authentication auth=SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long)) throw unauthorized();
        return service.logout((String) auth.getCredentials(), (Jwt) request.getAttribute("chronoflow.jwt"));
    }
    private long userId() {
        var auth=SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) return id;
        throw unauthorized();
    }
    private ResponseStatusException unauthorized() { return new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Missing bearer token"); }
}
