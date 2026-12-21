package com.chronocloud.chronoflow.auth.service;

import java.security.SecureRandom;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ChronoflowNumberGeneratorTest {
    @Test void expandsAfterRepeatedCollisions() {
        assertEquals(9, ChronoflowNumberGenerator.lengthForAttempt(0));
        assertEquals(9, ChronoflowNumberGenerator.lengthForAttempt(19));
        assertEquals(10, ChronoflowNumberGenerator.lengthForAttempt(20));
        assertEquals(20, ChronoflowNumberGenerator.lengthForAttempt(239));
    }

    @Test void generatesMixedCaseAlphanumericNumbersContainingLetters() {
        SecureRandom random = new SecureRandom();
        for (int length : new int[]{9, 10, 20}) {
            for (int i = 0; i < 200; i++) {
                String number = ChronoflowNumberGenerator.generate(random, length);
                assertEquals(length, number.length());
                assertTrue(number.matches("[A-Za-z0-9]+"));
                assertTrue(number.matches(".*[A-Za-z].*"));
                assertTrue(number.matches(".*[0-9].*"));
            }
        }
    }
}
