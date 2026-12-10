package com.chronocloud.chronoflow.common.security;

import java.security.SecureRandom;

/**
 * 六位数字验证码生成。
 *
 * <p>验证码此前在认证、部门登录、密码、角色交接、恢复、账号操作和解绑等 7 个服务中各自
 * 重复实现（每次都新建 {@link SecureRandom}）。集中到一个线程安全的实现，避免随机源
 * 语义分叉，也保证所有验证码格式一致：始终为补零后的 6 位十进制数字。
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
