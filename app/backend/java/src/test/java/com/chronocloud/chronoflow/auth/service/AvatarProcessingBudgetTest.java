package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

/** Item 14: configurable pixel and concurrency budgets. */
class AvatarProcessingBudgetTest {
    @Test void rejectsImagesAboveConfiguredPixelBudget() throws Exception {
        var budget = budget(100, 1, 10);
        var exception = assertThrows(ResponseStatusException.class,
                () -> budget.normalize(png(20, 20), 5_242_880));
        assertEquals(413, exception.getStatusCode().value());
        assertTrue(exception.getReason().contains("像素"));
    }

    @Test void rejectsWhenConcurrentProcessingBudgetIsExhausted() throws Exception {
        var budget = budget(100_000_000, 1, 20);
        assertTrue(budget.acquire());
        try {
            var exception = assertThrows(ResponseStatusException.class,
                    () -> budget.normalize(png(20, 20), 5_242_880));
            assertEquals(429, exception.getStatusCode().value());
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
