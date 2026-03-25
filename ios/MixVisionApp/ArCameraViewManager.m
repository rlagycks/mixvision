#import <React/RCTViewManager.h>

@interface RCT_EXTERN_MODULE(ArCameraViewManager, RCTViewManager)

RCT_EXPORT_VIEW_PROPERTY(isActive, BOOL)
RCT_EXPORT_VIEW_PROPERTY(recipeRings, NSArray)
RCT_EXPORT_VIEW_PROPERTY(onCupDetected, RCTDirectEventBlock)
RCT_EXPORT_VIEW_PROPERTY(onAnchorUpdate, RCTDirectEventBlock)
RCT_EXPORT_VIEW_PROPERTY(onRingPositionsUpdate, RCTDirectEventBlock)

@end
