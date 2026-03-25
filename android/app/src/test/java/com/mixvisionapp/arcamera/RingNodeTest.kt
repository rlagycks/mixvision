package com.mixvisionapp.arcamera

import org.junit.Assert.*
import org.junit.Test

class RingNodeTest {

    // =========================================================
    // computeRingYOffsetMm
    // =========================================================

    @Test
    fun `computeRingYOffsetMm returns 0 for ratio 0`() {
        assertEquals(0f, computeRingYOffsetMm(0f, 120f), 0.001f)
    }

    @Test
    fun `computeRingYOffsetMm returns cupHeight for ratio 1`() {
        assertEquals(120f, computeRingYOffsetMm(1f, 120f), 0.001f)
    }

    @Test
    fun `computeRingYOffsetMm returns half height for ratio 0_5`() {
        assertEquals(60f, computeRingYOffsetMm(0.5f, 120f), 0.001f)
    }

    @Test
    fun `computeRingYOffsetMm with cupHeight 0 returns 0`() {
        assertEquals(0f, computeRingYOffsetMm(0.5f, 0f), 0.001f)
    }

    @Test
    fun `computeRingYOffsetMm Negroni ratios`() {
        val cupHeight = 120f
        assertEquals(108f, computeRingYOffsetMm(0.90f, cupHeight), 0.1f)
        assertEquals(36f, computeRingYOffsetMm(0.30f, cupHeight), 0.1f)
        assertEquals(72f, computeRingYOffsetMm(0.60f, cupHeight), 0.1f)
    }

    // =========================================================
    // parseColorString
    // =========================================================

    @Test
    fun `parseColorString hex 6-digit`() {
        val color = parseColorString("#FF0000")
        assertEquals(0xFFFF0000.toInt(), color)
    }

    @Test
    fun `parseColorString hex 8-digit with alpha`() {
        val color = parseColorString("#80FF0000")
        assertEquals(0x80FF0000.toInt(), color)
    }

    @Test
    fun `parseColorString rgba format`() {
        val color = parseColorString("rgba(255,0,0,1.0)")
        // A=255, R=255, G=0, B=0
        assertEquals(0xFFFF0000.toInt(), color)
    }

    @Test
    fun `parseColorString rgba with alpha 0_5`() {
        val color = parseColorString("rgba(255,220,50,0.90)")
        val a = (color shr 24) and 0xFF
        val r = (color shr 16) and 0xFF
        val g = (color shr 8) and 0xFF
        val b = color and 0xFF
        assertEquals(229, a)  // 0.90 * 255 = 229.5 -> 229
        assertEquals(255, r)
        assertEquals(220, g)
        assertEquals(50, b)
    }

    @Test
    fun `parseColorString returns WHITE for invalid string`() {
        assertEquals(android.graphics.Color.WHITE, parseColorString("not-a-color"))
    }

    @Test
    fun `parseColorString returns WHITE for empty string`() {
        assertEquals(android.graphics.Color.WHITE, parseColorString(""))
    }

    @Test
    fun `parseColorString handles rgba with spaces`() {
        val color = parseColorString("rgba(255, 0, 0, 1.0)")
        assertEquals(0xFFFF0000.toInt(), color)
    }

    // =========================================================
    // parseRingConfigs
    // =========================================================

    @Test
    fun `parseRingConfigs empty list`() {
        val result = parseRingConfigs(emptyList())
        assertTrue(result.isEmpty())
    }

    @Test
    fun `parseRingConfigs maps all fields correctly`() {
        val input = listOf(
            mapOf<String, Any>(
                "ratio" to 0.3,
                "color" to "#FF0000",
                "label" to "Gin",
                "amountMl" to 30,
                "isCurrent" to true
            )
        )
        val result = parseRingConfigs(input)
        assertEquals(1, result.size)
        assertEquals(0.3f, result[0].ratio, 0.001f)
        assertEquals("Gin", result[0].label)
        assertEquals(30, result[0].amountMl)
        assertTrue(result[0].isCurrent)
    }

    @Test
    fun `parseRingConfigs handles missing fields with defaults`() {
        val input = listOf(mapOf<String, Any>())
        val result = parseRingConfigs(input)
        assertEquals(1, result.size)
        assertEquals(0f, result[0].ratio, 0.001f)
        assertEquals("", result[0].label)
        assertEquals(0, result[0].amountMl)
        assertFalse(result[0].isCurrent)
    }

    @Test
    fun `parseRingConfigs multiple entries`() {
        val input = listOf(
            mapOf<String, Any>("ratio" to 0.3, "color" to "#FF0000", "label" to "Gin", "amountMl" to 30, "isCurrent" to false),
            mapOf<String, Any>("ratio" to 0.6, "color" to "#00FF00", "label" to "Campari", "amountMl" to 30, "isCurrent" to true),
            mapOf<String, Any>("ratio" to 0.9, "color" to "#0000FF", "label" to "Vermouth", "amountMl" to 30, "isCurrent" to false)
        )
        val result = parseRingConfigs(input)
        assertEquals(3, result.size)
        assertTrue(result[1].isCurrent)
        assertFalse(result[0].isCurrent)
        assertFalse(result[2].isCurrent)
    }

    // =========================================================
    // RingConfig data class
    // =========================================================

    @Test
    fun `RingConfig data class equality`() {
        val a = RingConfig(0.5f, 0xFFFF0000.toInt(), "Gin", 30, true)
        val b = RingConfig(0.5f, 0xFFFF0000.toInt(), "Gin", 30, true)
        assertEquals(a, b)
    }

    @Test
    fun `RingConfig data class copy`() {
        val original = RingConfig(0.5f, 0xFFFF0000.toInt(), "Gin", 30, true)
        val modified = original.copy(isCurrent = false)
        assertFalse(modified.isCurrent)
        assertEquals(0.5f, modified.ratio, 0.001f)
    }
}
