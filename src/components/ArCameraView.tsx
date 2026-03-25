import { requireNativeComponent, ViewProps, NativeSyntheticEvent } from 'react-native';
import { RingConfig } from '../utils/ringConfig';
import { RingScreenPosition } from '../utils/ringPositions';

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

export interface RingPositionsUpdateEvent {
  positions: RingScreenPosition[];
}

interface ArCameraViewProps extends ViewProps {
  isActive?: boolean;
  recipeRings?: RingConfig[];
  onCupDetected?: (event: NativeSyntheticEvent<CupDetectedEvent>) => void;
  onAnchorUpdate?: (event: NativeSyntheticEvent<AnchorUpdateEvent>) => void;
  onRingPositionsUpdate?: (event: NativeSyntheticEvent<RingPositionsUpdateEvent>) => void;
}

export const ArCameraView = requireNativeComponent<ArCameraViewProps>('ArCameraView');
