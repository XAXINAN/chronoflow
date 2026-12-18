package com.chronocloud.chronoflow.taskbar

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** 悬浮条和 JS 之间唯一的状态落点。App 被划掉后服务仍能从这里恢复最后一份快照。 */
object TaskBarStore {
    private const val PREFS = "chronoflow_taskbar"
    private const val KEY_PAYLOAD = "payload"
    private const val KEY_WANTED = "wanted"
    private const val KEY_PENDING = "pending_completions"
    private const val KEY_USER_STOPPED = "user_stopped"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun savePayload(context: Context, json: String) {
        prefs(context).edit().putString(KEY_PAYLOAD, json).commit()
    }

    fun payload(context: Context): String? = prefs(context).getString(KEY_PAYLOAD, null)

    /** 关闭任务条或退出账号时，快照和待同步完成必须一起清掉，避免串到下一个账号。 */
    fun clear(context: Context) {
        prefs(context).edit()
            .remove(KEY_PAYLOAD)
            .remove(KEY_PENDING)
            .remove(KEY_WANTED)
            .remove(KEY_USER_STOPPED)
            .commit()
    }

    /** 原生手势/通知停止任务条时只清显示快照，保留尚未同步的完成操作。 */
    fun clearPayload(context: Context) {
        prefs(context).edit().remove(KEY_PAYLOAD).commit()
    }

    fun setWanted(context: Context, wanted: Boolean) {
        prefs(context).edit().putBoolean(KEY_WANTED, wanted).commit()
    }

    fun isWanted(context: Context): Boolean = prefs(context).getBoolean(KEY_WANTED, false)

    fun setUserStopped(context: Context, stopped: Boolean) {
        prefs(context).edit().putBoolean(KEY_USER_STOPPED, stopped).commit()
    }

    /** 读取并消费停止标记；JS 用它把开关同步为关闭，避免下次回前台又自动拉起。 */
    fun consumeUserStopped(context: Context): Boolean {
        val stopped = prefs(context).getBoolean(KEY_USER_STOPPED, false)
        if (stopped) prefs(context).edit().remove(KEY_USER_STOPPED).commit()
        return stopped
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
        prefs(context).edit().putString(KEY_PENDING, array.toString()).commit()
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
        prefs(context).edit().putString(KEY_PENDING, next.toString()).commit()
    }
}
