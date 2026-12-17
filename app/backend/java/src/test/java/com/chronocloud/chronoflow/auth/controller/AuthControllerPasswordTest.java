package com.chronocloud.chronoflow.auth.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.model.AuthRequests.PasswordLoginRequest;
import com.chronocloud.chronoflow.auth.service.AuthService;
import com.chronocloud.chronoflow.department.service.PersonalPasswordService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class AuthControllerPasswordTest {
    @Test
    void appPasswordLoginUsesPersonalCredentialsAndPreservesTokenVersion() {
        var auth = mock(AuthService.class);
        var passwords = mock(PersonalPasswordService.class);
        var request = mock(HttpServletRequest.class);
        var body = new PasswordLoginRequest("13800138000", "long-password", true, "2026-01");
        when(request.getRemoteAddr()).thenReturn("127.0.0.1");
        when(passwords.authenticateUser("13800138000", "long-password", "127.0.0.1"))
            .thenReturn(new PersonalPasswordService.AuthenticatedUser(42, 7));
        when(auth.passwordLogin(body, 42, 7)).thenReturn(Map.of("access_token", "token"));
        assertEquals("token", new AuthController(auth, passwords).password(body, request).get("access_token"));
        verify(auth).passwordLogin(body, 42, 7);
    }

    @Test
    void missingConsentNeverChecksPassword() {
        var auth = mock(AuthService.class);
        var passwords = mock(PersonalPasswordService.class);
        var request = mock(HttpServletRequest.class);
        var body = new PasswordLoginRequest("13800138000", "long-password", false, "2026-01");
        assertThrows(ResponseStatusException.class, () -> new AuthController(auth, passwords).password(body, request));
        verifyNoInteractions(passwords, auth);
    }
}
