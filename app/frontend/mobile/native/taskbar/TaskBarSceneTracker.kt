package com.chronocloud.chronoflow.taskbar

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import android.os.SystemClock
import android.util.Log

/** 悬浮条渲染所需的当前前台场景。 */
internal enum class Scene { UNKNOWN, LAUNCHER, OTHER_APP, OWN_APP }

/**
 * 通过 UsageStats 判断前台 App 是否桌面/其他应用。
 *
 * 状态保存在这里，便于在 [TaskBarOverlayService] 的生命周期回调里统一失效；
 * 服务只关心“当前场景是什么”，不直接处理 UsageStats 查询细节。
 */
internal class TaskBarSceneTracker(private val context: Context) {
    companion object {
        private const val TAG = "ChronoFlowTaskBarScene"
        private const val SCENE_CACHE_MS = 900L
        private const val USAGE_LOOKBACK_MS = 30_000L
        private const val USAGE_ACCESS_CACHE_MS = 5_000L
        private const val USAGE_STATS_FALLBACK_INTERVAL_MS = 60_000L
    }

    private var lastScene = Scene.UNKNOWN
    private var sceneCheckedAt = 0L
    private var cachedScene = Scene.UNKNOWN
    private var taskRemovedAt = 0L
    private var usageAccessAllowed = false
    private var usageAccessCheckedAt = 0L
    private var usageStatsFallbackAt = 0L
    private var launcherPackages: Set<String>? = null

    /** 场景缓存失效：屏幕亮灭、配置变化、时间变化或 App 前后台切换时调用。 */
    fun invalidateScene() {
        sceneCheckedAt = 0L
    }

    /** 权限缓存失效：回到前台或用户可能在系统设置里改过权限时调用。 */
    fun invalidateUsageAccess() {
        usageAccessCheckedAt = 0L
    }

    /** 桌面包列表失效：配置变化后重新向 PackageManager 查询。 */
    fun invalidateLaunchers() {
        launcherPackages = null
    }

    /** 最近任务划掉本 App 后，UsageStats 仍可能短暂把本 App 报成前台，先按桌面处理。 */
    fun onTaskRemoved(now: Long = System.currentTimeMillis()) {
        sceneCheckedAt = 0L
        taskRemovedAt = now
        cachedScene = Scene.LAUNCHER
    }

    fun currentScene(): Scene {
        if (!hasUsageAccess()) return Scene.UNKNOWN
        val elapsed = SystemClock.elapsedRealtime()
        if (sceneCheckedAt > 0L && elapsed - sceneCheckedAt < SCENE_CACHE_MS) return cachedScene
        sceneCheckedAt = elapsed
        val manager = context.getSystemService(UsageStatsManager::class.java) ?: return cachedScene
        val now = System.currentTimeMillis()
        val events = try {
            manager.queryEvents(now - USAGE_LOOKBACK_MS, now)
        } catch (_: Throwable) {
            null
        } ?: return cachedScene
        val event = UsageEvents.Event()
        var foreground: String? = null
        var sawActivityEvent = false
        val resumed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            UsageEvents.Event.ACTIVITY_RESUMED
        } else {
            @Suppress("DEPRECATION")
            UsageEvents.Event.MOVE_TO_FOREGROUND
        }
        val paused = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            UsageEvents.Event.ACTIVITY_PAUSED
        } else {
            @Suppress("DEPRECATION")
            UsageEvents.Event.MOVE_TO_BACKGROUND
        }
        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            when (event.eventType) {
                resumed -> {
                    if (isSystemUiPackage(event.packageName)) continue
                    foreground = event.packageName
                    sawActivityEvent = true
                }
                paused -> {
                    if (event.packageName == foreground) {
                        foreground = null
                        sawActivityEvent = true
                    }
                }
            }
        }
        if (foreground == null && sawActivityEvent) {
            // 旧前台已暂停但新页面尚未上报：按未知处理并保持完整胶囊，
            // 不能一直沿用 OTHER_APP 让细条卡住。
            return rememberScene(Scene.UNKNOWN)
        }
        // 用户可能已经在同一个 App 停留超过 30 秒，这段时间不会再产生切换事件。
        // 保留最近一次可靠场景；只有完全未知时才低频查一次统计兜底。
        if (foreground == null && cachedScene == Scene.UNKNOWN &&
            (usageStatsFallbackAt == 0L || elapsed - usageStatsFallbackAt >= USAGE_STATS_FALLBACK_INTERVAL_MS)) {
            usageStatsFallbackAt = elapsed
            val stats = try {
                manager.queryUsageStats(
                    UsageStatsManager.INTERVAL_DAILY,
                    now - 24 * 60 * 60 * 1000L,
                    now,
                )
            } catch (_: Throwable) {
                null
            }
            foreground = stats
                ?.asSequence()
                ?.filterNot { isSystemUiPackage(it.packageName) }
                ?.maxByOrNull { it.lastTimeUsed }
                ?.packageName
        }
        if (foreground == null) return cachedScene
        val scene = when {
            foreground == context.packageName && now - taskRemovedAt < 5_000L -> Scene.LAUNCHER
            foreground == context.packageName -> Scene.OWN_APP
            isLauncherPackage(foreground) -> Scene.LAUNCHER
            else -> Scene.OTHER_APP
        }
        return rememberScene(scene)
    }

    fun hasUsageAccess(): Boolean {
        val now = SystemClock.elapsedRealtime()
        if (usageAccessCheckedAt > 0L && now - usageAccessCheckedAt < USAGE_ACCESS_CACHE_MS) {
            return usageAccessAllowed
        }
        val appOps = context.getSystemService(AppOpsManager::class.java)
        val allowed = if (appOps == null) {
            false
        } else {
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
            mode == AppOpsManager.MODE_ALLOWED
        }
        usageAccessAllowed = allowed
        usageAccessCheckedAt = now
        return allowed
    }

    private fun rememberScene(scene: Scene): Scene {
        if (scene != lastScene) {
            lastScene = scene
            Log.d(TAG, "前台场景=$scene")
        }
        cachedScene = scene
        return scene
    }

    private fun isLauncherPackage(value: String): Boolean {
        val packages = launcherPackages ?: resolveLauncherPackages().also { launcherPackages = it }
        return value in packages || value == "com.miui.home" || value.contains("launcher", ignoreCase = true)
    }

    private fun resolveLauncherPackages(): Set<String> {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val packages = mutableSetOf<String>()
        context.packageManager.queryIntentActivities(home, 0).forEach { info ->
            val activity = info.activityInfo ?: return@forEach
            // 系统的 FallbackHome 归属 com.android.settings，但它不是桌面；把它算作桌面会导致
            // 设置页被误判成桌面场景而显示完整胶囊/细条。
            if (activity.name.endsWith("FallbackHome")) return@forEach
            packages.add(activity.packageName)
        }
        val resolved = context.packageManager.resolveActivity(home, 0)?.activityInfo
        if (resolved != null && !resolved.name.endsWith("FallbackHome")) {
            packages.add(resolved.packageName)
        }
        return packages
    }

    private fun isSystemUiPackage(value: String): Boolean =
        value == "com.android.systemui" || value == "android" || value.contains("permissioncontroller")
}
