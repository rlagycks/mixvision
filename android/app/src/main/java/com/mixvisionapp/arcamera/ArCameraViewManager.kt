package com.mixvisionapp.arcamera

import com.facebook.react.bridge.ReadableArray
import com.facebook.react.common.MapBuilder
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

class ArCameraViewManager : SimpleViewManager<ArCameraView>() {
    override fun getName(): String {
        return "ArCameraView"
    }

    override fun createViewInstance(reactContext: ThemedReactContext): ArCameraView {
        return ArCameraView(reactContext)
    }

    override fun onDropViewInstance(view: ArCameraView) {
        view.onPause()
        view.onDestroy()
        super.onDropViewInstance(view)
    }

    @ReactProp(name = "isActive")
    fun setIsActive(view: ArCameraView, isActive: Boolean) {
        if (isActive) {
            view.onResume()
        } else {
            view.onPause()
        }
    }

    @ReactProp(name = "recipeRings")
    fun setRecipeRings(view: ArCameraView, rings: ReadableArray?) {
        if (rings == null) {
            view.setRecipeRings(emptyList())
            return
        }
        val maps = mutableListOf<Map<String, Any>>()
        for (i in 0 until rings.size()) {
            val map = rings.getMap(i) ?: continue
            maps.add(mapOf(
                "ratio"     to map.getDouble("ratio"),
                "color"     to (map.getString("color") ?: "#FFFFFF"),
                "label"     to (map.getString("label") ?: ""),
                "amountMl"  to (if (map.hasKey("amountMl")) map.getInt("amountMl") else 0),
                "isCurrent" to (if (map.hasKey("isCurrent")) map.getBoolean("isCurrent") else false)
            ))
        }
        view.setRecipeRings(parseRingConfigs(maps))
    }

    override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> {
        return MapBuilder.builder<String, Any>()
            .put("onCupDetected", MapBuilder.of("registrationName", "onCupDetected"))
            .put("onAnchorUpdate", MapBuilder.of("registrationName", "onAnchorUpdate"))
            .put("onRingPositionsUpdate", MapBuilder.of("registrationName", "onRingPositionsUpdate"))
            .build()
            .toMutableMap()
    }
}
