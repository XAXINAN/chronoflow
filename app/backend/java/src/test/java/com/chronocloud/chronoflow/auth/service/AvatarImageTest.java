package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class AvatarImageTest {
    @Test void normalizesAndStripsTransparency() throws Exception {
        BufferedImage source = new BufferedImage(100, 40, BufferedImage.TYPE_INT_ARGB);
        source.setRGB(50, 20, Color.RED.getRGB());
        var input = new ByteArrayOutputStream();
        ImageIO.write(source,"png",input);
        byte[] output = AvatarImage.normalize(input.toByteArray(), 5_242_880);
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(output));
        assertEquals(512,image.getWidth()); assertEquals(512,image.getHeight());
        assertFalse(image.getColorModel().hasAlpha());
        assertTrue((image.getRGB(0,0) & 0xffffff) > 0xf0f0f0);
    }
    @Test void rejectsInvalidAndOversizedBytes() {
        assertEquals(415, assertThrows(ResponseStatusException.class, () -> AvatarImage.normalize(new byte[]{1,2,3}, 10)).getStatusCode().value());
        assertEquals(413, assertThrows(ResponseStatusException.class, () -> AvatarImage.normalize(new byte[11], 10)).getStatusCode().value());
    }
}
