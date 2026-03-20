import React, { useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Platform } from 'react-native';
import { useCocktailStore } from '../store/useCocktailStore';

const AccuracyMonitor = () => {
  const [isVisible, setIsVisible] = useState(false);
  const { signalSource, accuracyMetrics, anchorPosition2D, cupHeightPx } = useCocktailStore();

  if (!isVisible) {
    return (
      <TouchableOpacity 
        style={styles.toggleButton} 
        onPress={() => setIsVisible(true)}
      >
        <Text style={styles.toggleText}>DEBUG</Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerText}>ACCURACY MONITOR</Text>
        <TouchableOpacity onPress={() => setIsVisible(false)}>
          <Text style={styles.closeText}>[X]</Text>
        </TouchableOpacity>
      </View>
      
      <View style={styles.content}>
        <View style={styles.row}>
          <Text style={styles.label}>Signal Source:</Text>
          <Text style={[styles.value, styles.sourceValue]}>{signalSource}</Text>
        </View>
        
        <View style={styles.row}>
          <Text style={styles.label}>Detection Rate:</Text>
          <Text style={styles.value}>{accuracyMetrics.detectionRate.toFixed(1)}%</Text>
        </View>
        
        <View style={styles.row}>
          <Text style={styles.label}>ML Fallback Ratio:</Text>
          <Text style={styles.value}>{(accuracyMetrics.mlFallbackRatio * 100).toFixed(1)}%</Text>
        </View>
        
        <View style={styles.row}>
          <Text style={styles.label}>Avg Latency:</Text>
          <Text style={styles.value}>{accuracyMetrics.inferenceLatency.toFixed(0)}ms</Text>
        </View>
        
        <View style={styles.divider} />

        <View style={styles.row}>
          <Text style={styles.label}>Cup Pos:</Text>
          <Text style={styles.value}>
            {anchorPosition2D
              ? `(${anchorPosition2D.x.toFixed(0)}, ${anchorPosition2D.y.toFixed(0)}) dp`
              : 'N/A'}
          </Text>
        </View>

        <View style={styles.row}>
          <Text style={styles.label}>Cup Height:</Text>
          <Text style={styles.value}>{cupHeightPx.toFixed(0)} dp</Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {Platform.OS.toUpperCase()} AR CORE | {new Date().toLocaleTimeString()}
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  toggleButton: {
    position: 'absolute',
    top: 60,
    right: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  toggleText: {
    color: '#00FF00',
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontWeight: 'bold',
  },
  container: {
    position: 'absolute',
    top: 60,
    right: 20,
    width: 220,
    backgroundColor: 'rgba(0,0,0,0.85)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#00FF00',
    padding: 10,
    zIndex: 1000,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,255,0,0.3)',
    paddingBottom: 4,
  },
  headerText: {
    color: '#00FF00',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontWeight: 'bold',
  },
  closeText: {
    color: '#00FF00',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  content: {
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  label: {
    color: 'rgba(0,255,0,0.7)',
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  value: {
    color: '#00FF00',
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontWeight: 'bold',
  },
  sourceValue: {
    textTransform: 'uppercase',
    backgroundColor: 'rgba(0,255,0,0.1)',
    paddingHorizontal: 4,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(0,255,0,0.2)',
    marginVertical: 6,
  },
  footer: {
    alignItems: 'center',
  },
  footerText: {
    color: 'rgba(0,255,0,0.5)',
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
});

export default AccuracyMonitor;
