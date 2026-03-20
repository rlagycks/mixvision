import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { G, Line, Text as SvgText } from 'react-native-svg';
import { useCocktailStore } from '../store/useCocktailStore';

const EMA_ALPHA = 0.2;

const LevelGuideOverlay = () => {
  const { recipe, currentStepIndex, cupHeightPx, anchorPosition2D } = useCocktailStore();

  const emaPos = useRef<{ x: number; y: number } | null>(null);
  const [smoothed, setSmoothed] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!anchorPosition2D) return;
    if (!emaPos.current) {
      emaPos.current = anchorPosition2D;
    } else {
      emaPos.current = {
        x: EMA_ALPHA * anchorPosition2D.x + (1 - EMA_ALPHA) * emaPos.current.x,
        y: EMA_ALPHA * anchorPosition2D.y + (1 - EMA_ALPHA) * emaPos.current.y,
      };
    }
    setSmoothed({ ...emaPos.current });
  }, [anchorPosition2D]);

  if (!smoothed) return null;

  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      {recipe.map((step, index) => {
        const isCurrentStep = index === currentStepIndex;
        const lineY = smoothed.y - cupHeightPx * step.ratio;

        return (
          <G key={`${step.name}-${index}`}>
            <Line
              x1={smoothed.x - 80}
              y1={lineY}
              x2={smoothed.x + 80}
              y2={lineY}
              stroke={step.guideColor}
              strokeWidth={isCurrentStep ? 4 : 2}
              strokeDasharray={isCurrentStep ? undefined : '5 5'}
              opacity={isCurrentStep ? 1 : 0.6}
            />
            {isCurrentStep && (
              <SvgText
                x={smoothed.x + 90}
                y={lineY + 5}
                fill="white"
                fontSize="16"
                fontWeight="bold"
                stroke="black"
                strokeWidth={0.5}
              >
                {step.name} {step.amount}
              </SvgText>
            )}
          </G>
        );
      })}
    </Svg>
  );
};

export default LevelGuideOverlay;
