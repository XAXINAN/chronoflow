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
    private static final String KEY_AT = "at";
    private static final long MAX_AGE_MS = 24L * 60L * 60L * 1000L;

    private ShareStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void save(Context context, String path, String name, String mime, long size) {
        prefs(context).edit()
                .putString(KEY_PATH, path)
                .putString(KEY_NAME, name)
                .putString(KEY_MIME, mime)
                .putLong(KEY_SIZE, size)
                .putLong(KEY_AT, System.currentTimeMillis())
                .apply();
    }

    /** 取走并清空；超过 24 小时的分享视为已过期。 */
    static JSONObject consume(Context context) {
        SharedPreferences p = prefs(context);
        String path = p.getString(KEY_PATH, "");
        String name = p.getString(KEY_NAME, "");
        String mime = p.getString(KEY_MIME, "");
        long size = p.getLong(KEY_SIZE, 0L);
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
            return value;
        } catch (Exception ignored) {
            return null;
        }
    }

    static void clear(Context context) {
        prefs(context).edit().clear().apply();
    }
}
