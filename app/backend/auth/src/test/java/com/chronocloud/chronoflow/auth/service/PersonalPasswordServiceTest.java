package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.chronocloud.chronoflow.auth.mapper.PersonalPasswordMapper;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.ContactData;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;

class PersonalPasswordServiceTest {
    private static final long USER = 7L;
    private static final String PHONE = "13800138000";
    private static final String ENCRYPTED_PHONE = "encrypted-phone";
    private static final String OLD_PASSWORD = "old-password-123";
    private static final String NEW_PASSWORD = "New-password-123!";

    private final PersonalPasswordMapper mapper = mock(PersonalPasswordMapper.class);
    private final VerificationChallengeService challenges = mock(VerificationChallengeService.class);
    private final UserTokenVersions tokenVersions = mock(UserTokenVersions.class);
    private final ContactData contacts = mock(ContactData.class);
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private PersonalPasswordService service;

    @BeforeEach
    void setUp() {
        when(mapper.lockPhone(USER)).thenReturn(ENCRYPTED_PHONE);
        when(contacts.decryptPhone(USER, ENCRYPTED_PHONE)).thenReturn(PHONE);
        when(tokenVersions.currentVersion(USER)).thenReturn(3L);
        when(tokenVersions.invalidateAll(USER)).thenReturn(4L);
        when(challenges.digest(anyString())).thenAnswer(invocation ->
                Integer.toHexString(String.valueOf((Object) invocation.getArgument(0)).hashCode()));
        service = new PersonalPasswordService(mapper, challenges, mock(SmsDeliveryService.class),
                mock(SmsOutboxService.class), tokenVersions, mock(PlatformTransactionManager.class), contacts);
    }

    @Test
    void verifyCodeConsumesSmsAndReturnsSignedTicketWithPasswordState() {
        when(mapper.passwordHash(USER)).thenReturn(encoder.encode(OLD_PASSWORD));

        var verification = service.verifyCode(USER, "123456");

        verify(challenges).verify("personal-password", USER + ":" + PHONE, "123456");
        assertTrue(verification.hasPassword());
        assertTrue(verification.ticket().matches("\\d+\\.[0-9a-f]+"));
        assertTrue(java.time.Instant.parse(verification.expiresAt()).isAfter(java.time.Instant.now()));
        verify(tokenVersions).currentVersion(USER);
    }

    @Test
    void firstPasswordDoesNotRequireOldPassword() {
        when(mapper.passwordHash(USER)).thenReturn(null);
        var verification = service.verifyCode(USER, "123456");
        assertFalse(verification.hasPassword());

        service.setPassword(USER, verification.ticket(), NEW_PASSWORD, null);

        var savedHash = ArgumentCaptor.forClass(String.class);
        verify(mapper).save(eq(USER), savedHash.capture());
        assertTrue(encoder.matches(NEW_PASSWORD, savedHash.getValue()));
        verify(tokenVersions).invalidateAll(USER);
    }

    @Test
    void existingPasswordRequiresTheCorrectOldPassword() {
        when(mapper.passwordHash(USER)).thenReturn(encoder.encode(OLD_PASSWORD));
        var verification = service.verifyCode(USER, "123456");

        var missing = assertThrows(ApiException.class,
                () -> service.setPassword(USER, verification.ticket(), NEW_PASSWORD, null));
        assertEquals("请输入当前密码", missing.detail());
        var wrong = assertThrows(ApiException.class,
                () -> service.setPassword(USER, verification.ticket(), NEW_PASSWORD, "wrong-old-password"));
        assertEquals("当前密码不正确", wrong.detail());

        verify(mapper, never()).save(anyLong(), anyString());
        verify(tokenVersions, never()).invalidateAll(USER);

        service.setPassword(USER, verification.ticket(), NEW_PASSWORD, OLD_PASSWORD);
        var savedHash = ArgumentCaptor.forClass(String.class);
        verify(mapper).save(eq(USER), savedHash.capture());
        assertTrue(encoder.matches(NEW_PASSWORD, savedHash.getValue()));
        verify(tokenVersions).invalidateAll(USER);
    }

    @Test
    void newPasswordRequiresEightCharactersAndAllCharacterClasses() {
        when(mapper.passwordHash(USER)).thenReturn(null);
        var verification = service.verifyCode(USER, "123456");

        var tooShort = assertThrows(ApiException.class,
                () -> service.setPassword(USER, verification.ticket(), "Aa1!aaa", null));
        assertEquals("密码长度须至少 8 字符，且不超过 72 字节", tooShort.detail());
        for (String weak : new String[]{"abcdef1!", "ABCDEF1!", "Abcdefg!", "Abcdef12"}) {
            var missingClass = assertThrows(ApiException.class,
                    () -> service.setPassword(USER, verification.ticket(), weak, null));
            assertEquals("密码须同时包含大写字母、小写字母、数字和符号", missingClass.detail());
        }
        verify(mapper, never()).save(anyLong(), anyString());

        service.setPassword(USER, verification.ticket(), "Abcdef1!", null);
        var savedHash = ArgumentCaptor.forClass(String.class);
        verify(mapper).save(eq(USER), savedHash.capture());
        assertTrue(encoder.matches("Abcdef1!", savedHash.getValue()));
    }

    @Test
    void passwordLengthIsCountedInCodePointsNotUtf16Units() {
        when(mapper.passwordHash(USER)).thenReturn(null);
        var verification = service.verifyCode(USER, "123456");

        // Four emoji are 8 UTF-16 code units but only 4 code points, so they
        // must not satisfy the 8-character minimum.
        var tooFew = assertThrows(ApiException.class,
                () -> service.setPassword(USER, verification.ticket(), "😀😀😀😀", null));
        assertEquals("密码长度须至少 8 字符，且不超过 72 字节", tooFew.detail());
        verify(mapper, never()).save(anyLong(), anyString());
    }

    @Test
    void ticketIsBoundToTheUserVersionAndCannotBeTamperedWith() {
        when(mapper.passwordHash(USER)).thenReturn(null);
        var verification = service.verifyCode(USER, "123456");

        var tampered = verification.ticket().substring(0, verification.ticket().length() - 1) + "x";
        var bad = assertThrows(ApiException.class,
                () -> service.setPassword(USER, tampered, NEW_PASSWORD, null));
        assertEquals("验证已失效，请重新验证手机验证码", bad.detail());
        verify(mapper, never()).save(anyLong(), anyString());

        when(tokenVersions.currentVersion(USER)).thenReturn(4L);
        var stale = assertThrows(ApiException.class,
                () -> service.setPassword(USER, verification.ticket(), NEW_PASSWORD, null));
        assertEquals("验证已失效，请重新验证手机验证码", stale.detail());
        verify(mapper, never()).save(anyLong(), anyString());
    }
}
