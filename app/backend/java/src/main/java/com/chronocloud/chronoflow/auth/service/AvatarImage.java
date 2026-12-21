package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import com.drew.imaging.ImageMetadataReader;
import com.drew.metadata.exif.ExifIFD0Directory;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;

final class AvatarImage {
    /** Conservative fallback used by direct callers; the service applies its configured budget. */
    static final int DEFAULT_MAX_PIXELS = 20_000_000;

    private AvatarImage() {}

    static byte[] normalize(byte[] data, int maxBytes) {
        return normalize(data, maxBytes, DEFAULT_MAX_PIXELS);
    }

    static byte[] normalize(byte[] data, int maxBytes, int maxPixels) {
        if (data.length == 0 || data.length > maxBytes) throw ApiException.payloadTooLarge("头像文件超过大小限制");
        if (maxPixels < 1) throw new IllegalArgumentException("invalid pixel budget");
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new IllegalArgumentException("unsupported image");
            ImageReader reader = readers.next();
            try {
                String format = reader.getFormatName().toLowerCase(java.util.Locale.ROOT);
                if (!java.util.Set.of("jpeg", "jpg", "png", "webp").contains(format) || animated(data, format)) throw new IllegalArgumentException("unsupported image");
                reader.setInput(input, false, false);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || (long) width * height > maxPixels) {
                    throw ApiException.payloadTooLarge("图片像素尺寸过大，最多支持 " + maxPixels + " 像素");
                }
                BufferedImage image = reader.read(0);
                int orientation = 1;
                try {
                    var exif = ImageMetadataReader.readMetadata(new ByteArrayInputStream(data)).getFirstDirectoryOfType(ExifIFD0Directory.class);
                    if (exif != null && exif.containsTag(ExifIFD0Directory.TAG_ORIENTATION)) orientation = exif.getInt(ExifIFD0Directory.TAG_ORIENTATION);
                } catch (Exception ignored) { /* No usable EXIF orientation. */ }
                boolean swap = orientation >= 5 && orientation <= 8;
                int w = swap ? height : width, h = swap ? width : height;
                BufferedImage oriented = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
                Graphics2D transform = oriented.createGraphics();
                switch (orientation) {
                    case 2 -> { transform.translate(width, 0); transform.scale(-1, 1); }
                    case 3 -> { transform.translate(width, height); transform.rotate(Math.PI); }
                    case 4 -> { transform.translate(0, height); transform.scale(1, -1); }
                    case 5 -> { transform.rotate(Math.PI / 2); transform.scale(1, -1); }
                    case 6 -> { transform.translate(height, 0); transform.rotate(Math.PI / 2); }
                    case 7 -> { transform.translate(height, width); transform.scale(-1, 1); transform.rotate(Math.PI / 2); }
                    case 8 -> { transform.translate(0, width); transform.rotate(-Math.PI / 2); }
                    default -> { }
                }
                transform.drawImage(image, 0, 0, null);
                transform.dispose();
                BufferedImage result = new BufferedImage(512, 512, BufferedImage.TYPE_INT_RGB);
                Graphics2D g = result.createGraphics();
                g.setColor(Color.WHITE); g.fillRect(0, 0, 512, 512);
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                double scale = Math.min(512.0 / w, 512.0 / h);
                int scaledWidth = Math.max(1, (int) Math.round(w * scale));
                int scaledHeight = Math.max(1, (int) Math.round(h * scale));
                int x = (512 - scaledWidth) / 2, y = (512 - scaledHeight) / 2;
                g.drawImage(oriented, x, y, scaledWidth, scaledHeight, null);
                g.dispose();
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                if (!ImageIO.write(result, "jpeg", output)) throw new IllegalStateException("JPEG writer unavailable");
                return output.toByteArray();
            } finally { reader.dispose(); }
        } catch (ApiException ex) { throw ex; }
        catch (Exception ex) { throw ApiException.unsupportedMediaType("文件不是有效图片或图片尺寸过大", ex); }
    }

    private static boolean animated(byte[] data, String format) {
        if ("png".equals(format)) {
            for (int i = 8; i + 12 <= data.length;) {
                long size = ((data[i] & 255L) << 24) | ((data[i+1] & 255L) << 16) | ((data[i+2] & 255L) << 8) | (data[i+3] & 255L);
                if (size > data.length - i - 12L) return true;
                if (data[i+4] == 'a' && data[i+5] == 'c' && data[i+6] == 'T' && data[i+7] == 'L') return true;
                i += (int) size + 12;
            }
        }
        return "webp".equals(format) && data.length >= 21 && data[12] == 'V' && data[13] == 'P' && data[14] == '8' && data[15] == 'X' && (data[20] & 2) != 0;
    }
}
