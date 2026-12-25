package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;
import com.chronocloud.chronoflow.auth.model.AuthRequests.ConsentRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.OtpRequest;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.test.util.ReflectionTestUtils;


/** Item 39: login/phone-change SMS codes are sent through the two-phase outbox. */
class AuthSendStateTest {
    private final AuthMapper mapper = mock(AuthMapper.class);
    private final VerificationChallengeService challenges = mock(VerificationChallengeService.class);
    private final SmsDeliveryService sms = mock(SmsDeliveryService.class);
    private final EmailDeliveryService email = mock(EmailDeliveryService.class);
    private final SmsOutboxService outbox = mock(SmsOutboxService.class);
    private final UserTokenVersions versions = mock(UserTokenVersions.class);
    private AuthService service;

    @BeforeEach void setUp() {
        service = new AuthService(mapper, mock(JwtEncoder.class), challenges, sms, email, outbox, versions,
                mock(com.chronocloud.chronoflow.common.security.ContactData.class), mock(PersonalPasswordService.class));
        ReflectionTestUtils.setField(service, "appEnv", "production");
        ReflectionTestUtils.setField(service, "devOtp", "123456");
        ReflectionTestUtils.setField(service, "legalPolicyVersion", "1.0");
    }

    @Test void requestCodeEnqueuesOutboxInsteadOfSendingSynchronously() {
        when(sms.developmentCode()).thenReturn(null);
        assertEquals("验证码已发送",
                service.requestCode(new OtpRequest("13800139000"), "203.0.113.9").message());
        verify(challenges).issue(eq("sms"), eq("13800139000"), eq("203.0.113.9"), anyString());
        verify(outbox).schedule(eq("sms"), eq("13800139000"), eq("13800139000"), anyString());
        verify(sms, never()).send(anyString(), anyString());
        verify(challenges, never()).failSend(any());
    }

    @Test void developmentCodeIsReturnedButNeverEnqueued() {
        when(sms.developmentCode()).thenReturn("123456");
        assertEquals("123456", service.requestCode(new OtpRequest("13800139000"), "203.0.113.9").development_code());
        verify(challenges).issue("sms", "13800139000", "203.0.113.9", "123456");
        verifyNoInteractions(outbox);
    }

    @Test void concurrentRequestIsRejectedByTheReservationInsteadOfSending() {
        when(sms.developmentCode()).thenReturn(null);
        doThrow(ApiException.tooManyRequests("请稍后再获取验证码"))
                .when(challenges).issue(anyString(), anyString(), anyString(), anyString());
        var failure = assertThrows(ApiException.class,
                () -> service.requestCode(new OtpRequest("13800139000"), "203.0.113.9"));
        assertEquals(ApiException.Kind.TOO_MANY_REQUESTS, failure.kind());
        verifyNoInteractions(outbox);
        verify(sms, never()).send(anyString(), anyString());
    }

    @Test void emailProviderFailureReleasesReservation() {
        when(email.configured()).thenReturn(true);
        var reservation = new VerificationChallengeService.Reservation("email-key", "email");
        when(challenges.reserve(anyString(), anyString(), anyString(), anyString())).thenReturn(reservation);
        doThrow(ApiException.badGateway("验证码邮件发送失败，请稍后重试"))
                .when(email).send(anyString(), anyString());
        var failure = assertThrows(ApiException.class, () -> service.requestEmailCode(5,
                new com.chronocloud.chronoflow.auth.model.AuthRequests.EmailCodeRequest("owner@example.test"),
                "203.0.113.9"));
        assertEquals(ApiException.Kind.BAD_GATEWAY, failure.kind());
        verify(challenges).failSend(reservation);
    }

    @Test void consentNeverDowngradesAnOlderAcceptanceAndRejectsFutureTimes() {
        var accepted = OffsetDateTime.now(ZoneOffset.UTC);
        when(mapper.updateConsentIfNewer(eq(3L), eq("2.2"), any(OffsetDateTime.class))).thenReturn(1);
        var updated = service.recordConsent(3L, new ConsentRequest("2.2", true, accepted.minusSeconds(1)));
        assertEquals(true, updated.updated());
        when(mapper.updateConsentIfNewer(eq(3L), eq("1.0"), any(OffsetDateTime.class))).thenReturn(0);
        var ignored = service.recordConsent(3L, new ConsentRequest("1.0", true, accepted.minusDays(30)));
        assertEquals(false, ignored.updated());
        assertThrows(ApiException.class, () -> service.recordConsent(3L,
                new ConsentRequest("2.2", false, accepted)));
        assertThrows(ApiException.class, () -> service.recordConsent(3L,
                new ConsentRequest("2.2", true, accepted.plusHours(1))));
    }
}
