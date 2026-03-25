import Foundation
import SceneKit

/// Configuration for a single 3D ring, matching TypeScript RingConfig.
struct RingConfig {
  let ratio: Float       // 0~1
  let color: UIColor
  let label: String
  let amountMl: Int
  let isCurrent: Bool
}

/// Computes the 3D Y offset (in meters) for a ring within the cup.
func computeRingYOffsetM(ratio: Float, cupHeightM: Float) -> Float {
  return ratio * cupHeightM
}

/// Creates an SCNNode representing a ring (hollow cylinder) at the given Y offset.
/// The ring is made of two concentric cylinders (outer opaque, inner transparent cutout).
func createRingNode(
  config: RingConfig,
  cupRadiusM: Float,
  yOffsetM: Float,
  ringThicknessM: Float = 0.002
) -> SCNNode {
  let node = SCNNode()
  node.name = "ring_\(config.label)"

  // Outer cylinder (visible ring)
  let outerRadius = CGFloat(cupRadiusM)
  let innerRadius = CGFloat(cupRadiusM - 0.002)
  let height = CGFloat(ringThicknessM)

  let outerCylinder = SCNCylinder(radius: outerRadius, height: height)
  outerCylinder.firstMaterial?.diffuse.contents = config.color
  outerCylinder.firstMaterial?.transparency = config.isCurrent ? 1.0 : 0.6

  let outerNode = SCNNode(geometry: outerCylinder)
  outerNode.name = "ring_outer"
  node.addChildNode(outerNode)

  // Inner cylinder (cutout to make it hollow)
  let innerCylinder = SCNCylinder(radius: innerRadius, height: height + 0.001)
  innerCylinder.firstMaterial?.diffuse.contents = UIColor.clear
  innerCylinder.firstMaterial?.isDoubleSided = true

  let innerNode = SCNNode(geometry: innerCylinder)
  innerNode.name = "ring_inner"
  node.addChildNode(innerNode)

  node.position = SCNVector3(0, yOffsetM, 0)

  return node
}

/// Parses a JS bridge dictionary array into RingConfig objects.
func parseRingConfigs(from array: [[String: Any]]) -> [RingConfig] {
  return array.compactMap { dict in
    guard let ratio = dict["ratio"] as? NSNumber else { return nil }
    let colorStr = dict["color"] as? String ?? "#FFFFFF"
    let label = dict["label"] as? String ?? ""
    let amountMl = dict["amountMl"] as? Int ?? 0
    let isCurrent = dict["isCurrent"] as? Bool ?? false

    return RingConfig(
      ratio: ratio.floatValue,
      color: parseColorString(colorStr),
      label: label,
      amountMl: amountMl,
      isCurrent: isCurrent
    )
  }
}

/// Parse CSS color string to UIColor. Supports "#RRGGBB" and "rgba(r,g,b,a)".
func parseColorString(_ str: String) -> UIColor {
  let trimmed = str.trimmingCharacters(in: .whitespaces)

  if trimmed.hasPrefix("#") {
    var hex = trimmed.dropFirst()
    if hex.count == 6 { hex = "FF" + hex }
    guard hex.count == 8, let val = UInt64(hex, radix: 16) else { return .white }
    let a = CGFloat((val >> 24) & 0xFF) / 255.0
    let r = CGFloat((val >> 16) & 0xFF) / 255.0
    let g = CGFloat((val >> 8) & 0xFF) / 255.0
    let b = CGFloat(val & 0xFF) / 255.0
    return UIColor(red: r, green: g, blue: b, alpha: a)
  }

  if trimmed.hasPrefix("rgba(") && trimmed.hasSuffix(")") {
    let inner = trimmed.dropFirst(5).dropLast(1)
    let parts = inner.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
    if parts.count == 4,
       let r = Double(parts[0]),
       let g = Double(parts[1]),
       let b = Double(parts[2]),
       let a = Double(parts[3]) {
      return UIColor(
        red: CGFloat(r / 255.0),
        green: CGFloat(g / 255.0),
        blue: CGFloat(b / 255.0),
        alpha: CGFloat(a)
      )
    }
  }

  return .white
}
