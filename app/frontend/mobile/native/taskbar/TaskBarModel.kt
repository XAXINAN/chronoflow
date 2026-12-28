package com.chronocloud.chronoflow.taskbar

import org.json.JSONObject
import java.util.Calendar
import java.util.concurrent.TimeUnit

/**
 * 任务条的数据只包含“事项 + 绝对时间”。
 *
 * <p>颜色分组在原生端按当前时间重新计算，App 退到后台后即使没有及时同步，
 * 24 小时内 / 1–3 天这些边界也不会停在旧状态。
 */
object TaskBarModel {

    const val URGENT = "urgent"
    const val SOON = "soon"
    const val UPCOMING = "upcoming"
    const val PLANNED = "planned"
    const val LATER = "later"
    const val UNSCHEDULED = "unscheduled"
    const val PAYLOAD_VERSION = 1

    // 阈值必须与 shared/domain/urgency.ts 的 URGENCY_BANDS 保持一致。
    private const val URGENT_MAX_HOURS = 24.0
    private const val SOON_MAX_HOURS = 72.0
    private const val UPCOMING_MAX_HOURS = 168.0
    private const val PLANNED_MAX_HOURS = 720.0

    data class Item(
        val key: String,
        val kind: String,
        val source: String,
        val groupName: String?,
        val id: Long,
        val title: String,
        val at: Long?,
        val canComplete: Boolean,
    )

    data class Group(
        val key: String,
        val label: String,
        val color: Int,
        val textColor: Int,
        val items: List<Item>,
    ) {
        val count: Int get() = items.size
    }

    data class Snapshot(
        val total: Int,
        val groups: List<Group>,
    )

    private data class Band(
        val key: String,
        val label: String,
        val color: Int,
        val textColor: Int,
        val maxHours: Double,
    )

    // 五色按色相顺序拉开（红 → 橙 → 黄 → 青绿 → 蓝），填充色用于分布条，文字色用于白底，
    // 避免旧版橙/黄直接当文字色时对比度不足。
    private val bands = listOf(
        Band(URGENT, "紧急", 0xFFD94A3D.toInt(), 0xFFA72B20.toInt(), URGENT_MAX_HOURS),
        Band(SOON, "较急", 0xFFEF8A2B.toInt(), 0xFF9A5200.toInt(), SOON_MAX_HOURS),
        Band(UPCOMING, "近期", 0xFFE3B62C.toInt(), 0xFF7A5A00.toInt(), UPCOMING_MAX_HOURS),
        Band(PLANNED, "计划中", 0xFF2E9B79.toInt(), 0xFF176A51.toInt(), PLANNED_MAX_HOURS),
        Band(LATER, "远期", 0xFF4F73D9.toInt(), 0xFF3052AD.toInt(), Double.POSITIVE_INFINITY),
    )

    fun parse(payloadJson: String?): List<Item> {
        if (payloadJson.isNullOrBlank()) return emptyList()
        return try {
            val root = JSONObject(payloadJson)
            if (root.optInt("version", 0) != PAYLOAD_VERSION) return emptyList()
            val array = root.optJSONArray("items") ?: return emptyList()
            buildList {
                for (index in 0 until array.length()) {
                    val row = array.optJSONObject(index) ?: continue
                    val key = row.stringOrNull("key") ?: continue
                    val kind = row.stringOrNull("kind") ?: continue
                    val source = row.stringOrNull("source") ?: continue
                    val id = row.optLong("id", 0L)
                    val title = row.stringOrNull("title") ?: continue
                    if (key.isBlank() || title.isBlank() || id <= 0L) continue
                    if (kind != "event" && kind != "todo") continue
                    if (source != "personal" && source != "group") continue
                    val groupName = row.stringOrNull("groupName")
                        ?.trim()
                        ?.takeIf { it.isNotEmpty() }
                        ?.take(100)
                    // 没有时间的事项不进任务条（含旧版本遗留的「待安排」条目）。
                    val atMillis = parseIsoMillis(row.stringOrNull("at")) ?: continue
                    add(
                        Item(
                            key = key,
                            kind = kind,
                            source = source,
                            groupName = groupName,
                            id = id,
                            title = title,
                            at = atMillis,
                            canComplete = row.optBoolean("canComplete", kind == "todo"),
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun snapshot(payloadJson: String?, now: Long = System.currentTimeMillis()): Snapshot =
        snapshot(parse(payloadJson), now)

    fun snapshot(items: List<Item>, now: Long = System.currentTimeMillis()): Snapshot {
        val buckets = bands.associate { it.key to mutableListOf<Item>() }
        val unscheduled = mutableListOf<Item>()
        for (item in items.distinctBy { it.key }) {
            // 日程到开始时间即自动移出任务条；逾期待办继续保留在「紧急」，
            // 由 formatWhen 标注「已逾期」，不再静默丢弃。没有时间的事项一律不进任务条。
            if (item.at == null) continue
            if (item.kind == "event" && item.at < now) continue
            val key = groupKey(item.at, now)
            if (key == UNSCHEDULED) unscheduled.add(item) else buckets[key]?.add(item)
        }
        val groups = bands.map { band ->
            val rows = buckets.getValue(band.key).sortedBy { it.at ?: Long.MAX_VALUE }
            Group(band.key, band.label, band.color, band.textColor, rows)
        } + Group(UNSCHEDULED, "待安排", 0xFF9A9A94.toInt(), 0xFF666660.toInt(), unscheduled)
        return Snapshot(groups.sumOf { it.count }, groups)
    }

    /**
     * 下一次必须重新分组或刷新时间文案的时间点。
     *
     * <p>任务条不再每秒重算整份快照：时间标签只在本地午夜、事项到点（日程移除 / 待办变为逾期）
     * 或跨过 24h / 72h / 168h / 720h 分组边界时变化。提前取这些边界的最小值，
     * 看门狗只需要比较一次时间，到点再重建。
     */
    fun nextRefreshAt(snapshot: Snapshot, now: Long): Long {
        val nextMidnight = Calendar.getInstance().apply {
            timeInMillis = now
            add(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        var next = nextMidnight
        for (group in snapshot.groups) {
            for (item in group.items) {
                val at = item.at ?: continue
                // at == now 时 formatWhen 还不算逾期，多等 1ms，避免正好卡在边界上。
                if (at >= now) next = minOf(next, at + 1L)
                for (band in bands) {
                    if (!band.maxHours.isFinite()) continue
                    val boundary = at - (band.maxHours * 3_600_000.0).toLong()
                    if (boundary > now) next = minOf(next, boundary)
                }
            }
        }
        return next
    }

    fun groupKey(at: Long?, now: Long): String {
        if (at == null) return UNSCHEDULED
        val hours = (at - now).toDouble() / 3_600_000.0
        return bands.firstOrNull { hours <= it.maxHours }?.key ?: LATER
    }

    fun groupColor(key: String): Int =
        bands.firstOrNull { it.key == key }?.color ?: 0xFF9A9A94.toInt()

    fun groupTextColor(key: String): Int =
        bands.firstOrNull { it.key == key }?.textColor ?: 0xFF666660.toInt()

    /**
     * 分布条按数量比例分配宽度，同时给每个非空分组保留最小可见宽度；
     * 空分组不参与，宽度之和等于可用宽度（调用方自行扣除组间缝隙）。
     */
    fun segmentWidths(counts: List<Int>, available: Float, minWidth: Float = 0f): List<Float> {
        val positive = counts.filter { it > 0 }
        if (positive.isEmpty() || available <= 0f) return emptyList()
        val total = positive.sum().toFloat()
        if (total <= 0f) return emptyList()
        val minSegment = minWidth.coerceAtLeast(0f).coerceAtMost(available / positive.size)
        if (minSegment <= 0f) return positive.map { count -> available * count / total }

        val widths = FloatArray(positive.size)
        val locked = BooleanArray(positive.size)
        var remainingAvailable = available
        var remainingCount = total
        var remainingGroups = positive.size
        for (pass in positive.indices) {
            var changed = false
            for (index in positive.indices) {
                if (locked[index]) continue
                val width = remainingAvailable * positive[index] / remainingCount
                if (width < minSegment) {
                    widths[index] = minSegment
                    locked[index] = true
                    remainingAvailable -= minSegment
                    remainingCount -= positive[index]
                    remainingGroups -= 1
                    changed = true
                }
            }
            if (!changed) break
        }
        if (remainingGroups > 0 && remainingAvailable > 0f && remainingCount > 0f) {
            for (index in positive.indices) {
                if (!locked[index]) widths[index] = remainingAvailable * positive[index] / remainingCount
            }
        }
        val sum = widths.sum()
        if (sum > 0f && kotlin.math.abs(sum - available) > 1e-3f) {
            widths[widths.lastIndex] += available - sum
        }
        return widths.toList()
    }

    fun formatWhen(at: Long?, now: Long = System.currentTimeMillis()): String {
        if (at == null) return "待安排"
        val target = Calendar.getInstance().apply { timeInMillis = at }
        val current = Calendar.getInstance().apply { timeInMillis = now }
        val targetDay = startOfDay(target.timeInMillis)
        val currentDay = startOfDay(current.timeInMillis)
        val days = TimeUnit.MILLISECONDS.toDays(targetDay - currentDay)
        val hhmm = "%02d:%02d".format(target.get(Calendar.HOUR_OF_DAY), target.get(Calendar.MINUTE))
        val label = when {
            days == 0L -> "今天 $hhmm"
            days == 1L -> "明天 $hhmm"
            days == -1L -> "昨天 $hhmm"
            days < -1L -> "${-days} 天前 $hhmm"
            days in 2L..6L -> {
                val week = arrayOf("周日", "周一", "周二", "周三", "周四", "周五", "周六")
                "${week[target.get(Calendar.DAY_OF_WEEK) - 1]} $hhmm"
            }
            else -> {
                val month = target.get(Calendar.MONTH) + 1
                val day = target.get(Calendar.DAY_OF_MONTH)
                // 跨年的远期事项要带上年份，否则「12月11日」会被误读成今年。
                if (target.get(Calendar.YEAR) != current.get(Calendar.YEAR)) {
                    "${target.get(Calendar.YEAR)}年${month}月${day}日 $hhmm"
                } else {
                    "${month}月${day}日 $hhmm"
                }
            }
        }
        return if (at < now) "已逾期 · $label" else label
    }

    private fun startOfDay(millis: Long): Long = Calendar.getInstance().apply {
        timeInMillis = millis
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    private fun parseIsoMillis(value: String?): Long? {
        if (value.isNullOrBlank()) return null
        return try {
            java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US)
                .parse(value)
                ?.time
        } catch (_: Exception) {
            try {
                java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", java.util.Locale.US)
                    .parse(value)
                    ?.time
            } catch (_: Exception) {
                null
            }
        }
    }

    /** JSON 里的 null 不能被 optString 变成字符串 "null"。 */
    private fun JSONObject.stringOrNull(key: String): String? {
        if (!has(key) || isNull(key)) return null
        return optString(key).takeIf { it.isNotBlank() }
    }
}
