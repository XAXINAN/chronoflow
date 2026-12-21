package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import jakarta.annotation.PostConstruct;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Bounds avatar decoding work: at most {@code AVATAR_MAX_CONCURRENT_PROCESSING}
 * images are decoded at once and a decode is rejected with 429 when the budget
 * cannot be acquired within {@code AVATAR_PROCESSING_WAIT_MS}.
 */
@Service
public class AvatarProcessingBudget {
    @Value("${AVATAR_MAX_PIXELS:20000000}") private int maxPixels;
    @Value("${AVATAR_MAX_CONCURRENT_PROCESSING:2}") private int maxConcurrent;
    @Value("${AVATAR_PROCESSING_WAIT_MS:2000}") private long waitMillis;
    private Semaphore permits = new Semaphore(2, true);

    @PostConstruct
    void init() {
        permits = new Semaphore(Math.max(1, maxConcurrent), true);
    }

    int maxPixels() { return maxPixels; }

    boolean acquire() {
        try {
            return permits.tryAcquire(Math.max(0, waitMillis), TimeUnit.MILLISECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw ApiException.serviceUnavailable("头像处理被中断，请重试");
        }
    }

    void release() { permits.release(); }

    public byte[] normalize(byte[] data, int maxBytes) {
        if (!acquire()) {
            throw ApiException.tooManyRequests("头像处理繁忙，请稍后重试");
        }
        try {
            return AvatarImage.normalize(data, maxBytes, maxPixels);
        } finally {
            release();
        }
    }
}
