package com.chronocloud.chronoflow.auth.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.model.AuthRequests.PasswordLoginRequest;
import com.chronocloud.chronoflow.auth.model.AuthResponses.TokenResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.UserSummary;
import com.chronocloud.chronoflow.auth.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;

class AuthControllerPasswordTest {
    @Test
    void passwordLoginDelegatesToAuthService() {
        var auth = mock(AuthService.class);
        var request = mock(HttpServletRequest.class);
        var body = new PasswordLoginRequest("13800138000", "long-password", true, "2026-01");
        when(request.getRemoteAddr()).thenReturn("127.0.0.1");
        when(auth.passwordLogin(body, "127.0.0.1"))
                .thenReturn(new TokenResponse("token", "bearer", new UserSummary(42, "13800138000")));
        assertEquals("token", new AuthController(auth).password(body, request).access_token());
        verify(auth).passwordLogin(body, "127.0.0.1");
    }
}
