package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;
import com.chronocloud.chronoflow.auth.model.AuthRequests.OtpVerifyRequest;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.ContactData;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;

class SmsLoginSessionTest {
    @Test void successfulSmsLoginInvalidatesEarlierSessions() {
        var mapper = mock(AuthMapper.class);
        var encoder = mock(JwtEncoder.class);
        var versions = mock(UserTokenVersions.class);
        var contacts = mock(ContactData.class);
        var challenges = mock(VerificationChallengeService.class);
        when(contacts.phoneIndex(anyString())).thenAnswer(i -> i.getArgument(0));
        when(contacts.decryptPhone(anyLong(), anyString())).thenAnswer(i -> i.getArgument(1));
        when(mapper.findByPhone("13800138000")).thenReturn(new AuthMapper.UserRow(42, "encrypted", false));
        when(mapper.phone(42)).thenReturn("13800138000");
        when(versions.invalidateAll(42)).thenReturn(9L);
        var jwt = mock(Jwt.class);
        when(jwt.getTokenValue()).thenReturn("signed-token");
        when(encoder.encode(any())).thenReturn(jwt);
        var service = new AuthService(mapper, encoder, challenges, mock(SmsDeliveryService.class),
                mock(EmailDeliveryService.class), mock(SmsOutboxService.class), versions, contacts,
                mock(PersonalPasswordService.class));
        assertEquals("signed-token", service.verify(new OtpVerifyRequest("13800138000", "123456", true, "1.1")).access_token());
        var claim = ArgumentCaptor.forClass(JwtEncoderParameters.class);
        verify(encoder).encode(claim.capture());
        assertEquals(9L, ((Number) claim.getValue().getClaims().getClaim("ver")).longValue());
        verify(versions).invalidateAll(42);
    }

    @Test void failedVerificationDoesNotInvalidateExistingSessions() {
        var versions = mock(UserTokenVersions.class);
        var challenges = mock(VerificationChallengeService.class);
        doThrow(ApiException.unauthorized("invalid code")).when(challenges).verify(anyString(), anyString(), anyString());
        var service = new AuthService(mock(AuthMapper.class), mock(JwtEncoder.class), challenges,
                mock(SmsDeliveryService.class), mock(EmailDeliveryService.class), mock(SmsOutboxService.class),
                versions, mock(ContactData.class), mock(PersonalPasswordService.class));
        assertThrows(ApiException.class, () -> service.verify(new OtpVerifyRequest("13800138000", "123456", true, "1.1")));
        verifyNoInteractions(versions);
    }
}
