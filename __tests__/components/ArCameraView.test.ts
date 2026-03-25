/**
 * Tests for ArCameraView TypeScript interface extensions.
 * Since ArCameraView is a native component, we test the type contracts.
 */
import { RingConfig } from '../../src/utils/ringConfig';

// We test the interface shape by importing and type-checking.
// The actual component is native, so we validate the prop types compile.

describe('ArCameraView prop types', () => {
  it('RingConfig has all required fields for native bridge', () => {
    const config: RingConfig = {
      ratio: 0.5,
      color: '#ff0000',
      label: 'Gin',
      amountMl: 30,
      isCurrent: true,
    };

    expect(config.ratio).toBe(0.5);
    expect(config.color).toBe('#ff0000');
    expect(config.label).toBe('Gin');
    expect(config.amountMl).toBe(30);
    expect(config.isCurrent).toBe(true);
  });

  it('RingConfig[] can be serialized for native bridge', () => {
    const configs: RingConfig[] = [
      { ratio: 0.3, color: '#f00', label: 'Gin', amountMl: 30, isCurrent: false },
      { ratio: 0.6, color: '#0f0', label: 'Campari', amountMl: 30, isCurrent: true },
    ];

    // Native bridge sends JSON-serializable data
    const serialized = JSON.stringify(configs);
    const deserialized = JSON.parse(serialized) as RingConfig[];

    expect(deserialized).toHaveLength(2);
    expect(deserialized[0].ratio).toBe(0.3);
    expect(deserialized[1].isCurrent).toBe(true);
  });

  it('RingPositionsUpdate event shape is valid', () => {
    // This is the shape that native will emit back to RN
    const event = {
      positions: [
        { x: 100, y: 200, ratio: 0.3 },
        { x: 100, y: 350, ratio: 0.6 },
      ],
    };

    expect(event.positions).toHaveLength(2);
    expect(event.positions[0]).toHaveProperty('x');
    expect(event.positions[0]).toHaveProperty('y');
    expect(event.positions[0]).toHaveProperty('ratio');
  });
});
