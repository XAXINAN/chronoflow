package com.chronocloud.chronoflow.common.security;

import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class VerificationCodesTest {
    @Test
    void alwaysProducesSixDecimalDigits() {
        for (int i = 0; i < 2_000; i += 1) {
            String code = VerificationCodes.sixDigits();
            assertEquals(6, code.length(), code);
            assertTrue(code.chars().allMatch(Character::isDigit), code);
        }
    }

    @Test
    void variesBetweenCalls() {
        Set<String> codes = new HashSet<>();
        for (int i = 0; i < 50; i += 1) {
            codes.add(VerificationCodes.sixDigits());
        }
        assertTrue(codes.size() > 1, "验证码应在多次调用间变化");
    }
}
