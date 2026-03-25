import { RingConfig } from './ringConfig';

export interface RingScreenPosition {
  x: number;
  y: number;
  ratio: number;
}

/**
 * Converts ring configs to screen positions based on anchor and cup height.
 * y = anchorY - (cupHeightPx * ring.ratio)
 * x = anchorX (fixed for all rings)
 */
export function calculateRingScreenPositions(
  anchorPosition2D: { x: number; y: number },
  cupHeightPx: number,
  rings: RingConfig[],
): RingScreenPosition[] {
  return rings.map((ring) => ({
    x: anchorPosition2D.x,
    y: anchorPosition2D.y - cupHeightPx * ring.ratio,
    ratio: ring.ratio,
  }));
}
