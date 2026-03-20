import Foundation
import React

@objc(ArCameraViewManager)
class ArCameraViewManager: RCTViewManager {
  override func view() -> UIView! {
    return ArCameraView()
  }
  
  override static func requiresMainQueueSetup() -> Bool {
    return true
  }
}
