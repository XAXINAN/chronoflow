package com.chronocloud.chronoflow.taskbar

import android.content.Context
import com.chronocloud.chronoflow.security.SnapshotCipher
import org.json.JSONArray
import org.json.JSONObject

/** 悬浮条和 JS 之间唯一的状态落点。App 被划掉后服务仍能从这里恢复最后一份快照。 */
object TaskBarStore {
    private const val PREFS = "chronoflow_taskbar"
    private const val KEY_PAYLOAD = "payload"
    private const val KEY_PAYLOAD_ALIAS = "chronoflow_taskbar_payload_v1"
    private const val KEY_WANTED = "wanted"
    private const val KEY_DESKTOP_ENABLED = "desktop_enabled"
    private const val KEY_STATUS_ENABLED = "status_enabled"
    private const val KEY_PENDING = "pending_completions"
    private const val KEY_USER_STOPPED = "user_stopped"
    private const val KEY_LOCKSCREEN_HIDE_TITLES = "lockscreen_hide_titles"
    private const val KEY_KEEP_ALIVE_ENABLED = "keep_alive_enabled"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** 旧版只有一个总开关；升级后默认保持原行为，把旧开关迁移为两个入口都开启。 */
    private fun migratedPrefs(context: Context) = prefs(context).also { current ->
        if (!current.contains(KEY_DESKTOP_ENABLED) && !current.contains(KEY_STATUS_ENABLED) && current.contains(KEY_WANTED)) {
            val legacyWanted = current.getBoolean(KEY_WANTED, false)
            current.edit()
                .putBoolean(KEY_DESKTOP_ENABLED, legacyWanted)
                .putBoolean(KEY_STATUS_ENABLED, legacyWanted)
                .commit()
        }
    }

    fun savePayload(context: Context, json: String) {
        SnapshotCipher.write(prefs(context), KEY_PAYLOAD, json, KEY_PAYLOAD_ALIAS, false)
    }

    fun payload(context: Context): String? =
        SnapshotCipher.read(prefs(context), KEY_PAYLOAD, KEY_PAYLOAD_ALIAS)

    /** 关闭任务条或退出账号时，快照和待同步完成必须一起清掉，避免串到下一个账号。 */
    fun clear(context: Context) {
        prefs(context).edit()
            .remove(KEY_PAYLOAD)
            .remove(KEY_PENDING)
            .remove(KEY_WANTED)
            .remove(KEY_DESKTOP_ENABLED)
            .remove(KEY_STATUS_ENABLED)
            .remove(KEY_USER_STOPPED)
            .commit()
    }

    /** 原生手势/通知停止任务条时只清显示快照，保留尚未同步的完成操作。 */
    fun clearPayload(context: Context) {
        prefs(context).edit().remove(KEY_PAYLOAD).commit()
    }

    fun isDisplayModeConfigured(context: Context): Boolean {
        val current = migratedPrefs(context)
        return current.contains(KEY_DESKTOP_ENABLED) || current.contains(KEY_STATUS_ENABLED)
    }

    fun setDisplayModes(context: Context, desktopEnabled: Boolean, statusEnabled: Boolean) {
        prefs(context).edit()
            .putBoolean(KEY_DESKTOP_ENABLED, desktopEnabled)
            .putBoolean(KEY_STATUS_ENABLED, statusEnabled)
            .putBoolean(KEY_WANTED, desktopEnabled || statusEnabled)
            .commit()
    }

    fun isDesktopEnabled(context: Context): Boolean =
        migratedPrefs(context).getBoolean(KEY_DESKTOP_ENABLED, false)

    fun setDesktopEnabled(context: Context, enabled: Boolean) {
        val current = migratedPrefs(context)
        val statusEnabled = current.getBoolean(KEY_STATUS_ENABLED, false)
        current.edit()
            .putBoolean(KEY_DESKTOP_ENABLED, enabled)
            .putBoolean(KEY_WANTED, enabled || statusEnabled)
            .commit()
    }

    fun isStatusEnabled(context: Context): Boolean =
        migratedPrefs(context).getBoolean(KEY_STATUS_ENABLED, false)

    fun setStatusEnabled(context: Context, enabled: Boolean) {
        val current = migratedPrefs(context)
        val desktopEnabled = current.getBoolean(KEY_DESKTOP_ENABLED, false)
        current.edit()
            .putBoolean(KEY_STATUS_ENABLED, enabled)
            .putBoolean(KEY_WANTED, desktopEnabled || enabled)
            .commit()
    }

    fun setWanted(context: Context, wanted: Boolean) {
        setDisplayModes(context, wanted, wanted)
    }

    fun isWanted(context: Context): Boolean = isDesktopEnabled(context) || isStatusEnabled(context)

    fun setUserStopped(context: Context, stopped: Boolean) {
        prefs(context).edit().putBoolean(KEY_USER_STOPPED, stopped).commit()
    }

    /** 停止标记是持久状态，只有用户重新开启时才会清除，避免被看门狗反复拉起。 */
    fun isUserStopped(context: Context): Boolean = prefs(context).getBoolean(KEY_USER_STOPPED, false)

    fun setLockScreenHideTitles(context: Context, hideTitles: Boolean) {
        prefs(context).edit().putBoolean(KEY_LOCKSCREEN_HIDE_TITLES, hideTitles).apply()
    }

    fun isLockScreenHideTitles(context: Context): Boolean =
        prefs(context).getBoolean(KEY_LOCKSCREEN_HIDE_TITLES, false)

    /** 后台保活默认开启，延续旧版看门狗行为；关闭后不再自动拉起被系统清理的服务。 */
    fun isKeepAliveEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_KEEP_ALIVE_ENABLED, true)

    fun setKeepAliveEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_KEEP_ALIVE_ENABLED, enabled).commit()
    }

    fun enqueueCompletion(context: Context, item: TaskBarModel.Item) {
        if (item.kind != "todo" || !item.canComplete) return
        val array = pending(context)
        for (index in 0 until array.length()) {
            val row = array.optJSONObject(index) ?: continue
            if (row.optString("key") == item.key) return
        }
        array.put(
            JSONObject().apply {
                put("key", item.key)
                put("kind", item.kind)
                put("source", item.source)
                put("id", item.id)
            }
        )
        prefs(context).edit().putString(KEY_PENDING, array.toString()).apply()
    }

    fun pending(context: Context): JSONArray {
        val raw = prefs(context).getString(KEY_PENDING, null) ?: return JSONArray()
        return try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
    }

    /** 悬浮条渲染时同时过滤待同步队列，避免服务重启后被勾掉的待办又闪回来。 */
    fun pendingKeys(context: Context): Set<String> {
        val pending = pending(context)
        return buildSet {
            for (index in 0 until pending.length()) {
                val row = pending.optJSONObject(index) ?: continue
                row.optString("key").takeIf { it.isNotBlank() }?.let(::add)
            }
        }
    }

    /** 撤销最近一次在悬浮条/通知卡片上的勾选；尚未同步时直接移除队列即可恢复事项。 */
    fun undoLastPending(context: Context): Boolean {
        val current = pending(context)
        if (current.length() == 0) return false
        val next = JSONArray()
        for (index in 0 until current.length() - 1) {
            current.optJSONObject(index)?.let(next::put)
        }
        prefs(context).edit().putString(KEY_PENDING, next.toString()).apply()
        return true
    }

    fun acknowledge(context: Context, keys: JSONArray) {
        val completed = buildSet {
            for (index in 0 until keys.length()) {
                keys.optString(index).takeIf { it.isNotBlank() }?.let(::add)
            }
        }
        if (completed.isEmpty()) return
        val current = pending(context)
        val next = JSONArray()
        for (index in 0 until current.length()) {
            val row = current.optJSONObject(index) ?: continue
            if (row.optString("key") !in completed) next.put(row)
        }
        prefs(context).edit().putString(KEY_PENDING, next.toString()).apply()
    }
}
