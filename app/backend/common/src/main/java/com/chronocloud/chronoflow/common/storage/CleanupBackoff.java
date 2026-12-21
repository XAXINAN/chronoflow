package com.chronocloud.chronoflow.common.storage;

public final class CleanupBackoff {
    private CleanupBackoff() {}

    /** Exponential backoff capped at one day. */
    public static long nextSeconds(int attempts) {
        return Math.min(60L << Math.min(attempts, 10), 86400L);
    }
}
