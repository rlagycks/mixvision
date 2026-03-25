import React, { useEffect } from 'react';
import { StyleSheet, Text, View, Platform, TouchableOpacity, useWindowDimensions, PixelRatio } from 'react-native';
import { useCameraPermission } from 'react-native-vision-camera';
import { ArCameraView } from './src/components/ArCameraView';
import LevelGuideOverlay from './src/components/LevelGuideOverlay';
import AccuracyMonitor from './src/components/AccuracyMonitor';
import { useCocktailStore } from './src/store/useCocktailStore';
import type { CupDetectedEvent } from './src/components/ArCameraView';
import { calculateRingConfigs } from './src/utils/ringConfig';

export default function App() {
  const { hasPermission, requestPermission } = useCameraPermission();
  const { width, height } = useWindowDimensions();

  const {
    currentStepIndex,
    recipe,
    nextStep,
    prevStep,
    setAnchorPosition2D,
    setCupHeightPx,
    setAccuracyMetrics,
    setSignalSource,
    addAccuracyLog,
  } = useCocktailStore();

  useEffect(() => {
    (async () => {
      const status = await requestPermission();
      console.log('Camera permission status:', status);
    })();
  }, [requestPermission]);

  // Handle real events from native side
  const handleCupDetected = (event: any) => {
    const e: CupDetectedEvent = event.nativeEvent;
    const { bbox, signal_source, inference_latency_ms, confidence, cup_height_px } = e;

    const density = PixelRatio.get();
    const posX = bbox.x / density;
    const posY = bbox.y / density;
    const heightDp = cup_height_px / density;
    const widthDp = bbox.width / density;

    console.log(
      `[Cup] src=${signal_source} | pos=(${posX.toFixed(0)}, ${posY.toFixed(0)})dp` +
      ` | size=${widthDp.toFixed(0)}×${heightDp.toFixed(0)}dp` +
      ` | conf=${(confidence * 100).toFixed(1)}% | latency=${inference_latency_ms.toFixed(0)}ms`
    );

    setAnchorPosition2D({ x: posX, y: posY });
    setSignalSource(
      signal_source === 'depth' ? 'Depth'
      : signal_source === 'ml' ? 'ML'
      : 'Last_anchor'
    );
    setAccuracyMetrics({
      detectionRate: confidence * 100,
      inferenceLatency: inference_latency_ms,
      mlFallbackRatio: signal_source === 'ml' ? 1 : 0,
    });

    // Step 3-1: propagate cup height to overlay
    if (cup_height_px > 0) {
      setCupHeightPx(heightDp);
    }

    // Spec Section 8.2: frame-level accuracy logging
    addAccuracyLog({
      timestamp: Date.now(),
      depthSignalAvailable: signal_source === 'depth',
      mlSignalAvailable: signal_source === 'ml',
      signalUsed: signal_source as 'depth' | 'ml' | 'last_anchor',
      cupDetected: signal_source !== 'last_anchor',
      inferenceMs: inference_latency_ms,
    });
  };

  const handleAnchorUpdate = (event: any) => {
    console.log('Anchor Stable:', event.nativeEvent.signal_source);
  };

  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>Camera permission is required.</Text>
      </View>
    );
  }

  const currentStep = recipe[currentStepIndex];
  const ringConfigs = calculateRingConfigs(recipe, currentStepIndex);

  return (
    <View style={styles.container}>
      {/* AR Camera Background */}
      <ArCameraView
        style={StyleSheet.absoluteFill}
        isActive={true}
        recipeRings={ringConfigs}
        onCupDetected={handleCupDetected}
        onAnchorUpdate={handleAnchorUpdate}
      />
      
      {/* SVG Guidance Overlay */}
      <LevelGuideOverlay />

      {/* Accuracy Monitor UI */}
      <AccuracyMonitor />

      {/* Header Info */}
      <View style={styles.header}>
        <Text style={styles.overlayText}>Negroni Recipe</Text>
        <Text style={styles.subText}>{Platform.OS.toUpperCase()} AR Engine Active</Text>
      </View>

      {/* Bottom Controls */}
      <View style={styles.controlsContainer}>
        <View style={styles.stepInfo}>
          <Text style={styles.stepTitle}>
            Step {currentStepIndex + 1}: {currentStep.name}
          </Text>
          <Text style={styles.stepDescription}>
            Add {currentStep.amount}
          </Text>
        </View>

        <View style={styles.buttonRow}>
          <TouchableOpacity 
            style={[styles.button, currentStepIndex === 0 && styles.disabledButton]} 
            onPress={prevStep}
            disabled={currentStepIndex === 0}
          >
            <Text style={styles.buttonText}>PREV</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.button, currentStepIndex === recipe.length - 1 && styles.disabledButton]} 
            onPress={nextStep}
            disabled={currentStepIndex === recipe.length - 1}
          >
            <Text style={styles.buttonText}>NEXT</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'black',
  },
  text: {
    color: 'white',
    fontSize: 18,
    textAlign: 'center',
    marginTop: 50,
  },
  header: {
    position: 'absolute',
    top: 60,
    left: 20,
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  overlayText: {
    color: 'white',
    fontSize: 22,
    fontWeight: 'bold',
  },
  subText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    marginTop: 4,
    letterSpacing: 1,
  },
  controlsContainer: {
    position: 'absolute',
    bottom: 50,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(0,0,0,0.7)',
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  stepInfo: {
    marginBottom: 20,
    alignItems: 'center',
  },
  stepTitle: {
    color: 'white',
    fontSize: 20,
    fontWeight: '800',
  },
  stepDescription: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 16,
    marginTop: 5,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 15,
  },
  button: {
    flex: 1,
    backgroundColor: '#FF3B30',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 8,
  },
  disabledButton: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
});
