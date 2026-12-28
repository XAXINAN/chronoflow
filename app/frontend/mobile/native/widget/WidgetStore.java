package com.chronocloud.chronoflow.widget;

import android.content.Context;
import android.content.SharedPreferences;
import com.chronocloud.chronoflow.security.SnapshotCipher;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** SharedPreferences-backed widget snapshot and account-bound pending completion queue. */
final class WidgetStore {
    private static final String PREFS = "chronoflow_widget";
    private static final String KEY_SNAPSHOT = "snapshot";
    private static final String SNAPSHOT_KEY_ALIAS = "chronoflow_widget_snapshot_v1";
    private static final String KEY_PENDING = "pending";
    private static final String KEY_CHECKING = "checking";
    private static final String KEY_CHECKING_AT = "checking_at";
    private static final String KEY_TAB_PREFIX = "tab_";

    private WidgetStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String snapshot(Context context) {
        String raw = SnapshotCipher.read(prefs(context), KEY_SNAPSHOT, SNAPSHOT_KEY_ALIAS);
        return raw == null ? "" : raw;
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
        if (json == null || json.isEmpty()) {
            prefs(context).edit().remove(KEY_SNAPSHOT).remove(KEY_CHECKING).remove(KEY_CHECKING_AT).apply();
            return;
        }
        SnapshotCipher.write(prefs(context), KEY_SNAPSHOT, json, SNAPSHOT_KEY_ALIAS, false);
        prefs(context).edit().remove(KEY_CHECKING).remove(KEY_CHECKING_AT).apply();
    }

    /** 当前账号（从快照读取）；无快照时返回 0。 */
    private static int snapshotAccountId(Context context) {
        JSONObject snapshot = snapshotJson(context);
        if (snapshot == null) return 0;
        return snapshot.optInt("accountId", 0);
    }

    /**
     * 返回当前账号待同步的待办 id。队列条目已绑定 accountId，换号后不会把上一账号的
     * 待办用当前令牌补发；无账号信息时按旧行为返回全部。
     */
    static Set<Integer> pending(Context context) {
        int accountId = snapshotAccountId(context);
        Set<Integer> ids = new LinkedHashSet<>();
        for (PendingEntry entry : readPending(context)) {
            if (accountId <= 0 || entry.accountId == accountId) ids.add(entry.id);
        }
        return ids;
    }

    static void addPending(Context context, int id) {
        int accountId = snapshotAccountId(context);
        List<PendingEntry> entries = readPending(context);
        boolean exists = false;
        for (PendingEntry entry : entries) {
            if (entry.id == id && entry.accountId == accountId) {
                exists = true;
                break;
            }
        }
        if (!exists) entries.add(new PendingEntry(id, accountId));
        savePending(context, entries);
    }

    /** 仅移除当前账号（或无账号信息时按 id）的条目，避免误删其他账号的同 id 待办。 */
    static void removePending(Context context, Set<Integer> remove) {
        int accountId = snapshotAccountId(context);
        List<PendingEntry> kept = new ArrayList<>();
        for (PendingEntry entry : readPending(context)) {
            boolean drop = remove.contains(entry.id) && (accountId <= 0 || entry.accountId == accountId);
            if (!drop) kept.add(entry);
        }
        savePending(context, kept);
    }

    static void clearPending(Context context) {
        prefs(context).edit().putString(KEY_PENDING, "[]").apply();
    }

    private static final class PendingEntry {
        final int id;
        final int accountId;

        PendingEntry(int id, int accountId) {
            this.id = id;
            this.accountId = accountId;
        }
    }

    private static List<PendingEntry> readPending(Context context) {
        List<PendingEntry> entries = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(prefs(context).getString(KEY_PENDING, "[]"));
            for (int i = 0; i < array.length(); i += 1) {
                JSONObject item = array.optJSONObject(i);
                if (item == null) continue;
                int id = item.optInt("id", -1);
                int accountId = item.optInt("accountId", -1);
                if (id > 0 && accountId >= 0) entries.add(new PendingEntry(id, accountId));
            }
        } catch (Exception ignored) {
            // Corrupted queue: treat as empty.
        }
        return entries;
    }

    private static void savePending(Context context, List<PendingEntry> entries) {
        JSONArray array = new JSONArray();
        for (PendingEntry entry : entries) {
            JSONObject item = new JSONObject();
            try {
                item.put("id", entry.id);
                item.put("accountId", entry.accountId);
                array.put(item);
            } catch (Exception ignored) {
                // 单条编码失败不影响其余条目。
            }
        }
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
