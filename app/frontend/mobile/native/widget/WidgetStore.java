package com.chronocloud.chronoflow.widget;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashSet;
import java.util.Set;

/** SharedPreferences-backed widget snapshot and pending completion queue. */
final class WidgetStore {
    private static final String PREFS = "chronoflow_widget";
    private static final String KEY_SNAPSHOT = "snapshot";
    private static final String KEY_PENDING = "pending";
    private static final String KEY_CHECKING = "checking";
    private static final String KEY_CHECKING_AT = "checking_at";
    private static final String KEY_TAB_PREFIX = "tab_";

    private WidgetStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String snapshot(Context context) {
        return prefs(context).getString(KEY_SNAPSHOT, "");
    }

    static JSONObject snapshotJson(Context context) {
        try {
            String raw = snapshot(context);
            if (raw == null || raw.isEmpty()) return null;
            JSONObject value = new JSONObject(raw);
            return value.optInt("version", 0) == 1 ? value : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    static void setSnapshot(Context context, String json) {
        prefs(context).edit().putString(KEY_SNAPSHOT, json).remove(KEY_CHECKING).remove(KEY_CHECKING_AT).apply();
    }

    static Set<Integer> pending(Context context) {
        Set<Integer> ids = new LinkedHashSet<>();
        try {
            JSONArray array = new JSONArray(prefs(context).getString(KEY_PENDING, "[]"));
            for (int i = 0; i < array.length(); i += 1) ids.add(array.getInt(i));
        } catch (Exception ignored) {
            // Corrupted queue: treat as empty.
        }
        return ids;
    }

    static void addPending(Context context, int id) {
        Set<Integer> ids = pending(context);
        ids.add(id);
        savePending(context, ids);
    }

    static void removePending(Context context, Set<Integer> remove) {
        Set<Integer> ids = pending(context);
        ids.removeAll(remove);
        savePending(context, ids);
    }

    static void clearPending(Context context) {
        prefs(context).edit().putString(KEY_PENDING, "[]").apply();
    }

    private static void savePending(Context context, Set<Integer> ids) {
        JSONArray array = new JSONArray();
        for (Integer id : ids) array.put(id);
        prefs(context).edit().putString(KEY_PENDING, array.toString()).apply();
    }

    static void setChecking(Context context, int id) {
        prefs(context).edit().putInt(KEY_CHECKING, id).putLong(KEY_CHECKING_AT, System.currentTimeMillis()).apply();
    }

    /** The checked state is purely visual; ignore it if a second update never arrived. */
    static int checking(Context context) {
        SharedPreferences p = prefs(context);
        long at = p.getLong(KEY_CHECKING_AT, 0L);
        if (at == 0L || System.currentTimeMillis() - at > 2000L) return -1;
        return p.getInt(KEY_CHECKING, -1);
    }

    static void clearChecking(Context context) {
        prefs(context).edit().remove(KEY_CHECKING).remove(KEY_CHECKING_AT).apply();
    }

    /** 每个桌面组件分别记住当前标签页，切页不影响其他组件。 */
    static String tab(Context context, int widgetId) {
        String value = prefs(context).getString(KEY_TAB_PREFIX + widgetId, "events");
        return "todos".equals(value) ? "todos" : "events";
    }

    static void setTab(Context context, int widgetId, String tab) {
        prefs(context).edit()
                .putString(KEY_TAB_PREFIX + widgetId, "todos".equals(tab) ? "todos" : "events")
                .apply();
    }
}
