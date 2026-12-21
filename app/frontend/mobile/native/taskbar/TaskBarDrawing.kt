package com.chronocloud.chronoflow.taskbar

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.widget.TextView
import kotlin.math.roundToInt

/** 任务条自绘控件用到的纯渲染辅助函数。 */
internal object TaskBarDrawing {
    fun label(context: Context, value: String, sizeSp: Float, color: Int, bold: Boolean): TextView =
        TextView(context).apply {
            text = value
            setTextColor(color)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
            includeFontPadding = false
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }

    fun rounded(context: Context, color: Int, radiusDp: Float): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        setColor(color)
        cornerRadius = dp(context, radiusDp.toInt()).toFloat()
    }

    fun oval(color: Int): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(color)
    }

    fun circleOutline(context: Context, color: Int): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(0x00000000)
        val stroke = (1.5f * context.resources.displayMetrics.density).roundToInt().coerceAtLeast(1)
        setStroke(stroke, color)
    }

    fun blend(color: Int, white: Int, ratio: Float): Int {
        val inverse = 1f - ratio
        val r = ((color shr 16 and 0xFF) * inverse + (white shr 16 and 0xFF) * ratio).roundToInt()
        val g = ((color shr 8 and 0xFF) * inverse + (white shr 8 and 0xFF) * ratio).roundToInt()
        val b = ((color and 0xFF) * inverse + (white and 0xFF) * ratio).roundToInt()
        return (0xFF shl 24) or (r shl 16) or (g shl 8) or b
    }

    fun dp(context: Context, value: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        value.toFloat(),
        context.resources.displayMetrics,
    ).roundToInt()
}
