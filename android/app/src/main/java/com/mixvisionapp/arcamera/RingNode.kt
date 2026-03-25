package com.mixvisionapp.arcamera

import android.graphics.Color

/**
 * Configuration for a single 3D ring overlay.
 * Maps to the TypeScript RingConfig interface.
 */
data class RingConfig(
    val ratio: Float,        // 0~1, position ratio along cup height
    val color: Int,          // ARGB color int
    val label: String,
    val amountMl: Int,
    val isCurrent: Boolean
)

/**
 * Computes the 3D Y offset (in mm) for a ring within the cup.
 * @param ratio The ring's ratio (0~1)
 * @param cupHeightMm The cup's total height in millimeters
 * @return Y offset in mm from cup bottom
 */
fun computeRingYOffsetMm(ratio: Float, cupHeightMm: Float): Float {
    return ratio * cupHeightMm
}

/**
 * Parse an ARGB color int from a CSS-style color string.
 * Supports:
 *   - Hex: "#RRGGBB" or "#AARRGGBB"
 *   - RGBA: "rgba(R,G,B,A)" where A is 0~1
 * Returns Color.WHITE on parse failure.
 */
fun parseColorString(colorStr: String): Int {
    val trimmed = colorStr.trim()
    return try {
        when {
            trimmed.startsWith("#") -> Color.parseColor(trimmed)
            trimmed.startsWith("rgba(") -> {
                val inner = trimmed.removePrefix("rgba(").removeSuffix(")")
                val parts = inner.split(",").map { it.trim() }
                if (parts.size == 4) {
                    val r = parts[0].toInt()
                    val g = parts[1].toInt()
                    val b = parts[2].toInt()
                    val a = (parts[3].toFloat() * 255).toInt()
                    Color.argb(a, r, g, b)
                } else {
                    Color.WHITE
                }
            }
            else -> Color.WHITE
        }
    } catch (_: Exception) {
        Color.WHITE
    }
}

/**
 * Converts a list of JS-bridge ring maps to typed RingConfig list.
 */
fun parseRingConfigs(rings: List<Map<String, Any>>): List<RingConfig> {
    return rings.map { map ->
        RingConfig(
            ratio = (map["ratio"] as? Number)?.toFloat() ?: 0f,
            color = parseColorString((map["color"] as? String) ?: "#FFFFFF"),
            label = (map["label"] as? String) ?: "",
            amountMl = (map["amountMl"] as? Number)?.toInt() ?: 0,
            isCurrent = (map["isCurrent"] as? Boolean) ?: false
        )
    }
}
