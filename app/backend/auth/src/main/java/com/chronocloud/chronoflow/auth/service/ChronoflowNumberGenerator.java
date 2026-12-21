package com.chronocloud.chronoflow.auth.service;

import java.security.SecureRandom;

final class ChronoflowNumberGenerator {
    private static final String ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    private ChronoflowNumberGenerator() {}

    static int lengthForAttempt(int attempt) { return 9 + attempt / 20; }

    static String generate(SecureRandom random, int length) {
        StringBuilder result = new StringBuilder(length);
        boolean hasLetter;
        boolean hasDigit;
        do {
            result.setLength(0);
            hasLetter = false;
            hasDigit = false;
            for (int i = 0; i < length; i++) {
                char c = ALPHABET.charAt(random.nextInt(ALPHABET.length()));
                result.append(c);
                hasLetter |= (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
                hasDigit |= c >= '0' && c <= '9';
            }
        } while (!hasLetter || !hasDigit);
        return result.toString();
    }
}
