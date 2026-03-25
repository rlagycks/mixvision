import XCTest
import SceneKit
@testable import MixVisionApp

class RingNodeHelperTests: XCTestCase {

  // MARK: - computeRingYOffsetM

  func testComputeRingYOffsetM_ratio0() {
    XCTAssertEqual(computeRingYOffsetM(ratio: 0, cupHeightM: 0.12), 0, accuracy: 0.0001)
  }

  func testComputeRingYOffsetM_ratio1() {
    XCTAssertEqual(computeRingYOffsetM(ratio: 1.0, cupHeightM: 0.12), 0.12, accuracy: 0.0001)
  }

  func testComputeRingYOffsetM_ratioHalf() {
    XCTAssertEqual(computeRingYOffsetM(ratio: 0.5, cupHeightM: 0.12), 0.06, accuracy: 0.0001)
  }

  func testComputeRingYOffsetM_cupHeightZero() {
    XCTAssertEqual(computeRingYOffsetM(ratio: 0.5, cupHeightM: 0), 0, accuracy: 0.0001)
  }

  func testComputeRingYOffsetM_negroniRatios() {
    let h: Float = 0.12
    XCTAssertEqual(computeRingYOffsetM(ratio: 0.90, cupHeightM: h), 0.108, accuracy: 0.001)
    XCTAssertEqual(computeRingYOffsetM(ratio: 0.30, cupHeightM: h), 0.036, accuracy: 0.001)
    XCTAssertEqual(computeRingYOffsetM(ratio: 0.60, cupHeightM: h), 0.072, accuracy: 0.001)
  }

  // MARK: - createRingNode

  func testCreateRingNode_hasCorrectName() {
    let config = RingConfig(ratio: 0.5, color: .red, label: "Gin", amountMl: 30, isCurrent: true)
    let node = createRingNode(config: config, cupRadiusM: 0.04, yOffsetM: 0.06)
    XCTAssertEqual(node.name, "ring_Gin")
  }

  func testCreateRingNode_positionedAtYOffset() {
    let config = RingConfig(ratio: 0.5, color: .red, label: "Test", amountMl: 30, isCurrent: false)
    let node = createRingNode(config: config, cupRadiusM: 0.04, yOffsetM: 0.06)
    XCTAssertEqual(node.position.y, 0.06, accuracy: 0.0001)
    XCTAssertEqual(node.position.x, 0, accuracy: 0.0001)
    XCTAssertEqual(node.position.z, 0, accuracy: 0.0001)
  }

  func testCreateRingNode_hasTwoChildNodes() {
    let config = RingConfig(ratio: 0.5, color: .blue, label: "Test", amountMl: 30, isCurrent: true)
    let node = createRingNode(config: config, cupRadiusM: 0.04, yOffsetM: 0)
    XCTAssertEqual(node.childNodes.count, 2)
    XCTAssertEqual(node.childNodes[0].name, "ring_outer")
    XCTAssertEqual(node.childNodes[1].name, "ring_inner")
  }

  func testCreateRingNode_currentStepFullOpacity() {
    let config = RingConfig(ratio: 0.5, color: .red, label: "Current", amountMl: 30, isCurrent: true)
    let node = createRingNode(config: config, cupRadiusM: 0.04, yOffsetM: 0)
    let outerGeometry = node.childNodes[0].geometry as! SCNCylinder
    XCTAssertEqual(outerGeometry.firstMaterial?.transparency, 1.0)
  }

  func testCreateRingNode_nonCurrentStepReducedOpacity() {
    let config = RingConfig(ratio: 0.5, color: .red, label: "Other", amountMl: 30, isCurrent: false)
    let node = createRingNode(config: config, cupRadiusM: 0.04, yOffsetM: 0)
    let outerGeometry = node.childNodes[0].geometry as! SCNCylinder
    XCTAssertEqual(outerGeometry.firstMaterial?.transparency, 0.6, accuracy: 0.01)
  }

  // MARK: - parseColorString

  func testParseColorString_hex6() {
    let color = parseColorString("#FF0000")
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    color.getRed(&r, green: &g, blue: &b, alpha: &a)
    XCTAssertEqual(r, 1.0, accuracy: 0.01)
    XCTAssertEqual(g, 0.0, accuracy: 0.01)
    XCTAssertEqual(b, 0.0, accuracy: 0.01)
    XCTAssertEqual(a, 1.0, accuracy: 0.01)
  }

  func testParseColorString_rgba() {
    let color = parseColorString("rgba(255,0,0,1.0)")
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    color.getRed(&r, green: &g, blue: &b, alpha: &a)
    XCTAssertEqual(r, 1.0, accuracy: 0.01)
    XCTAssertEqual(a, 1.0, accuracy: 0.01)
  }

  func testParseColorString_rgbaWithAlpha() {
    let color = parseColorString("rgba(255,220,50,0.90)")
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    color.getRed(&r, green: &g, blue: &b, alpha: &a)
    XCTAssertEqual(a, 0.9, accuracy: 0.01)
    XCTAssertEqual(r, 1.0, accuracy: 0.01)
  }

  func testParseColorString_invalidReturnsWhite() {
    let color = parseColorString("not-a-color")
    XCTAssertEqual(color, .white)
  }

  func testParseColorString_emptyReturnsWhite() {
    let color = parseColorString("")
    XCTAssertEqual(color, .white)
  }

  // MARK: - parseRingConfigs

  func testParseRingConfigs_emptyArray() {
    let result = parseRingConfigs(from: [])
    XCTAssertTrue(result.isEmpty)
  }

  func testParseRingConfigs_mapsFieldsCorrectly() {
    let input: [[String: Any]] = [
      ["ratio": 0.3, "color": "#FF0000", "label": "Gin", "amountMl": 30, "isCurrent": true]
    ]
    let result = parseRingConfigs(from: input)
    XCTAssertEqual(result.count, 1)
    XCTAssertEqual(result[0].ratio, 0.3, accuracy: 0.001)
    XCTAssertEqual(result[0].label, "Gin")
    XCTAssertEqual(result[0].amountMl, 30)
    XCTAssertTrue(result[0].isCurrent)
  }

  func testParseRingConfigs_skipsEntryMissingRatio() {
    let input: [[String: Any]] = [
      ["color": "#FF0000", "label": "NoRatio"]
    ]
    let result = parseRingConfigs(from: input)
    XCTAssertTrue(result.isEmpty) // ratio is required
  }

  func testParseRingConfigs_multipleEntries() {
    let input: [[String: Any]] = [
      ["ratio": 0.3, "color": "#FF0000", "label": "A", "amountMl": 30, "isCurrent": false],
      ["ratio": 0.6, "color": "#00FF00", "label": "B", "amountMl": 30, "isCurrent": true],
      ["ratio": 0.9, "color": "#0000FF", "label": "C", "amountMl": 30, "isCurrent": false],
    ]
    let result = parseRingConfigs(from: input)
    XCTAssertEqual(result.count, 3)
    XCTAssertTrue(result[1].isCurrent)
    XCTAssertFalse(result[0].isCurrent)
  }
}
