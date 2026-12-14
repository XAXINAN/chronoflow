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
import android.provider.Settings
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
import androidx.core.app.NotificationCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.content.ContextCompat
import com.chronocloud.chronoflow.MainActivity
import com.chronocloud.chronoflow.R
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
        private const val NOTIFICATION_ID = 7312

        private const val COLOR_INK = 0xFF25262A.toInt()
        private const val COLOR_MUTED = 0xFF777770.toInt()
        private const val COLOR_TRACK = 0xFF3B3C40.toInt()

        private const val WATCHDOG_MS = 1_000L
        private const val AUTO_COLLAPSE_MS = 8_000L

        /** 与旧版一致：桌面胶囊高 30dp，触摸区 48dp；其他 App 细条高 14dp，触摸区 40dp。 */
        private const val FULL_PILL_HEIGHT_DP = 30
        private const val FULL_TOUCH_TARGET_HEIGHT_DP = 48
        private const val COMPACT_PILL_HEIGHT_DP = 6
        private const val COMPACT_TOUCH_TARGET_HEIGHT_DP = 40
        private const val HORIZONTAL_TOUCH_PADDING_DP = 12
        private const val FULL_PILL_TOP_GAP_DP = 4
        private const val COMPACT_STATUS_BAR_OVERLAP_DP = 26

        /** 其他 App 里的细条离状态栏底部再上移多少 dp（负值=往上顶，0=贴底）。 */
        private const val COMPACT_PILL_TOP_GAP_DP = -3

        @Volatile
        private var active: TaskBarOverlayService? = null

        internal fun start(context: Context, fromBackground: Boolean = false): Boolean {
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
    private var expanded = false
    /** 细条被点开时，临时脱离「细条模式」撑成完整胶囊+卡片的截止时间。 */
    private var forceFullUntil = 0L
    private var selectedGroupKey: String = TaskBarModel.URGENT
    /** 通知卡片上点选的分组；null 表示跟随最紧急的非空分组。
     *  桌面悬浮条的 selectedGroupKey 会被「未展开」逻辑重置，二者必须分开记。 */
    private var cardGroupKey: String? = null
    private var presentation = Presentation.FULL
    private var appVisible = false
    private var lifecycleObserved = false
    private var lastScene = Scene.UNKNOWN
    private var sceneCheckedAt = 0L
    private var cachedScene = Scene.UNKNOWN
    private var taskRemovedAt = 0L
    private var lastNotificationText = ""
    private var lastNotificationSignature: String? = null
    private var lastRenderSignature: String? = null
    private val handler = Handler(Looper.getMainLooper())

    private val watchdog = object : Runnable {
        override fun run() {
            if (active !== this@TaskBarOverlayService) return
            render()
            handler.postDelayed(this, WATCHDOG_MS)
        }
    }

    private val collapse = object : Runnable {
        override fun run() {
            if (active !== this@TaskBarOverlayService || !expanded) return
            expanded = false
            forceFullUntil = 0L
            render()
        }
    }

    private val lifecycleCallbacks = object : Application.ActivityLifecycleCallbacks {
        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
        override fun onActivityStarted(activity: Activity) {
            lifecycleObserved = true
            appVisible = true
            render()
        }
        override fun onActivityResumed(activity: Activity) {
            lifecycleObserved = true
            appVisible = true
            render()
        }
        override fun onActivityPaused(activity: Activity) = Unit
        override fun onActivityStopped(activity: Activity) {
            lifecycleObserved = true
            appVisible = false
            handler.postDelayed({ render() }, 120L)
        }
        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
        override fun onActivityDestroyed(activity: Activity) {
            lifecycleObserved = true
            appVisible = false
            handler.postDelayed({ render() }, 120L)
        }
    }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF, Intent.ACTION_SCREEN_ON,
                Intent.ACTION_USER_PRESENT, Intent.ACTION_CONFIGURATION_CHANGED -> {
                    sceneCheckedAt = 0L
                    handler.postDelayed({ render() }, 160L)
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        active = this
        ensureChannel()
        startForegroundCompat()
        (application as? Application)?.registerActivityLifecycleCallbacks(lifecycleCallbacks)
        ContextCompat.registerReceiver(
            this,
            screenReceiver,
            IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
                addAction(Intent.ACTION_CONFIGURATION_CHANGED)
            },
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        if (!Settings.canDrawOverlays(this)) {
            TaskBarStore.setWanted(this, false)
            TaskBarStore.clearPayload(this)
            TaskBarRestartScheduler.cancel(this)
            stopSelf()
            return
        }
        render()
        handler.postDelayed(watchdog, WATCHDOG_MS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopByUser()
            return START_NOT_STICKY
        }
        when (intent?.action) {
            ACTION_START -> {
                lifecycleObserved = true
                appVisible = true
                // 回到 App 之后，通知卡片重新跟随最紧急的一组。
                cardGroupKey = null
                lastNotificationSignature = ""
            }
            ACTION_SELECT_GROUP -> {
                val requested = intent.getStringExtra("group")
                cardGroupKey = when (requested) {
                    CYCLE_KEY -> shiftGroupKey(1)
                    PREV_KEY -> shiftGroupKey(-1)
                    else -> requested
                }
                cardGroupKey?.let { selectedGroupKey = it }
                render()
            }
            ACTION_RESTORE, ACTION_WATCHDOG -> Unit
        }
        if (!Settings.canDrawOverlays(this)) {
            TaskBarStore.setWanted(this, false)
            TaskBarStore.clearPayload(this)
            TaskBarRestartScheduler.cancel(this)
            stopSelf()
            return START_NOT_STICKY
        }
        render()
        TaskBarRestartScheduler.ensurePeriodic(this)
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        lifecycleObserved = true
        appVisible = false
        sceneCheckedAt = 0L
        taskRemovedAt = System.currentTimeMillis()
        // 最近任务划掉后的几百毫秒里，UsageStats 仍可能把本 App 报成前台。
        // 先把场景按桌面处理，让胶囊立即回来，再由下一次查询纠正。
        cachedScene = Scene.LAUNCHER
        render()
        handler.postDelayed({ if (active === this) render() }, 900L)
        if (TaskBarStore.isWanted(this) && Settings.canDrawOverlays(this)) {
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
        if (TaskBarStore.isWanted(this) && Settings.canDrawOverlays(this)) {
            TaskBarRestartScheduler.ensurePeriodic(this)
            TaskBarRestartScheduler.scheduleRestart(this, 15_000L)
        } else {
            TaskBarRestartScheduler.cancel(this)
        }
        if (active === this) active = null
        super.onDestroy()
    }

    private fun render() {
        try {
            renderNow()
        } catch (error: Throwable) {
            Log.w(TAG, "任务条渲染失败，稍后重试", error)
            expanded = false
            removeWindow()
        }
    }

    private fun renderNow() {
        val snapshot = currentSnapshot()
        // 通知卡片要在「不显示悬浮窗」的场景（App 内、锁屏、无权限）也保持更新。
        updateNotification(snapshot)
        if (!Settings.canDrawOverlays(this) || !TaskBarStore.isWanted(this)) {
            TaskBarStore.setWanted(this, false)
            TaskBarStore.clearPayload(this)
            TaskBarRestartScheduler.cancel(this)
            removeWindow()
            stopSelf()
            return
        }
        if (!shouldShowOverlay()) {
            expanded = false
            removeWindow()
            return
        }
        val manager = windowManager ?: (getSystemService(WINDOW_SERVICE) as? WindowManager).also {
            windowManager = it
        } ?: return

        val scene = currentScene()
        val forcedFull = expanded && System.currentTimeMillis() < forceFullUntil
        presentation = if (!forcedFull && scene == Scene.OTHER_APP && hasUsageAccess()) {
            Presentation.COMPACT
        } else {
            Presentation.FULL
        }
        if (presentation == Presentation.COMPACT) {
            expanded = false
            handler.removeCallbacks(collapse)
        }

        val availableGroups = snapshot.groups.filter { it.count > 0 }
        // 收起状态下始终跟随“最紧急的非空分组”，避免默认停在「待安排」时
        // 把新出现的紧急事项藏在颜色页签后面；展开时保留用户点选的分组。
        if (!expanded || availableGroups.none { it.key == selectedGroupKey }) {
            selectedGroupKey = availableGroups.firstOrNull()?.key ?: TaskBarModel.URGENT
        }

        // 450ms 看门狗只负责“时间边界变化”，不应该每轮都把窗口拆掉重加。
        // 画面没有变化时直接复用已挂载的 View，悬浮条才不会闪、拖动手感也更稳。
        val signature = renderSignature(snapshot)
        if (rootView?.isAttachedToWindow == true && signature == lastRenderSignature) {
            updateNotification(snapshot)
            return
        }

        val next = buildRoot(snapshot)
        val old = rootView
        try {
            old?.let { manager.removeView(it) }
        } catch (_: Exception) {
            // 窗口已经被系统移除时忽略。
        }
        try {
            manager.addView(next, windowParams())
            rootView = next
            lastRenderSignature = signature
        } catch (error: Throwable) {
            Log.w(TAG, "添加任务条窗口失败", error)
            rootView = null
            lastRenderSignature = null
            handler.postDelayed({ if (active === this) render() }, 1_200L)
            return
        }
        updateNotification(snapshot)
    }

    private fun renderSignature(snapshot: TaskBarModel.Snapshot): String = buildString {
        append(presentation).append('|').append(expanded).append('|').append(selectedGroupKey)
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
                    .append('=').append(TaskBarModel.formatWhen(item.at))
            }
        }
    }

    private fun shouldShowOverlay(): Boolean {
        val power = getSystemService(PowerManager::class.java)
        if (power?.isInteractive == false) return false
        val keyguard = getSystemService(KeyguardManager::class.java)
        if (keyguard?.isKeyguardLocked == true) return false
        if (appVisible) return false
        if (!lifecycleObserved) {
            val manager = getSystemService(ActivityManager::class.java)
            val own = manager?.runningAppProcesses
                ?.firstOrNull { it.processName == packageName }
            if (own?.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND) {
                return false
            }
        }
        return currentScene() != Scene.OWN_APP
    }

    private fun currentScene(): Scene {
        if (!hasUsageAccess()) return Scene.UNKNOWN
        val now = System.currentTimeMillis()
        if (now - sceneCheckedAt < 900L) return cachedScene
        sceneCheckedAt = now
        val manager = getSystemService(UsageStatsManager::class.java)
        if (manager == null) {
            cachedScene = Scene.UNKNOWN
            return cachedScene
        }
        val events = try {
            manager.queryEvents(now - 60_000L, now)
        } catch (_: Throwable) {
            null
        }
        if (events == null) {
            cachedScene = Scene.UNKNOWN
            return cachedScene
        }
        val event = UsageEvents.Event()
        var foreground: String? = null
        val resumed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            UsageEvents.Event.ACTIVITY_RESUMED
        } else {
            @Suppress("DEPRECATION")
            UsageEvents.Event.MOVE_TO_FOREGROUND
        }
        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            if (event.eventType == resumed && !isSystemUiPackage(event.packageName)) {
                foreground = event.packageName
            }
        }
        // 用户可能已经在同一个 App 里停留超过 60 秒，这段时间不会再产生切换事件。
        // 用最近使用时间兜底，避免细条突然展开成完整胶囊。
        if (foreground == null) {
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
        val scene = when {
            foreground == null -> cachedScene
            foreground == packageName && System.currentTimeMillis() - taskRemovedAt < 5_000L -> Scene.LAUNCHER
            foreground == packageName -> Scene.OWN_APP
            isLauncherPackage(foreground) -> Scene.LAUNCHER
            else -> Scene.OTHER_APP
        }
        if (scene != lastScene) {
            lastScene = scene
            Log.d(TAG, "前台场景=$scene")
        }
        cachedScene = if (scene == Scene.UNKNOWN) cachedScene else scene
        return scene
    }

    private fun isLauncherPackage(value: String): Boolean {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val resolved = packageManager.resolveActivity(home, 0)?.activityInfo?.packageName
        return value == resolved || value.contains("launcher", ignoreCase = true)
    }

    private fun isSystemUiPackage(value: String): Boolean =
        value == "com.android.systemui" || value == "android" || value.contains("permissioncontroller")

    private fun hasUsageAccess(): Boolean {
        val appOps = getSystemService(AppOpsManager::class.java) ?: return false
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
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private fun buildRoot(snapshot: TaskBarModel.Snapshot): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, 0)
        }
        if (presentation == Presentation.COMPACT) {
            root.addView(
                buildCompactBar(snapshot),
                LinearLayout.LayoutParams(
                    compactBarWidth() + dp(HORIZONTAL_TOUCH_PADDING_DP * 2),
                    dp(COMPACT_TOUCH_TARGET_HEIGHT_DP),
                ).apply { gravity = Gravity.CENTER_HORIZONTAL },
            )
            return root
        }
        root.addView(
            buildCollapsedBar(snapshot),
            LinearLayout.LayoutParams(
                collapsedBarWidth() + dp(HORIZONTAL_TOUCH_PADDING_DP * 2),
                dp(FULL_TOUCH_TARGET_HEIGHT_DP),
            ).apply { gravity = Gravity.CENTER_HORIZONTAL },
        )
        if (expanded) {
            root.addView(
                buildExpandedCard(snapshot),
                LinearLayout.LayoutParams(
                    expandedCardWidth(),
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ).apply {
                    gravity = Gravity.CENTER_HORIZONTAL
                    topMargin = dp(6)
                },
            )
        }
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
        val gesture = View.OnTouchListener { _, event ->
            handlePillTouch(event)
        }
        touch.setOnTouchListener(gesture)
        pill.setOnTouchListener(gesture)
        touch.addView(
            pill,
            FrameLayout.LayoutParams(collapsedBarWidth(), dp(FULL_PILL_HEIGHT_DP), Gravity.CENTER),
        )
        pill.addView(label("时纪流", 10f, 0xFFFFFFFF.toInt(), true))
        // 胶囊里的条也按等宽分段：点某一段 = 直接展开到那一组（selectGroup 内部会 expanded = true）。
        pill.addView(
            distribution(snapshot, 3, true, COLOR_TRACK, equalWidth = true, emptyAlpha = 0xBF),
            LinearLayout.LayoutParams(0, dp(3), 1f).apply {
                marginStart = dp(7)
                marginEnd = dp(7)
            },
        )
        pill.addView(label("${snapshot.total} 项", 10f, 0xE6FFFFFF.toInt(), true))
        return touch
    }

    private fun buildCompactBar(snapshot: TaskBarModel.Snapshot): View {
        // 40dp 只作为可点/可滑的触摸区，真正可见的细条按 COMPACT_PILL_HEIGHT_DP 居中绘制。
        val touch = FrameLayout(this)
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(9), 0, dp(9), 0)
            background = rounded(0xD925262A.toInt(), 3f)
        }
        // 细条只保留分布线：6dp 高塞不下数字，数量交给展开卡片。
        row.addView(
            // 紧凑细条：等宽五槽 + 4dp 缝隙，空槽必须占位（否则段会挤在一起、红橙贴边）。
            distribution(snapshot, 6, false, COLOR_TRACK, equalWidth = true, emptyAlpha = 0x80, gapDp = 4),
            LinearLayout.LayoutParams(0, dp(3), 1f),
        )
        touch.addView(
            row,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(COMPACT_PILL_HEIGHT_DP),
                Gravity.CENTER,
            ),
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
                    // 上滑收起细条。
                    dx <= -dp(36) || dy <= -dp(36) -> stopFromOverlay()
                    // 轻点先把细条撑成完整胶囊并展开卡片，用户点里面的日程才进 App。
                    kotlin.math.abs(dx) <= dp(10) && kotlin.math.abs(dy) <= dp(10) -> expandFromCompact()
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
                    stopFromOverlay()
                } else if (abs(dx) < dp(16) && abs(dy) < dp(16)) {
                    expanded = !expanded
                    handler.removeCallbacks(collapse)
                    if (expanded) handler.postDelayed(collapse, AUTO_COLLAPSE_MS)
                    render()
                }
            }
        }
        return true
    }

    /** 细条（其他 App 内的紧凑态）被点击：临时切成完整态并展开卡片。 */
    private fun expandFromCompact() {
        forceFullUntil = System.currentTimeMillis() + AUTO_COLLAPSE_MS
        presentation = Presentation.FULL
        expanded = true
        handler.removeCallbacks(collapse)
        handler.postDelayed(collapse, AUTO_COLLAPSE_MS)
        render()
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

    private fun groupIntent(key: String): PendingIntent {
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
            73140 + index,
            Intent(this, TaskBarOverlayService::class.java).apply {
                action = ACTION_SELECT_GROUP
                putExtra("group", key)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun stopFromOverlay() {
        stopByUser()
    }

    /** 原生入口的“停止”是用户意图，必须同步回 JS 开关，不能在下次回前台时自动复活。 */
    private fun stopByUser() {
        TaskBarStore.setWanted(this, false)
        TaskBarStore.setUserStopped(this, true)
        TaskBarStore.clearPayload(this)
        TaskBarRestartScheduler.cancel(this)
        stopSelf()
    }

    private fun buildExpandedCard(snapshot: TaskBarModel.Snapshot): View {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(14), dp(14), dp(12))
            background = rounded(0xFFFFFFFF.toInt(), 20f)
            elevation = dp(8).toFloat()
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        header.addView(
            label("时", 16f, 0xFFFFFFFF.toInt(), true).apply {
                gravity = Gravity.CENTER
                background = rounded(0xFF141514.toInt(), 9f)
            },
            LinearLayout.LayoutParams(dp(37), dp(37)),
        )
        header.addView(
            label("任务总览", 17f, 0xFF222321.toInt(), true).apply {
                setPadding(dp(12), 0, 0, 0)
            },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        header.addView(label("${snapshot.total} 项", 10f, COLOR_MUTED.toInt(), false))
        card.addView(header)

        card.addView(
            distribution(snapshot, 10, true, 0xFFEDEDE7.toInt(), equalWidth = true, emptyAlpha = 0x99),
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(10)).apply {
                topMargin = dp(14)
            },
        )

        val legend = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        snapshot.groups.filter { it.key != TaskBarModel.UNSCHEDULED }.forEach { group ->
            val item = label("● ${group.label} ${group.count}", 8.5f, group.color, true).apply {
                gravity = Gravity.CENTER
                maxLines = 1
                setOnClickListener { selectGroup(group.key) }
            }
            legend.addView(item, LinearLayout.LayoutParams(0, dp(28), 1f))
        }
        card.addView(legend, LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)

        val selected = snapshot.groups.firstOrNull { it.key == selectedGroupKey }
            ?: snapshot.groups.firstOrNull { it.count > 0 }
            ?: snapshot.groups.first()
        selectedGroupKey = selected.key
        card.addView(divider())
        val heading = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(4), 0, dp(2))
        }
        heading.addView(
            label("${selected.label} · ${selected.count} 项", 13f, selected.color, true),
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        heading.addView(label("点颜色切换", 9f, COLOR_MUTED, false))
        card.addView(heading)

        if (selected.items.isEmpty()) {
            card.addView(
                label("这个时间段没有事项", 11f, COLOR_MUTED, false).apply {
                    gravity = Gravity.CENTER
                    setPadding(0, dp(20), 0, dp(20))
                },
                LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        } else {
            selected.items.take(3).forEach { item -> card.addView(buildTaskRow(item, selected.color)) }
            if (selected.items.size > 3) {
                card.addView(
                    label("还有 ${selected.items.size - 3} 项 · 打开时纪流", 10f, COLOR_MUTED, true).apply {
                        gravity = Gravity.CENTER
                        setPadding(0, dp(9), 0, dp(2))
                        setOnClickListener { openApp() }
                    },
                    LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                )
            }
        }

        card.addView(
            label("点圆圈完成待办 · 点日程打开 App", 9f, 0xFF8C8D86.toInt(), false).apply {
                gravity = Gravity.CENTER
                setPadding(0, dp(9), 0, 0)
            },
            LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
        )
        return card
    }

    private fun buildTaskRow(item: TaskBarModel.Item, color: Int): View {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            isClickable = true
            contentDescription = "打开 ${item.title}"
            setOnClickListener { openApp() }
        }
        row.addView(
            View(this).apply { background = rounded(color, 2f) },
            LinearLayout.LayoutParams(dp(3), dp(34)).apply {
                marginEnd = dp(10)
            },
        )
        val text = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val title = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        title.addView(
            label(item.title, 13f, 0xFF222321.toInt(), true).apply { maxLines = 1 },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        if (item.source == "organization") {
            title.addView(
                label("组织", 8.5f, color, true).apply {
                    gravity = Gravity.CENTER
                    setPadding(dp(6), dp(2), dp(5), dp(2))
                    background = rounded(blend(color, 0xFFFFFFFF.toInt(), 0.86f), 5f)
                },
            )
        }
        text.addView(title, LinearLayout.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        val whenText = TaskBarModel.formatWhen(item.at)
        val subtitle = buildString {
            if (item.source == "organization" && !item.orgName.isNullOrBlank()) append(item.orgName).append(" · ")
            append(if (item.kind == "event") "日程" else "待办")
            append(" · ").append(whenText)
        }
        text.addView(label(subtitle, 9.5f, color, false).apply { maxLines = 1 })
        row.addView(text, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))

        if (item.kind == "todo" && item.canComplete) {
            row.addView(
                label("○", 21f, color, true).apply {
                    gravity = Gravity.CENTER
                    setPadding(dp(9), dp(4), dp(5), dp(4))
                    isClickable = true
                    contentDescription = "完成 ${item.title}"
                    setOnClickListener {
                        TaskBarStore.enqueueCompletion(this@TaskBarOverlayService, item)
                        render()
                    }
                },
            )
        } else {
            row.addView(
                label("›", 18f, 0xFFB3B4AD.toInt(), false).apply {
                    setPadding(dp(9), 0, dp(5), 0)
                },
            )
        }
        return row
    }

    private fun selectGroup(key: String) {
        selectedGroupKey = key
        cardGroupKey = key
        expanded = true
        handler.removeCallbacks(collapse)
        handler.postDelayed(collapse, AUTO_COLLAPSE_MS)
        render()
    }

    private fun distribution(
        snapshot: TaskBarModel.Snapshot,
        heightDp: Int,
        clickable: Boolean,
        trackColor: Int,
        equalWidth: Boolean = false,
        emptyAlpha: Int = 0x40,
        gapDp: Int = 3,
    ): View {
        // 空组也用自己的颜色，只是压透明度：五色永远在，一眼就能对上图例。
        fun faint(color: Int) = (color and 0x00FFFFFF) or (emptyAlpha shl 24)

        val track = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = rounded(trackColor, heightDp / 2f)
        }
        // 五组全部占位：某一组为 0 时留一条浅灰空槽，颜色位置永远固定、不会因为空组而挪动。
        val groups = snapshot.groups.filter { it.key != TaskBarModel.UNSCHEDULED }
        if (groups.isEmpty()) {
            track.addView(View(this).apply { setBackgroundColor(0x33555555) }, LinearLayout.LayoutParams(0, dp(heightDp), 1f))
            return track
        }
        groups.forEachIndexed { index, group ->
            val filled = group.count > 0
            val segment = View(this).apply {
                background = rounded(if (filled) group.color else faint(group.color), heightDp / 2f)
                // 空槽点一下什么都不做，避免落到底层根视图的「打开 App」手势上。
                if (clickable) setOnClickListener { if (filled) selectGroup(group.key) }
            }
            track.addView(
                segment,
                LinearLayout.LayoutParams(0, dp(heightDp), if (equalWidth) 1f else group.count.toFloat()).apply {
                    if (index < groups.lastIndex) marginEnd = dp(gapDp)
                },
            )
        }
        return track
    }

    private fun divider(): View = View(this).apply {
        setBackgroundColor(0x14000000)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)).apply {
            topMargin = dp(8)
            bottomMargin = dp(2)
        }
    }

    private fun openApp() {
        val intent = Intent(this, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse("chronoflow://tasks")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        try {
            startActivity(intent)
        } catch (_: Exception) {
            // 后台启动 Activity 被系统拦截时保留悬浮条。
        }
        expanded = false
        render()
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
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            val compact = presentation == Presentation.COMPACT
            val touchHeight = dp(if (compact) COMPACT_TOUCH_TARGET_HEIGHT_DP else FULL_TOUCH_TARGET_HEIGHT_DP)
            val pillHeight = dp(if (compact) COMPACT_PILL_HEIGHT_DP else FULL_PILL_HEIGHT_DP)
            val touchPadding = (touchHeight - pillHeight) / 2
            val topInset = statusBarInsetPx()
            val pillTop = if (compact) {
                // 细条贴着状态栏底边（可调 COMPACT_PILL_TOP_GAP_DP）：状态栏窗口更靠上，
                // 顶进状态栏太多会点不到，所以只允许小幅度上移。
                topInset + dp(COMPACT_PILL_TOP_GAP_DP)
            } else {
                // 桌面完整胶囊落在状态栏下方，和旧版位置一致。
                topInset + dp(FULL_PILL_TOP_GAP_DP)
            }
            y = (pillTop - touchPadding).coerceAtLeast(0)
            title = "时纪流顶部任务条"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
    }

    private fun statusBarInsetPx(): Int {
        // 悬浮窗里 currentWindowMetrics 的 insets 往往不含状态栏（实测只有 38px），
        // 以 status_bar_height 为基准、insets 只用来取更大值，避免细条压在状态栏下面点不到。
        val id = resources.getIdentifier("status_bar_height", "dimen", "android")
        val fallback = if (id > 0) resources.getDimensionPixelSize(id) else dp(24)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val manager = getSystemService(WindowManager::class.java)
            val top = manager?.currentWindowMetrics?.windowInsets
                ?.getInsetsIgnoringVisibility(WindowInsets.Type.statusBars() or WindowInsets.Type.displayCutout())
                ?.top ?: 0
            return maxOf(top, fallback)
        }
        return fallback
    }

    private fun collapsedBarWidth(): Int {
        val screenWidth = resources.displayMetrics.widthPixels
        val available = screenWidth - dp(128)
        val desired = (screenWidth * 0.40f).roundToInt()
        return desired.coerceAtMost(available).coerceIn(dp(132), dp(176))
    }

    private fun compactBarWidth(): Int {
        val screenWidth = resources.displayMetrics.widthPixels
        val desired = (screenWidth * 0.26f).roundToInt()
        return desired.coerceIn(dp(88), dp(112))
    }

    private fun expandedCardWidth(): Int {
        val width = resources.displayMetrics.widthPixels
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
            NotificationChannel(CHANNEL_ID, "顶部任务条", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "在桌面、通知栏和锁屏显示五色任务卡片，不发出提示音"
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
    }

    private fun startForegroundCompat() {
        val notification = buildTaskBarNotification(currentSnapshot())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun currentSnapshot(): TaskBarModel.Snapshot {
        val pendingKeys = TaskBarStore.pendingKeys(this)
        val items = TaskBarModel.parse(TaskBarStore.payload(this))
            .filter { it.key !in pendingKeys }
        return TaskBarModel.snapshot(items, System.currentTimeMillis())
    }

    private fun updateNotification(snapshot: TaskBarModel.Snapshot) {
        val signature = buildString {
            append(snapshot.total)
            // 卡片上点图例只改「看哪一组」，数据没变；签名必须带上分组，
            // 否则下面会提前 return，通知永远不会重新渲染。
            append("|g:").append(cardGroupKey)
            snapshot.groups.forEach { group ->
                append('|').append(group.key).append(':').append(group.count)
                group.items.firstOrNull()?.let { item ->
                    append('@').append(item.key)
                        .append('|').append(item.kind)
                        .append('|').append(item.source)
                        .append('|').append(item.title)
                        .append('|').append(item.orgName)
                        .append('|').append(item.canComplete)
                        .append(TaskBarModel.formatWhen(item.at))
                }
            }
        }
        if (signature == lastNotificationSignature) return
        lastNotificationSignature = signature
        lastNotificationText = notificationText(snapshot)
        try {
            val manager = getSystemService(NotificationManager::class.java) ?: return
            manager.notify(NOTIFICATION_ID, buildTaskBarNotification(snapshot))
        } catch (error: Throwable) {
            // 前台服务通知在极少数 ROM 上可能被限制；悬浮条本身继续工作。
            Log.w(TAG, "更新任务条通知失败", error)
        }
    }

    private fun notificationText(snapshot: TaskBarModel.Snapshot): String {
        if (snapshot.total == 0) return "暂无待办与日程"
        val nearest = snapshot.groups.firstOrNull { it.count > 0 }?.items?.firstOrNull()
        val whenText = nearest?.let { TaskBarModel.formatWhen(it.at) } ?: ""
        return if (nearest == null) {
            "${snapshot.total} 项待办与日程，点开查看"
        } else {
            "${snapshot.total} 项 · ${nearest.title} $whenText"
        }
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

        val builder = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_chronoflow)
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
            .setVisibility(Notification.VISIBILITY_PUBLIC)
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
        return builder.build()
    }

    private fun buildTaskBarNotification(snapshot: TaskBarModel.Snapshot): Notification {
        val open = PendingIntent.getActivity(
            this,
            73120,
            Intent(this, MainActivity::class.java).apply {
                action = Intent.ACTION_VIEW
                data = Uri.parse("chronoflow://tasks")
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val stop = PendingIntent.getService(
            this,
            73121,
            Intent(this, TaskBarOverlayService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        // Android 16+ 有系统的「进度式通知（实时更新）」，五色分段可以交给系统上岛。
        if (USE_SYSTEM_LIVE_UPDATE && Build.VERSION.SDK_INT >= 36) {
            return buildLiveUpdateNotification(snapshot, open, stop)
        }

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_chronoflow)
            .setContentTitle("时纪流任务条")
            .setContentText(notificationText(snapshot))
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

        val small = buildNotificationCard(snapshot, open, withRow = false)
        val big = buildNotificationCard(snapshot, open, withRow = true)
        if (small != null && big != null) {
    builder.setCustomContentView(small)
            builder.setCustomBigContentView(big)
        }
        return builder.build()
    }

    /** 通知栏 / 锁屏上的五色卡片：标题 + 五段分布条 + 最近一条 + 圆圈完成。 */
    private fun buildNotificationCard(
        snapshot: TaskBarModel.Snapshot,
        open: PendingIntent,
        withRow: Boolean,
    ): RemoteViews? {
        val bands = snapshot.groups.filter { it.key != TaskBarModel.UNSCHEDULED }
        if (bands.isEmpty()) return null
        // 通知卡片和桌面卡片共用同一个「当前分组」，点图例切组后两处一起变。
        val preferred = cardGroupKey
        val selected = bands.firstOrNull { it.key == preferred && it.count > 0 }
            ?: bands.firstOrNull { it.count > 0 }
        val nearest = selected?.items?.firstOrNull()

        val card = RemoteViews(
            packageName,
            if (withRow) R.layout.taskbar_notification_rich else R.layout.taskbar_notification_small,
        )
        card.setTextViewText(
            R.id.tb_headline,
            if (selected == null) "任务总览" else "${selected.label} · 共 ${snapshot.total} 项",
        )
        // 收起态（锁屏默认形态）只有两行：标题行尽量带上最近一条，展开后再显示圆圈。
        val tail = when {
            snapshot.total == 0 -> "暂无安排"
            !withRow && nearest != null -> "· ${nearest.title}"
            else -> ""
        }
        card.setTextViewText(R.id.tb_count, tail)
        card.setOnClickPendingIntent(R.id.tb_root, open)
        // 部分 ROM 下自定义视图会吞掉根节点的点击，逐个元素都挂一遍最保险。
        listOf(R.id.tb_headline, R.id.tb_count).forEach {
            card.setOnClickPendingIntent(it, open)
        }
        // 五色条拆成 5 个独立分段（展开态与锁屏态一致），点哪一段切到哪一组，不跳 App。
        run {
            val segIds = intArrayOf(
                R.id.tb_seg_0,
                R.id.tb_seg_1,
                R.id.tb_seg_2,
                R.id.tb_seg_3,
                R.id.tb_seg_4,
            )
            bands.forEachIndexed { index, band ->
                if (index >= segIds.size) return@forEachIndexed
                val seg = segIds[index]
                if (band.count > 0) {
                    card.setViewVisibility(seg, View.VISIBLE)
                    card.setInt(seg, "setColorFilter", band.color)
                    card.setOnClickPendingIntent(seg, groupIntent(band.key))
                } else {
                    // 空组也占一位，并且保留自己的颜色（压透明度），点它不切组。
                    card.setViewVisibility(seg, View.VISIBLE)
                    card.setInt(seg, "setColorFilter", (band.color and 0x00FFFFFF) or (0x99 shl 24))
                }
            }
            for (index in bands.size until segIds.size) {
                card.setViewVisibility(segIds[index], View.GONE)
            }
        }

        if (!withRow) {
            // 收起态只放标题和五色条；行内事项放到大视图里，避免被系统裁掉。
        } else {
            val chipIds = intArrayOf(
                R.id.tb_chip_0,
                R.id.tb_chip_1,
                R.id.tb_chip_2,
                R.id.tb_chip_3,
                R.id.tb_chip_4,
            )
            bands.take(chipIds.size).forEachIndexed { index, band ->
                val chip = chipIds[index]
                card.setViewVisibility(chip, View.VISIBLE)
                card.setTextViewText(chip, "${band.label}${band.count}")
                card.setTextColor(
                    chip,
                    if (band.count > 0) band.color else 0xFFB4B4AC.toInt(),
                )
                card.setOnClickPendingIntent(chip, groupIntent(band.key))
            }
            for (index in bands.size until chipIds.size) {
                card.setViewVisibility(chipIds[index], View.GONE)
            }
        }
        if (!withRow) {
            // 收起态没有行内事项。
        } else if (nearest == null) {
            card.setViewVisibility(R.id.tb_row, View.GONE)
        } else {
            card.setViewVisibility(R.id.tb_row, View.VISIBLE)
            card.setTextViewText(R.id.tb_title, nearest.title)
            card.setTextViewText(R.id.tb_when, TaskBarModel.formatWhen(nearest.at))
            listOf(R.id.tb_row, R.id.tb_title, R.id.tb_when).forEach {
                card.setOnClickPendingIntent(it, open)
            }
            if (nearest.canComplete) {
                card.setTextViewText(R.id.tb_circle, "○")
                card.setOnClickPendingIntent(
                    R.id.tb_circle,
                    PendingIntent.getBroadcast(
                        this,
                        73122,
                        Intent(this, TaskBarNotificationReceiver::class.java).apply {
                            action = TaskBarNotificationReceiver.ACTION_COMPLETE
                            putExtra("key", nearest.key)
                            putExtra("kind", nearest.kind)
                            putExtra("source", nearest.source)
                            putExtra("id", nearest.id)
                        },
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                    ),
                )
            } else {
                card.setTextViewText(R.id.tb_circle, "›")
                card.setOnClickPendingIntent(R.id.tb_circle, open)
            }
        }
        return card
    }

    /** 五段按数量分宽、留 2dp 缝隙、两端圆角的分布条，直接画成位图交给通知。 */
    private fun colorStripBitmap(bands: List<TaskBarModel.Group>): Bitmap {
        val height = dp(8).coerceAtLeast(1)
        val width = (resources.displayMetrics.widthPixels - dp(52)).coerceAtLeast(dp(120))
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val filled = bands.filter { it.count > 0 }
        if (filled.isEmpty()) return bitmap
        val gap = dp(2).toFloat()
        val total = filled.sumOf { it.count }.coerceAtLeast(1)
        val usable = width.toFloat() - gap * (filled.size - 1)
        val radius = height / 2f
        var left = 0f
        filled.forEachIndexed { index, group ->
            val segment = usable * group.count / total
            val right = if (index == filled.lastIndex) width.toFloat() else left + segment
            paint.color = group.color
            canvas.drawRoundRect(RectF(left, 0f, right, height.toFloat()), radius, radius, paint)
            left = right + gap
        }
        return bitmap
    }

    private fun removeWindow() {
        val manager = windowManager
        val view = rootView
        if (manager != null && view != null) {
            try {
                manager.removeView(view)
            } catch (_: Exception) {
                // 权限被回收或窗口已移除。
            }
        }
        rootView = null
        lastRenderSignature = null
    }
}
