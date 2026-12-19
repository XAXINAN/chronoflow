package com.chronocloud.chronoflow.share;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import android.widget.Toast;

import com.chronocloud.chronoflow.MainActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * 系统截屏/相册分享入口：把收到的图片复制到应用缓存，保存为待处理分享，
 * 然后打开主界面；React Native 启动后取走并让用户选择新建日程或待办。
 */
public class ShareActivity extends Activity {
    private static final long MAX_RECOGNITION_BYTES = 700L * 1024L;
    private static final int RECOGNITION_MAX_EDGE = 2000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) {
            finish();
            return;
        }
        Uri uri = streamUri(intent);
        if (uri == null) {
            Toast.makeText(this, "没有收到图片", Toast.LENGTH_SHORT).show();
            finish();
            return;
        }
        try {
            ContentResolver resolver = getContentResolver();
            String mime = resolver.getType(uri);
            if (mime == null || !mime.startsWith("image/")) mime = intent.getType();
            if (mime == null || !mime.startsWith("image/")) {
                Toast.makeText(this, "只支持图片", Toast.LENGTH_SHORT).show();
                finish();
                return;
            }
            String name = displayName(resolver, uri);
            if (name == null || name.trim().isEmpty()) {
                name = "screenshot-" + System.currentTimeMillis() + extensionFor(mime);
            }
            File dir = new File(getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) throw new java.io.IOException("cache dir");
            File target = new File(dir, "shared-" + System.currentTimeMillis() + extensionFor(mime));
            try {
                try (InputStream input = resolver.openInputStream(uri);
                     OutputStream output = new FileOutputStream(target)) {
                    if (input == null) throw new java.io.IOException("open stream");
                    byte[] buffer = new byte[16 * 1024];
                    long total = 0L;
                    int read;
                    while ((read = input.read(buffer)) >= 0) {
                        total += read;
                        if (total > 15L * 1024L * 1024L) throw new java.io.IOException("image too large");
                        output.write(buffer, 0, read);
                    }
                }
            } catch (Exception error) {
                if (target.exists()) target.delete();
                throw error;
            }
            File recognition = createRecognitionCopy(target, mime);
            String recognitionMime = null;
            if (recognition != null) {
                recognitionMime = recognition.equals(target) && isRecognizableMime(mime) ? mime : "image/jpeg";
            }
            ShareStore.save(
                this,
                target.getAbsolutePath(),
                name,
                mime,
                target.length(),
                recognition == null ? null : recognition.getAbsolutePath(),
                recognitionMime,
                recognition == null ? 0L : recognition.length()
            );
            Intent launch = new Intent(this, MainActivity.class);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(launch);
            Intent ready = new Intent(ChronoflowShareModule.ACTION_SHARE_READY);
            ready.setPackage(getPackageName());
            sendBroadcast(ready);
        } catch (Exception error) {
            Toast.makeText(this, "无法读取截图，请重试", Toast.LENGTH_SHORT).show();
        } finally {
            finish();
        }
    }

    private static Uri streamUri(Intent intent) {
        if (Build.VERSION.SDK_INT >= 33) {
            Uri direct = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            if (direct != null) return direct;
        } else {
            Object direct = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (direct instanceof Uri) return (Uri) direct;
        }
        ClipData clip = intent.getClipData();
        if (clip != null && clip.getItemCount() > 0) return clip.getItemAt(0).getUri();
        return null;
    }

    private static String displayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) return cursor.getString(index);
            }
        } catch (Exception ignored) {
            // Fall back to a generated name.
        }
        return null;
    }

    private static String extensionFor(String mime) {
        String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
        if (extension == null || extension.isEmpty()) return ".jpg";
        return "." + extension;
    }

    private static boolean isRecognizableMime(String mime) {
        if (mime == null) return false;
        String normalized = mime.toLowerCase();
        return "image/jpeg".equals(normalized) || "image/png".equals(normalized) || "image/webp".equals(normalized);
    }

    /**
     * 原图继续作为附件上传；另外生成一张不超过 700KB 的识别副本，
     * 让当前 /ai/image-draft 的 1MB base64 限制可以稳定处理手机长截图。
     */
    private static File createRecognitionCopy(File original, String mime) {
        Bitmap working = null;
        try {
            if (original.length() > 0 && original.length() <= MAX_RECOGNITION_BYTES && isRecognizableMime(mime)) {
                return original;
            }
            working = decodeScaled(original);
            if (working == null) return null;
            if (working.hasAlpha()) {
                Bitmap flattened = Bitmap.createBitmap(working.getWidth(), working.getHeight(), Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(flattened);
                canvas.drawColor(Color.WHITE);
                canvas.drawBitmap(working, 0f, 0f, null);
                working.recycle();
                working = flattened;
            }
            File dir = original.getParentFile();
            if (dir == null || (!dir.exists() && !dir.mkdirs())) return null;
            File candidate = new File(dir, "recognition-" + System.currentTimeMillis() + ".jpg");
            int[] qualities = new int[]{82, 72, 62, 52, 42, 32};
            while (true) {
                for (int quality : qualities) {
                    try (OutputStream output = new FileOutputStream(candidate)) {
                        if (!working.compress(Bitmap.CompressFormat.JPEG, quality, output)) continue;
                    }
                    if (candidate.length() > 0 && candidate.length() <= MAX_RECOGNITION_BYTES) {
                        return candidate;
                    }
                }
                int width = working.getWidth();
                int height = working.getHeight();
                if (Math.max(width, height) <= 900) break;
                int nextWidth = Math.max(1, Math.round(width * 0.8f));
                int nextHeight = Math.max(1, Math.round(height * 0.8f));
                Bitmap smaller = Bitmap.createScaledBitmap(working, nextWidth, nextHeight, true);
                if (smaller != working) working.recycle();
                working = smaller;
            }
            if (candidate.exists()) candidate.delete();
            return null;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (working != null && !working.isRecycled()) working.recycle();
        }
    }

    private static Bitmap decodeScaled(File file) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
        int sample = 1;
        while (Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= RECOGNITION_MAX_EDGE) {
            sample *= 2;
        }
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        options.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap decoded = BitmapFactory.decodeFile(file.getAbsolutePath(), options);
        if (decoded == null) return null;
        int longest = Math.max(decoded.getWidth(), decoded.getHeight());
        if (longest <= RECOGNITION_MAX_EDGE) return decoded;
        float scale = RECOGNITION_MAX_EDGE / (float) longest;
        int width = Math.max(1, Math.round(decoded.getWidth() * scale));
        int height = Math.max(1, Math.round(decoded.getHeight() * scale));
        Bitmap scaled = Bitmap.createScaledBitmap(decoded, width, height, true);
        if (scaled != decoded) decoded.recycle();
        return scaled;
    }
}
