package com.chronocloud.chronoflow.common.security;

import java.security.SecureRandom;

/**
 * 六位数字验证码生成。
 *
 * <p>认证和个人密码服务共用安全随机数生成器。
 */
public final class VerificationCodes {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int BOUND = 1_000_000;
    private static final String FORMAT = "%06d";

    private VerificationCodes() {
    }

    /** 生成 000000–999999 之间的 6 位数字验证码（含前导零）。 */
    public static String sixDigits() {
        return String.format(FORMAT, RANDOM.nextInt(BOUND));
    }
}
