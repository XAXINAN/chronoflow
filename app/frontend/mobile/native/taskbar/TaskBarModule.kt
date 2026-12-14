package com.chronocloud.chronoflow.taskbar

import android.app.AppOpsManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import org.json.JSONArray

/** JS 与悬浮窗之间唯一的桥。模块不缓存业务数据，快照统一落在 TaskBarStore。 */
class TaskBarModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName(): String = NAME

    @ReactMethod
    fun update(payloadJson: String, promise: Promise) {
        try {
            TaskBarStore.savePayload(context, payloadJson)
            TaskBarOverlayService.refresh(context)
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_UPDATE", error.message ?: "任务条更新失败", error)
        }
    }

    @ReactMethod
    fun clear(promise: Promise) {
        try {
            TaskBarStore.clear(context)
            TaskBarOverlayService.refresh(context)
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_CLEAR", error.message ?: "任务条清理失败", error)
        }
    }

    @ReactMethod
    fun canDrawOverlays(promise: Promise) {
        promise.resolve(Settings.canDrawOverlays(context))
    }

    @ReactMethod
    fun requestOverlayPermission(promise: Promise) {
        try {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${context.packageName}"),
            ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
            val activity = context.currentActivity
            if (activity != null) activity.startActivity(intent) else context.startActivity(intent)
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_OVERLAY_PERMISSION", error.message ?: "无法打开悬浮窗授权页", error)
        }
    }

    @ReactMethod
    fun hasUsageAccess(promise: Promise) {
        promise.resolve(hasUsageAccess())
    }

    @ReactMethod
    fun requestUsageAccess(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val activity = context.currentActivity
            if (activity != null) activity.startActivity(intent) else context.startActivity(intent)
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_USAGE_PERMISSION", error.message ?: "无法打开使用情况授权页", error)
        }
    }

    @ReactMethod
    fun startOverlay(promise: Promise) {
        try {
            if (!Settings.canDrawOverlays(context)) {
                promise.resolve(false)
                return
            }
            // 用户主动从设置里开启时，清除上一次通过悬浮条/通知停止留下的标记。
            TaskBarStore.setUserStopped(context, false)
            TaskBarStore.setWanted(context, true)
            if (TaskBarOverlayService.start(context)) {
                promise.resolve(true)
            } else {
                TaskBarStore.setWanted(context, false)
                promise.reject("E_TASKBAR_START", "系统拒绝了任务条后台服务，请检查自启动和后台运行权限。")
            }
        } catch (error: Exception) {
            TaskBarStore.setWanted(context, false)
            promise.reject("E_TASKBAR_START", error.message ?: "任务条启动失败", error)
        }
    }

    @ReactMethod
    fun stopOverlay(promise: Promise) {
        try {
            TaskBarStore.setWanted(context, false)
            TaskBarOverlayService.stop(context)
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_STOP", error.message ?: "任务条关闭失败", error)
        }
    }

    @ReactMethod
    fun isOverlayRunning(promise: Promise) {
        promise.resolve(TaskBarOverlayService.isRunning())
    }

    @ReactMethod
    fun consumeUserStopped(promise: Promise) {
        try {
            promise.resolve(TaskBarStore.consumeUserStopped(context))
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_STOPPED", error.message ?: "读取任务条关闭状态失败", error)
        }
    }

    @ReactMethod
    fun pendingCompletions(promise: Promise) {
        try {
            promise.resolve(TaskBarStore.pending(context).toString())
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_PENDING", error.message ?: "读取待同步完成失败", error)
        }
    }

    @ReactMethod
    fun ackCompletions(keysJson: String, promise: Promise) {
        try {
            TaskBarStore.acknowledge(context, JSONArray(keysJson))
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_ACK", error.message ?: "确认待同步完成失败", error)
        }
    }

    @ReactMethod
    fun diagnostics(promise: Promise) {
        val payload = Arguments.createMap().apply {
            putString("module", NAME)
            putBoolean("wanted", TaskBarStore.isWanted(context))
            putBoolean("running", TaskBarOverlayService.isRunning())
            putBoolean("overlayPermission", Settings.canDrawOverlays(context))
            putBoolean("usageAccess", hasUsageAccess())
            putInt("pendingCompletions", TaskBarStore.pending(context).length())
            putString("manufacturer", Build.MANUFACTURER ?: "")
            putString("model", Build.MODEL ?: "")
            putInt("sdk", Build.VERSION.SDK_INT)
        }
        promise.resolve(payload)
    }

    private fun hasUsageAccess(): Boolean {
        val appOps = context.getSystemService(AppOpsManager::class.java) ?: return false
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName,
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName,
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    companion object {
        const val NAME = "ChronoflowTaskBar"
    }
}
