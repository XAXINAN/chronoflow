package com.chronocloud.chronoflow.share;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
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
            ShareStore.save(this, target.getAbsolutePath(), name, mime, target.length());
            Intent launch = new Intent(this, MainActivity.class);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(launch);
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
}
