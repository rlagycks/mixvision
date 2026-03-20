import { requireNativeComponent, ViewProps, NativeSyntheticEvent } from 'react-native';

interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CupDetectedEvent {
  label: string;
  confidence: number;
  signal_source: 'depth' | 'ml' | 'last_anchor';
  inference_latency_ms: number;
  cup_height_px: number;
  bbox: BoundingBox;
}

interface AnchorUpdateEvent {
  status: 'stable';
  signal_source: 'depth' | 'ml' | 'last_anchor';
}

interface ArCameraViewProps extends ViewProps {
  isActive?: boolean;
  onCupDetected?: (event: NativeSyntheticEvent<CupDetectedEvent>) => void;
  onAnchorUpdate?: (event: NativeSyntheticEvent<AnchorUpdateEvent>) => void;
}

export const ArCameraView = requireNativeComponent<ArCameraViewProps>('ArCameraView');
