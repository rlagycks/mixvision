import { calculateRingConfigs, RingConfig } from '../../src/utils/ringConfig';
import { RecipeStep } from '../../src/store/useCocktailStore';

const NEGRONI: RecipeStep[] = [
  { name: '얼음',           amount: '컵 가득', ratio: 0.90, guideColor: 'rgba(255,255,255,0.85)' },
  { name: '진 (Gin)',       amount: '30ml',    ratio: 0.30, guideColor: 'rgba(255,220,50,0.90)'  },
  { name: '캄파리',         amount: '30ml',    ratio: 0.60, guideColor: 'rgba(220,50,50,0.90)'   },
  { name: '스위트 베르무트', amount: '30ml',   ratio: 0.90, guideColor: 'rgba(180,100,20,0.90)'  },
];

describe('calculateRingConfigs', () => {
  it('returns one RingConfig per recipe step', () => {
    const result = calculateRingConfigs(NEGRONI, 0);
    expect(result).toHaveLength(4);
  });

  it('preserves the ratio from each recipe step', () => {
    const result = calculateRingConfigs(NEGRONI, 0);
    expect(result[0].ratio).toBe(0.90);
    expect(result[1].ratio).toBe(0.30);
    expect(result[2].ratio).toBe(0.60);
    expect(result[3].ratio).toBe(0.90);
  });

  it('maps guideColor to color field', () => {
    const result = calculateRingConfigs(NEGRONI, 1);
    expect(result[0].color).toBe('rgba(255,255,255,0.85)');
    expect(result[1].color).toBe('rgba(255,220,50,0.90)');
  });

  it('maps step name to label field', () => {
    const result = calculateRingConfigs(NEGRONI, 0);
    expect(result[0].label).toBe('얼음');
    expect(result[1].label).toBe('진 (Gin)');
  });

  it('parses numeric ml from amount string', () => {
    const result = calculateRingConfigs(NEGRONI, 0);
    // '30ml' -> 30, '컵 가득' -> 0 (non-numeric)
    expect(result[0].amountMl).toBe(0);
    expect(result[1].amountMl).toBe(30);
    expect(result[2].amountMl).toBe(30);
    expect(result[3].amountMl).toBe(30);
  });

  it('sets isCurrent=true only for currentStepIndex', () => {
    const result = calculateRingConfigs(NEGRONI, 1);
    expect(result[0].isCurrent).toBe(false);
    expect(result[1].isCurrent).toBe(true);
    expect(result[2].isCurrent).toBe(false);
    expect(result[3].isCurrent).toBe(false);
  });

  it('sets isCurrent=true for index 0 when currentStepIndex=0', () => {
    const result = calculateRingConfigs(NEGRONI, 0);
    expect(result[0].isCurrent).toBe(true);
    expect(result[1].isCurrent).toBe(false);
  });

  it('sets isCurrent=true for the last step', () => {
    const result = calculateRingConfigs(NEGRONI, 3);
    expect(result[3].isCurrent).toBe(true);
    expect(result[0].isCurrent).toBe(false);
    expect(result[1].isCurrent).toBe(false);
    expect(result[2].isCurrent).toBe(false);
  });

  // Edge cases
  it('returns empty array for empty recipe', () => {
    const result = calculateRingConfigs([], 0);
    expect(result).toEqual([]);
  });

  it('handles single-step recipe', () => {
    const single: RecipeStep[] = [
      { name: 'Water', amount: '50ml', ratio: 0.5, guideColor: '#00f' },
    ];
    const result = calculateRingConfigs(single, 0);
    expect(result).toHaveLength(1);
    expect(result[0].isCurrent).toBe(true);
    expect(result[0].ratio).toBe(0.5);
    expect(result[0].amountMl).toBe(50);
    expect(result[0].label).toBe('Water');
    expect(result[0].color).toBe('#00f');
  });

  it('clamps currentStepIndex to valid range (out of bounds)', () => {
    // Index beyond array length -> no item should be isCurrent
    const result = calculateRingConfigs(NEGRONI, 10);
    const currentItems = result.filter((r: RingConfig) => r.isCurrent);
    expect(currentItems).toHaveLength(0);
  });

  it('handles negative currentStepIndex gracefully', () => {
    const result = calculateRingConfigs(NEGRONI, -1);
    const currentItems = result.filter((r: RingConfig) => r.isCurrent);
    expect(currentItems).toHaveLength(0);
  });

  it('parses amount with spaces like "50 ml"', () => {
    const recipe: RecipeStep[] = [
      { name: 'Juice', amount: '50 ml', ratio: 0.5, guideColor: '#f00' },
    ];
    const result = calculateRingConfigs(recipe, 0);
    expect(result[0].amountMl).toBe(50);
  });

  it('handles amount with "ML" uppercase', () => {
    const recipe: RecipeStep[] = [
      { name: 'Juice', amount: '45ML', ratio: 0.5, guideColor: '#f00' },
    ];
    const result = calculateRingConfigs(recipe, 0);
    expect(result[0].amountMl).toBe(45);
  });
});
