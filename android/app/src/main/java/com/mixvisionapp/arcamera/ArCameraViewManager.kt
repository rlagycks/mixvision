package com.mixvisionapp.arcamera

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

    override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> {
        return MapBuilder.builder<String, Any>()
            .put("onCupDetected", MapBuilder.of("registrationName", "onCupDetected"))
            .put("onAnchorUpdate", MapBuilder.of("registrationName", "onAnchorUpdate"))
            .build()
            .toMutableMap()
    }
}
