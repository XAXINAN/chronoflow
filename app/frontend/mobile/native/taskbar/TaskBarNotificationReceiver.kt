package com.chronocloud.chronoflow.taskbar

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** 通知卡片（含锁屏）上的圆圈：写入待同步完成队列，等 App 回前台统一提交。 */
class TaskBarNotificationReceiver : BroadcastReceiver() {

    companion object {
        const val ACTION_COMPLETE = "com.chronocloud.chronoflow.TASKBAR_NOTIFICATION_COMPLETE"
    }

    override fun onReceive(context: Context?, intent: Intent?) {
        if (context == null || intent?.action != ACTION_COMPLETE) return
        val key = intent.getStringExtra("key") ?: return
        val kind = intent.getStringExtra("kind") ?: return
        val source = intent.getStringExtra("source") ?: return
        val id = intent.getLongExtra("id", 0L)
        if (kind != "todo" || id <= 0L) return
        TaskBarStore.enqueueCompletion(
            context,
            TaskBarModel.Item(
                key = key,
                kind = kind,
                source = source,
                id = id,
                title = "",
                at = null,
                orgName = null,
                canComplete = true,
            ),
        )
        TaskBarOverlayService.refresh(context)
    }
}
