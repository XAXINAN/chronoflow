package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import static org.junit.jupiter.api.Assertions.*;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;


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
        assertEquals(ApiException.Kind.UNSUPPORTED_MEDIA_TYPE, assertThrows(ApiException.class, () -> AvatarImage.normalize(new byte[]{1,2,3}, 10)).kind());
        assertEquals(ApiException.Kind.PAYLOAD_TOO_LARGE, assertThrows(ApiException.class, () -> AvatarImage.normalize(new byte[11], 10)).kind());
    }

    @Test void retainsBothEdgesOfLandscapeImageAndAddsPadding() throws Exception {
        BufferedImage source = new BufferedImage(200, 100, BufferedImage.TYPE_INT_RGB);
        var g = source.createGraphics();
        g.setColor(Color.RED); g.fillRect(0, 0, 100, 100);
        g.setColor(Color.BLUE); g.fillRect(100, 0, 100, 100);
        g.dispose();
        var input = new ByteArrayOutputStream();
        ImageIO.write(source, "png", input);
        BufferedImage result = ImageIO.read(new ByteArrayInputStream(AvatarImage.normalize(input.toByteArray(), 5_242_880)));
        Color left = new Color(result.getRGB(25, 256));
        Color right = new Color(result.getRGB(486, 256));
        Color padding = new Color(result.getRGB(256, 25));
        assertTrue(left.getRed() > 200 && left.getBlue() < 50);
        assertTrue(right.getBlue() > 200 && right.getRed() < 50);
        assertTrue(padding.getRed() > 240 && padding.getGreen() > 240 && padding.getBlue() > 240);
    }

    @Test void retainsBothEdgesOfPortraitImage() throws Exception {
        BufferedImage source = new BufferedImage(100, 200, BufferedImage.TYPE_INT_RGB);
        var g = source.createGraphics();
        g.setColor(Color.RED); g.fillRect(0, 0, 100, 100);
        g.setColor(Color.BLUE); g.fillRect(0, 100, 100, 100);
        g.dispose();
        var input = new ByteArrayOutputStream();
        ImageIO.write(source, "png", input);
        BufferedImage result = ImageIO.read(new ByteArrayInputStream(AvatarImage.normalize(input.toByteArray(), 5_242_880)));
        assertTrue(new Color(result.getRGB(256, 25)).getRed() > 200);
        assertTrue(new Color(result.getRGB(256, 486)).getBlue() > 200);
        assertTrue(new Color(result.getRGB(25, 256)).getGreen() > 240);
    }
}
