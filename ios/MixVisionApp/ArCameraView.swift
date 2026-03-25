import Foundation
import ARKit
import Vision
import React

@objc(ArCameraView)
class ArCameraView: UIView, ARSCNViewDelegate {
  var sceneView: ARSCNView!
  var session: ARSession!

  // --- Constants (Spec Section 4.1) ---
  private let ML_CONFIDENCE_THRESHOLD: Float = 0.50
  private let FUSION_DISTANCE_PX: CGFloat = 40
  private let DEPTH_MIN_OFFSET_M: Float = 0.020   // 20mm
  private let DEPTH_MAX_OFFSET_M: Float = 0.250   // 250mm
  private let DEFAULT_CUP_HEIGHT_PX: CGFloat = 100

  // --- Anchor Management (Spec Section 4.3) ---
  private var currentAnchor: ARAnchor?
  private var lastAnchorUpdateTime: TimeInterval = 0
  private var lastAnchorScreenPos: CGPoint?
  private var lastValidAnchorScreenPos: CGPoint?   // Case 4 fallback
  private let anchorUpdateThresholdPx: CGFloat = 30
  private let anchorUpdateTimeInterval: TimeInterval = 0.5

  // --- Vision / ML ---
  private var detectionRequest: VNCoreMLRequest?
  private var isProcessingFrame = false
  private var frameCount = 0                        // 10fps control

  // --- Ring State ---
  private var currentRingConfigs: [RingConfig] = []
  private let defaultCupHeightM: Float = 0.12       // 120mm default
  private let defaultCupRadiusM: Float = 0.045      // 45mm default

  // MARK: - Init

  override init(frame: CGRect) {
    super.init(frame: frame)
    setupAR()
    setupVision()
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  func setupAR() {
    sceneView = ARSCNView(frame: self.bounds)
    sceneView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    sceneView.delegate = self
    sceneView.showsStatistics = false
    self.addSubview(sceneView)
    session = sceneView.session
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    sceneView?.frame = self.bounds
  }

  func setupVision() {
    // Try compiled .mlmodelc first, then fall back to .mlmodel
    let modelURL = Bundle.main.url(forResource: "yolov8n", withExtension: "mlmodelc")
      ?? Bundle.main.url(forResource: "yolov8n", withExtension: "mlmodel")
    guard let url = modelURL else {
      print("[ArCameraView] YOLOv8n model file not found.")
      return
    }
    do {
      let visionModel = try VNCoreMLModel(for: MLModel(contentsOf: url))
      detectionRequest = VNCoreMLRequest(model: visionModel) { [weak self] _, _ in }
      detectionRequest?.imageCropAndScaleOption = .scaleFill
    } catch {
      print("[ArCameraView] Failed to load Vision model: \(error)")
    }
  }

  // MARK: - recipeRings prop

  @objc var recipeRings: NSArray? {
    didSet {
      let arr = (recipeRings as? [[String: Any]]) ?? []
      currentRingConfigs = parseRingConfigs(from: arr)
      updateRingsOnCurrentAnchor()
    }
  }

  // MARK: - isActive prop

  @objc var isActive: Bool = false {
    didSet {
      if isActive { startSession() } else { pauseSession() }
    }
  }

  // Step 2-4: smoothedSceneDepth fallback for non-LiDAR devices (Spec R6)
  func startSession() {
    let config = ARWorldTrackingConfiguration()
    config.planeDetection = .horizontal

    if ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) {
      config.frameSemantics = .sceneDepth
    } else if ARWorldTrackingConfiguration.supportsFrameSemantics(.smoothedSceneDepth) {
      config.frameSemantics = .smoothedSceneDepth
    }
    // If neither, runs without depth (ML-only mode via Case 2/4)

    session.run(config, options: [.resetTracking, .removeExistingAnchors])
  }

  func pauseSession() {
    session.pause()
  }

  // MARK: - ARSCNViewDelegate

  func renderer(_ renderer: SCNSceneRenderer, didAdd node: SCNNode, for anchor: ARAnchor) {
    guard anchor === currentAnchor else { return }
    addRingNodes(to: node, rings: currentRingConfigs)
  }

  // MARK: - 3D Ring Node Management

  private func addRingNodes(to node: SCNNode, rings: [RingConfig]) {
    // Remove existing ring nodes before re-adding
    node.childNodes.filter { $0.name?.hasPrefix("ring_") == true }
                   .forEach { $0.removeFromParentNode() }

    for ring in rings {
      let yOffset = computeRingYOffsetM(ratio: ring.ratio, cupHeightM: defaultCupHeightM)
      let ringNode = createRingNode(
        config: ring,
        cupRadiusM: defaultCupRadiusM,
        yOffsetM: yOffset
      )
      node.addChildNode(ringNode)
    }
  }

  private func updateRingsOnCurrentAnchor() {
    guard let anchor = currentAnchor,
          let node = sceneView.node(for: anchor) else { return }
    addRingNodes(to: node, rings: currentRingConfigs)
  }

  // Step 3-2: 10fps control (every 3 frames)
  func session(_ session: ARSession, didUpdate frame: ARFrame) {
    frameCount += 1
    guard frameCount % 3 == 0 else { return }
    guard !isProcessingFrame else { return }
    isProcessingFrame = true

    let startTime = CACurrentMediaTime()

    // Step 2-2: Extract depth signal synchronously (needs ARFrame)
    let depthSignal = extractDepthSignal(from: frame)

    // Step 2-1: Run Vision ML on background queue
    let handler = VNImageRequestHandler(
      cvPixelBuffer: frame.capturedImage,
      orientation: .right,
      options: [:]
    )
    DispatchQueue.global(qos: .userInteractive).async { [weak self] in
      guard let self = self else { return }
      do {
        try handler.perform([self.detectionRequest].compactMap { $0 })
      } catch {
        print("[ArCameraView] Vision request failed: \(error)")
      }

      let latency = (CACurrentMediaTime() - startTime) * 1000
      let mlSignal = self.extractMlSignal()

      // Step 2-3: Signal fusion + anchor update on main thread
      DispatchQueue.main.async {
        self.applyFusionAndEmit(
          frame: frame,
          depth: depthSignal,
          ml: mlSignal,
          latency: latency
        )
        self.isProcessingFrame = false
      }
    }
  }

  // MARK: - Step 2-2: Depth Map Parsing

  private struct DepthSignal {
    var center: CGPoint?
    var dTableMeters: Float
  }

  private func extractDepthSignal(from frame: ARFrame) -> DepthSignal {
    // Prefer sceneDepth (LiDAR), fallback to smoothedSceneDepth (software)
    guard let depthMap = (frame.sceneDepth ?? frame.smoothedSceneDepth)?.depthMap else {
      return DepthSignal(center: nil, dTableMeters: 0)
    }

    CVPixelBufferLockBaseAddress(depthMap, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(depthMap, .readOnly) }

    guard let baseAddr = CVPixelBufferGetBaseAddress(depthMap) else {
      return DepthSignal(center: nil, dTableMeters: 0)
    }

    let dw = CVPixelBufferGetWidth(depthMap)
    let dh = CVPixelBufferGetHeight(depthMap)
    let rowStride = CVPixelBufferGetBytesPerRow(depthMap) / MemoryLayout<Float>.size
    let ptr = baseAddr.assumingMemoryBound(to: Float.self)

    // Get d_table: median of center 11x11 region
    let cx = dw / 2
    let cy = dh / 2
    var samples: [Float] = []
    for dy in -5...5 {
      for dx in -5...5 {
        let x = max(0, min(dw - 1, cx + dx))
        let y = max(0, min(dh - 1, cy + dy))
        let d = ptr[y * rowStride + x]
        if d > 0 && d.isFinite { samples.append(d) }
      }
    }
    guard !samples.isEmpty else { return DepthSignal(center: nil, dTableMeters: 0) }
    let dTable = samples.sorted()[samples.count / 2]

    // Spec Section 3.1: candidate pixels in (d_table - 250mm) ~ (d_table - 20mm)
    let minD = dTable - DEPTH_MAX_OFFSET_M
    let maxD = dTable - DEPTH_MIN_OFFSET_M

    var sumX: Double = 0, sumY: Double = 0, count = 0
    // Stride-2 scan for performance
    var y = 0
    while y < dh {
      var x = 0
      while x < dw {
        let d = ptr[y * rowStride + x]
        if d > minD && d < maxD && d.isFinite {
          sumX += Double(x)
          sumY += Double(y)
          count += 1
        }
        x += 2
      }
      y += 2
    }

    if count == 0 { return DepthSignal(center: nil, dTableMeters: dTable) }

    // Convert depth image coords → view coords
    let viewX = (sumX / Double(count)) / Double(dw) * Double(self.bounds.width)
    let viewY = (sumY / Double(count)) / Double(dh) * Double(self.bounds.height)
    return DepthSignal(center: CGPoint(x: viewX, y: viewY), dTableMeters: dTable)
  }

  // MARK: - Step 2-1: cup Class Filtering

  private struct MlSignal {
    var center: CGPoint?
    var confidence: Float
    var bboxNorm: CGRect?   // in Vision normalized coords (0-1)
  }

  private func extractMlSignal() -> MlSignal {
    guard let results = detectionRequest?.results as? [VNRecognizedObjectObservation] else {
      return MlSignal(center: nil, confidence: 0, bboxNorm: nil)
    }

    // Filter to "cup" class only, then pick highest confidence
    let cupResults = results.filter { obs in
      obs.labels.first?.identifier.lowercased() == "cup"
    }
    guard let best = cupResults.max(by: { ($0.labels.first?.confidence ?? 0) < ($1.labels.first?.confidence ?? 0) }),
          let topLabel = best.labels.first,
          topLabel.confidence >= ML_CONFIDENCE_THRESHOLD else {
      return MlSignal(center: nil, confidence: 0, bboxNorm: nil)
    }

    let bbox = best.boundingBox
    // Vision bbox origin is bottom-left; convert to UIKit top-left
    let centerX = bbox.midX * self.bounds.width
    let centerY = (1.0 - bbox.midY) * self.bounds.height
    return MlSignal(
      center: CGPoint(x: centerX, y: centerY),
      confidence: topLabel.confidence,
      bboxNorm: bbox
    )
  }

  // MARK: - Step 2-3: Signal Fusion (Spec Section 4.1)

  private struct FusionResult {
    var center: CGPoint?
    var signalSource: String
  }

  private func fuseSignals(depth: DepthSignal, ml: MlSignal) -> FusionResult {
    let depthCenter = depth.center
    let mlCenter = ml.center
    let mlValid = mlCenter != nil && ml.confidence >= ML_CONFIDENCE_THRESHOLD

    switch (depthCenter, mlValid) {
    case (.some(let dc), true):
      // Case 1: Both available → Depth priority
      return FusionResult(center: dc, signalSource: "depth")

    case (.none, true):
      // Case 2: Depth missing (transparent surface), ML fallback
      return FusionResult(center: mlCenter, signalSource: "ml")

    case (.some(let dc), false):
      // Case 3: Only depth available
      return FusionResult(center: dc, signalSource: "depth")

    case (.none, false):
      // Case 4: Both unstable → last valid anchor
      return FusionResult(center: nil, signalSource: "last_anchor")
    }
  }

  // MARK: - Apply Fusion, Anchor, Emit

  private func applyFusionAndEmit(
    frame: ARFrame,
    depth: DepthSignal,
    ml: MlSignal,
    latency: Double
  ) {
    let fusion = fuseSignals(depth: depth, ml: ml)

    // Step 3-1: Compute cup height
    let cupHeightPx = computeCupHeightPx(depth: depth, ml: ml)

    let finalCenter: CGPoint
    if let fc = fusion.center {
      finalCenter = fc
      lastValidAnchorScreenPos = fc
      if fusion.signalSource != "last_anchor" {
        updateAnchorIfNecessary(frame: frame, screenPoint: fc, signalSource: fusion.signalSource)
      }
    } else if let lv = lastValidAnchorScreenPos {
      finalCenter = lv
    } else {
      return  // Nothing to show yet
    }

    let confidence = fusion.signalSource == "depth" ? 1.0 : Double(ml.confidence)
    emitDetectionEvent(
      confidence: confidence,
      screenPoint: finalCenter,
      source: fusion.signalSource,
      latency: latency,
      cupHeightPx: Double(cupHeightPx)
    )
  }

  // MARK: - Step 3-1: Cup Height Estimation

  private func computeCupHeightPx(depth: DepthSignal, ml: MlSignal) -> CGFloat {
    // Primary: ML bbox height as cup height proxy
    if let bbox = ml.bboxNorm {
      let heightPx = bbox.height * self.bounds.height
      if heightPx > 0 {
        return max(50, min(heightPx, self.bounds.height * 0.8))
      }
    }
    // Fallback: depth-based estimate (typical cocktail glass ~120mm)
    if depth.dTableMeters > 0 {
      let focalLengthPx = self.bounds.height * 0.8
      let pixelsPerMeter = focalLengthPx / CGFloat(depth.dTableMeters)
      return max(50, min(0.12 * pixelsPerMeter, self.bounds.height * 0.8))
    }
    return DEFAULT_CUP_HEIGHT_PX
  }

  // MARK: - Anchor Management (Spec Section 4.3)

  private func updateAnchorIfNecessary(frame: ARFrame, screenPoint: CGPoint, signalSource: String) {
    let now = CACurrentMediaTime()
    if now - lastAnchorUpdateTime < anchorUpdateTimeInterval { return }

    if let last = lastAnchorScreenPos {
      let dist = hypot(screenPoint.x - last.x, screenPoint.y - last.y)
      if dist < anchorUpdateThresholdPx { return }
    }

    let raycastQuery = frame.raycastQuery(
      from: screenPoint,
      allowing: .estimatedPlane,
      alignment: .horizontal
    )
    guard let query = raycastQuery,
          let result = session.raycast(query).first else { return }

    if let old = currentAnchor { session.remove(anchor: old) }

    let newAnchor = ARAnchor(transform: result.worldTransform)
    session.add(anchor: newAnchor)
    currentAnchor = newAnchor
    lastAnchorUpdateTime = now
    lastAnchorScreenPos = screenPoint

    emitAnchorUpdate(source: signalSource)
  }

  // MARK: - ARSession Error

  func session(_ session: ARSession, didFailWithError error: Error) {
    print("[ArCameraView] AR Session error: \(error.localizedDescription)")
  }

  // MARK: - React Bridge Events

  @objc var onCupDetected: RCTDirectEventBlock?
  @objc var onAnchorUpdate: RCTDirectEventBlock?

  private func emitDetectionEvent(
    confidence: Double,
    screenPoint: CGPoint,
    source: String,
    latency: Double,
    cupHeightPx: Double
  ) {
    onCupDetected?([
      "label": "cup",
      "confidence": confidence,
      "signal_source": source,
      "inference_latency_ms": latency,
      "cup_height_px": cupHeightPx,
      "bbox": [
        "x": screenPoint.x,
        "y": screenPoint.y,
        "width": 100,
        "height": 200
      ]
    ])
  }

  private func emitAnchorUpdate(source: String) {
    onAnchorUpdate?(["status": "stable", "signal_source": source])
  }
}
