import { create } from 'zustand';

export interface RecipeStep {
  name: string;
  amount: string;
  ratio: number;
  guideColor: string;
}

const NEGRONI: RecipeStep[] = [
  { name: '얼음',           amount: '컵 가득', ratio: 0.90, guideColor: 'rgba(255,255,255,0.85)' },
  { name: '진 (Gin)',       amount: '30ml',    ratio: 0.30, guideColor: 'rgba(255,220,50,0.90)'  },
  { name: '캄파리',         amount: '30ml',    ratio: 0.60, guideColor: 'rgba(220,50,50,0.90)'   },
  { name: '스위트 베르무트', amount: '30ml',   ratio: 0.90, guideColor: 'rgba(180,100,20,0.90)'  },
];

export type SignalSource = 'Depth' | 'ML' | 'Last_anchor' | 'Fallback';

export interface AccuracyMetrics {
  detectionRate: number;
  mlFallbackRatio: number;
  inferenceLatency: number;
}

// Spec Section 8.2
export interface AccuracyLog {
  timestamp: number;
  depthSignalAvailable: boolean;
  mlSignalAvailable: boolean;
  signalUsed: 'depth' | 'ml' | 'last_anchor';
  cupDetected: boolean;
  inferenceMs: number;
}

interface CocktailState {
  recipe: RecipeStep[];
  currentStepIndex: number;
  cupHeightPx: number;
  anchorPosition3D: { x: number; y: number; z: number } | null;
  anchorPosition2D: { x: number; y: number } | null;
  signalSource: SignalSource;
  accuracyMetrics: AccuracyMetrics;
  accuracyLogs: AccuracyLog[];

  nextStep: () => void;
  prevStep: () => void;
  setCupHeightPx: (h: number) => void;
  setAnchorPosition3D: (pos: { x: number; y: number; z: number } | null) => void;
  setAnchorPosition2D: (pos: { x: number; y: number } | null) => void;
  setSignalSource: (source: SignalSource) => void;
  setAccuracyMetrics: (metrics: Partial<AccuracyMetrics>) => void;
  addAccuracyLog: (log: AccuracyLog) => void;
  summarizeAccuracy: () => { detectionRate: string; mlFallbackRate: string; avgInferenceMs: string };
}

export const useCocktailStore = create<CocktailState>((set, get) => ({
  recipe: NEGRONI,
  currentStepIndex: 0,
  cupHeightPx: 100,
  anchorPosition3D: null,
  anchorPosition2D: null,
  signalSource: 'Fallback',
  accuracyMetrics: {
    detectionRate: 0,
    mlFallbackRatio: 0,
    inferenceLatency: 0,
  },
  accuracyLogs: [],

  nextStep: () => set((state) => ({
    currentStepIndex: Math.min(state.currentStepIndex + 1, state.recipe.length - 1),
  })),
  prevStep: () => set((state) => ({
    currentStepIndex: Math.max(state.currentStepIndex - 1, 0),
  })),
  setCupHeightPx: (h) => set({ cupHeightPx: h }),
  setAnchorPosition3D: (pos) => set({ anchorPosition3D: pos }),
  setAnchorPosition2D: (pos) => set({ anchorPosition2D: pos }),
  setSignalSource: (source) => set({ signalSource: source }),
  setAccuracyMetrics: (metrics) => set((state) => ({
    accuracyMetrics: { ...state.accuracyMetrics, ...metrics },
  })),

  // Spec Section 8.2: frame-level log collection (keep last 1000)
  addAccuracyLog: (log) => set((state) => {
    const logs = state.accuracyLogs.length >= 1000
      ? [...state.accuracyLogs.slice(-999), log]
      : [...state.accuracyLogs, log];
    return { accuracyLogs: logs };
  }),

  summarizeAccuracy: () => {
    const logs = get().accuracyLogs;
    if (logs.length === 0) {
      return { detectionRate: '0.0%', mlFallbackRate: '0.0%', avgInferenceMs: '0ms' };
    }
    const detected = logs.filter((l) => l.cupDetected).length;
    const mlFallback = logs.filter((l) => l.signalUsed === 'ml').length;
    const avgMs = logs.reduce((acc, l) => acc + l.inferenceMs, 0) / logs.length;
    return {
      detectionRate: `${((detected / logs.length) * 100).toFixed(1)}%`,
      mlFallbackRate: `${((mlFallback / logs.length) * 100).toFixed(1)}%`,
      avgInferenceMs: `${avgMs.toFixed(0)}ms`,
    };
  },
}));
