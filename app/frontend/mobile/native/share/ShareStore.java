package com.chronocloud.chronoflow.share;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

/** 保存系统分享进来的图片，等待 React Native 启动后取走。 */
final class ShareStore {
    private static final String PREFS = "chronoflow_share";
    private static final String KEY_PATH = "path";
    private static final String KEY_NAME = "name";
    private static final String KEY_MIME = "mime";
    private static final String KEY_SIZE = "size";
    private static final String KEY_RECOGNITION_PATH = "recognition_path";
    private static final String KEY_RECOGNITION_MIME = "recognition_mime";
    private static final String KEY_RECOGNITION_SIZE = "recognition_size";
    private static final String KEY_AT = "at";
    private static final long MAX_AGE_MS = 24L * 60L * 60L * 1000L;

    private ShareStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void save(Context context, String path, String name, String mime, long size,
                     String recognitionPath, String recognitionMime, long recognitionSize) {
        android.content.SharedPreferences.Editor editor = prefs(context).edit()
                .putString(KEY_PATH, path)
                .putString(KEY_NAME, name)
                .putString(KEY_MIME, mime)
                .putLong(KEY_SIZE, size)
                .putLong(KEY_AT, System.currentTimeMillis());
        if (recognitionPath != null && !recognitionPath.isEmpty()) {
            editor.putString(KEY_RECOGNITION_PATH, recognitionPath)
                    .putString(KEY_RECOGNITION_MIME, recognitionMime)
                    .putLong(KEY_RECOGNITION_SIZE, recognitionSize);
        } else {
            editor.remove(KEY_RECOGNITION_PATH)
                    .remove(KEY_RECOGNITION_MIME)
                    .remove(KEY_RECOGNITION_SIZE);
        }
        editor.commit();
    }

    /** 取走并清空；超过 24 小时的分享视为已过期。 */
    static JSONObject consume(Context context) {
        SharedPreferences p = prefs(context);
        String path = p.getString(KEY_PATH, "");
        String name = p.getString(KEY_NAME, "");
        String mime = p.getString(KEY_MIME, "");
        long size = p.getLong(KEY_SIZE, 0L);
        String recognitionPath = p.getString(KEY_RECOGNITION_PATH, "");
        String recognitionMime = p.getString(KEY_RECOGNITION_MIME, "");
        long recognitionSize = p.getLong(KEY_RECOGNITION_SIZE, 0L);
        long at = p.getLong(KEY_AT, 0L);
        clear(context);
        if (path == null || path.isEmpty()) return null;
        if (at <= 0L || System.currentTimeMillis() - at > MAX_AGE_MS) return null;
        try {
            JSONObject value = new JSONObject();
            value.put("uri", android.net.Uri.fromFile(new java.io.File(path)).toString());
            value.put("name", name);
            value.put("mimeType", mime);
            value.put("size", size);
            if (recognitionPath != null && !recognitionPath.isEmpty()) {
                value.put("recognitionUri", android.net.Uri.fromFile(new java.io.File(recognitionPath)).toString());
                value.put("recognitionMimeType", recognitionMime);
                value.put("recognitionSize", recognitionSize);
            }
            return value;
        } catch (Exception ignored) {
            return null;
        }
    }

    static void clear(Context context) {
        prefs(context).edit().clear().commit();
    }
}
