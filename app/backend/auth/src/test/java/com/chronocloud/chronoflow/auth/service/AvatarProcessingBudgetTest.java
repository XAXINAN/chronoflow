package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import static org.junit.jupiter.api.Assertions.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;


/** Item 14: configurable pixel and concurrency budgets. */
class AvatarProcessingBudgetTest {
    @Test void rejectsImagesAboveConfiguredPixelBudget() throws Exception {
        var budget = budget(100, 1, 10);
        var exception = assertThrows(ApiException.class,
                () -> budget.normalize(png(20, 20), 5_242_880));
        assertEquals(ApiException.Kind.PAYLOAD_TOO_LARGE, exception.kind());
        assertTrue(exception.detail().contains("像素"));
    }

    @Test void rejectsWhenConcurrentProcessingBudgetIsExhausted() throws Exception {
        var budget = budget(100_000_000, 1, 20);
        assertTrue(budget.acquire());
        try {
            var exception = assertThrows(ApiException.class,
                    () -> budget.normalize(png(20, 20), 5_242_880));
            assertEquals(ApiException.Kind.TOO_MANY_REQUESTS, exception.kind());
        } finally {
            budget.release();
        }
    }

    @Test void releasesPermitAfterSuccessfulProcessing() throws Exception {
        var budget = budget(100_000_000, 1, 20);
        byte[] result = budget.normalize(png(20, 20), 5_242_880);
        assertTrue(result.length > 0);
        assertTrue(budget.acquire(), "permit must be released after a successful decode");
        budget.release();
    }

    private static AvatarProcessingBudget budget(int maxPixels, int maxConcurrent, long waitMillis) {
        var budget = new AvatarProcessingBudget();
        ReflectionTestUtils.setField(budget, "maxPixels", maxPixels);
        ReflectionTestUtils.setField(budget, "maxConcurrent", maxConcurrent);
        ReflectionTestUtils.setField(budget, "waitMillis", waitMillis);
        budget.init();
        return budget;
    }

    private static byte[] png(int width, int height) throws Exception {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var output = new ByteArrayOutputStream();
        ImageIO.write(image, "png", output);
        return output.toByteArray();
    }
}
