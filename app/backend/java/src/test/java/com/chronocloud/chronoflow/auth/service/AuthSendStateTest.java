package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;
import com.chronocloud.chronoflow.auth.model.AuthRequests.OtpRequest;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

/** Item 39: a genuine provider failure releases the cooldown but keeps the abuse budget. */
class AuthSendStateTest {
    private final AuthMapper mapper = mock(AuthMapper.class);
    private final VerificationChallengeService challenges = mock(VerificationChallengeService.class);
    private final SmsDeliveryService sms = mock(SmsDeliveryService.class);
    private final EmailDeliveryService email = mock(EmailDeliveryService.class);
    private final UserTokenVersions versions = mock(UserTokenVersions.class);
    private AuthService service;

    @BeforeEach void setUp() {
        service = new AuthService(mapper, mock(JwtEncoder.class), challenges, sms, email, versions);
        ReflectionTestUtils.setField(service, "appEnv", "production");
        ReflectionTestUtils.setField(service, "devOtp", "123456");
    }

    @Test void providerFailureReleasesReservationAndPropagates() {
        var reservation = new VerificationChallengeService.Reservation("subject-key", "sms");
        when(sms.developmentCode()).thenReturn(null);
        when(challenges.reserve(eq("sms"), eq("13800139000"), eq("203.0.113.9"), anyString()))
                .thenReturn(reservation);
        doThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "短信发送失败，请稍后重试"))
                .when(sms).send(eq("13800139000"), anyString());
        var failure = assertThrows(ResponseStatusException.class,
                () -> service.requestCode(new OtpRequest("13800139000"), "203.0.113.9"));
        assertEquals(502, failure.getStatusCode().value());
        verify(challenges).failSend(reservation);
    }

    @Test void successfulSendKeepsReservationForCooldown() {
        when(sms.developmentCode()).thenReturn(null);
        when(challenges.reserve(anyString(), anyString(), anyString(), anyString()))
                .thenReturn(new VerificationChallengeService.Reservation("subject-key", "sms"));
        assertEquals("验证码已发送",
                service.requestCode(new OtpRequest("13800139000"), "203.0.113.9").get("message"));
        verify(challenges, never()).failSend(any());
    }

    @Test void concurrentRequestIsRejectedByTheReservationInsteadOfSendingTwice() {
        when(sms.developmentCode()).thenReturn(null);
        when(challenges.reserve(anyString(), anyString(), anyString(), anyString()))
                .thenThrow(new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "请稍后再获取验证码"));
        var failure = assertThrows(ResponseStatusException.class,
                () -> service.requestCode(new OtpRequest("13800139000"), "203.0.113.9"));
        assertEquals(429, failure.getStatusCode().value());
        verify(sms, never()).send(anyString(), anyString());
    }

    @Test void emailProviderFailureReleasesReservation() {
        when(email.configured()).thenReturn(true);
        var reservation = new VerificationChallengeService.Reservation("email-key", "email");
        when(challenges.reserve(anyString(), anyString(), anyString(), anyString())).thenReturn(reservation);
        doThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "验证码邮件发送失败，请稍后重试"))
                .when(email).send(anyString(), anyString());
        var failure = assertThrows(ResponseStatusException.class, () -> service.requestEmailCode(5,
                new com.chronocloud.chronoflow.auth.model.AuthRequests.EmailCodeRequest("owner@example.test"),
                "203.0.113.9"));
        assertEquals(502, failure.getStatusCode().value());
        verify(challenges).failSend(reservation);
    }

    @Test void consentNeverDowngradesAnOlderAcceptance() {
        when(mapper.updateConsentIfNewer(eq(3L), eq("2.2"), any(OffsetDateTime.class))).thenReturn(1);
        var updated = service.recordConsent(3L, new com.chronocloud.chronoflow.auth.model.AuthRequests.ConsentRequest(
                "2.2", true, OffsetDateTime.parse("2026-12-10T10:00:00Z")));
        assertEquals(true, updated.get("updated"));
        when(mapper.updateConsentIfNewer(eq(3L), eq("1.0"), any(OffsetDateTime.class))).thenReturn(0);
        var ignored = service.recordConsent(3L, new com.chronocloud.chronoflow.auth.model.AuthRequests.ConsentRequest(
                "1.0", true, OffsetDateTime.parse("2026-12-01T10:00:00Z")));
        assertEquals(false, ignored.get("updated"));
        assertThrows(ResponseStatusException.class, () -> service.recordConsent(3L,
                new com.chronocloud.chronoflow.auth.model.AuthRequests.ConsentRequest(
                        "2.2", false, OffsetDateTime.parse("2026-12-10T10:00:00Z"))));
    }
}
