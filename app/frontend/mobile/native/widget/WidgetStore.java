package com.chronocloud.chronoflow.widget;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** SharedPreferences-backed widget snapshot and pending completion queue. */
final class WidgetStore {
    private static final String PREFS = "chronoflow_widget";
    private static final String KEY_SNAPSHOT = "snapshot";
    private static final String KEY_PENDING = "pending";
    private static final String KEY_CHECKING = "checking";
    private static final String KEY_CHECKING_AT = "checking_at";
    private static final String KEY_TAB_PREFIX = "tab_";

    /** 待同步勾选与所属账号绑定，避免切换账号后把旧账号的操作带过去。 */
    static final class PendingItem {
        final int id;
        final long accountId;

        PendingItem(int id, long accountId) {
            this.id = id;
            this.accountId = accountId;
        }
    }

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

    static long snapshotAccountId(Context context) {
        JSONObject value = snapshotJson(context);
        if (value == null || value.isNull("accountId")) return -1L;
        return value.optLong("accountId", -1L);
    }

    static void setSnapshot(Context context, String json) {
        prefs(context).edit()
                .putString(KEY_SNAPSHOT, json)
                .remove(KEY_CHECKING)
                .remove(KEY_CHECKING_AT)
                .commit();
    }

    /**
     * 兼容旧版只存数字 id 的队列；新写入使用 {id, accountId} 对象。
     */
    static List<PendingItem> pending(Context context) {
        List<PendingItem> items = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        try {
            JSONArray array = new JSONArray(prefs(context).getString(KEY_PENDING, "[]"));
            for (int i = 0; i < array.length(); i += 1) {
                Object raw = array.opt(i);
                int id = -1;
                long accountId = 0L;
                if (raw instanceof Number) {
                    id = ((Number) raw).intValue();
                } else if (raw instanceof JSONObject) {
                    JSONObject item = (JSONObject) raw;
                    id = item.optInt("id", -1);
                    accountId = item.optLong("accountId", 0L);
                }
                if (id <= 0) continue;
                String key = accountId + ":" + id;
                if (!seen.add(key)) continue;
                items.add(new PendingItem(id, accountId));
            }
        } catch (Exception ignored) {
            // Corrupted queue: treat as empty.
        }
        return items;
    }

    /** 当前快照对应账号需要隐藏的待同步待办；旧版无账号记录按当前账号处理。 */
    static Set<Integer> pendingIds(Context context, long accountId) {
        Set<Integer> ids = new LinkedHashSet<>();
        for (PendingItem item : pending(context)) {
            if (item.accountId == 0L || item.accountId == accountId) ids.add(item.id);
        }
        return ids;
    }

    static void addPending(Context context, int id, long accountId) {
        if (id <= 0 || accountId <= 0) return;
        List<PendingItem> items = pending(context);
        items.removeIf(item -> item.id == id);
        items.add(new PendingItem(id, accountId));
        savePending(context, items);
    }

    static void removePending(Context context, Set<Integer> remove) {
        List<PendingItem> items = pending(context);
        items.removeIf(item -> remove.contains(item.id));
        savePending(context, items);
    }

    /** 快照切换账号时清掉其他账号遗留的待同步项，避免跨账号补发。 */
    static void retainPendingForAccount(Context context, long accountId) {
        if (accountId <= 0) return;
        List<PendingItem> items = pending(context);
        List<PendingItem> retained = new ArrayList<>();
        for (PendingItem item : items) {
            if (item.accountId == 0L || item.accountId == accountId) retained.add(item);
        }
        if (retained.size() != items.size()) savePending(context, retained);
    }

    static void clearPending(Context context) {
        prefs(context).edit().putString(KEY_PENDING, "[]").commit();
    }

    private static void savePending(Context context, List<PendingItem> items) {
        JSONArray array = new JSONArray();
        for (PendingItem item : items) {
            try {
                JSONObject object = new JSONObject();
                object.put("id", item.id);
                object.put("accountId", item.accountId);
                array.put(object);
            } catch (Exception ignored) {
                // JSONObject.put(String, long) 不会失败；保留防御性 catch。
            }
        }
        prefs(context).edit().putString(KEY_PENDING, array.toString()).commit();
    }

    static void setChecking(Context context, int id) {
        prefs(context).edit()
                .putInt(KEY_CHECKING, id)
                .putLong(KEY_CHECKING_AT, System.currentTimeMillis())
                .commit();
    }

    /** The checked state is purely visual; ignore it if a second update never arrived. */
    static int checking(Context context) {
        SharedPreferences p = prefs(context);
        long at = p.getLong(KEY_CHECKING_AT, 0L);
        if (at == 0L || System.currentTimeMillis() - at > 2000L) return -1;
        return p.getInt(KEY_CHECKING, -1);
    }

    static void clearChecking(Context context) {
        prefs(context).edit().remove(KEY_CHECKING).remove(KEY_CHECKING_AT).commit();
    }

    /** 每个桌面组件分别记住当前标签页，切页不影响其他组件。 */
    static String tab(Context context, int widgetId) {
        String value = prefs(context).getString(KEY_TAB_PREFIX + widgetId, "events");
        return "todos".equals(value) ? "todos" : "events";
    }

    static void setTab(Context context, int widgetId, String tab) {
        prefs(context).edit()
                .putString(KEY_TAB_PREFIX + widgetId, "todos".equals(tab) ? "todos" : "events")
                .commit();
    }
}
