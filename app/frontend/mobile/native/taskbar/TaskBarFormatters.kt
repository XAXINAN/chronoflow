package com.chronocloud.chronoflow.taskbar

import java.util.Calendar
import kotlin.math.roundToInt

/** 任务条/通知卡片使用的纯格式化规则，不依赖 Service 或 Android View。 */
internal object TaskBarFormatters {
    fun cardSubtitle(
        snapshot: TaskBarModel.Snapshot,
        group: TaskBarModel.Group?,
        now: Long = System.currentTimeMillis(),
    ): String {
        val items = group?.items ?: snapshot.groups
            .filter { it.key != TaskBarModel.UNSCHEDULED }
            .flatMap { it.items }
        if (items.isEmpty()) return ""
        val today = items.count { isSameLocalDay(it.at, now) }
        val prefix = group?.let { "${it.label} · " }.orEmpty()
        return if (today > 0) {
            "${prefix}$today 项今日截止 · 共 ${items.size} 项"
        } else {
            "${prefix}共 ${items.size} 项待处理"
        }
    }

    fun isSameLocalDay(at: Long?, now: Long): Boolean {
        if (at == null) return false
        val left = Calendar.getInstance().apply { timeInMillis = at }
        val right = Calendar.getInstance().apply { timeInMillis = now }
        return left.get(Calendar.YEAR) == right.get(Calendar.YEAR) &&
            left.get(Calendar.DAY_OF_YEAR) == right.get(Calendar.DAY_OF_YEAR)
    }

    /** 通知栏的 24 个等宽小格按数量分配，每个非空分组至少保留 2 格（空间不足时 1 格）。 */
    fun allocateNotificationCells(bands: List<TaskBarModel.Group>, totalCells: Int): IntArray {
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
    fun compactTaskSummary(group: TaskBarModel.Group?): String {
        val items = group?.items.orEmpty()
        if (items.isEmpty()) return "这个时间段没有事项"
        val titles = items.take(2).joinToString("、") { item ->
            val source = groupLabel(item, maxNameLength = null) ?: return@joinToString notificationTitle(item)
            "$source｜${notificationTitle(item)}"
        }
        val suffix = if (items.size > 2) " 等${items.size}项" else ""
        val prefix = group?.label?.let { "$it · " }.orEmpty()
        return prefix + titles + suffix
    }

    fun notificationTitle(item: TaskBarModel.Item): String = item.title

    /** 群事项统一显示来源和群名，个人事项返回 null。 */
    fun groupLabel(item: TaskBarModel.Item, maxNameLength: Int? = 8): String? {
        if (item.source != "group") return null
        val name = item.groupName?.trim().orEmpty()
        if (name.isEmpty()) return "群组"
        if (maxNameLength == null || name.length <= maxNameLength) return "群组 · $name"
        val limit = maxNameLength.coerceAtLeast(2)
        val shortName = if (name.length > limit) name.take(limit - 1) + "…" else name
        return "群组 · $shortName"
    }

    fun notificationSubtitle(item: TaskBarModel.Item): String {
        val kindLabel = if (item.kind == "event") "日程" else "待办"
        return listOfNotNull(
            groupLabel(item),
            kindLabel,
            TaskBarModel.formatWhen(item.at),
        ).joinToString(" · ")
    }
}
