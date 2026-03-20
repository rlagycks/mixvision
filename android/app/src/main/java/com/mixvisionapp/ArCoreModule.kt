package com.mixvisionapp

import android.app.Activity
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Session
import com.google.ar.core.Config
import com.google.ar.core.exceptions.UnavailableException

class ArCoreModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    companion object {
        var session: Session? = null
    }

    override fun getName(): String {
        return "ArCoreModule"
    }

    @ReactMethod
    fun checkArCoreAvailability(promise: Promise) {
        val availability = ArCoreApk.getInstance().checkAvailability(reactApplicationContext)
        promise.resolve(availability.name)
    }

    @ReactMethod
    fun installArCore(promise: Promise) {
        val activity = reactApplicationContext.currentActivity as? Activity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Activity is null")
            return
        }
        try {
            val installStatus = ArCoreApk.getInstance().requestInstall(activity, true)
            promise.resolve(installStatus.name)
        } catch (e: Exception) {
            promise.reject("ARCORE_INSTALL_ERROR", e.message)
        }
    }

    @ReactMethod
    fun initializeSession(promise: Promise) {
        val activity = reactApplicationContext.currentActivity as? Activity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Activity is null")
            return
        }

        try {
            if (session == null) {
                session = Session(activity as android.content.Context)
                val config = Config(session).apply {
                    depthMode = Config.DepthMode.AUTOMATIC
                    planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
                }
                session!!.configure(config)
            }
            promise.resolve(true)
        } catch (e: UnavailableException) {
            promise.reject("ARCORE_UNAVAILABLE", e.message)
        } catch (e: Exception) {
            promise.reject("SESSION_ERROR", e.message)
        }
    }

    @ReactMethod
    fun stopSession() {
        session?.close()
        session = null
    }
}
