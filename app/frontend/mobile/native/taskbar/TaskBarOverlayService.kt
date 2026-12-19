package com.chronocloud.chronoflow.taskbar

import android.app.Activity
import android.app.ActivityManager
import android.app.AppOpsManager
import android.app.Application
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.text.TextUtils
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.RemoteViews
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.chronocloud.chronoflow.MainActivity
import com.chronocloud.chronoflow.R
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Collections
import java.util.Date
import java.util.Locale
import java.util.WeakHashMap
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Android 通用悬浮窗任务条。
 *
 * <p>状态链路只有一条：
 * JS 合并个人/组织事项 -> SharedPreferences 快照 -> 原生按当前时间分五色 -> View 渲染。
 * 悬浮条不直接请求业务 API；用户点圆圈只写入本地待同步队列，App 回前台后统一提交，
 * 避免后台令牌失效、网络中断把一条待办卡死。
 */
class TaskBarOverlayService : Service() {

    companion object {
        private const val TAG = "ChronoFlowTaskBar"
        private const val ACTION_START = "com.chronocloud.chronoflow.TASKBAR_START"
        private const val ACTION_STOP = "com.chronocloud.chronoflow.TASKBAR_STOP"
        private const val ACTION_SELECT_GROUP = "com.chronocloud.chronoflow.TASKBAR_SELECT_GROUP"
        private const val CYCLE_KEY = "__cycle"
        private const val PREV_KEY = "__prev"
        /** 系统实时更新（ProgressStyle）与可交互的自绘卡片，二选一；默认用可切换的自绘卡片。 */
        private const val USE_SYSTEM_LIVE_UPDATE = false
        private const val ACTION_RESTORE = "com.chronocloud.chronoflow.TASKBAR_RESTORE"
        internal const val ACTION_WATCHDOG = TaskBarRestartScheduler.ACTION_WATCHDOG

        private const val CHANNEL_ID = "chronoflow-taskbar-card-v5"
        private const val SERVICE_CHANNEL_ID = "chronoflow-taskbar-service-v1"
        private const val NOTIFICATION_ID = 7312

        private const val COLOR_INK = 0xFF25262A.toInt()
        private const val COLOR_MUTED = 0xFF777770.toInt()
        private const val COLOR_TRACK = 0xFF3B3C40.toInt()

        /** 轻量看门狗：只做场景/挂载检查，不再每次都重算整份快照。 */
        private const val WATCHDOG_MS = 1_000L
        private const val AUTO_COLLAPSE_MS = 8_000L
        private const val STOP_CONFIRM_MS = 3_500L
        private const val CARD_ROW_LIMIT = 3
        private const val CARD_ROW_LIMIT_EXPANDED = 5
        private const val MIN_SEGMENT_WIDTH_DP = 8
        private const val SCENE_CACHE_MS = 900L
        private const val USAGE_LOOKBACK_MS = 30_000L
        private const val USAGE_ACCESS_CACHE_MS = 5_000L
        private const val USAGE_STATS_FALLBACK_INTERVAL_MS = 60_000L

        /** 桌面胶囊高 30dp；细条与完整胶囊共用 48dp 窗口高度和顶部锚点。 */
        private const val FULL_PILL_HEIGHT_DP = 30
        private const val FULL_TOUCH_TARGET_HEIGHT_DP = 48
        private const val COMPACT_PILL_HEIGHT_DP = 6
        private const val HORIZONTAL_TOUCH_PADDING_DP = 12
        private const val FULL_PILL_TOP_GAP_DP = 4

        @Volatile
        private var active: TaskBarOverlayService? = null

        internal fun canRun(context: Context): Boolean =
            !TaskBarStore.isUserStopped(context) && (
                TaskBarStore.isStatusEnabled(context) ||
                    (TaskBarStore.isDesktopEnabled(context) && Settings.canDrawOverlays(context))
                )

        internal fun start(context: Context, fromBackground: Boolean = false): Boolean {
            if (!canRun(context)) return false
            val intent = Intent(context, TaskBarOverlayService::class.java).apply {
                action = if (fromBackground) ACTION_RESTORE else ACTION_START
            }
            return try {
                ContextCompat.startForegroundService(context, intent)
                true
            } catch (error: Throwable) {
                Log.w(TAG, "启动任务条服务失败", error)
                false
            }
        }

        internal fun stop(context: Context) {
            TaskBarRestartScheduler.cancel(context)
            context.stopService(Intent(context, TaskBarOverlayService::class.java))
        }

        internal fun isRunning(): Boolean = active != null

        /** 判断本 App 是否真的有前台可见 Activity；前台服务本身不算前台。 */
        internal fun isAppInForeground(context: Context): Boolean {
            val manager = context.getSystemService(ActivityManager::class.java) ?: return false
            val own = manager.runningAppProcesses
                ?.firstOrNull { it.processName == context.packageName }
                ?: return false
            return own.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
        }

        internal fun refresh(context: Context) {
            val service = active ?: return
            Handler(Looper.getMainLooper()).post {
                if (active === service) service.render()
            }
        }
    }

    private enum class Presentation { FULL, COMPACT }
    private enum class Scene { UNKNOWN, LAUNCHER, OTHER_APP, OWN_APP }

    private var windowManager: WindowManager? = null
    private var rootView: View? = null
    private var cardView: View? = null
    private var expanded = false
    private var cardShowAll = false
    private var stopConfirmUntil = 0L
    /** 细条被点开时，临时脱离「细条模式」撑成完整胶囊+卡片的截止时间。 */
    private var forceFullUntil = 0L
    private var selectedGroupKey: String? = null
    /** 通知卡片上点选的分组；null 表示跟随最紧急的非空分组。
     *  桌面悬浮条的 selectedGroupKey 在未选颜色时为空，二者互相独立。 */
    private var cardGroupKey: String? = null
    /** 通知栏 / 锁屏卡片里的列表是否显示；缩回时保留顶部五色比例区。 */
    private var notificationListOpen = true
    private var foregroundNotificationId: Int = NOTIFICATION_ID
    private var foregroundNotificationRich: Boolean? = null
    private var presentation = Presentation.FULL
    private var appVisible = false
    private var lifecycleObserved = false
    private var lastScene = Scene.UNKNOWN
    private var sceneCheckedAt = 0L
    private var cachedScene = Scene.UNKNOWN
    private var taskRemovedAt = 0L
    private var usageAccessAllowed = false
    private var usageAccessCheckedAt = 0L
    private var usageStatsFallbackAt = 0L
    private var statusBarInsetCache = -1
    private var lastLandscapeTopInset = -1
    private var launcherPackages: Set<String>? = null
    private var nextContentRefreshAt = 0L
    private var lastNotificationSignature: String? = null
    private var lastRenderSignature: String? = null
    private var lastWindowParamsSignature: String? = null
    private var lastWindowLayoutSignature: String? = null
    private var lastCardParamsSignature: String? = null
    private var lastCardSignature: String? = null
    private val handler = Handler(Looper.getMainLooper())
    /** 跟踪真正处于 started 状态的 Activity，避免多 Activity 或后台同步把 appVisible 卡在 true。 */
    private val startedActivities: MutableSet<Activity> =
        Collections.newSetFromMap(WeakHashMap<Activity, Boolean>())

    private val watchdog = object : Runnable {
        override fun run() {
            if (active !== this@TaskBarOverlayService) return
            watchdogTick()
            handler.postDelayed(this, WATCHDOG_MS)
        }
    }

    private val collapse = object : Runnable {
        override fun run() {
            if (active !== this@TaskBarOverlayService || !expanded) return
            expanded = false
            cardShowAll = false
            selectedGroupKey = null
            forceFullUntil = 0L
            render()
        }
    }

    private val clearStopConfirm = object : Runnable {
        override fun run() {
            if (stopConfirmUntil == 0L) return
            stopConfirmUntil = 0L
            if (active === this@TaskBarOverlayService) {
                render(sceneHint = null, fromInteraction = true)
            }
        }
    }

    private val lifecycleCallbacks = object : Application.ActivityLifecycleCallbacks {
        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
        override fun onActivityStarted(activity: Activity) {
            startedActivities.add(activity)
            lifecycleObserved = true
            appVisible = true
            usageAccessCheckedAt = 0L
            render()
        }
        override fun onActivityResumed(activity: Activity) {
            startedActivities.add(activity)
            lifecycleObserved = true
            appVisible = true
            render()
        }
        override fun onActivityPaused(activity: Activity) = Unit
        override fun onActivityStopped(activity: Activity) {
            startedActivities.remove(activity)
            lifecycleObserved = true
            appVisible = startedActivities.isNotEmpty()
            if (!appVisible && cachedScene == Scene.OWN_APP) cachedScene = Scene.UNKNOWN
            sceneCheckedAt = 0L
            handler.postDelayed({ if (active === this@TaskBarOverlayService) render() }, 120L)
        }
        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
        override fun onActivityDestroyed(activity: Activity) {
            startedActivities.remove(activity)
            lifecycleObserved = true
            appVisible = startedActivities.isNotEmpty()
            if (!appVisible && cachedScene == Scene.OWN_APP) cachedScene = Scene.UNKNOWN
            sceneCheckedAt = 0L
            handler.postDelayed({ if (active === this@TaskBarOverlayService) render() }, 120L)
        }
    }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF, Intent.ACTION_SCREEN_ON,
                Intent.ACTION_USER_PRESENT -> {
                    sceneCheckedAt = 0L
                    usageAccessCheckedAt = 0L
                    handler.postDelayed({ if (active === this@TaskBarOverlayService) render() }, 160L)
                }
                Intent.ACTION_CONFIGURATION_CHANGED -> {
                    sceneCheckedAt = 0L
                    statusBarInsetCache = -1
                    lastLandscapeTopInset = -1
                    launcherPackages = null
                    nextContentRefreshAt = 0L
                    lastRenderSignature = null
                    lastWindowParamsSignature = null
                    lastCardParamsSignature = null
                    lastNotificationSignature = null
                    handler.postDelayed({ if (active === this@TaskBarOverlayService) render() }, 160L)
                }
                Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> {
                    sceneCheckedAt = 0L
                    nextContentRefreshAt = 0L
                    lastRenderSignature = null
                    lastNotificationSignature = null
                    handler.postDelayed({ if (active === this@TaskBarOverlayService) render() }, 160L)
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        active = this
        ensureChannel()
        startForegroundCompat()
        if (!TaskBarStore.isWanted(this) || TaskBarStore.isUserStopped(this)) {
            TaskBarStore.clearPayload(this)
            TaskBarRestartScheduler.cancel(this)
            stopSelf()
            return
        }
        if (!canRun(this)) {
            TaskBarRestartScheduler.cancel(this)
            stopSelf()
            return
        }
        (application as? Application)?.registerActivityLifecycleCallbacks(lifecycleCallbacks)
        ContextCompat.registerReceiver(
            this,
            screenReceiver,
            IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
                addAction(Intent.ACTION_CONFIGURATION_CHANGED)
                addAction(Intent.ACTION_TIME_CHANGED)
                addAction(Intent.ACTION_TIMEZONE_CHANGED)
            },
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        render()
        handler.postDelayed(watchdog, WATCHDOG_MS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopStatusCardByUser()
            return if (canRun(this)) START_STICKY else START_NOT_STICKY
        }
        if (!TaskBarStore.isWanted(this) || TaskBarStore.isUserStopped(this)) {
            TaskBarRestartScheduler.cancel(this)
            stopSelf()
            return START_NOT_STICKY
        }
        if (!canRun(this)) {
            TaskBarRestartScheduler.cancel(this)
            removeWindow()
            stopSelf()
            return START_NOT_STICKY
        }
        when (intent?.action) {
            ACTION_START -> {
                usageAccessCheckedAt = 0L
                sceneCheckedAt = 0L
                launcherPackages = null
                val foreground = isOwnAppForeground()
                if (foreground) {
                    lifecycleObserved = true
                    appVisible = true
                    expanded = false
                    cardShowAll = false
                    selectedGroupKey = null
                    forceFullUntil = 0L
                    clearStopConfirmState()
                    handler.removeCallbacks(collapse)
                    // 回到 App 之后，通知卡片重新跟随最紧急的一组。
                    cardGroupKey = null
                    notificationListOpen = true
                    lastNotificationSignature = ""
                } else {
                    // 后台同步也可能发来 ACTION_START；此时不能把悬浮条误判成“在 App 内”。
                    appVisible = false
                }
            }
            ACTION_SELECT_GROUP -> {
                val requested = intent.getStringExtra("group")
                val fromSmallView = intent.getBooleanExtra("fromSmallView", false)
                val target = when (requested) {
                    CYCLE_KEY -> shiftGroupKey(1)
                    PREV_KEY -> shiftGroupKey(-1)
                    else -> requested
                }
                if (target != null) {
                    val currentGroupKey = notificationGroup(currentSnapshot())?.key
                    if (expanded) selectedGroupKey = target
                    if (target == currentGroupKey && notificationListOpen) {
                        // 再次点击已经选中的颜色：收起任务列表/摘要，保持通知栏或锁屏停留在当前界面。
                        notificationListOpen = false
                    } else {
                        cardGroupKey = target
                        notificationListOpen = true
                    }
                    if (fromSmallView && notificationListOpen) {
                        // 只有从系统折叠的小卡/锁屏点颜色且需要展开时才换新通知 ID 重发，
                        // 让系统把新通知按展开态展示；rich 卡片内切换只原地刷新，避免通知重排/跳动。
                        val oldId = foregroundNotificationId
                        foregroundNotificationId = if (oldId == NOTIFICATION_ID) NOTIFICATION_ID + 1 else NOTIFICATION_ID
                        lastNotificationSignature = ""
                        try {
                            startForegroundCompat()
                        } catch (_: Exception) {
                        }
                        try {
                            getSystemService(NotificationManager::class.java)?.cancel(oldId)
                        } catch (_: Exception) {
                        }
                    }
                }
                render()
            }
            ACTION_RESTORE, ACTION_WATCHDOG -> Unit
        }
        render()
        TaskBarRestartScheduler.ensurePeriodic(this)
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        lifecycleObserved = true
        startedActivities.clear()
        appVisible = false
        sceneCheckedAt = 0L
        taskRemovedAt = System.currentTimeMillis()
        // 最近任务划掉后的几百毫秒里，UsageStats 仍可能把本 App 报成前台。
        // 先把场景按桌面处理，让胶囊立即回来，再由下一次查询纠正。
        cachedScene = Scene.LAUNCHER
        render()
        handler.postDelayed({ if (active === this) render() }, 900L)
        if (canRun(this)) {
            TaskBarRestartScheduler.ensurePeriodic(this)
            TaskBarRestartScheduler.scheduleRestart(this, 2_000L)
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
            // 系统提前回收时 receiver 可能已经解绑。
        }
        (application as? Application)?.unregisterActivityLifecycleCallbacks(lifecycleCallbacks)
        removeWindow()
        if (canRun(this)) {
            TaskBarRestartScheduler.ensurePeriodic(this)
            TaskBarRestartScheduler.scheduleRestart(this, 15_000L)
        } else {
            TaskBarRestartScheduler.cancel(this)
        }
        if (active === this) active = null
        super.onDestroy()
    }

    private fun render(sceneHint: Scene? = null, fromInteraction: Boolean = false) {
        try {
            renderNow(sceneHint, fromInteraction)
        } catch (error: Throwable) {
            Log.w(TAG, "任务条渲染失败，稍后重试", error)
            expanded = false
            cardShowAll = false
            removeWindow()
        }
    }

    /** 桌面任务条上的点击已确认窗口就在眼前，不必每次再查权限、锁屏和前台应用。 */
    private fun renderFromOverlay() {
        val now = System.currentTimeMillis()
        val sceneHint = if (presentation == Presentation.COMPACT || (expanded && now < forceFullUntil)) {
            Scene.OTHER_APP
        } else {
            Scene.LAUNCHER
        }
        render(sceneHint, fromInteraction = true)
    }

    /** 看门狗只做轻量判断：到时间边界、场景变了或窗口被摘掉时才重建内容。 */
    private var lastGeometryKey: String? = null
    private fun watchdogTick() {
        if (!canRun(this)) {
            render()
            return
        }
        val now = System.currentTimeMillis()
        val desktopActive = TaskBarStore.isDesktopEnabled(this) && Settings.canDrawOverlays(this)
        if (!desktopActive) {
            if (now >= nextContentRefreshAt) render()
            return
        }
        val geometry = geometryKey()
        if (geometry != lastGeometryKey) {
            lastGeometryKey = geometry
            sceneCheckedAt = 0L
            statusBarInsetCache = -1
            lastLandscapeTopInset = -1
            launcherPackages = null
            nextContentRefreshAt = 0L
            lastRenderSignature = null
            lastWindowParamsSignature = null
            lastCardParamsSignature = null
            lastNotificationSignature = null
            render()
            return
        }
        if (now >= nextContentRefreshAt) {
            render()
            return
        }
        if (!canShowOverlayNow()) {
            hideWindowIfNeeded()
            return
        }
        val scene = currentScene()
        if (scene == Scene.OWN_APP) {
            hideWindowIfNeeded()
            return
        }
        val forcedFull = shouldForceFull(now)
        val desired = if (!forcedFull && scene == Scene.OTHER_APP && hasUsageAccess()) {
            Presentation.COMPACT
        } else {
            Presentation.FULL
        }
        val attached = rootView?.isAttachedToWindow == true
        val cardOk = desired != Presentation.FULL || !expanded || cardView?.isAttachedToWindow == true
        if (desired != presentation || !attached || !cardOk) {
            render(scene)
        }
    }

    private fun renderNow(sceneHint: Scene? = null, fromInteraction: Boolean = false) {
        val now = System.currentTimeMillis()
        val snapshot = currentSnapshot(now)
        nextContentRefreshAt = TaskBarModel.nextRefreshAt(snapshot, now)
        val statusActive = TaskBarStore.isStatusEnabled(this)
        val desktopActive = TaskBarStore.isDesktopEnabled(this) && Settings.canDrawOverlays(this)
        if (!statusActive && !desktopActive) {
            TaskBarRestartScheduler.cancel(this)
            removeWindow()
            lastRenderSignature = null
            lastWindowParamsSignature = null
            lastCardParamsSignature = null
            stopSelf()
            return
        }
        // 通知卡片要在「不显示悬浮窗」的场景（App 内、锁屏、无权限）也保持更新。
        updateNotification(snapshot, now)
        if (!desktopActive) {
            expanded = false
            cardShowAll = false
            selectedGroupKey = null
            forceFullUntil = 0L
            handler.removeCallbacks(collapse)
            removeWindow()
            lastRenderSignature = null
            lastWindowParamsSignature = null
            lastCardParamsSignature = null
            return
        }
        if (!fromInteraction && !canShowOverlayNow()) {
            hideWindowIfNeeded()
            return
        }
        val scene = sceneHint ?: currentScene()
        if (scene == Scene.OWN_APP) {
            hideWindowIfNeeded()
            return
        }
        val manager = windowManager ?: (getSystemService(WINDOW_SERVICE) as? WindowManager).also {
            windowManager = it
        } ?: return

        val forcedFull = shouldForceFull(now)
        presentation = if (!forcedFull && scene == Scene.OTHER_APP && hasUsageAccess()) {
            Presentation.COMPACT
        } else {
            Presentation.FULL
        }
        if (presentation == Presentation.COMPACT) {
            expanded = false
            cardShowAll = false
            handler.removeCallbacks(collapse)
        }

        val availableGroups = snapshot.groups.filter {
            it.key != TaskBarModel.UNSCHEDULED && it.count > 0
        }
        if (selectedGroupKey != null && availableGroups.none { it.key == selectedGroupKey }) {
            selectedGroupKey = null
        }

        // 内容、状态都没有变化时直接复用已挂载的 View，避免无意义闪烁和拖动卡顿。
        val signature = renderSignature(snapshot, now)
        val needCard = expanded && presentation != Presentation.COMPACT
        val cardOk = !needCard || cardView?.isAttachedToWindow == true
        if (rootView?.isAttachedToWindow == true && signature == lastRenderSignature && cardOk) {
            return
        }

        // 顶部胶囊/细条独占一个悬浮窗，且尺寸恒定不变（只原地替换内容）：
        // 展开/收起/切组时这个窗口不会 resize，因此不会触发系统的窗口位移动画，
        // 也不会出现「先移除旧窗再加新窗」造成的闪烁或双胶囊残影。
        // 细条和完整胶囊共用同一个悬浮窗尺寸，切换时窗口不做 resize / 位移。
        val barWidth = collapsedBarWidth() + dp(HORIZONTAL_TOUCH_PADDING_DP * 2)
        // 细条与完整胶囊共用窗口高度和顶部锚点，切换时只改变宽度，避免纵向重排造成抖动。
        val barHeight = dp(FULL_TOUCH_TARGET_HEIGHT_DP)
        val barParams = windowParams().apply {
            width = barWidth
            height = barHeight
        }
        val barParamsSignature = windowParamsSignature(barParams)
        val currentBar = rootView
        if (currentBar is LinearLayout && currentBar.isAttachedToWindow) {
            try {
                buildBarInto(currentBar, snapshot)
                if (barParamsSignature != lastWindowParamsSignature) {
                    manager.updateViewLayout(currentBar, barParams)
                    lastWindowParamsSignature = barParamsSignature
                }
                currentBar.requestLayout()
            } catch (error: Throwable) {
                Log.w(TAG, "原地更新任务条失败，重建窗口", error)
                removeWindow()
            }
        }
        val attachedBar = rootView
        if (attachedBar !is LinearLayout || !attachedBar.isAttachedToWindow) {
            if (attachedBar != null) removeWindow()
            val nextBar = buildBar(snapshot)
            try {
                manager.addView(nextBar, barParams)
                rootView = nextBar
                lastWindowParamsSignature = barParamsSignature
            } catch (error: Throwable) {
                Log.w(TAG, "添加任务条窗口失败", error)
                try {
                    manager.removeViewImmediate(nextBar)
                } catch (_: Exception) {
                }
                rootView = null
                lastRenderSignature = null
                lastWindowParamsSignature = null
                removeCardWindow(manager)
                handler.postDelayed({ if (active === this) render() }, 1_200L)
                return
            }
        }

        // 展开的任务总览卡片是第二个固定尺寸悬浮窗：展开就加这个窗口，收起就只移除它；
        // 胶囊窗口始终不动，所以点击时不再有闪烁、错位或窗口残影。
        if (needCard) {
            updateCardWindow(manager, snapshot, signature)
        } else {
            removeCardWindow(manager)
        }
        lastRenderSignature = signature
    }

    private fun cardWindowParams(height: Int): WindowManager.LayoutParams {
        val base = windowParams()
        return base.apply {
            y = if (isLandscape()) {
                // 横屏：卡片紧跟在可见胶囊（安全区 + 2dp）下方 2dp，不压住任务条。
                landscapeBarTopPx() + dp(FULL_PILL_HEIGHT_DP) + dp(2)
            } else {
                // 竖屏：紧贴在胶囊触摸区下方，保留旧版的 -2dp 贴合。
                base.y + dp(FULL_TOUCH_TARGET_HEIGHT_DP) - dp(2)
            }
            width = expandedCardWidth()
            this.height = height
            title = "时纪流任务总览"
        }
    }

    /** 卡片窗口固定为当前快照可能的最大高度（不带分组筛选），切组时只换内容、不 resize 窗口。 */
    private fun maxCardHeight(snapshot: TaskBarModel.Snapshot): Int {
        val saved = selectedGroupKey
        selectedGroupKey = null
        val temp = buildExpandedCard(snapshot)
        selectedGroupKey = saved
        temp.measure(
            View.MeasureSpec.makeMeasureSpec(expandedCardWidth(), View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
        )
        return temp.measuredHeight.coerceAtLeast(1)
    }

    private fun bindCardTouch(root: FrameLayout, card: View) {
        root.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_OUTSIDE -> {
                    if (expanded) {
                        collapseOverlay()
                        true
                    } else {
                        false
                    }
                }
                MotionEvent.ACTION_DOWN -> {
                    // 卡片比窗口矮时，卡片下方的透明留白也算点外部：直接收起。
                    val location = IntArray(2)
                    card.getLocationOnScreen(location)
                    val inside = event.rawX >= location[0] &&
                        event.rawX < location[0] + card.width &&
                        event.rawY >= location[1] &&
                        event.rawY < location[1] + card.height
                    if (!inside && expanded) {
                        collapseOverlay()
                        true
                    } else {
                        false
                    }
                }
                else -> false
            }
        }
    }

    private fun buildCardRoot(snapshot: TaskBarModel.Snapshot): FrameLayout {
        val root = FrameLayout(this)
        val card = buildExpandedCard(snapshot)
        root.addView(
            card,
            FrameLayout.LayoutParams(expandedCardWidth(), ViewGroup.LayoutParams.WRAP_CONTENT),
        )
        bindCardTouch(root, card)
        return root
    }

    private fun updateCardWindow(
        manager: WindowManager,
        snapshot: TaskBarModel.Snapshot,
        baseSignature: String,
    ) {
        val height = maxCardHeight(snapshot)
        val params = cardWindowParams(height)
        val cardParamsSignature = windowParamsSignature(params)
        val cardSignature = baseSignature + "|card"
        val current = cardView
        if (current is FrameLayout && current.isAttachedToWindow) {
            try {
                if (cardParamsSignature != lastCardParamsSignature) {
                    manager.updateViewLayout(current, params)
                    lastCardParamsSignature = cardParamsSignature
                }
                if (cardSignature != lastCardSignature) {
                    current.removeAllViews()
                    val card = buildExpandedCard(snapshot)
                    current.addView(
                        card,
                        FrameLayout.LayoutParams(expandedCardWidth(), ViewGroup.LayoutParams.WRAP_CONTENT),
                    )
                    bindCardTouch(current, card)
                    lastCardSignature = cardSignature
                }
                current.requestLayout()
                return
            } catch (error: Throwable) {
                Log.w(TAG, "卡片原地更新失败，重建窗口", error)
                removeCardWindow(manager)
            }
        }
        if (cardView != null) removeCardWindow(manager)
        val nextRoot = buildCardRoot(snapshot)
        try {
            manager.addView(nextRoot, params)
            cardView = nextRoot
            lastCardParamsSignature = cardParamsSignature
            lastCardSignature = cardSignature
        } catch (error: Throwable) {
            Log.w(TAG, "添加卡片窗口失败", error)
            try {
                manager.removeViewImmediate(nextRoot)
            } catch (_: Exception) {
            }
            cardView = null
            lastCardParamsSignature = null
            lastCardSignature = null
            handler.postDelayed({ if (active === this) render() }, 1_200L)
        }
    }

    private fun removeCardWindow(manager: WindowManager? = windowManager) {
        val view = cardView
        if (manager != null && view != null) {
            try {
                manager.removeViewImmediate(view)
            } catch (_: Exception) {
                try {
                    manager.removeView(view)
                } catch (_: Exception) {
                }
            }
        }
        cardView = null
        lastCardParamsSignature = null
        lastCardSignature = null
    }

    private fun windowParamsSignature(params: WindowManager.LayoutParams): String {
        val orientation = if (isLandscape()) "land" else "port"
        val topInset = currentVisibleTopInsetPx()
        return "${orientation}|${topInset}|${windowWidthPx()}x${windowHeightPx()}|${params.x}|${params.y}|${params.width}|${params.height}|${params.gravity}|${params.flags}"
    }

    private fun renderSignature(snapshot: TaskBarModel.Snapshot, now: Long): String = buildString {
        append(presentation).append('|').append(expanded)
        append('|').append(cardShowAll)
        append("|stop:").append(isStopConfirmArmed(now))
        append("|pending:").append(TaskBarStore.pending(this@TaskBarOverlayService).length())
        append('|').append(selectedGroupKey)
        append("|day:").append(localDayKey(now))
        snapshot.groups.forEach { group ->
            append('|').append(group.key).append(':').append(group.count)
            group.items.forEach { item ->
                append(',').append(item.key)
                    .append('|').append(item.kind)
                    .append('|').append(item.source)
                    .append('|').append(item.title)
                    .append('|').append(item.orgName)
                    .append('|').append(item.canComplete)
                    .append('@').append(item.at)
                    .append('#').append(item.at?.let { it < now } ?: false)
            }
        }
    }

    private fun localDayKey(now: Long): String {
        val calendar = Calendar.getInstance().apply { timeInMillis = now }
        return "${calendar.get(Calendar.YEAR)}-${calendar.get(Calendar.DAY_OF_YEAR)}-${calendar.timeZone.id}"
    }

    private fun canShowOverlayNow(): Boolean {
        if (appVisible) return false
        val power = getSystemService(PowerManager::class.java)
        if (power?.isInteractive == false) return false
        val keyguard = getSystemService(KeyguardManager::class.java)
        if (keyguard?.isKeyguardLocked == true) return false
        if (!lifecycleObserved && isOwnAppForeground()) return false
        return true
    }

    private fun isOwnAppForeground(): Boolean =
        startedActivities.isNotEmpty() || isAppInForeground(this)

    private fun hideWindowIfNeeded() {
        if (!expanded && rootView == null && cardView == null) return
        expanded = false
        cardShowAll = false
        selectedGroupKey = null
        forceFullUntil = 0L
        clearStopConfirmState()
        handler.removeCallbacks(collapse)
        removeWindow()
    }

    private fun currentScene(): Scene {
        if (lifecycleObserved && appVisible) return rememberScene(Scene.OWN_APP)
        if (!appVisible && cachedScene == Scene.OWN_APP) cachedScene = Scene.UNKNOWN
        if (!hasUsageAccess()) return cachedScene
        val elapsed = SystemClock.elapsedRealtime()
        if (sceneCheckedAt > 0L && elapsed - sceneCheckedAt < SCENE_CACHE_MS) return cachedScene
        sceneCheckedAt = elapsed
        val manager = getSystemService(UsageStatsManager::class.java) ?: return cachedScene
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
        val stopped = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            UsageEvents.Event.ACTIVITY_STOPPED
        } else {
            -1
        }
        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            when (event.eventType) {
                resumed -> {
                    if (isSystemUiPackage(event.packageName)) continue
                    foreground = event.packageName
                    sawActivityEvent = true
                }
                paused, stopped -> {
                    if (event.packageName == foreground) {
                        foreground = null
                        sawActivityEvent = true
                    }
                }
            }
        }
        if (foreground == packageName) {
            if (taskRemovedAt > 0L && now - taskRemovedAt < 5_000L) {
                return rememberScene(Scene.LAUNCHER)
            }
            // 生命周期已经确认 App 不在前台时，UsageStats 残留的本 App 事件不能把任务条藏掉。
            if (lifecycleObserved && !appVisible) {
                foreground = null
            } else {
                return rememberScene(Scene.OWN_APP)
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
            val latest = stats
                ?.asSequence()
                ?.filterNot { isSystemUiPackage(it.packageName) }
                ?.maxByOrNull { it.lastTimeUsed }
            foreground = latest?.packageName
            if (foreground == packageName && lifecycleObserved && !appVisible) {
                foreground = null
            }
        }
        if (foreground == null) {
            return if (cachedScene == Scene.OWN_APP && !appVisible) rememberScene(Scene.UNKNOWN) else cachedScene
        }
        val scene = when {
            foreground == packageName && taskRemovedAt > 0L && now - taskRemovedAt < 5_000L -> Scene.LAUNCHER
            foreground == packageName && lifecycleObserved && !appVisible -> Scene.UNKNOWN
            foreground == packageName -> Scene.OWN_APP
            isLauncherPackage(foreground) -> Scene.LAUNCHER
            else -> Scene.OTHER_APP
        }
        return rememberScene(scene)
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
        packageManager.queryIntentActivities(home, 0).forEach { info ->
            val activity = info.activityInfo ?: return@forEach
            // 系统的 FallbackHome 归属 com.android.settings，但它不是桌面；把它算作桌面会导致
            // 设置页被误判成桌面场景而显示完整胶囊/细条。
            if (activity.name.endsWith("FallbackHome")) return@forEach
            packages.add(activity.packageName)
        }
        val resolved = packageManager.resolveActivity(home, 0)?.activityInfo
        if (resolved != null && !resolved.name.endsWith("FallbackHome")) {
            packages.add(resolved.packageName)
        }
        return packages
    }

    private fun isSystemUiPackage(value: String): Boolean =
        value == "com.android.systemui" || value == "android" || value.contains("permissioncontroller")

    private fun hasUsageAccess(): Boolean {
        val now = SystemClock.elapsedRealtime()
        if (usageAccessCheckedAt > 0L && now - usageAccessCheckedAt < USAGE_ACCESS_CACHE_MS) {
            return usageAccessAllowed
        }
        val appOps = getSystemService(AppOpsManager::class.java)
        val allowed = if (appOps == null) {
            false
        } else {
            val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                appOps.unsafeCheckOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    packageName,
                )
            } else {
                @Suppress("DEPRECATION")
                appOps.checkOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    packageName,
                )
            }
            mode == AppOpsManager.MODE_ALLOWED
        }
        usageAccessAllowed = allowed
        usageAccessCheckedAt = now
        return allowed
    }

    private fun buildBar(snapshot: TaskBarModel.Snapshot): View =
        buildBarInto(LinearLayout(this), snapshot)

    /** 只构建顶部胶囊/细条（不含卡片）；根布局同时监听窗口外触摸以便点空白收起。 */
    private fun buildBarInto(root: LinearLayout, snapshot: TaskBarModel.Snapshot): View {
        root.removeAllViews()
        root.orientation = LinearLayout.VERTICAL
        root.setPadding(0, 0, 0, 0)
        root.setOnTouchListener { _, event ->
            if (event.actionMasked == MotionEvent.ACTION_OUTSIDE && expanded) {
                collapseOverlay()
                true
            } else {
                false
            }
        }
        if (presentation == Presentation.COMPACT) {
            root.addView(
                buildCompactBar(snapshot),
                LinearLayout.LayoutParams(
                    compactBarWidth() + dp(HORIZONTAL_TOUCH_PADDING_DP * 2),
                    dp(FULL_TOUCH_TARGET_HEIGHT_DP),
                ).apply { gravity = rootBarGravity() },
            )
            return root
        }
        root.addView(
            buildCollapsedBar(snapshot),
            LinearLayout.LayoutParams(
                collapsedBarWidth() + dp(HORIZONTAL_TOUCH_PADDING_DP * 2),
                dp(FULL_TOUCH_TARGET_HEIGHT_DP),
            ).apply { gravity = rootBarGravity() },
        )
        return root
    }

    private fun buildCollapsedBar(snapshot: TaskBarModel.Snapshot): View {
        val touch = FrameLayout(this).apply {
            isClickable = true
            contentDescription = if (expanded) "收起时纪流任务条" else "展开时纪流任务条"
        }
        val pill = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(HORIZONTAL_TOUCH_PADDING_DP), 0, dp(HORIZONTAL_TOUCH_PADDING_DP), 0)
            background = rounded(COLOR_INK, 13f)
            isClickable = true
        }
        val colorBar = distribution(
            snapshot,
            3,
            COLOR_TRACK,
            gapDp = 2,
        )
        val gesture = View.OnTouchListener { _, event ->
            handlePillTouch(event)
        }
        touch.setOnTouchListener(gesture)
        pill.setOnTouchListener(gesture)
        touch.addView(
            pill,
            FrameLayout.LayoutParams(collapsedBarWidth(), dp(FULL_PILL_HEIGHT_DP), pillGravity()),
        )
        val confirmingStop = isStopConfirmArmed()
        val brand = label(
            if (confirmingStop) "再滑一次关闭" else "时纪流",
            if (confirmingStop) 9f else 10f,
            if (confirmingStop) 0xFFFFD27A.toInt() else 0xFFFFFFFF.toInt(),
            true,
        ).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        pill.contentDescription = if (confirmingStop) "再滑一次确认关闭任务条" else "时纪流任务条"
        pill.addView(brand)
        pill.addView(
            colorBar,
            LinearLayout.LayoutParams(0, dp(3), 1f).apply {
                marginStart = dp(7)
                marginEnd = dp(7)
            },
        )
        pill.addView(label("${snapshot.total} 项", 10f, 0xE6FFFFFF.toInt(), true))
        return touch
    }

    private fun buildCompactBar(snapshot: TaskBarModel.Snapshot): View {
        // 与完整胶囊共用 48dp 触摸区；可见细条保持原尺寸，切换时窗口不 resize。
        val touch = FrameLayout(this)
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(9), 0, dp(9), 0)
            background = rounded(0xD925262A.toInt(), 3f)
        }
        val colorBar = distribution(
            snapshot,
            3,
            COLOR_TRACK,
            gapDp = 2,
        )
        row.addView(
            colorBar,
            LinearLayout.LayoutParams(0, dp(3), 1f),
        )
        val portraitTop = (FULL_TOUCH_TARGET_HEIGHT_DP - FULL_PILL_HEIGHT_DP) / 2
        touch.addView(
            row,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(COMPACT_PILL_HEIGHT_DP),
                Gravity.TOP or Gravity.CENTER_HORIZONTAL,
            ).apply {
                if (!isLandscape()) topMargin = dp(portraitTop)
            },
        )
        var hasDown = false
        touch.setOnTouchListener { _, event ->
            if (event.actionMasked == MotionEvent.ACTION_DOWN) hasDown = true
            if (event.actionMasked == MotionEvent.ACTION_CANCEL) hasDown = false
            if (event.actionMasked == MotionEvent.ACTION_UP && !hasDown) return@setOnTouchListener true
            if (event.actionMasked == MotionEvent.ACTION_UP) {
                val dx = event.rawX - downX
                val dy = event.rawY - downY
                when {
                    // 第一次滑动只提示确认，避免误触把任务条关掉。
                    dx <= -dp(36) || dy <= -dp(36) -> requestStopBySwipe()
                    // 轻点先把细条撑成完整胶囊并展开卡片，用户点里面的日程才进 App。
                    kotlin.math.abs(dx) <= dp(10) && kotlin.math.abs(dy) <= dp(10) -> {
                        clearStopConfirmState()
                        expandFromCompact()
                    }
                }
            }
            updateDown(event)
            if (event.actionMasked == MotionEvent.ACTION_UP) hasDown = false
            true
        }
        return touch
    }

    private var downX = 0f
    private var downY = 0f

    private fun updateDown(event: MotionEvent) {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            downX = event.rawX
            downY = event.rawY
        }
    }

    private fun handlePillTouch(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = event.rawX
                downY = event.rawY
            }
            MotionEvent.ACTION_UP -> {
                val dx = event.rawX - downX
                val dy = event.rawY - downY
                if ((dx <= -dp(36) && abs(dx) >= abs(dy)) || (dy <= -dp(36) && abs(dy) > abs(dx))) {
                    requestStopBySwipe()
                } else if (abs(dx) < dp(16) && abs(dy) < dp(16)) {
                    clearStopConfirmState()
                    if (expanded) collapseOverlay() else expandOverlay()
                }
            }
        }
        return true
    }

    private fun requestStopBySwipe() {
        val now = System.currentTimeMillis()
        if (isStopConfirmArmed(now)) {
            clearStopConfirmState()
            stopFromOverlay()
            return
        }
        stopConfirmUntil = now + STOP_CONFIRM_MS
        Toast.makeText(this, "再滑一次确认关闭任务条", Toast.LENGTH_SHORT).show()
        handler.removeCallbacks(clearStopConfirm)
        handler.postDelayed(clearStopConfirm, STOP_CONFIRM_MS)
        renderFromOverlay()
    }

    private fun shouldForceFull(now: Long): Boolean =
        (expanded && now < forceFullUntil) || isStopConfirmArmed(now)

    private fun isStopConfirmArmed(now: Long = System.currentTimeMillis()): Boolean =
        stopConfirmUntil > now

    private fun clearStopConfirmState() {
        handler.removeCallbacks(clearStopConfirm)
        stopConfirmUntil = 0L
    }

    private fun expandOverlay() {
        clearStopConfirmState()
        expanded = true
        cardShowAll = false
        selectedGroupKey = null
        handler.removeCallbacks(collapse)
        handler.postDelayed(collapse, AUTO_COLLAPSE_MS)
        renderFromOverlay()
    }

    private fun collapseOverlay() {
        clearStopConfirmState()
        val wasForcedFull = System.currentTimeMillis() < forceFullUntil
        expanded = false
        cardShowAll = false
        selectedGroupKey = null
        forceFullUntil = 0L
        handler.removeCallbacks(collapse)
        val sceneHint = if (presentation == Presentation.COMPACT || wasForcedFull) {
            Scene.OTHER_APP
        } else {
            Scene.LAUNCHER
        }
        render(sceneHint, fromInteraction = true)
    }

    /** 细条（其他 App 内的紧凑态）被点击：临时切成完整态并展开卡片。 */
    private fun expandFromCompact() {
        clearStopConfirmState()
        forceFullUntil = System.currentTimeMillis() + AUTO_COLLAPSE_MS
        presentation = Presentation.FULL
        expanded = true
        cardShowAll = false
        selectedGroupKey = null
        handler.removeCallbacks(collapse)
        handler.postDelayed(collapse, AUTO_COLLAPSE_MS)
        renderFromOverlay()
    }

    /** 五色条/动作按钮切组：delta=+1 下一组，-1 上一组，只走有事项的分组。 */
    private fun shiftGroupKey(delta: Int): String? {
        val bands = currentSnapshot().groups.filter {
            it.key != TaskBarModel.UNSCHEDULED && it.count > 0
        }
        if (bands.isEmpty()) return null
        // 还没点过图例时，界面上显示的是第一组；从它开始往后轮播。
        val current = bands.indexOfFirst { it.key == cardGroupKey }.let { if (it < 0) 0 else it }
        return bands[(current + delta).mod(bands.size)].key
    }

    private fun cycleIntent(delta: Int = 1): PendingIntent = PendingIntent.getService(
        this,
        if (delta >= 0) 73150 else 73151,
        Intent(this, TaskBarOverlayService::class.java).apply {
            action = ACTION_SELECT_GROUP
            putExtra("group", if (delta >= 0) CYCLE_KEY else PREV_KEY)
        },
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun groupIntent(key: String, smallCard: Boolean = false): PendingIntent {
        val order = listOf(
            TaskBarModel.URGENT,
            TaskBarModel.SOON,
            TaskBarModel.UPCOMING,
            TaskBarModel.PLANNED,
            TaskBarModel.LATER,
        )
        val index = order.indexOf(key).coerceAtLeast(0)
        return PendingIntent.getService(
            this,
            (if (smallCard) 73180 else 73140) + index,
            Intent(this, TaskBarOverlayService::class.java).apply {
                action = ACTION_SELECT_GROUP
                putExtra("group", key)
                // 区分来源：系统折叠的小卡/锁屏（small）还是已展开的 rich 卡片。
                putExtra("fromSmallView", smallCard)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun stopFromOverlay() {
        stopDesktopByUser()
    }

    /** 左滑/上滑只关闭桌面悬浮条；状态栏与锁屏仍开启时继续保留服务。 */
    private fun stopDesktopByUser() {
        clearStopConfirmState()
        expanded = false
        cardShowAll = false
        selectedGroupKey = null
        forceFullUntil = 0L
        handler.removeCallbacks(collapse)
        TaskBarStore.setDesktopEnabled(this, false)
        removeWindow()
        lastRenderSignature = null
        lastWindowParamsSignature = null
        lastCardParamsSignature = null
        if (!TaskBarStore.isStatusEnabled(this)) {
            TaskBarStore.setUserStopped(this, true)
            TaskBarStore.clearPayload(this)
            TaskBarRestartScheduler.cancel(this)
            stopSelf()
            return
        }
        render(sceneHint = Scene.LAUNCHER, fromInteraction = true)
    }

    /** 删除通知卡片只关闭状态栏与锁屏入口；桌面悬浮条仍开启时继续保留服务。 */
    private fun stopStatusCardByUser() {
        TaskBarStore.setStatusEnabled(this, false)
        cardGroupKey = null
        notificationListOpen = true
        lastNotificationSignature = null
        if (!TaskBarStore.isDesktopEnabled(this)) {
            TaskBarStore.setUserStopped(this, true)
            TaskBarStore.clearPayload(this)
            TaskBarRestartScheduler.cancel(this)
            removeWindow()
            stopSelf()
            return
        }
        render()
    }

    private fun buildExpandedCard(snapshot: TaskBarModel.Snapshot): View {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(13), dp(14), dp(7))
            background = rounded(0xFFFFFFFF.toInt(), 21f)
            elevation = dp(6).toFloat()
        }

        val visibleGroups = snapshot.groups.filter { it.key != TaskBarModel.UNSCHEDULED && it.count > 0 }
        val activeGroup = visibleGroups.firstOrNull { it.key == selectedGroupKey }
        if (selectedGroupKey != null && activeGroup == null) selectedGroupKey = null

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.TOP
        }
        val titles = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        titles.addView(label("任务总览", 17.5f, 0xFF22241F.toInt(), true))
        titles.addView(
            label(cardSubtitle(snapshot, activeGroup), 11f, 0xFF7F817A.toInt(), false).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            },
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = -dp(2)
            },
        )
        header.addView(titles, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        if (visibleGroups.isNotEmpty()) {
            header.addView(
                label("收起", 10.5f, 0xFF7F817A.toInt(), false).apply {
                    gravity = Gravity.CENTER
                    setPadding(dp(8), dp(2), 0, dp(2))
                    isClickable = true
                    contentDescription = "收起任务总览"
                    setOnClickListener { collapseOverlay() }
                },
            )
        }
        card.addView(header, LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)

        val pendingCount = TaskBarStore.pending(this).length()
        if (pendingCount > 0) {
            card.addView(
                buildPendingBanner(pendingCount),
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(6)
                },
            )
        }

        if (visibleGroups.isEmpty()) {
            card.addView(
                label(
                    if (pendingCount > 0) "已勾选 $pendingCount 项，等待回到时纪流同步" else "所有事项都完成了",
                    11.5f,
                    COLOR_MUTED,
                    false,
                ).apply {
                    gravity = Gravity.CENTER
                    setPadding(0, dp(16), 0, dp(12))
                },
                LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
            )
            return card
        }

        val chips = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val denseChips = visibleGroups.size >= 5
        val chipHeight = dp(30)
        val chipGap = dp(4)
        val chipLabelSize = if (denseChips) 11f else 12f
        val chipCountSize = if (denseChips) 9.5f else 10.5f
        val chipDotSize = if (denseChips) dp(7) else dp(8)
        visibleGroups.forEachIndexed { index, group ->
            val active = group.key == activeGroup?.key
            val soft = blend(group.color, 0xFFFFFFFF.toInt(), 0.84f)
            val chip = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER
                setPadding(0, 0, 0, 0)
                background = rounded(soft, 8f).apply {
                    if (active) setStroke(dp(1), 0x1F000000)
                }
                isClickable = true
                contentDescription = "${group.label} ${group.count} 项"
                setOnClickListener { selectGroup(group.key) }
            }
            chip.addView(
                View(this).apply { background = oval(group.color) },
                LinearLayout.LayoutParams(chipDotSize, chipDotSize).apply { marginEnd = dp(3) },
            )
            chip.addView(label(group.label, chipLabelSize, group.textColor, true).apply { maxLines = 1 })
            chip.addView(
                label(group.count.toString(), chipCountSize, group.textColor, true).apply {
                    maxLines = 1
                    setPadding(dp(3), 0, 0, 0)
                },
            )
            val chipParams = LinearLayout.LayoutParams(0, chipHeight, 1f).apply {
                marginEnd = if (index < visibleGroups.lastIndex) chipGap else 0
            }
            chips.addView(chip, chipParams)
        }
        card.addView(
            chips,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, chipHeight).apply {
                topMargin = dp(4)
            },
        )

        val rowEntries: List<Pair<TaskBarModel.Item, TaskBarModel.Group>> = if (activeGroup != null) {
            activeGroup.items.map { it to activeGroup }
        } else {
            visibleGroups.flatMap { group -> group.items.map { item -> item to group } }
        }
        if (rowEntries.isNotEmpty()) {
            val rows = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            val visibleLimit = if (cardShowAll) CARD_ROW_LIMIT_EXPANDED else CARD_ROW_LIMIT
            rowEntries.take(visibleLimit).forEachIndexed { index, (item, group) ->
                if (index > 0) {
                    rows.addView(
                        View(this).apply { setBackgroundColor(0xFFEFEFE9.toInt()) },
                        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)),
                    )
                }
                rows.addView(buildTaskRow(item, group.color, group.textColor))
            }
            if (!cardShowAll && rowEntries.size > CARD_ROW_LIMIT) {
                rows.addView(
                    label("查看更多 · 还有 ${rowEntries.size - CARD_ROW_LIMIT} 项", 10f, 0xFF176A51.toInt(), true).apply {
                        gravity = Gravity.CENTER
                        setPadding(0, dp(5), 0, dp(2))
                        isClickable = true
                        setOnClickListener {
                            cardShowAll = true
                            handler.removeCallbacks(collapse)
                            handler.postDelayed(collapse, AUTO_COLLAPSE_MS)
                            renderFromOverlay()
                        }
                    },
                    LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                )
            } else if (cardShowAll && rowEntries.size > CARD_ROW_LIMIT_EXPANDED) {
                rows.addView(
                    label("其余 ${rowEntries.size - CARD_ROW_LIMIT_EXPANDED} 项 · 打开时纪流", 10f, 0xFF7F817A.toInt(), true).apply {
                        gravity = Gravity.CENTER
                        setPadding(0, dp(5), 0, dp(2))
                        isClickable = true
                        setOnClickListener {
                            openApp(rowEntries.drop(CARD_ROW_LIMIT_EXPANDED).firstOrNull()?.first ?: rowEntries.first().first)
                        }
                    },
                    LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                )
            }
            card.addView(
                rows,
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(2)
                },
            )
        }
        return card
    }

    private fun buildPendingBanner(count: Int): View {
        val banner = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(9), dp(5), dp(6), dp(5))
            background = rounded(0xFFFFF4D9.toInt(), 9f)
        }
        banner.addView(
            label("已勾选 $count 项 · 待回到时纪流同步", 10f, 0xFF7A5A00.toInt(), true).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        banner.addView(
            label("撤销", 10.5f, 0xFF176A51.toInt(), true).apply {
                setPadding(dp(10), dp(3), dp(6), dp(3))
                isClickable = true
                contentDescription = "撤销最近一次勾选"
                setOnClickListener { undoLastPending() }
            },
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT),
        )
        return banner
    }

    private fun undoLastPending() {
        if (!TaskBarStore.undoLastPending(this)) return
        Toast.makeText(this, "已撤销", Toast.LENGTH_SHORT).show()
        renderFromOverlay()
    }

    private fun cardSubtitle(
        snapshot: TaskBarModel.Snapshot,
        group: TaskBarModel.Group?,
        now: Long = System.currentTimeMillis(),
    ): String {
        val items = group?.items ?: snapshot.groups
            .filter { it.key != TaskBarModel.UNSCHEDULED }
            .flatMap { it.items }
        if (items.isEmpty()) return "所有事项都完成了"
        val today = items.count { isSameLocalDay(it.at, now) }
        val prefix = group?.let { "${it.label} · " }.orEmpty()
        return if (today > 0) {
            "${prefix}$today 项今日截止 · 共 ${items.size} 项"
        } else {
            "${prefix}共 ${items.size} 项待处理"
        }
    }

    private fun isSameLocalDay(at: Long?, now: Long): Boolean {
        if (at == null) return false
        val left = Calendar.getInstance().apply { timeInMillis = at }
        val right = Calendar.getInstance().apply { timeInMillis = now }
        return left.get(Calendar.YEAR) == right.get(Calendar.YEAR) &&
            left.get(Calendar.DAY_OF_YEAR) == right.get(Calendar.DAY_OF_YEAR)
    }

    private fun buildTaskRow(item: TaskBarModel.Item, color: Int, textColor: Int): View {
        val kindLabel = if (item.kind == "event") "日程" else "待办"
        val soft = blend(color, 0xFFFFFFFF.toInt(), 0.84f)
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(46)
            setPadding(0, 0, 0, 0)
            isClickable = true
            contentDescription = "打开$kindLabel ${item.title}"
            setOnClickListener { openApp(item) }
        }
        row.addView(
            View(this).apply { background = rounded(color, 2f) },
            LinearLayout.LayoutParams(dp(4), dp(31)).apply {
                marginEnd = dp(9)
            },
        )
        val text = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val title = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        if (item.source == "organization") {
            title.addView(
                label(item.orgName?.trim()?.takeIf { it.isNotEmpty() } ?: "组织", 8.5f, textColor, true).apply {
                    gravity = Gravity.CENTER
                    maxLines = 1
                    maxWidth = dp(78)
                    ellipsize = TextUtils.TruncateAt.END
                    setPadding(dp(4), dp(1), dp(4), dp(1))
                    background = rounded(soft, 4f)
                },
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    marginEnd = dp(4)
                },
            )
        }
        title.addView(
            label(item.title, 13.5f, 0xFF20231F.toInt(), true).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        text.addView(title, LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)

        val subtitle = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(2), 0, 0)
        }
        subtitle.addView(
            label(kindLabel, 9.5f, textColor, true).apply {
                gravity = Gravity.CENTER
                setPadding(dp(5), 0, dp(5), 0)
                background = rounded(soft, 4f)
            },
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(16)),
        )
        subtitle.addView(
            label(TaskBarModel.formatWhen(item.at), 10f, textColor, false).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(4)
            },
        )
        text.addView(subtitle, LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        row.addView(text, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))

        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        if (item.kind == "todo" && item.canComplete) {
            val complete = FrameLayout(this).apply {
                isClickable = true
                contentDescription = "完成 ${item.title}"
                setOnClickListener {
                    TaskBarStore.enqueueCompletion(this@TaskBarOverlayService, item)
                    Toast.makeText(this@TaskBarOverlayService, "已勾选，回到时纪流后同步", Toast.LENGTH_SHORT).show()
                    renderFromOverlay()
                }
            }
            complete.addView(
                View(this).apply { background = circleOutline(textColor) },
                FrameLayout.LayoutParams(dp(25), dp(25), Gravity.CENTER),
            )
            actions.addView(complete, LinearLayout.LayoutParams(dp(32), dp(46)))
        }
        actions.addView(
            label("›", 20f, 0xFFAAACA5.toInt(), false).apply {
                gravity = Gravity.CENTER
                isClickable = true
                contentDescription = "打开$kindLabel ${item.title}"
                setOnClickListener { openApp(item) }
            },
            LinearLayout.LayoutParams(dp(24), dp(46)),
        )
        row.addView(actions, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        return row
    }

    private fun selectGroup(key: String) {
        clearStopConfirmState()
        if (expanded && selectedGroupKey == key) {
            collapseOverlay()
            return
        }
        selectedGroupKey = key
        cardShowAll = false
        cardGroupKey = key
        expanded = true
        handler.removeCallbacks(collapse)
        handler.postDelayed(collapse, AUTO_COLLAPSE_MS)
        renderFromOverlay()
    }

    private fun distribution(
        snapshot: TaskBarModel.Snapshot,
        heightDp: Int,
        trackColor: Int,
        gapDp: Int = 3,
    ): View = DistributionBarView(
        groups = snapshot.groups.filter { it.key != TaskBarModel.UNSCHEDULED },
        heightDp = heightDp,
        trackColor = trackColor,
        gapDp = gapDp,
    )

    private inner class DistributionBarView(
        private val groups: List<TaskBarModel.Group>,
        private val heightDp: Int,
        private val trackColor: Int,
        private val gapDp: Int,
    ) : View(this@TaskBarOverlayService) {
        init {
            setWillNotDraw(false)
            contentDescription = groups.filter { it.count > 0 }
                .joinToString("，") { "${it.label}${it.count}项" }
                .ifBlank { "暂无任务" }
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (width <= 0 || height <= 0) return
            drawDistribution(
                canvas = canvas,
                groups = groups,
                width = width.toFloat(),
                height = height.toFloat(),
                trackColor = trackColor,
                gapPx = dp(gapDp).toFloat(),
            )
        }
    }

    /**
     * 五色分布条的唯一绘制逻辑：颜色表示分组，长度按数量比例，空组不占彩色段。
     * 选中态只由文字图例表达，不再给分段加白框/黑框。悬浮窗、展开卡片和通知卡片共用。
     */
    private fun drawDistribution(
        canvas: Canvas,
        groups: List<TaskBarModel.Group>,
        width: Float,
        height: Float,
        trackColor: Int,
        gapPx: Float,
    ) {
        val radius = height / 2f
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.style = Paint.Style.FILL
        paint.color = trackColor
        canvas.drawRoundRect(RectF(0f, 0f, width, height), radius, radius, paint)

        val filled = groups.filter { it.key != TaskBarModel.UNSCHEDULED && it.count > 0 }
        if (filled.isEmpty()) return
        val usable = width - gapPx * (filled.size - 1)
        if (usable <= 0f) return
        val widths = TaskBarModel.segmentWidths(
            filled.map { it.count },
            usable,
            dp(MIN_SEGMENT_WIDTH_DP).toFloat(),
        )
        var left = 0f
        filled.forEachIndexed { index, group ->
            val segmentWidth = widths.getOrNull(index) ?: return@forEachIndexed
            val right = if (index == filled.lastIndex) width else (left + segmentWidth).coerceAtMost(width)
            val rect = RectF(left, 0f, right, height)
            paint.style = Paint.Style.FILL
            paint.color = group.color
            canvas.drawRoundRect(rect, radius, radius, paint)
            left = right + gapPx
        }
    }

    private fun routeUri(item: TaskBarModel.Item?): Uri {
        if (item == null) return Uri.parse("chronoflow://calendar")
        val builder = Uri.Builder().scheme("chronoflow")
        when {
            item.kind == "event" -> {
                builder.authority("calendar")
                item.at?.let { builder.appendQueryParameter("date", SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(it))) }
            }
            item.source == "organization" -> builder.authority("organization").appendPath("todos")
            else -> builder.authority("todos")
        }
        builder.appendQueryParameter("focus", "${item.source}-${item.kind}:${item.id}")
        return builder.build()
    }

    private fun activityIntent(item: TaskBarModel.Item?): Intent = Intent(this, MainActivity::class.java).apply {
        action = Intent.ACTION_VIEW
        data = routeUri(item)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }

    private fun activityPendingIntent(item: TaskBarModel.Item?, requestCode: Int = 73120): PendingIntent =
        PendingIntent.getActivity(
            this,
            requestCode,
            activityIntent(item),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    private fun openApp(item: TaskBarModel.Item? = null) {
        clearStopConfirmState()
        try {
            startActivity(activityIntent(item))
        } catch (_: Exception) {
            // 后台启动 Activity 被系统拦截时保留悬浮条。
        }
        expanded = false
        cardShowAll = false
        selectedGroupKey = null
        forceFullUntil = 0L
        handler.removeCallbacks(collapse)
        // 跳转自家 App 时立刻隐藏悬浮窗，不能再用 LAUNCHER 提示把它重新显示出来。
        render(Scene.OWN_APP, fromInteraction = true)
    }

    private fun windowParams(): WindowManager.LayoutParams {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
        return WindowManager.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            val touchHeight = dp(FULL_TOUCH_TARGET_HEIGHT_DP)
            val pillHeight = dp(FULL_PILL_HEIGHT_DP)
            if (isLandscape()) {
                // 横屏：可见条顶部 = 当前可见顶部安全区 + 2dp；窗口 y 直接等于可见条顶部，
                // 触摸区向下保留 48dp。
                val top = landscapeTopInsetPx()
                lastLandscapeTopInset = top
                y = top + dp(2)
            } else {
                val touchPadding = (touchHeight - pillHeight) / 2
                val topInset = statusBarInsetPx()
                // 细条和完整胶囊都落在状态栏下方，并使用同一个窗口顶部位置。
                val pillTop = topInset + dp(FULL_PILL_TOP_GAP_DP)
                y = (pillTop - touchPadding).coerceAtLeast(0)
            }
            title = "时纪流顶部任务条"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
            windowAnimations = 0
        }
    }

    private fun windowBounds(): android.graphics.Rect? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val manager = getSystemService(WindowManager::class.java)
            val bounds = manager?.maximumWindowMetrics?.bounds ?: manager?.currentWindowMetrics?.bounds
            if (bounds != null && bounds.width() > 0 && bounds.height() > 0) return bounds
        }
        return null
    }

    private fun windowWidthPx(): Int = windowBounds()?.width() ?: resources.displayMetrics.widthPixels

    private fun windowHeightPx(): Int = windowBounds()?.height() ?: resources.displayMetrics.heightPixels

    private fun geometryKey(): String {
        val land = isLandscape()
        val top = if (land) landscapeTopInsetPx() else statusBarInsetPx()
        return "${windowWidthPx()}x${windowHeightPx()}|$land|$top|${resources.configuration.orientation}"
    }

    private fun isLandscape(): Boolean {
        val bounds = windowBounds()
        if (bounds != null && bounds.width() != bounds.height()) return bounds.width() > bounds.height()
        val metrics = resources.displayMetrics
        if (metrics.widthPixels != metrics.heightPixels) return metrics.widthPixels > metrics.heightPixels
        return resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    }

    private fun rootBarGravity(): Int =
        if (isLandscape()) Gravity.TOP or Gravity.CENTER_HORIZONTAL else Gravity.CENTER_HORIZONTAL

    private fun pillGravity(): Int =
        if (isLandscape()) Gravity.TOP or Gravity.CENTER_HORIZONTAL else Gravity.CENTER

    /** 横屏可见顶部安全区：只取当前可见的状态栏/挖孔高度；状态栏隐藏时返回 0。 */
    private fun landscapeTopInsetPx(): Int {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val manager = getSystemService(WindowManager::class.java)
            return manager?.currentWindowMetrics?.windowInsets
                ?.getInsets(WindowInsets.Type.statusBars() or WindowInsets.Type.displayCutout())
                ?.top ?: 0
        }
        // Android 10 以下：横屏状态栏高度，没有则按 24dp 兜底。
        val id = resources.getIdentifier("status_bar_height_landscape", "dimen", "android")
        return if (id > 0) resources.getDimensionPixelSize(id) else dp(24)
    }

    private fun landscapeBarTopPx(): Int = landscapeTopInsetPx() + dp(2)

    private fun currentVisibleTopInsetPx(): Int =
        if (isLandscape()) landscapeTopInsetPx() else statusBarInsetPx()

    private fun statusBarInsetPx(): Int {
        if (statusBarInsetCache >= 0) return statusBarInsetCache
        // 悬浮窗里 currentWindowMetrics 的 insets 往往不含状态栏（实测只有 38px），
        // 以 status_bar_height 为基准、insets 只用来取更大值，避免细条压在状态栏下面点不到。
        val id = resources.getIdentifier("status_bar_height", "dimen", "android")
        val fallback = if (id > 0) resources.getDimensionPixelSize(id) else dp(24)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val manager = getSystemService(WindowManager::class.java)
            val top = manager?.currentWindowMetrics?.windowInsets
                ?.getInsetsIgnoringVisibility(WindowInsets.Type.statusBars() or WindowInsets.Type.displayCutout())
                ?.top ?: 0
            statusBarInsetCache = maxOf(top, fallback)
            return statusBarInsetCache
        }
        statusBarInsetCache = fallback
        return statusBarInsetCache
    }

    private fun collapsedBarWidth(): Int {
        val screenWidth = windowWidthPx()
        val available = screenWidth - dp(128)
        val desired = (screenWidth * 0.40f).roundToInt()
        return desired.coerceAtMost(available).coerceIn(dp(132), dp(176))
    }

    private fun compactBarWidth(): Int {
        val screenWidth = windowWidthPx()
        val desired = (screenWidth * 0.26f).roundToInt()
        return desired.coerceIn(dp(88), dp(112))
    }

    private fun expandedCardWidth(): Int {
        val width = windowWidthPx()
        return (width - dp(24)).coerceAtMost(dp(420)).coerceAtLeast(dp(260))
    }

    private fun label(value: String, sizeSp: Float, color: Int, bold: Boolean): TextView =
        TextView(this).apply {
            text = value
            setTextColor(color)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
            includeFontPadding = false
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }

    private fun rounded(color: Int, radiusDp: Float): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        setColor(color)
        cornerRadius = dp(radiusDp.toInt()).toFloat()
    }

    private fun oval(color: Int): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(color)
    }

    private fun circleOutline(color: Int): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(0x00000000)
        val stroke = (1.5f * resources.displayMetrics.density).roundToInt().coerceAtLeast(1)
        setStroke(stroke, color)
    }

    private fun blend(color: Int, white: Int, ratio: Float): Int {
        val inverse = 1f - ratio
        val r = ((color shr 16 and 0xFF) * inverse + (white shr 16 and 0xFF) * ratio).roundToInt()
        val g = ((color shr 8 and 0xFF) * inverse + (white shr 8 and 0xFF) * ratio).roundToInt()
        val b = ((color and 0xFF) * inverse + (white and 0xFF) * ratio).roundToInt()
        return (0xFF shl 24) or (r shl 16) or (g shl 8) or b
    }

    private fun dp(value: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        value.toFloat(),
        resources.displayMetrics,
    ).roundToInt()

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "状态栏与锁屏任务卡", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "在通知栏和锁屏显示五色任务卡片，不发出提示音"
                setShowBadge(false)
                // 系统会把「静音」通知从锁屏上隐藏，这里挂一段 0.1 秒的空白音频：
                // 听不到声音，但通知不算静音，锁屏才会显示五色卡片。
                setSound(
                    Uri.parse("android.resource://" + packageName + "/" + R.raw.chronoflow_silence),
                    null,
                )
                // 只留 1ms 极轻振感：让系统不把它归到「静音通知」，锁屏才不会被隐藏。
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 1)
                enableLights(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            },
        )
        manager.createNotificationChannel(
            NotificationChannel(SERVICE_CHANNEL_ID, "桌面任务条运行状态", NotificationManager.IMPORTANCE_LOW).apply {
                description = "仅开启桌面悬浮条时用于维持后台服务的低优先级通知，不显示任务卡片"
                setShowBadge(false)
                setSound(null, null)
                enableVibration(false)
                enableLights(false)
                lockscreenVisibility = Notification.VISIBILITY_SECRET
            },
        )
    }

    private fun startForegroundCompat() {
        val rich = TaskBarStore.isStatusEnabled(this)
        val notification = if (rich) buildTaskBarNotification(currentSnapshot()) else buildServiceOnlyNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(foregroundNotificationId, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(foregroundNotificationId, notification)
        }
        foregroundNotificationRich = rich
    }

    private fun currentSnapshot(now: Long = System.currentTimeMillis()): TaskBarModel.Snapshot {
        val pendingKeys = TaskBarStore.pendingKeys(this)
        val items = TaskBarModel.parse(TaskBarStore.payload(this))
            .filter { it.key !in pendingKeys }
        return TaskBarModel.snapshot(items, now)
    }

    private fun updateNotification(snapshot: TaskBarModel.Snapshot, now: Long) {
        val rich = TaskBarStore.isStatusEnabled(this)
        val signature = if (!rich) {
            "service|$foregroundNotificationId"
        } else {
            buildString {
                append("rich|").append(foregroundNotificationId).append('|').append(snapshot.total)
                // 卡片上点图例只改「看哪一组」，数据没变；签名必须带上分组，
                // 否则下面会提前 return，通知永远不会重新渲染。
                append("|g:").append(cardGroupKey)
                append("|l:").append(notificationListOpen)
                append("|pending:").append(TaskBarStore.pending(this@TaskBarOverlayService).length())
                append("|ls:").append(TaskBarStore.isLockScreenHideTitles(this@TaskBarOverlayService))
                append("|day:").append(localDayKey(now))
                snapshot.groups.forEach { group ->
                    append('|').append(group.key).append(':').append(group.count)
                    // 展开卡片显示前两条，底部「还有 N 项」会打开第三条；三者变化都要刷新。
                    group.items.take(3).forEach { item ->
                        append('@').append(item.key)
                            .append('|').append(item.kind)
                            .append('|').append(item.source)
                            .append('|').append(item.title)
                            .append('|').append(item.orgName)
                            .append('|').append(item.canComplete)
                            .append('@').append(item.at)
                            .append('#').append(item.at?.let { it < now } ?: false)
                    }
                }
            }
        }
        if (signature == lastNotificationSignature) return
        try {
            if (foregroundNotificationRich != rich) {
                // 显示入口切换后重新锚定前台服务通知，确保系统不会继续展示旧的卡片形态。
                startForegroundCompat()
            } else {
                val manager = getSystemService(NotificationManager::class.java) ?: return
                manager.notify(
                    foregroundNotificationId,
                    if (rich) buildTaskBarNotification(snapshot) else buildServiceOnlyNotification(),
                )
            }
            lastNotificationSignature = signature
        } catch (error: Throwable) {
            // 前台服务通知在极少数 ROM 上可能被限制；悬浮条本身继续工作。
            Log.w(TAG, "更新任务条通知失败", error)
        }
    }

    /** 只开桌面悬浮条时，Android 仍要求前台服务提供一条常驻通知；这里尽量不打扰、不显示任务内容。 */
    private fun buildServiceOnlyNotification(): Notification {
        val open = activityPendingIntent(null, 73120)
        return NotificationCompat.Builder(this, SERVICE_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_chronoflow)
            .setContentTitle("时纪流桌面任务条运行中")
            .setContentText("仅桌面悬浮条已开启，点此进入任务条设置")
            .setContentIntent(open)
            .setOngoing(true)
            .setAutoCancel(false)
            .setSilent(true)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setLocalOnly(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_SECRET)
            .build()
    }

    private fun notificationText(snapshot: TaskBarModel.Snapshot): String {
        val pending = TaskBarStore.pending(this).length()
        if (snapshot.total == 0) {
            return if (pending > 0) "已勾选 $pending 项待同步，可撤销" else "暂无待办与日程"
        }
        val nearest = snapshot.groups.firstOrNull { it.count > 0 }?.items?.firstOrNull()
        val whenText = nearest?.let { TaskBarModel.formatWhen(it.at) } ?: ""
        val summary = if (nearest == null) {
            "${snapshot.total} 项待办与日程，点开查看"
        } else {
            "${snapshot.total} 项 · ${nearest.title} $whenText"
        }
        return if (pending > 0) "$summary · $pending 项待同步" else summary
    }

    /**
     * Android 16+：用系统的「进度式通知 / 实时更新」承载五色分布。
     *
     * <p>系统会把 ongoing + 短关键文本 + ProgressStyle 的通知提升为状态栏/锁屏的实时活动，
     * 五段颜色由我们给，圆角与排版由系统决定——这正是「上岛」在原生机型上的形态。
     */
    @androidx.annotation.RequiresApi(36)
    private fun buildLiveUpdateNotification(
        snapshot: TaskBarModel.Snapshot,
        open: PendingIntent,
        stop: PendingIntent,
    ): Notification {
        val bands = snapshot.groups.filter { it.key != TaskBarModel.UNSCHEDULED && it.count > 0 }
        val style = Notification.ProgressStyle().setStyledByProgress(false)
        val segments = bands.map { Notification.ProgressStyle.Segment(it.count).setColor(it.color) }
        if (segments.isNotEmpty()) style.setProgressSegments(segments)

        val nearest = bands.firstOrNull()?.items?.firstOrNull()
        val headline = bands.firstOrNull()?.let { "${it.label}任务 ${snapshot.total} 项" } ?: "时纪流任务条"
        val hideTitles = TaskBarStore.isLockScreenHideTitles(this)
        val pendingCount = TaskBarStore.pending(this).length()

        val builder = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_chronoflow)
            .setLargeIcon(Icon.createWithResource(this, R.mipmap.ic_launcher))
            .setContentTitle(headline)
            .setContentText(notificationText(snapshot))
            .setShortCriticalText("${snapshot.total} 项")
            .setContentIntent(open)
            .setDeleteIntent(stop)
            .setOngoing(true)
            .setAutoCancel(false)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setLocalOnly(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(if (hideTitles) Notification.VISIBILITY_PRIVATE else Notification.VISIBILITY_PUBLIC)
            .setStyle(style)

        // 兜底动作：个别 ROM 会吞掉 RemoteViews 里的子 View 点击，
        // 系统按钮是最后一条一定能点的路。五色 = 五组，用前后翻页覆盖全部。
        val groupIcon = Icon.createWithResource(this, R.drawable.ic_stat_chronoflow)
        builder.addAction(
            Notification.Action.Builder(groupIcon, "◀ 上一组", cycleIntent(-1)).build()
        )
        builder.addAction(
            Notification.Action.Builder(groupIcon, "下一组 ▶", cycleIntent(1)).build()
        )
        if (pendingCount > 0) {
            builder.addAction(
                Notification.Action.Builder(groupIcon, "撤销待同步", undoPendingIntent(73124)).build()
            )
        }

        if (nearest != null && nearest.canComplete) {
            val complete = PendingIntent.getBroadcast(
                this,
                73123,
                Intent(this, TaskBarNotificationReceiver::class.java).apply {
                    action = TaskBarNotificationReceiver.ACTION_COMPLETE
                    putExtra("key", nearest.key)
                    putExtra("kind", nearest.kind)
                    putExtra("source", nearest.source)
                    putExtra("id", nearest.id)
                },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            builder.addAction(
                Notification.Action.Builder(
                    Icon.createWithResource(this, R.drawable.ic_stat_chronoflow),
                    "完成 · ${nearest.title.take(8)}",
                    complete,
                ).build()
            )
        }
        if (hideTitles) {
            builder.setPublicVersion(buildLockScreenPublicNotification(snapshot, open, stop))
        }
        return builder.build()
    }

    private fun buildTaskBarNotification(snapshot: TaskBarModel.Snapshot): Notification {
        val open = activityPendingIntent(notificationGroup(snapshot)?.items?.firstOrNull(), 73120)
        val stop = PendingIntent.getService(
            this,
            73121,
            Intent(this, TaskBarOverlayService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val hideTitles = TaskBarStore.isLockScreenHideTitles(this)
        val pendingCount = TaskBarStore.pending(this).length()

        // Android 16+ 有系统的「进度式通知（实时更新）」，五色分段可以交给系统上岛。
        if (USE_SYSTEM_LIVE_UPDATE && Build.VERSION.SDK_INT >= 36) {
            return buildLiveUpdateNotification(snapshot, open, stop)
        }

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_chronoflow)
            .setLargeIcon(Icon.createWithResource(this, R.mipmap.ic_launcher))
            .setContentTitle("时纪流任务条")
            .setContentText(notificationText(snapshot))
            .setDeleteIntent(stop)
            .setOngoing(false)
            .setAutoCancel(false)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setVibrate(longArrayOf(0, 1))
            .setLocalOnly(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(if (hideTitles) NotificationCompat.VISIBILITY_PRIVATE else NotificationCompat.VISIBILITY_PUBLIC)

        if (pendingCount > 0) {
            builder.addAction(0, "撤销待同步", undoPendingIntent(73124))
        }

        val content = buildNotificationCard(snapshot, withRow = false)
        val big = buildNotificationCard(snapshot, withRow = true)
        if (content != null && big != null) {
            builder.setCustomContentView(content)
            builder.setCustomBigContentView(big)
        }
        if (hideTitles) {
            builder.setPublicVersion(buildLockScreenPublicNotification(snapshot, open, stop))
        }
        return builder.build()
    }

    /** 锁屏隐藏标题时展示的公开版本：只保留任务数量，不包含任何标题或组织名。 */
    private fun buildLockScreenPublicNotification(
        snapshot: TaskBarModel.Snapshot,
        open: PendingIntent,
        stop: PendingIntent,
    ): Notification {
        val pending = TaskBarStore.pending(this).length()
        val text = when {
            snapshot.total == 0 && pending > 0 -> "已勾选 $pending 项待同步"
            snapshot.total == 0 -> "暂无待办与日程"
            pending > 0 -> "共 ${snapshot.total} 项待办与日程，$pending 项待同步"
            else -> "共 ${snapshot.total} 项待办与日程"
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_chronoflow)
            .setContentTitle("时纪流任务条")
            .setContentText(text)
            .setContentIntent(open)
            .setDeleteIntent(stop)
            .setOngoing(false)
            .setAutoCancel(false)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setVibrate(longArrayOf(0, 1))
            .setLocalOnly(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build()
    }

    private fun notificationGroup(snapshot: TaskBarModel.Snapshot): TaskBarModel.Group? {
        return snapshot.groups.firstOrNull {
            it.key == cardGroupKey && it.key != TaskBarModel.UNSCHEDULED && it.count > 0
        } ?: snapshot.groups.firstOrNull { it.key != TaskBarModel.UNSCHEDULED && it.count > 0 }
    }

    /**
     * 通知栏 / 锁屏卡片：顶部始终保留“任务总览 + 分段条 + 五色文字行”，
     * 缩回只隐藏下方事项列表。
     */
    private fun buildNotificationCard(
        snapshot: TaskBarModel.Snapshot,
        withRow: Boolean,
    ): RemoteViews? {
        val bands = snapshot.groups.filter { it.key != TaskBarModel.UNSCHEDULED && it.count > 0 }
        if (bands.isEmpty()) return null
        // 通知卡片和桌面卡片共用同一个「当前分组」，点颜色条/图例切组后两处一起变。
        val selected = notificationGroup(snapshot)
        val items = selected?.items.orEmpty()

        val card = RemoteViews(
            packageName,
            if (withRow) R.layout.taskbar_notification_rich else R.layout.taskbar_notification_small,
        )
        card.setTextViewText(R.id.tb_headline, "任务总览")
        card.setTextColor(R.id.tb_headline, COLOR_INK)
        card.setTextViewText(R.id.tb_count, "${snapshot.total} 项")

        // 只有主动点「任务总览」文字才打开时纪流；空白处/计数不可点。
        val openSelected = activityPendingIntent(items.firstOrNull(), 73120)
        card.setOnClickPendingIntent(R.id.tb_headline, openSelected)

        // 彩色条拆成按比例分配的可点色段：点哪段就切到对应颜色，并停留在通知栏/锁屏。
        val segIds = intArrayOf(
            R.id.tb_seg_0, R.id.tb_seg_1, R.id.tb_seg_2, R.id.tb_seg_3,
            R.id.tb_seg_4, R.id.tb_seg_5, R.id.tb_seg_6, R.id.tb_seg_7,
            R.id.tb_seg_8, R.id.tb_seg_9, R.id.tb_seg_10, R.id.tb_seg_11,
            R.id.tb_seg_12, R.id.tb_seg_13, R.id.tb_seg_14, R.id.tb_seg_15,
            R.id.tb_seg_16, R.id.tb_seg_17, R.id.tb_seg_18, R.id.tb_seg_19,
            R.id.tb_seg_20, R.id.tb_seg_21, R.id.tb_seg_22, R.id.tb_seg_23,
        )
        val cellCount = segIds.size
        val bandCount = bands.size
        val cellSizes = allocateNotificationCells(bands, cellCount)
        var bandIndex = 0
        var boundary = cellSizes.firstOrNull()?.coerceAtLeast(1) ?: cellCount
        for (cell in 0 until cellCount) {
            while (bandIndex < bandCount - 1 && cell >= boundary) {
                bandIndex += 1
                boundary += cellSizes.getOrElse(bandIndex) { 1 }.coerceAtLeast(1)
            }
            val band = bands[bandIndex]
            card.setInt(segIds[cell], "setBackgroundColor", band.color)
            card.setViewVisibility(segIds[cell], View.VISIBLE)
            card.setOnClickPendingIntent(segIds[cell], groupIntent(band.key, smallCard = !withRow))
        }

        val chipIds = intArrayOf(
            R.id.tb_chip_0,
            R.id.tb_chip_1,
            R.id.tb_chip_2,
            R.id.tb_chip_3,
            R.id.tb_chip_4,
        )
        if (!withRow) {
            // 系统折叠/锁屏卡片：展开颜色时显示当前颜色的任务摘要；再次点已选颜色收起摘要。
            if (!notificationListOpen) {
                card.setViewVisibility(R.id.tb_chips, View.GONE)
                return card
            }
            card.setViewVisibility(R.id.tb_chips, View.VISIBLE)
            for (index in 1 until chipIds.size) {
                card.setViewVisibility(chipIds[index], View.GONE)
            }
            val summary = compactTaskSummary(selected)
            card.setViewVisibility(chipIds[0], View.VISIBLE)
            card.setTextViewText(chipIds[0], summary)
            card.setTextColor(chipIds[0], selected?.textColor ?: COLOR_MUTED)
            card.setTextViewTextSize(chipIds[0], android.util.TypedValue.COMPLEX_UNIT_SP, 9f)
            return card
        }

        bands.take(chipIds.size).forEachIndexed { index, band ->
            val chip = chipIds[index]
            val active = band.key == selected?.key
            card.setViewVisibility(chip, View.VISIBLE)
            card.setTextViewText(
                chip,
                "${if (active) "●" else "○"}${band.label} ${band.count}",
            )
            card.setTextColor(chip, band.textColor)
            card.setOnClickPendingIntent(chip, groupIntent(band.key))
        }
        for (index in bands.size until chipIds.size) {
            card.setViewVisibility(chipIds[index], View.GONE)
        }

        card.setViewVisibility(R.id.tb_list, if (notificationListOpen) View.VISIBLE else View.GONE)

        val rowIds = intArrayOf(R.id.tb_row_0, R.id.tb_row_1)
        val stripeIds = intArrayOf(R.id.tb_stripe_0, R.id.tb_stripe_1)
        val titleIds = intArrayOf(R.id.tb_title_0, R.id.tb_title_1)
        val subtitleIds = intArrayOf(R.id.tb_subtitle_0, R.id.tb_subtitle_1)
        val circleIds = intArrayOf(R.id.tb_circle_0, R.id.tb_circle_1)
        val openIds = intArrayOf(R.id.tb_open_0, R.id.tb_open_1)
        for (index in rowIds.indices) {
            val item = items.getOrNull(index)
            if (item == null) {
                card.setViewVisibility(rowIds[index], View.GONE)
                continue
            }
            card.setViewVisibility(rowIds[index], View.VISIBLE)
            card.setInt(stripeIds[index], "setBackgroundColor", selected?.color ?: COLOR_INK)
            card.setTextViewText(titleIds[index], notificationTitle(item))
            card.setTextViewText(subtitleIds[index], notificationSubtitle(item))
            card.setTextColor(subtitleIds[index], selected?.textColor ?: COLOR_MUTED)
            val open = activityPendingIntent(item, 73160 + index)
            if (item.kind == "todo" && item.canComplete) {
                card.setViewVisibility(circleIds[index], View.VISIBLE)
                card.setTextViewText(circleIds[index], "○")
                card.setTextColor(circleIds[index], selected?.textColor ?: COLOR_MUTED)
                card.setOnClickPendingIntent(circleIds[index], completionIntent(item, 73122 + index * 2))
            } else {
                card.setViewVisibility(circleIds[index], View.GONE)
            }
            card.setTextViewText(openIds[index], "›")
            card.setTextColor(openIds[index], 0xFFB3B4AD.toInt())
            card.setOnClickPendingIntent(openIds[index], open)
        }

        val third = items.getOrNull(2)
        val pendingCount = TaskBarStore.pending(this).length()
        when {
            pendingCount > 0 -> {
                card.setTextViewText(R.id.tb_footer, "已勾选 $pendingCount 项待同步 · 点此撤销")
                card.setOnClickPendingIntent(R.id.tb_footer, undoPendingIntent(73125))
            }
            items.isEmpty() -> {
                card.setTextViewText(R.id.tb_footer, "这个时间段没有事项")
            }
            third != null -> {
                card.setTextViewText(R.id.tb_footer, "还有 ${items.size - 2} 项 · 打开时纪流")
                card.setOnClickPendingIntent(R.id.tb_footer, activityPendingIntent(third, 73162))
            }
            else -> {
                val canComplete = items.any { it.kind == "todo" && it.canComplete }
                card.setTextViewText(
                    R.id.tb_footer,
                    if (canComplete) "点 ○ 完成待办 · 点 › 打开对应页面" else "点颜色切换 · 点 › 打开对应页面",
                )
                card.setOnClickPendingIntent(R.id.tb_footer, openSelected)
            }
        }
        return card
    }

    /** 通知栏的 24 个等宽小格按数量分配，每个非空分组至少保留 2 格（空间不足时 1 格）。 */
    private fun allocateNotificationCells(bands: List<TaskBarModel.Group>, totalCells: Int): IntArray {
        if (bands.isEmpty() || totalCells <= 0) return IntArray(0)
        val minimum = if (bands.size * 2 <= totalCells) 2 else 1
        val widths = TaskBarModel.segmentWidths(
            bands.map { it.count },
            totalCells.toFloat(),
            minimum.toFloat(),
        )
        val cells = IntArray(bands.size)
        var cumulative = 0f
        var previous = 0
        for (index in bands.indices) {
            cumulative += widths.getOrElse(index) { 0f }
            val remaining = bands.lastIndex - index
            val end = if (index == bands.lastIndex) {
                totalCells
            } else {
                cumulative.roundToInt().coerceIn(previous + 1, totalCells - remaining)
            }
            cells[index] = (end - previous).coerceAtLeast(1)
            previous = end
        }
        val sum = cells.sum()
        if (sum != totalCells) cells[cells.lastIndex] += totalCells - sum
        return cells
    }

    /** 折叠/锁屏卡片的一行任务摘要：只显示当前选中颜色的事项标题。 */
    private fun compactTaskSummary(group: TaskBarModel.Group?): String {
        val items = group?.items.orEmpty()
        if (items.isEmpty()) return "这个时间段没有事项"
        val titles = items.take(2).joinToString("、") { notificationTitle(it) }
        val suffix = if (items.size > 2) " 等${items.size}项" else ""
        val prefix = group?.label?.let { "$it · " }.orEmpty()
        return prefix + titles + suffix
    }

    private fun notificationTitle(item: TaskBarModel.Item): String =
        if (item.source == "organization") "组织 · ${item.title}" else item.title

    private fun notificationSubtitle(item: TaskBarModel.Item): String {
        val kindLabel = if (item.kind == "event") "日程" else "待办"
        return "$kindLabel · ${TaskBarModel.formatWhen(item.at)}"
    }

    private fun completionIntent(item: TaskBarModel.Item, requestCode: Int): PendingIntent =
        PendingIntent.getBroadcast(
            this,
            requestCode,
            Intent(this, TaskBarNotificationReceiver::class.java).apply {
                action = TaskBarNotificationReceiver.ACTION_COMPLETE
                putExtra("key", item.key)
                putExtra("kind", item.kind)
                putExtra("source", item.source)
                putExtra("id", item.id)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    private fun undoPendingIntent(requestCode: Int): PendingIntent =
        PendingIntent.getBroadcast(
            this,
            requestCode,
            Intent(this, TaskBarNotificationReceiver::class.java).apply {
                action = TaskBarNotificationReceiver.ACTION_UNDO_LAST
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    private fun removeWindow() {
        val manager = windowManager
        val view = rootView
        if (manager != null && view != null) {
            try {
                manager.removeViewImmediate(view)
            } catch (_: Exception) {
                try {
                    manager.removeView(view)
                } catch (_: Exception) {
                    // 权限被回收或窗口已移除。
                }
            }
        }
        rootView = null
        removeCardWindow(manager)
        lastRenderSignature = null
        lastWindowParamsSignature = null
        lastWindowLayoutSignature = null
    }
}
