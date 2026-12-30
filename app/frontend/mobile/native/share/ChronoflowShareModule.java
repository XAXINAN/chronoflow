package com.chronocloud.chronoflow.share;

import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;
import android.widget.Toast;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;

public class ChronoflowShareModule extends ReactContextBaseJavaModule {
    public static final String ACTION_SHARE_READY = "com.chronocloud.chronoflow.share.ACTION_SHARE_READY";
    private static final String EVENT_SHARE_READY = "ChronoflowShareReady";

    private final ReactApplicationContext context;
    private boolean receiverRegistered = false;
    private final BroadcastReceiver shareReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ignored, Intent intent) {
            if (!ACTION_SHARE_READY.equals(intent == null ? null : intent.getAction())) return;
            ReactApplicationContext reactContext = getReactApplicationContext();
            if (reactContext.hasActiveReactInstance()) reactContext.emitDeviceEvent(EVENT_SHARE_READY);
        }
    };

    public ChronoflowShareModule(ReactApplicationContext context) {
        super(context);
        this.context = context;
    }

    @Override
    public void initialize() {
        super.initialize();
        if (receiverRegistered) return;
        ContextCompat.registerReceiver(
                context,
                shareReceiver,
                new IntentFilter(ACTION_SHARE_READY),
                ContextCompat.RECEIVER_NOT_EXPORTED
        );
        receiverRegistered = true;
    }

    @Override
    public void invalidate() {
        if (receiverRegistered) {
            try {
                context.unregisterReceiver(shareReceiver);
            } catch (Exception ignored) {
                // ReactContext 销毁时系统可能已经解绑。
            }
            receiverRegistered = false;
        }
        super.invalidate();
    }

    @Override
    public String getName() {
        return "ChronoflowShare";
    }

    /** 返回待处理截图的 JSON；没有时返回 null。取走即清空。 */
    @ReactMethod
    public void consumePending(Promise promise) {
        try {
            JSONObject value = ShareStore.consume(context);
            promise.resolve(value == null ? null : value.toString());
        } catch (Exception error) {
            promise.resolve(null);
        }
    }

    /** 把图片保存到系统相册，成功后弹出一条轻提示。 */
    @ReactMethod
    public void saveImageToGallery(String path, String fileName, String mimeType, Promise promise) {
        try {
            String name = safeFileName(fileName, mimeType);
            String mime = normalizeImageMime(mimeType, name);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                saveToMediaStore(path, name, mime);
            } else {
                saveToLegacyPictures(path, name, mime);
            }
            new Handler(Looper.getMainLooper()).post(() ->
                    Toast.makeText(context, "已保存到相册", Toast.LENGTH_SHORT).show());
            promise.resolve(true);
        } catch (Exception error) {
            promise.reject("E_ATTACHMENT_SAVE", messageOr(error, "无法保存图片"), error);
        }
    }

    /** 把图片复制到缓存并通过 FileProvider 调起系统转发面板。 */
    @ReactMethod
    public void shareImage(String path, String mimeType, String fileName, Promise promise) {
        try {
            String name = safeFileName(fileName, mimeType);
            String mime = normalizeImageMime(mimeType, name);
            File target = copyToShareCache(path, name);
            Uri uri = FileProvider.getUriForFile(
                    context,
                    context.getPackageName() + ".FileSystemFileProvider",
                    target
            );
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.setClipData(ClipData.newRawUri("image", uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "转发图片");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            new Handler(Looper.getMainLooper()).post(() -> {
                android.app.Activity activity = context.getCurrentActivity();
                if (activity != null) {
                    activity.startActivity(chooser);
                } else {
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(chooser);
                }
            });
            promise.resolve(true);
        } catch (Exception error) {
            promise.reject("E_ATTACHMENT_SHARE", messageOr(error, "无法转发图片"), error);
        }
    }

    private void saveToMediaStore(String path, String displayName, String mime) throws IOException {
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, displayName);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/ChronoFlow");
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri collection = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Uri item = resolver.insert(collection, values);
        if (item == null) throw new IOException("无法写入系统相册");
        try (InputStream input = openSource(path);
             OutputStream output = resolver.openOutputStream(item)) {
            if (output == null) throw new IOException("无法写入系统相册");
            copyStream(input, output);
            values.clear();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(item, values, null, null);
        } catch (Exception error) {
            try {
                resolver.delete(item, null, null);
            } catch (Exception ignored) {
                // 清理失败交给系统媒体库自行回收。
            }
            throw error instanceof IOException
                    ? (IOException) error
                    : new IOException(messageOr(error, "无法写入系统相册"), error);
        }
    }

    private void saveToLegacyPictures(String path, String displayName, String mime) throws IOException {
        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "ChronoFlow");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("无法创建相册目录");
        File target = new File(dir, displayName);
        try (InputStream input = openSource(path);
             OutputStream output = new FileOutputStream(target)) {
            copyStream(input, output);
        }
        android.media.MediaScannerConnection.scanFile(
                context,
                new String[]{target.getAbsolutePath()},
                new String[]{mime},
                null
        );
    }

    private File copyToShareCache(String path, String displayName) throws IOException {
        File dir = new File(context.getCacheDir(), "outgoing");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("无法创建分享缓存目录");
        File target = new File(dir, System.currentTimeMillis() + "-" + displayName);
        try (InputStream input = openSource(path);
             OutputStream output = new FileOutputStream(target)) {
            copyStream(input, output);
        } catch (Exception error) {
            if (target.exists()) target.delete();
            throw error instanceof IOException
                    ? (IOException) error
                    : new IOException(messageOr(error, "无法读取图片"), error);
        }
        return target;
    }

    private InputStream openSource(String path) throws IOException {
        if (path == null || path.isEmpty()) throw new IOException("图片文件不存在");
        Uri uri = Uri.parse(path);
        String scheme = uri.getScheme();
        if ("content".equals(scheme)) {
            InputStream input = context.getContentResolver().openInputStream(uri);
            if (input == null) throw new IOException("无法读取图片");
            return input;
        }
        File file = "file".equals(scheme) ? new File(uri.getPath()) : new File(path);
        if (!file.exists()) throw new IOException("图片文件不存在");
        return new FileInputStream(file);
    }

    private static void copyStream(InputStream input, OutputStream output) throws IOException {
        byte[] buffer = new byte[16 * 1024];
        int read;
        while ((read = input.read(buffer)) >= 0) {
            output.write(buffer, 0, read);
        }
        output.flush();
    }

    private static String safeFileName(String fileName, String mimeType) {
        String base = fileName == null ? "" : fileName;
        int slash = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'));
        if (slash >= 0) base = base.substring(slash + 1);
        base = base.trim().replaceAll("[\\\\/:*?\"<>|\\x00-\\x1F]+", "_");
        if (base.isEmpty()) base = "chronoflow-" + System.currentTimeMillis();
        if (!base.matches("(?i).+\\.[a-z0-9]{1,6}$")) {
            base = base + extensionFor(mimeType);
        }
        return base;
    }

    private static String normalizeImageMime(String mimeType, String fileName) {
        if (mimeType != null && mimeType.toLowerCase(Locale.ROOT).startsWith("image/")) return mimeType;
        String extension = MimeTypeMap.getFileExtensionFromUrl(fileName == null ? "" : fileName);
        if (!extension.isEmpty()) {
            String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension.toLowerCase(Locale.ROOT));
            if (guessed != null && guessed.startsWith("image/")) return guessed;
        }
        return "image/jpeg";
    }

    private static String extensionFor(String mimeType) {
        String mime = mimeType == null ? "" : mimeType.toLowerCase(Locale.ROOT);
        if (mime.contains("png")) return ".png";
        if (mime.contains("webp")) return ".webp";
        if (mime.contains("gif")) return ".gif";
        if (mime.contains("heic")) return ".heic";
        return ".jpg";
    }

    private static String messageOr(Throwable error, String fallback) {
        String message = error == null ? null : error.getMessage();
        return message == null || message.trim().isEmpty() ? fallback : message;
    }
}
