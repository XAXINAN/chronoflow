package com.chronocloud.chronoflow.taskbar

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

/**
 * 悬浮条的进程看门狗。
 *
 * <p>START_STICKY 能覆盖大部分系统，但国产 ROM 在「最近任务上滑」后仍可能把进程和
 * 前台服务一起清掉。这里补两条恢复路径：
 * <ul>
 *   <li>开机、应用更新、系统快速启动时重新拉起；</li>
 *   <li>每 15 分钟检查一次，只要任一显示入口仍可展示，就恢复服务。</li>
 * </ul>
 *
 * <p>只使用非精确闹钟，不需要 SCHEDULE_EXACT_ALARM；恢复失败不会影响用户开关。
 */
class TaskBarRestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action !in ACCEPTED_ACTIONS) return
        if (!TaskBarStore.isKeepAliveEnabled(context)) {
            TaskBarRestartScheduler.cancel(context)
            return
        }
        if (!TaskBarOverlayService.canRun(context)) {
            TaskBarRestartScheduler.cancel(context)
            return
        }
        TaskBarRestartScheduler.ensurePeriodic(context)
        if (!TaskBarOverlayService.start(context, fromBackground = true)) {
            Log.w(TAG, "任务条后台恢复失败，稍后重试")
            TaskBarRestartScheduler.scheduleRestart(context, RETRY_DELAY_MS)
        }
    }

    private companion object {
        const val TAG = "ChronoFlowTaskBar"
        const val RETRY_DELAY_MS = 30_000L
        val ACCEPTED_ACTIONS = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            "android.intent.action.QUICKBOOT_POWERON",
            "com.htc.intent.action.QUICKBOOT_POWERON",
        )
    }
}

internal object TaskBarRestartScheduler {
    const val ACTION_WATCHDOG = "com.chronocloud.chronoflow.TASKBAR_WATCHDOG"
    private const val TAG = "ChronoFlowTaskBar"
    private const val PERIOD_MS = 15 * 60 * 1000L
    private const val ONE_SHOT_WINDOW_MS = 30_000L
    private const val REQUEST_ONESHOT = 7314
    private const val REQUEST_PERIODIC = 7315

    fun scheduleRestart(context: Context, delayMs: Long) {
        if (!TaskBarStore.isKeepAliveEnabled(context) || !TaskBarOverlayService.canRun(context)) {
            cancel(context)
            return
        }
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        try {
            alarm.setWindow(
                AlarmManager.RTC_WAKEUP,
                System.currentTimeMillis() + delayMs.coerceAtLeast(1_000L),
                ONE_SHOT_WINDOW_MS,
                pending(context, REQUEST_ONESHOT),
            )
        } catch (error: Throwable) {
            Log.w(TAG, "任务条重启闹钟设置失败", error)
        }
    }

    fun ensurePeriodic(context: Context) {
        if (!TaskBarStore.isKeepAliveEnabled(context) || !TaskBarOverlayService.canRun(context)) {
            cancel(context)
            return
        }
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        try {
            alarm.setInexactRepeating(
                AlarmManager.RTC_WAKEUP,
                System.currentTimeMillis() + PERIOD_MS,
                PERIOD_MS,
                pending(context, REQUEST_PERIODIC),
            )
        } catch (error: Throwable) {
            Log.w(TAG, "任务条周期看门狗设置失败", error)
        }
    }

    fun cancel(context: Context) {
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        try {
            alarm.cancel(pending(context, REQUEST_ONESHOT))
            alarm.cancel(pending(context, REQUEST_PERIODIC))
        } catch (error: Throwable) {
            Log.w(TAG, "任务条看门狗取消失败", error)
        }
    }

    private fun pending(context: Context, requestCode: Int): PendingIntent {
        val intent = Intent(context, TaskBarOverlayService::class.java).apply {
            action = ACTION_WATCHDOG
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            PendingIntent.getForegroundService(context, requestCode, intent, flags)
        } else {
            PendingIntent.getService(context, requestCode, intent, flags)
        }
    }
}
