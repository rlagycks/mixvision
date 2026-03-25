import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Text as SvgText } from 'react-native-svg';
import { useCocktailStore } from '../store/useCocktailStore';
import { calculateRingConfigs } from '../utils/ringConfig';
import { calculateRingScreenPositions } from '../utils/ringPositions';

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

  const ringConfigs = calculateRingConfigs(recipe, currentStepIndex);
  const ringPositions = calculateRingScreenPositions(smoothed, cupHeightPx, ringConfigs);

  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      {ringConfigs.map((ring, index) => {
        const pos = ringPositions[index];
        return (
          <SvgText
            key={`${ring.label}-${index}`}
            x={smoothed.x + 90}
            y={pos.y + 5}
            fill={ring.isCurrent ? 'white' : 'rgba(255,255,255,0.6)'}
            fontSize={ring.isCurrent ? '16' : '14'}
            fontWeight={ring.isCurrent ? 'bold' : 'normal'}
            stroke="black"
            strokeWidth={0.5}
          >
            {ring.label} {recipe[index].amount}
          </SvgText>
        );
      })}
    </Svg>
  );
};

export default LevelGuideOverlay;
