import { calculateRingScreenPositions, RingScreenPosition } from '../../src/utils/ringPositions';
import { RingConfig } from '../../src/utils/ringConfig';

function makeRing(overrides: Partial<RingConfig> = {}): RingConfig {
  return {
    ratio: 0.5,
    color: '#fff',
    label: 'Test',
    amountMl: 30,
    isCurrent: false,
    ...overrides,
  };
}

describe('calculateRingScreenPositions', () => {
  const anchor = { x: 200, y: 600 };
  const cupHeight = 400;

  it('returns one position per ring', () => {
    const rings = [makeRing({ ratio: 0.3 }), makeRing({ ratio: 0.6 })];
    const result = calculateRingScreenPositions(anchor, cupHeight, rings);
    expect(result).toHaveLength(2);
  });

  it('calculates y = anchorY - (cupHeightPx * ratio) for each ring', () => {
    const rings = [
      makeRing({ ratio: 0.3 }),
      makeRing({ ratio: 0.6 }),
      makeRing({ ratio: 0.9 }),
    ];
    const result = calculateRingScreenPositions(anchor, cupHeight, rings);

    // y = 600 - (400 * ratio)
    expect(result[0].y).toBeCloseTo(600 - 400 * 0.3); // 480
    expect(result[1].y).toBeCloseTo(600 - 400 * 0.6); // 360
    expect(result[2].y).toBeCloseTo(600 - 400 * 0.9); // 240
  });

  it('sets x to anchorX for all positions', () => {
    const rings = [makeRing({ ratio: 0.3 }), makeRing({ ratio: 0.9 })];
    const result = calculateRingScreenPositions(anchor, cupHeight, rings);
    result.forEach((pos: RingScreenPosition) => {
      expect(pos.x).toBe(200);
    });
  });

  it('preserves the ratio value in each position', () => {
    const rings = [makeRing({ ratio: 0.25 }), makeRing({ ratio: 0.75 })];
    const result = calculateRingScreenPositions(anchor, cupHeight, rings);
    expect(result[0].ratio).toBe(0.25);
    expect(result[1].ratio).toBe(0.75);
  });

  it('ratio=0 results in y equal to anchorY', () => {
    const rings = [makeRing({ ratio: 0 })];
    const result = calculateRingScreenPositions(anchor, cupHeight, rings);
    expect(result[0].y).toBe(600);
  });

  it('ratio=1 results in y = anchorY - cupHeightPx', () => {
    const rings = [makeRing({ ratio: 1 })];
    const result = calculateRingScreenPositions(anchor, cupHeight, rings);
    expect(result[0].y).toBe(200); // 600 - 400
  });

  it('returns empty array for empty rings', () => {
    const result = calculateRingScreenPositions(anchor, cupHeight, []);
    expect(result).toEqual([]);
  });

  it('handles cupHeightPx=0 (all y positions equal anchorY)', () => {
    const rings = [makeRing({ ratio: 0.5 }), makeRing({ ratio: 1.0 })];
    const result = calculateRingScreenPositions(anchor, 0, rings);
    result.forEach((pos: RingScreenPosition) => {
      expect(pos.y).toBe(600);
    });
  });

  it('handles negative cupHeightPx (y goes below anchor)', () => {
    const rings = [makeRing({ ratio: 0.5 })];
    const result = calculateRingScreenPositions(anchor, -200, rings);
    // y = 600 - (-200 * 0.5) = 600 + 100 = 700
    expect(result[0].y).toBeCloseTo(700);
  });

  it('handles anchor at origin (0,0)', () => {
    const rings = [makeRing({ ratio: 0.5 })];
    const result = calculateRingScreenPositions({ x: 0, y: 0 }, 400, rings);
    expect(result[0].x).toBe(0);
    expect(result[0].y).toBeCloseTo(-200);
  });
});
