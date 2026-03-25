import { RecipeStep } from '../store/useCocktailStore';

export interface RingConfig {
  ratio: number;       // ratio from recipe step (0~1)
  color: string;       // hex or rgba color
  label: string;       // ingredient name
  amountMl: number;    // ml amount (0 if not numeric)
  isCurrent: boolean;  // true only for current step
}

/**
 * Parse ml amount from a string like "30ml", "50 ml", "45ML".
 * Returns 0 if no numeric ml value is found.
 */
function parseMl(amount: string): number {
  const match = amount.match(/(\d+)\s*ml/i);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * Maps recipe steps to RingConfig array.
 * Each ring preserves the step's ratio directly.
 * Only the step at currentStepIndex gets isCurrent=true.
 * If currentStepIndex is out of bounds, no step is marked current.
 */
export function calculateRingConfigs(
  recipe: RecipeStep[],
  currentStepIndex: number,
): RingConfig[] {
  return recipe.map((step, index) => ({
    ratio: step.ratio,
    color: step.guideColor,
    label: step.name,
    amountMl: parseMl(step.amount),
    isCurrent: index === currentStepIndex,
  }));
}
