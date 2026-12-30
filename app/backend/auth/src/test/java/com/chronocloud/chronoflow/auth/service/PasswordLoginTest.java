package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;
import com.chronocloud.chronoflow.auth.model.AuthRequests.PasswordLoginRequest;
import com.chronocloud.chronoflow.common.error.ApiException;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;

class PasswordLoginTest {
    @Test
    void successfulPasswordLoginInvalidatesEarlierSessions() {
        var mapper = mock(AuthMapper.class);
        var encoder = mock(JwtEncoder.class);
        var versions = mock(UserTokenVersions.class);
        var contacts = mock(com.chronocloud.chronoflow.common.security.ContactData.class);
        var passwords = mock(PersonalPasswordService.class);
        when(contacts.phoneIndex(anyString())).thenAnswer(invocation -> invocation.getArgument(0));
        when(contacts.decryptPhone(anyLong(), anyString())).thenAnswer(invocation -> invocation.getArgument(1));
        when(passwords.authenticateUser(anyString(), anyString(), anyString()))
                .thenReturn(new PersonalPasswordService.AuthenticatedUser(42, 7));
        when(mapper.phone(42)).thenReturn("13800138000");
        when(versions.invalidateAll(42)).thenReturn(8L);
        var service = new AuthService(mapper, encoder, mock(VerificationChallengeService.class),
                mock(SmsDeliveryService.class), mock(EmailDeliveryService.class), mock(SmsOutboxService.class),
                versions, contacts, passwords);
        var body = new PasswordLoginRequest("13800138000", "long-password", true, "1.0");
        when(mapper.findByPhone("13800138000")).thenReturn(new AuthMapper.UserRow(42, "13800138000", false));
        var token = mock(Jwt.class);
        when(token.getTokenValue()).thenReturn("signed-token");
        when(encoder.encode(any())).thenReturn(token);
        assertEquals("signed-token", service.passwordLogin(body, "127.0.0.1").access_token());
        var captor = ArgumentCaptor.forClass(JwtEncoderParameters.class);
        verify(encoder).encode(captor.capture());
        assertEquals(8L, ((Number) captor.getValue().getClaims().getClaim("ver")).longValue());
        assertEquals("user", captor.getValue().getClaims().getClaim("type"));
        verify(versions).invalidateAll(42);
        verify(versions, never()).currentVersion(anyLong());
        verify(mapper).updateConsentIfNewer(eq(42L), eq("1.0"), any());
    }

    @Test
    void rejectsDisabledOrChangedAccountBeforeIssuingToken() {
        var mapper = mock(AuthMapper.class);
        var encoder = mock(JwtEncoder.class);
        var contacts = mock(com.chronocloud.chronoflow.common.security.ContactData.class);
        var passwords = mock(PersonalPasswordService.class);
        when(contacts.phoneIndex(anyString())).thenAnswer(invocation -> invocation.getArgument(0));
        when(passwords.authenticateUser(anyString(), anyString(), anyString()))
                .thenReturn(new PersonalPasswordService.AuthenticatedUser(42, 0));
        var service = new AuthService(mapper, encoder, mock(VerificationChallengeService.class),
                mock(SmsDeliveryService.class), mock(EmailDeliveryService.class), mock(SmsOutboxService.class),
                mock(UserTokenVersions.class), contacts, passwords);
        var body = new PasswordLoginRequest("13800138000", "long-password", true, "1.0");
        when(mapper.findByPhone("13800138000")).thenReturn(new AuthMapper.UserRow(42, "13800138000", true));
        assertThrows(ApiException.class, () -> service.passwordLogin(body, "127.0.0.1"));
        verifyNoInteractions(encoder);
    }

    @Test
    void acceptsLegacyPolicyVersionForOlderClients() {
        var mapper = mock(AuthMapper.class);
        var encoder = mock(JwtEncoder.class);
        var versions = mock(UserTokenVersions.class);
        var contacts = mock(com.chronocloud.chronoflow.common.security.ContactData.class);
        var passwords = mock(PersonalPasswordService.class);
        when(contacts.phoneIndex(anyString())).thenAnswer(invocation -> invocation.getArgument(0));
        when(contacts.decryptPhone(anyLong(), anyString())).thenAnswer(invocation -> invocation.getArgument(1));
        when(passwords.authenticateUser(anyString(), anyString(), anyString()))
                .thenReturn(new PersonalPasswordService.AuthenticatedUser(42, 7));
        when(mapper.phone(42)).thenReturn("13800138000");
        when(versions.invalidateAll(42)).thenReturn(8L);
        var service = new AuthService(mapper, encoder, mock(VerificationChallengeService.class),
                mock(SmsDeliveryService.class), mock(EmailDeliveryService.class), mock(SmsOutboxService.class),
                versions, contacts, passwords);
        when(mapper.findByPhone("13800138000")).thenReturn(new AuthMapper.UserRow(42, "13800138000", false));
        var token = mock(Jwt.class);
        when(token.getTokenValue()).thenReturn("signed-token");
        when(encoder.encode(any())).thenReturn(token);

        var result = service.passwordLogin(
                new PasswordLoginRequest("13800138000", "long-password", true, "1.1"), "127.0.0.1");

        assertEquals("signed-token", result.access_token());
        verify(passwords).authenticateUser("13800138000", "long-password", "127.0.0.1");
        verify(mapper).updateConsentIfNewer(eq(42L), eq("1.1"), any());
    }

    @Test
    void rejectsUnknownPolicyVersionBeforeCheckingPassword() {
        var mapper = mock(AuthMapper.class);
        var passwords = mock(PersonalPasswordService.class);
        var service = new AuthService(mapper, mock(JwtEncoder.class), mock(VerificationChallengeService.class),
                mock(SmsDeliveryService.class), mock(EmailDeliveryService.class), mock(SmsOutboxService.class),
                mock(UserTokenVersions.class), mock(com.chronocloud.chronoflow.common.security.ContactData.class),
                passwords);

        var failure = assertThrows(ApiException.class, () -> service.passwordLogin(
                new PasswordLoginRequest("13800138000", "long-password", true, "2.0"), "127.0.0.1"));

        assertEquals(ApiException.Kind.UNPROCESSABLE, failure.kind());
        verifyNoInteractions(passwords, mapper);
    }

    @Test
    void missingConsentNeverChecksPassword() {
        var mapper = mock(AuthMapper.class);
        var passwords = mock(PersonalPasswordService.class);
        var service = new AuthService(mapper, mock(JwtEncoder.class), mock(VerificationChallengeService.class),
                mock(SmsDeliveryService.class), mock(EmailDeliveryService.class), mock(SmsOutboxService.class),
                mock(UserTokenVersions.class), mock(com.chronocloud.chronoflow.common.security.ContactData.class),
                passwords);
        var body = new PasswordLoginRequest("13800138000", "long-password", false, "1.0");
        assertThrows(ApiException.class, () -> service.passwordLogin(body, "127.0.0.1"));
        verifyNoInteractions(passwords, mapper);
    }
}
