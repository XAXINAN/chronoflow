package com.chronocloud.chronoflow.taskbar

import android.app.AppOpsManager
import android.app.KeyguardManager
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import org.json.JSONArray
import java.util.Locale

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
    fun isIgnoringBatteryOptimizations(promise: Promise) {
        val power = context.getSystemService(PowerManager::class.java)
        promise.resolve(power?.isIgnoringBatteryOptimizations(context.packageName) ?: false)
    }

    @ReactMethod
    fun requestIgnoreBatteryOptimizations(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val activity = context.currentActivity
            if (activity != null) activity.startActivity(intent) else context.startActivity(intent)
            promise.resolve(true)
        } catch (_: Exception) {
            try {
                val fallback = Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:${context.packageName}"),
                ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                val activity = context.currentActivity
                if (activity != null) activity.startActivity(fallback) else context.startActivity(fallback)
                promise.resolve(true)
            } catch (error: Exception) {
                promise.reject("E_TASKBAR_BATTERY", error.message ?: "无法打开电池优化设置", error)
            }
        }
    }

    /** 优先打开本机厂商的自启动/后台管理页，找不到时回退到应用详情和电池优化列表。 */
    @ReactMethod
    fun openBackgroundSettings(promise: Promise) {
        val activity = context.currentActivity
        val intents = buildList {
            addAll(vendorBackgroundSettingIntents())
            add(Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:${context.packageName}"),
            ))
            add(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
        for (intent in intents) {
            if (startSettingsIntent(intent, activity)) {
                promise.resolve(true)
                return
            }
        }
        promise.reject("E_TASKBAR_BACKGROUND_SETTINGS", "无法打开本机后台设置，请手动进入系统设置。")
    }

    @ReactMethod
    fun getDisplayModes(promise: Promise) {
        try {
            val current = Arguments.createMap().apply {
                putBoolean("desktopEnabled", TaskBarStore.isDesktopEnabled(context))
                putBoolean("statusEnabled", TaskBarStore.isStatusEnabled(context))
                putBoolean("configured", TaskBarStore.isDisplayModeConfigured(context))
                putBoolean("userStopped", TaskBarStore.isUserStopped(context))
                putBoolean("running", TaskBarOverlayService.isRunning())
                putBoolean("overlayPermission", Settings.canDrawOverlays(context))
            }
            promise.resolve(current)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_MODES", error.message ?: "读取任务条显示入口失败", error)
        }
    }

    @ReactMethod
    fun setDisplayModes(desktopEnabled: Boolean, statusEnabled: Boolean, userInitiated: Boolean, promise: Promise) {
        try {
            if (!userInitiated && TaskBarStore.isUserStopped(context)) {
                promise.resolve(false)
                return
            }
            if (!desktopEnabled && !statusEnabled) {
                TaskBarStore.setDisplayModes(context, false, false)
                if (userInitiated) TaskBarStore.setUserStopped(context, true)
                TaskBarOverlayService.stop(context)
                promise.resolve(true)
                return
            }
            if (userInitiated) TaskBarStore.setUserStopped(context, false)
            TaskBarStore.setDisplayModes(context, desktopEnabled, statusEnabled)
            if (!TaskBarOverlayService.canRun(context)) {
                // 只开桌面悬浮条但尚未授权悬浮窗时，保留用户选择并等待授权后恢复；此时不空跑服务。
                TaskBarOverlayService.stop(context)
                promise.resolve(true)
                return
            }
            if (TaskBarOverlayService.isRunning()) {
                TaskBarOverlayService.refresh(context)
                promise.resolve(true)
            } else if (TaskBarOverlayService.start(context, fromBackground = !TaskBarOverlayService.isAppInForeground(context))) {
                resolveWhenStarted(promise, START_WAIT_ATTEMPTS)
            } else {
                promise.reject("E_TASKBAR_START", "系统拒绝了任务条后台服务，请检查自启动和后台运行权限。")
            }
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_MODES", error.message ?: "保存任务条显示入口失败", error)
        }
    }

    @ReactMethod
    fun startOverlay(userInitiated: Boolean, promise: Promise) {
        try {
            // 只有用户明确打开开关时才清除“用户已停止”，后台同步不能把任务条偷偷拉起来。
            if (userInitiated) {
                if (!TaskBarStore.isWanted(context)) {
                    promise.resolve(false)
                    return
                }
                TaskBarStore.setUserStopped(context, false)
            }
            if (TaskBarStore.isUserStopped(context) || !TaskBarStore.isWanted(context)) {
                promise.resolve(false)
                return
            }
            if (!TaskBarOverlayService.canRun(context)) {
                promise.resolve(false)
                return
            }
            if (TaskBarOverlayService.isRunning()) {
                TaskBarOverlayService.refresh(context)
                promise.resolve(true)
                return
            }
            val fromBackground = !TaskBarOverlayService.isAppInForeground(context)
            if (TaskBarOverlayService.start(context, fromBackground)) {
                resolveWhenStarted(promise, START_WAIT_ATTEMPTS)
            } else {
                promise.reject("E_TASKBAR_START", "系统拒绝了任务条后台服务，请检查自启动和后台运行权限。")
            }
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_START", error.message ?: "任务条启动失败", error)
        }
    }

    @ReactMethod
    fun stopOverlay(promise: Promise) {
        try {
            TaskBarStore.setDisplayModes(context, false, false)
            TaskBarStore.setUserStopped(context, true)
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
    fun isUserStopped(promise: Promise) {
        try {
            promise.resolve(TaskBarStore.isUserStopped(context))
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_STOPPED", error.message ?: "读取任务条关闭状态失败", error)
        }
    }

    @ReactMethod
    fun getLockScreenPrivacy(promise: Promise) {
        try {
            promise.resolve(TaskBarStore.isLockScreenHideTitles(context))
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_PRIVACY", error.message ?: "读取锁屏隐私设置失败", error)
        }
    }

    @ReactMethod
    fun setLockScreenPrivacy(hideTitles: Boolean, promise: Promise) {
        try {
            TaskBarStore.setLockScreenHideTitles(context, hideTitles)
            TaskBarOverlayService.refresh(context)
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_PRIVACY", error.message ?: "保存锁屏隐私设置失败", error)
        }
    }

    @ReactMethod
    fun getKeepAliveEnabled(promise: Promise) {
        try {
            promise.resolve(TaskBarStore.isKeepAliveEnabled(context))
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_KEEP_ALIVE", error.message ?: "读取后台保活设置失败", error)
        }
    }

    @ReactMethod
    fun setKeepAliveEnabled(enabled: Boolean, promise: Promise) {
        try {
            TaskBarStore.setKeepAliveEnabled(context, enabled)
            if (!enabled) {
                TaskBarRestartScheduler.cancel(context)
            } else {
                TaskBarRestartScheduler.ensurePeriodic(context)
                if (TaskBarOverlayService.canRun(context) && !TaskBarOverlayService.isRunning()) {
                    TaskBarOverlayService.start(
                        context,
                        fromBackground = !TaskBarOverlayService.isAppInForeground(context),
                    )
                }
            }
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("E_TASKBAR_KEEP_ALIVE", error.message ?: "保存后台保活设置失败", error)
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
        val power = context.getSystemService(PowerManager::class.java)
        val keyguard = context.getSystemService(KeyguardManager::class.java)
        val payload = Arguments.createMap().apply {
            putString("module", NAME)
            putBoolean("wanted", TaskBarStore.isWanted(context))
            putBoolean("desktopEnabled", TaskBarStore.isDesktopEnabled(context))
            putBoolean("statusEnabled", TaskBarStore.isStatusEnabled(context))
            putBoolean("configured", TaskBarStore.isDisplayModeConfigured(context))
            putBoolean("canRun", TaskBarOverlayService.canRun(context))
            putBoolean("userStopped", TaskBarStore.isUserStopped(context))
            putBoolean("keepAliveEnabled", TaskBarStore.isKeepAliveEnabled(context))
            putBoolean("running", TaskBarOverlayService.isRunning())
            putBoolean("overlayPermission", Settings.canDrawOverlays(context))
            putBoolean("usageAccess", hasUsageAccess())
            putBoolean("batteryOptimizationIgnored", power?.isIgnoringBatteryOptimizations(context.packageName) ?: false)
            putBoolean("screenInteractive", power?.isInteractive ?: false)
            putBoolean("keyguardLocked", keyguard?.isKeyguardLocked ?: false)
            putBoolean("appForeground", TaskBarOverlayService.isAppInForeground(context))
            putBoolean("lockScreenHideTitles", TaskBarStore.isLockScreenHideTitles(context))
            putInt("pendingCompletions", TaskBarStore.pending(context).length())
            putString("manufacturer", Build.MANUFACTURER ?: "")
            putString("model", Build.MODEL ?: "")
            putInt("sdk", Build.VERSION.SDK_INT)
        }
        promise.resolve(payload)
    }

    /** 服务在 native 模块线程启动后，主线程还需要执行 onCreate；等它真正 active 再回报 JS。 */
    private fun resolveWhenStarted(promise: Promise, attemptsLeft: Int) {
        if (TaskBarOverlayService.isRunning()) {
            promise.resolve(true)
            return
        }
        if (attemptsLeft <= 0 || TaskBarStore.isUserStopped(context) || !TaskBarStore.isWanted(context) || !TaskBarOverlayService.canRun(context)) {
            promise.resolve(false)
            return
        }
        Handler(Looper.getMainLooper()).postDelayed(
            { resolveWhenStarted(promise, attemptsLeft - 1) },
            START_WAIT_INTERVAL_MS,
        )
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

    private fun startSettingsIntent(intent: Intent, activity: android.app.Activity?): Boolean {
        return try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (activity != null) activity.startActivity(intent) else context.startActivity(intent)
            true
        } catch (_: Throwable) {
            false
        }
    }

    private fun vendorBackgroundSettingIntents(): List<Intent> {
        val maker = "${Build.MANUFACTURER} ${Build.BRAND}".lowercase(Locale.ROOT)
        val appLabel = try {
            context.applicationInfo.loadLabel(context.packageManager).toString()
        } catch (_: Throwable) {
            "时纪流"
        }
        return when {
            maker.contains("huawei") || maker.contains("honor") || maker.contains("hihonor") -> listOf(
                component("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
                component("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"),
                component("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"),
                component("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
                component("com.hihonor.systemmanager", "com.hihonor.systemmanager.appcontrol.activity.StartupAppControlActivity"),
            )
            maker.contains("xiaomi") || maker.contains("redmi") || maker.contains("poco") || maker.contains("blackshark") -> listOf(
                component("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"),
                component("com.miui.securitycenter", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity").apply {
                    putExtra("package_name", context.packageName)
                    putExtra("package_label", appLabel)
                },
            )
            maker.contains("oppo") || maker.contains("oneplus") || maker.contains("realme") || maker.contains("oplus") -> listOf(
                component("com.oplus.safecenter", "com.oplus.safecenter.startupapp.StartupAppListActivity"),
                component("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
                component("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"),
                component("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"),
                component("com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"),
            )
            maker.contains("vivo") || maker.contains("iqoo") -> listOf(
                component("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"),
                component("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"),
                component("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
                component("com.vivo.abe", "com.vivo.abe.ui.powermanagement.PowerManagerActivity"),
            )
            maker.contains("samsung") -> listOf(
                component("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"),
                component("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"),
                component("com.samsung.android.sm_cn", "com.samsung.android.sm.ui.battery.BatteryActivity"),
            )
            maker.contains("meizu") -> listOf(
                component("com.meizu.safe", "com.meizu.safe.permission.PermissionMainActivity"),
                component("com.meizu.safe", "com.meizu.safe.security.SuperAppActivity"),
            )
            maker.contains("lenovo") -> listOf(
                component("com.lenovo.security", "com.lenovo.security.powercenter.PowerCenterMainActivity"),
            )
            maker.contains("asus") -> listOf(
                component("com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"),
                component("com.asus.mobilemanager", "com.asus.mobilemanager.MainActivity"),
            )
            else -> emptyList()
        }
    }

    private fun component(packageName: String, className: String): Intent =
        Intent().setComponent(ComponentName(packageName, className))

    companion object {
        const val NAME = "ChronoflowTaskBar"
        private const val START_WAIT_ATTEMPTS = 100
        private const val START_WAIT_INTERVAL_MS = 50L
    }
}
