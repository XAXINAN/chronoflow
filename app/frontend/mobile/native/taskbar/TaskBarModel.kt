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

    data class Item(
        val key: String,
        val kind: String,
        val source: String,
        val id: Long,
        val title: String,
        val at: Long?,
        val orgName: String?,
        val canComplete: Boolean,
    )

    data class Group(
        val key: String,
        val label: String,
        val color: Int,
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
        val maxHours: Double,
    )

    private val bands = listOf(
        Band(URGENT, "紧急", 0xFFE85D4A.toInt(), 24.0),
        Band(SOON, "较急", 0xFFF29E4C.toInt(), 72.0),
        Band(UPCOMING, "近期", 0xFFF2C14E.toInt(), 168.0),
        Band(PLANNED, "计划中", 0xFF4F9D8F.toInt(), 720.0),
        Band(LATER, "远期", 0xFF6C8AE4.toInt(), Double.POSITIVE_INFINITY),
    )

    fun parse(payloadJson: String?): List<Item> {
        if (payloadJson.isNullOrBlank()) return emptyList()
        return try {
            val root = JSONObject(payloadJson)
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
                    if (source != "personal" && source != "organization") continue
                    // 没有时间的事项不进任务条（含旧版本遗留的「待安排」条目）。
                    val atMillis = parseIsoMillis(row.stringOrNull("at")) ?: continue
                    add(
                        Item(
                            key = key,
                            kind = kind,
                            source = source,
                            id = id,
                            title = title,
                            at = atMillis,
                            orgName = row.stringOrNull("orgName")?.takeIf { it.isNotBlank() },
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
            // 过期事项保留在「紧急」分组，由 formatWhen 标注「已逾期」，不再静默丢弃。
            // 没有时间的事项一律不进任务条，所以「待安排」分组保持为空。
            if (item.at == null) continue
            val key = groupKey(item.at, now)
            if (key == UNSCHEDULED) unscheduled.add(item) else buckets[key]?.add(item)
        }
        val groups = bands.map { band ->
            val rows = buckets.getValue(band.key).sortedBy { it.at ?: Long.MAX_VALUE }
            Group(band.key, band.label, band.color, rows)
        } + Group(UNSCHEDULED, "待安排", 0xFF9A9A94.toInt(), unscheduled)
        return Snapshot(groups.sumOf { it.count }, groups)
    }

    fun groupKey(at: Long?, now: Long): String {
        if (at == null) return UNSCHEDULED
        val hours = (at - now).toDouble() / 3_600_000.0
        return bands.firstOrNull { hours <= it.maxHours }?.key ?: LATER
    }

    fun groupColor(key: String): Int =
        bands.firstOrNull { it.key == key }?.color ?: 0xFF9A9A94.toInt()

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
