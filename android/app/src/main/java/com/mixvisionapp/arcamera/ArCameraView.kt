package com.mixvisionapp.arcamera

import android.content.Context
import android.graphics.PointF
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.util.Log
import android.widget.FrameLayout
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.uimanager.events.RCTEventEmitter
import com.google.ar.core.Anchor
import com.google.ar.core.Config
import com.google.ar.core.Coordinates2d
import com.google.ar.core.Frame
import com.google.ar.core.Plane
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import org.tensorflow.lite.Interpreter
import org.tensorflow.lite.support.common.FileUtil
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

class ArCameraView(context: Context) : FrameLayout(context), GLSurfaceView.Renderer {

    // --- Constants (Spec Section 4.1) ---
    private val ML_CONFIDENCE_THRESHOLD = 0.50f
    private val CUP_CLASS_INDEX = 47
    private val MODEL_INPUT_SIZE = 640
    private val DEFAULT_CUP_HEIGHT_PX = 100f
    private val ANCHOR_UPDATE_INTERVAL_MS = 500L
    private val ANCHOR_UPDATE_THRESHOLD_PX = 30f
    private val DEPTH_MIN_OFFSET_MM = 20f
    private val DEPTH_MAX_OFFSET_MM = 250f

    // --- Session & Rendering ---
    private var session: Session? = null
    private val surfaceView: GLSurfaceView = GLSurfaceView(context)
    private var viewportWidth = 1
    private var viewportHeight = 1
    private var frameCount = 0

    // --- Background Renderer ---
    private var cameraTextureId = -1
    private var cameraTextureNameSet = false
    private var backgroundProgram = 0
    private var positionAttrib = 0
    private var texCoordAttrib = 0
    private var cameraTextureUniform = 0

    // NDC quad: 4 corners as 2D points (x,y)
    private val QUAD_POSITIONS = floatArrayOf(
        -1f, -1f,
         1f, -1f,
        -1f,  1f,
         1f,  1f
    )

    companion object {
        private const val TAG = "ArCameraView"
        private const val VS_SRC = """
            attribute vec4 a_Position;
            attribute vec2 a_TexCoord;
            varying vec2 v_TexCoord;
            void main() {
                v_TexCoord = a_TexCoord;
                gl_Position = a_Position;
            }
        """
        private const val FS_SRC = """
            #extension GL_OES_EGL_image_external : require
            precision mediump float;
            uniform samplerExternalOES u_Texture;
            varying vec2 v_TexCoord;
            void main() {
                gl_FragColor = texture2D(u_Texture, v_TexCoord);
            }
        """
    }

    // --- TFLite ---
    private var interpreter: Interpreter? = null
    private val mlExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private var isInferenceRunning = false

    // --- Anchor ---
    private var currentAnchor: Anchor? = null
    private var lastAnchorUpdateTime: Long = 0
    private var lastAnchorScreenPos: PointF? = null
    private var lastValidAnchorPos: PointF? = null

    // --- Detection pipeline ---
    private var pendingDetection: DetectionResult? = null

    private data class DetectionResult(
        val x: Float,
        val y: Float,
        val bboxW: Float,
        val bboxH: Float,
        val confidence: Float,
        val signalSource: String,
        val latency: Long,
        val cupHeightPx: Float
    )

    private data class DepthSignal(val center: PointF?, val dTableMm: Float)

    private data class MlSignal(
        val center: PointF?,
        val confidence: Float,
        val bboxNorm: FloatArray?
    )

    private data class CameraImageData(
        val yBytes: ByteArray,
        val uBytes: ByteArray,
        val vBytes: ByteArray,
        val width: Int,
        val height: Int,
        val yRowStride: Int,
        val uvRowStride: Int,
        val uvPixelStride: Int
    )

    init {
        surfaceView.setEGLContextClientVersion(2)
        surfaceView.setRenderer(this)
        surfaceView.renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        addView(surfaceView, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))
        setupTFLite()
    }

    private fun setupTFLite() {
        mlExecutor.execute {
            try {
                val modelBuffer = FileUtil.loadMappedFile(context, "yolov8n.tflite")
                interpreter = Interpreter(modelBuffer)
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    fun onResume() {
        if (session == null) {
            try {
                session = Session(context).also { s ->
                    s.configure(Config(s).apply {
                        depthMode = Config.DepthMode.AUTOMATIC
                        planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
                        updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
                    })
                }
                // Reset flag so texture name is set on next draw
                cameraTextureNameSet = false
                Log.d(TAG, "ARCore session created OK")
            } catch (e: Exception) {
                Log.e(TAG, "ARCore session FAILED: ${e.javaClass.simpleName}: ${e.message}")
                e.printStackTrace()
            }
        }
        session?.setDisplayGeometry(0, viewportWidth, viewportHeight)
        try {
            session?.resume()
            Log.d(TAG, "ARCore session resumed OK")
        } catch (e: Exception) {
            Log.e(TAG, "ARCore session resume FAILED: ${e.javaClass.simpleName}: ${e.message}")
        }
        surfaceView.onResume()
    }

    fun onPause() {
        session?.pause()
        surfaceView.onPause()
    }

    fun onDestroy() {
        session?.close()
        session = null
        mlExecutor.shutdown()
        interpreter?.close()
    }

    // =========================================================
    // MARK: - GL Surface Callbacks
    // =========================================================

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        Log.d(TAG, "onSurfaceCreated called")
        GLES20.glClearColor(0f, 0f, 0f, 1f)

        // Create OES texture for camera feed
        val textures = IntArray(1)
        GLES20.glGenTextures(1, textures, 0)
        cameraTextureId = textures[0]
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, cameraTextureId)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_NEAREST)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_NEAREST)

        // Build background shader program
        val vs = compileShader(GLES20.GL_VERTEX_SHADER, VS_SRC.trimIndent())
        val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, FS_SRC.trimIndent())
        backgroundProgram = GLES20.glCreateProgram()
        GLES20.glAttachShader(backgroundProgram, vs)
        GLES20.glAttachShader(backgroundProgram, fs)
        GLES20.glLinkProgram(backgroundProgram)
        val linkStatus = IntArray(1)
        GLES20.glGetProgramiv(backgroundProgram, GLES20.GL_LINK_STATUS, linkStatus, 0)
        if (linkStatus[0] == 0) {
            Log.e(TAG, "Shader program link FAILED: ${GLES20.glGetProgramInfoLog(backgroundProgram)}")
        } else {
            Log.d(TAG, "Shader program linked OK")
        }
        positionAttrib = GLES20.glGetAttribLocation(backgroundProgram, "a_Position")
        texCoordAttrib = GLES20.glGetAttribLocation(backgroundProgram, "a_TexCoord")
        cameraTextureUniform = GLES20.glGetUniformLocation(backgroundProgram, "u_Texture")

        cameraTextureNameSet = false
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        GLES20.glViewport(0, 0, width, height)
        viewportWidth = width
        viewportHeight = height
        session?.setDisplayGeometry(0, width, height)
    }

    private fun compileShader(type: Int, src: String): Int {
        val shader = GLES20.glCreateShader(type)
        GLES20.glShaderSource(shader, src)
        GLES20.glCompileShader(shader)
        val compiled = IntArray(1)
        GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, compiled, 0)
        if (compiled[0] == 0) {
            Log.e(TAG, "Shader compile FAILED: ${GLES20.glGetShaderInfoLog(shader)}")
        }
        return shader
    }

    // =========================================================
    // MARK: - Main Render Loop
    // =========================================================

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val session = session ?: run {
            if (frameCount % 60 == 0) Log.w(TAG, "onDrawFrame: session is null")
            return
        }

        // Set camera texture name once per session (must be on GL thread)
        if (!cameraTextureNameSet && cameraTextureId >= 0) {
            session.setCameraTextureName(cameraTextureId)
            cameraTextureNameSet = true
        }

        frameCount++

        try {
            val frame = session.update()

            // Draw camera feed as background
            drawCameraBackground(frame)

            if (frame.camera.trackingState != TrackingState.TRACKING) return

            // Deliver pending detection to JS (from previous inference cycle)
            pendingDetection?.let { det ->
                if (det.signalSource != "last_anchor") {
                    lastValidAnchorPos = PointF(det.x, det.y)
                    updateAnchorIfNecessary(frame, det.x, det.y, det.signalSource)
                }
                emitDetection(det)
                pendingDetection = null
            }

            // 10fps control
            if (frameCount % 3 == 0 && !isInferenceRunning && interpreter != null) {
                isInferenceRunning = true
                val startTime = System.currentTimeMillis()

                val depthSignal = extractDepthSignal(frame)
                val cameraData = acquireCameraImageData(frame)

                mlExecutor.execute {
                    try {
                        val mlSignal = if (cameraData != null) {
                            runYoloInference(cameraData)
                        } else {
                            MlSignal(null, 0f, null)
                        }

                        val fusion = fuseSignals(depthSignal, mlSignal)
                        val cupHeightPx = computeCupHeightPx(depthSignal, mlSignal)

                        val center = fusion.center ?: lastValidAnchorPos
                        if (center != null) {
                            val bboxW = mlSignal.bboxNorm?.let { it[2] * viewportWidth } ?: 100f
                            val bboxH = mlSignal.bboxNorm?.let { it[3] * viewportHeight } ?: 200f
                            pendingDetection = DetectionResult(
                                x = center.x,
                                y = center.y,
                                bboxW = bboxW,
                                bboxH = bboxH,
                                confidence = if (fusion.signalSource == "depth") 1.0f else mlSignal.confidence,
                                signalSource = fusion.signalSource,
                                latency = System.currentTimeMillis() - startTime,
                                cupHeightPx = cupHeightPx
                            )
                        }
                    } catch (e: Exception) {
                        e.printStackTrace()
                    } finally {
                        isInferenceRunning = false
                    }
                }
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    // =========================================================
    // MARK: - Camera Background Rendering
    // =========================================================

    private fun drawCameraBackground(frame: Frame) {
        // Transform NDC quad corners to camera texture UV coords
        val ndcCoords = ByteBuffer.allocateDirect(QUAD_POSITIONS.size * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer()
        ndcCoords.put(QUAD_POSITIONS).rewind()
        val uvCoords = ByteBuffer.allocateDirect(8 * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer()
        frame.transformCoordinates2d(
            Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES, ndcCoords,
            Coordinates2d.TEXTURE_NORMALIZED, uvCoords
        )
        uvCoords.rewind()


        val posBuf = ByteBuffer.allocateDirect(QUAD_POSITIONS.size * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer()
        posBuf.put(QUAD_POSITIONS).rewind()

        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glDepthMask(false)

        GLES20.glUseProgram(backgroundProgram)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, cameraTextureId)
        GLES20.glUniform1i(cameraTextureUniform, 0)

        GLES20.glEnableVertexAttribArray(positionAttrib)
        GLES20.glVertexAttribPointer(positionAttrib, 2, GLES20.GL_FLOAT, false, 0, posBuf)

        GLES20.glEnableVertexAttribArray(texCoordAttrib)
        GLES20.glVertexAttribPointer(texCoordAttrib, 2, GLES20.GL_FLOAT, false, 0, uvCoords)

        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)

        GLES20.glDisableVertexAttribArray(positionAttrib)
        GLES20.glDisableVertexAttribArray(texCoordAttrib)

        GLES20.glDepthMask(true)
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
    }

    // =========================================================
    // MARK: - Depth Map Extraction
    // =========================================================

    private fun extractDepthSignal(frame: Frame): DepthSignal {
        return try {
            val depthImage = frame.acquireDepthImage16Bits()
            val dw = depthImage.width
            val dh = depthImage.height
            val buffer = depthImage.planes[0].buffer
                .order(ByteOrder.nativeOrder())
                .asShortBuffer()

            val dTable = getTableDepthMm(buffer, dw, dh)
            if (dTable <= 0f) {
                depthImage.close()
                return DepthSignal(null, 0f)
            }

            val minD = dTable - DEPTH_MAX_OFFSET_MM
            val maxD = dTable - DEPTH_MIN_OFFSET_MM

            var sumX = 0L
            var sumY = 0L
            var count = 0

            for (y in 0 until dh step 2) {
                for (x in 0 until dw step 2) {
                    val d = (buffer[y * dw + x].toInt() and 0xFFFF).toFloat()
                    if (d in minD..maxD) {
                        sumX += x
                        sumY += y
                        count++
                    }
                }
            }
            depthImage.close()

            if (count == 0) return DepthSignal(null, dTable)

            val vpX = (sumX.toFloat() / count) / dw * viewportWidth
            val vpY = (sumY.toFloat() / count) / dh * viewportHeight
            DepthSignal(PointF(vpX, vpY), dTable)
        } catch (e: Exception) {
            DepthSignal(null, 0f)
        }
    }

    private fun getTableDepthMm(buffer: java.nio.ShortBuffer, w: Int, h: Int): Float {
        val cx = w / 2
        val cy = h / 2
        val samples = mutableListOf<Float>()
        for (dy in -5..5) {
            for (dx in -5..5) {
                val x = (cx + dx).coerceIn(0, w - 1)
                val y = (cy + dy).coerceIn(0, h - 1)
                val d = (buffer[y * w + x].toInt() and 0xFFFF).toFloat()
                if (d > 0) samples.add(d)
            }
        }
        return if (samples.isEmpty()) 0f else samples.sorted()[samples.size / 2]
    }

    // =========================================================
    // MARK: - Camera Image Capture
    // =========================================================

    private fun acquireCameraImageData(frame: Frame): CameraImageData? {
        return try {
            val image = frame.acquireCameraImage()
            val yPlane = image.planes[0]
            val uPlane = image.planes[1]
            val vPlane = image.planes[2]
            val data = CameraImageData(
                yBytes = ByteArray(yPlane.buffer.remaining()).also { yPlane.buffer.get(it) },
                uBytes = ByteArray(uPlane.buffer.remaining()).also { uPlane.buffer.get(it) },
                vBytes = ByteArray(vPlane.buffer.remaining()).also { vPlane.buffer.get(it) },
                width = image.width,
                height = image.height,
                yRowStride = yPlane.rowStride,
                uvRowStride = uPlane.rowStride,
                uvPixelStride = uPlane.pixelStride
            )
            image.close()
            data
        } catch (e: Exception) {
            null
        }
    }

    // =========================================================
    // MARK: - YOLOv8n TFLite Inference
    // =========================================================

    private fun runYoloInference(data: CameraImageData): MlSignal {
        val interp = interpreter ?: return MlSignal(null, 0f, null)

        val inputBuf = ByteBuffer
            .allocateDirect(MODEL_INPUT_SIZE * MODEL_INPUT_SIZE * 3 * 4)
            .order(ByteOrder.nativeOrder())

        val scaleX = data.width.toFloat() / MODEL_INPUT_SIZE
        val scaleY = data.height.toFloat() / MODEL_INPUT_SIZE

        for (py in 0 until MODEL_INPUT_SIZE) {
            for (px in 0 until MODEL_INPUT_SIZE) {
                val srcX = (px * scaleX).toInt().coerceIn(0, data.width - 1)
                val srcY = (py * scaleY).toInt().coerceIn(0, data.height - 1)

                val yIdx = srcY * data.yRowStride + srcX
                val uvIdx = (srcY / 2) * data.uvRowStride + (srcX / 2) * data.uvPixelStride

                val yVal = (data.yBytes[yIdx].toInt() and 0xFF) - 16
                val uVal = (data.uBytes[uvIdx].toInt() and 0xFF) - 128
                val vVal = (data.vBytes[uvIdx].toInt() and 0xFF) - 128

                inputBuf.putFloat(((1.164f * yVal + 1.596f * vVal).coerceIn(0f, 255f)) / 255f)
                inputBuf.putFloat(((1.164f * yVal - 0.813f * vVal - 0.392f * uVal).coerceIn(0f, 255f)) / 255f)
                inputBuf.putFloat(((1.164f * yVal + 2.017f * uVal).coerceIn(0f, 255f)) / 255f)
            }
        }
        inputBuf.rewind()

        val outShape = interp.getOutputTensor(0).shape()
        val rows = outShape[1]
        val cols = outShape[2]
        val output = Array(1) { Array(rows) { FloatArray(cols) } }

        try {
            interp.run(inputBuf, output)
        } catch (e: Exception) {
            e.printStackTrace()
            return MlSignal(null, 0f, null)
        }

        val cupRow = 4 + CUP_CLASS_INDEX
        if (cupRow >= rows) return MlSignal(null, 0f, null)

        var bestConf = 0f
        var bestCx = -1f
        var bestCy = -1f
        var bestW = 0f
        var bestH = 0f

        for (i in 0 until cols) {
            val cupScore = output[0][cupRow][i]
            if (cupScore > bestConf && cupScore >= 0.25f) {
                bestConf = cupScore
                bestCx = output[0][0][i]
                bestCy = output[0][1][i]
                bestW = output[0][2][i]
                bestH = output[0][3][i]
            }
        }

        if (bestConf < ML_CONFIDENCE_THRESHOLD) return MlSignal(null, bestConf, null)

        return MlSignal(
            center = PointF(bestCx * viewportWidth, bestCy * viewportHeight),
            confidence = bestConf,
            bboxNorm = floatArrayOf(bestCx, bestCy, bestW, bestH)
        )
    }

    // =========================================================
    // MARK: - Signal Fusion (Spec Section 4.1)
    // =========================================================

    private data class FusionResult(val center: PointF?, val signalSource: String)

    private fun fuseSignals(depth: DepthSignal, ml: MlSignal): FusionResult {
        val depthCenter = depth.center
        val mlCenter = ml.center
        val mlValid = mlCenter != null && ml.confidence >= ML_CONFIDENCE_THRESHOLD

        return when {
            depthCenter != null && mlValid -> FusionResult(depthCenter, "depth")
            depthCenter == null && mlValid -> FusionResult(mlCenter, "ml")
            depthCenter != null            -> FusionResult(depthCenter, "depth")
            else                           -> FusionResult(null, "last_anchor")
        }
    }

    // =========================================================
    // MARK: - Cup Height Estimation
    // =========================================================

    private fun computeCupHeightPx(depth: DepthSignal, ml: MlSignal): Float {
        ml.bboxNorm?.let { bbox ->
            val heightPx = bbox[3] * viewportHeight
            if (heightPx > 0) return heightPx.coerceIn(50f, viewportHeight * 0.8f)
        }
        if (depth.dTableMm > 0) {
            val focalLengthPx = viewportHeight * 0.8f
            val pixelsPerMm = focalLengthPx / depth.dTableMm
            return (120f * pixelsPerMm).coerceIn(50f, viewportHeight * 0.8f)
        }
        return DEFAULT_CUP_HEIGHT_PX
    }

    // =========================================================
    // MARK: - Anchor Management
    // =========================================================

    private fun updateAnchorIfNecessary(frame: Frame, x: Float, y: Float, source: String) {
        val now = System.currentTimeMillis()
        if (now - lastAnchorUpdateTime < ANCHOR_UPDATE_INTERVAL_MS) return

        val distance = lastAnchorScreenPos?.let {
            Math.sqrt(
                Math.pow((x - it.x).toDouble(), 2.0) + Math.pow((y - it.y).toDouble(), 2.0)
            ).toFloat()
        } ?: Float.MAX_VALUE

        if (distance > ANCHOR_UPDATE_THRESHOLD_PX) {
            val hits = frame.hitTest(x, y)
            val planeHit = hits.firstOrNull { hit ->
                hit.trackable is Plane &&
                (hit.trackable as Plane).type == Plane.Type.HORIZONTAL_UPWARD_FACING
            }
            planeHit?.let {
                currentAnchor?.detach()
                currentAnchor = it.createAnchor()
                lastAnchorUpdateTime = now
                lastAnchorScreenPos = PointF(x, y)
                emitAnchorUpdate(source)
            }
        }
    }

    // =========================================================
    // MARK: - React Native Event Emission
    // =========================================================

    private fun emitDetection(det: DetectionResult) {
        val event = Arguments.createMap().apply {
            putString("label", "cup")
            putDouble("confidence", det.confidence.toDouble())
            putString("signal_source", det.signalSource)
            putDouble("inference_latency_ms", det.latency.toDouble())
            putDouble("cup_height_px", det.cupHeightPx.toDouble())
            putMap("bbox", Arguments.createMap().apply {
                putDouble("x", det.x.toDouble())
                putDouble("y", det.y.toDouble())
                putDouble("width", det.bboxW.toDouble())
                putDouble("height", det.bboxH.toDouble())
            })
        }
        (context as ReactContext)
            .getJSModule(RCTEventEmitter::class.java)
            .receiveEvent(id, "onCupDetected", event)
    }

    private fun emitAnchorUpdate(source: String) {
        val event = Arguments.createMap().apply {
            putString("status", "stable")
            putString("signal_source", source)
        }
        (context as ReactContext)
            .getJSModule(RCTEventEmitter::class.java)
            .receiveEvent(id, "onAnchorUpdate", event)
    }
}
