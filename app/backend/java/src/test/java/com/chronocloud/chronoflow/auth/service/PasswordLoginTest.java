package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;
import com.chronocloud.chronoflow.auth.model.AuthRequests.PasswordLoginRequest;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.web.server.ResponseStatusException;

class PasswordLoginTest {
    @Test
    void issuesUserTokenWithVersionCapturedDuringCredentialCheck() {
        var mapper = mock(AuthMapper.class);
        var encoder = mock(JwtEncoder.class);
        var versions = mock(UserTokenVersions.class);
        var service = new AuthService(mapper, encoder, mock(VerificationChallengeService.class), mock(SmsDeliveryService.class), mock(EmailDeliveryService.class), versions);
        var body = new PasswordLoginRequest("13800138000", "long-password", true, "2026-01");
        when(mapper.findByPhone("13800138000")).thenReturn(new AuthMapper.UserRow(42, "13800138000", false));
        var token = mock(Jwt.class);
        when(token.getTokenValue()).thenReturn("signed-token");
        when(encoder.encode(any())).thenReturn(token);
        assertEquals("signed-token", service.passwordLogin(body, 42, 7).get("access_token"));
        var captor = ArgumentCaptor.forClass(JwtEncoderParameters.class);
        verify(encoder).encode(captor.capture());
        assertEquals(7L, ((Number) captor.getValue().getClaims().getClaim("ver")).longValue());
        assertEquals("user", captor.getValue().getClaims().getClaim("type"));
        verify(versions, never()).currentVersion(anyLong());
        verify(mapper).updateConsent(eq(42L), eq("2026-01"), any());
    }

    @Test
    void rejectsDisabledOrChangedAccountBeforeIssuingToken() {
        var mapper = mock(AuthMapper.class);
        var encoder = mock(JwtEncoder.class);
        var service = new AuthService(mapper, encoder, mock(VerificationChallengeService.class), mock(SmsDeliveryService.class), mock(EmailDeliveryService.class), mock(UserTokenVersions.class));
        var body = new PasswordLoginRequest("13800138000", "long-password", true, "2026-01");
        when(mapper.findByPhone("13800138000")).thenReturn(new AuthMapper.UserRow(42, "13800138000", true));
        assertThrows(ResponseStatusException.class, () -> service.passwordLogin(body, 42, 0));
        verifyNoInteractions(encoder);
    }
}
