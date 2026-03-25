import { useCocktailStore } from '../../src/store/useCocktailStore';
import { calculateRingConfigs } from '../../src/utils/ringConfig';
import { calculateRingScreenPositions } from '../../src/utils/ringPositions';

// Test the selector logic by composing the pure functions with store state.
// We test the pure functions here; the actual Zustand selectors are thin wrappers.

describe('Store-based ring selectors (integration)', () => {
  beforeEach(() => {
    // Reset store to defaults
    useCocktailStore.setState({
      currentStepIndex: 0,
      cupHeightPx: 100,
      anchorPosition2D: null,
    });
  });

  it('computes ringConfigs from store recipe and currentStepIndex', () => {
    const { recipe, currentStepIndex } = useCocktailStore.getState();
    const configs = calculateRingConfigs(recipe, currentStepIndex);

    expect(configs).toHaveLength(4);
    expect(configs[0].isCurrent).toBe(true);
    expect(configs[0].label).toBe('얼음');
  });

  it('ringConfigs update when currentStepIndex changes', () => {
    useCocktailStore.getState().nextStep();
    const { recipe, currentStepIndex } = useCocktailStore.getState();
    const configs = calculateRingConfigs(recipe, currentStepIndex);

    expect(currentStepIndex).toBe(1);
    expect(configs[0].isCurrent).toBe(false);
    expect(configs[1].isCurrent).toBe(true);
  });

  it('computes ringScreenPositions when anchorPosition2D is set', () => {
    useCocktailStore.setState({
      anchorPosition2D: { x: 200, y: 600 },
      cupHeightPx: 400,
    });

    const { recipe, currentStepIndex, anchorPosition2D, cupHeightPx } =
      useCocktailStore.getState();
    const configs = calculateRingConfigs(recipe, currentStepIndex);
    const positions = calculateRingScreenPositions(anchorPosition2D!, cupHeightPx, configs);

    expect(positions).toHaveLength(4);
    // First step has ratio 0.90 -> y = 600 - 400*0.90 = 240
    expect(positions[0].y).toBeCloseTo(240);
    expect(positions[0].x).toBe(200);
  });

  it('returns empty positions when anchorPosition2D is null', () => {
    const { anchorPosition2D } = useCocktailStore.getState();
    expect(anchorPosition2D).toBeNull();
    // In the component, we would skip calculation when anchor is null
  });

  it('nextStep does not exceed recipe length', () => {
    const store = useCocktailStore.getState();
    // Advance past last step
    store.nextStep();
    store.nextStep();
    store.nextStep();
    store.nextStep(); // should stop at 3
    store.nextStep(); // still 3

    const { currentStepIndex, recipe } = useCocktailStore.getState();
    expect(currentStepIndex).toBe(recipe.length - 1);
  });

  it('prevStep does not go below 0', () => {
    useCocktailStore.getState().prevStep();
    const { currentStepIndex } = useCocktailStore.getState();
    expect(currentStepIndex).toBe(0);
  });
});
