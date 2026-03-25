import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { useCocktailStore } from '../../src/store/useCocktailStore';

// Mock react-native-svg
jest.mock('react-native-svg', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: (props: any) => React.createElement('Svg', props),
    G: (props: any) => React.createElement('G', props),
    Line: (props: any) => React.createElement('Line', props),
    Text: (props: any) => React.createElement('SvgText', props),
  };
});

import LevelGuideOverlay from '../../src/components/LevelGuideOverlay';

describe('LevelGuideOverlay', () => {
  beforeEach(() => {
    useCocktailStore.setState({
      currentStepIndex: 0,
      cupHeightPx: 400,
      anchorPosition2D: { x: 200, y: 600 },
    });
  });

  it('renders null when anchorPosition2D is null', async () => {
    useCocktailStore.setState({ anchorPosition2D: null });
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<LevelGuideOverlay />);
    });
    expect(tree!.toJSON()).toBeNull();
  });

  it('renders without SVG Line elements (lines removed)', async () => {
    let component: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      component = ReactTestRenderer.create(<LevelGuideOverlay />);
    });
    const json = JSON.stringify(component!.toJSON());
    // Should NOT contain any Line elements
    expect(json).not.toContain('"Line"');
  });

  it('renders text labels for all recipe steps', async () => {
    let component: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      component = ReactTestRenderer.create(<LevelGuideOverlay />);
    });
    const json = JSON.stringify(component!.toJSON());
    expect(json).toContain('얼음');
    expect(json).toContain('진 (Gin)');
    expect(json).toContain('캄파리');
    expect(json).toContain('스위트 베르무트');
  });

  it('renders current step with bold fontWeight', async () => {
    useCocktailStore.setState({ currentStepIndex: 1 });
    let component: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      component = ReactTestRenderer.create(<LevelGuideOverlay />);
    });
    const tree = component!.toJSON();
    const allTexts = findAllByType(tree, 'SvgText');

    // Current step (index 1) should have bold
    expect(allTexts[1]?.props?.fontWeight).toBe('bold');
  });

  it('renders non-current steps with normal fontWeight', async () => {
    useCocktailStore.setState({ currentStepIndex: 1 });
    let component: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      component = ReactTestRenderer.create(<LevelGuideOverlay />);
    });
    const tree = component!.toJSON();
    const allTexts = findAllByType(tree, 'SvgText');

    // Non-current step (index 0)
    expect(allTexts[0]?.props?.fontWeight).toBe('normal');
  });

  it('positions text labels at correct y coordinates based on ring ratios', async () => {
    let component: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      component = ReactTestRenderer.create(<LevelGuideOverlay />);
    });
    const tree = component!.toJSON();
    const allTexts = findAllByType(tree, 'SvgText');

    // EMA first frame: smoothed = anchorPosition2D = {200, 600}
    // Step 0 ratio=0.90: y = 600 - 400*0.90 + 5 = 245
    // Step 1 ratio=0.30: y = 600 - 400*0.30 + 5 = 485
    expect(allTexts[0]?.props?.y).toBeCloseTo(245, 0);
    expect(allTexts[1]?.props?.y).toBeCloseTo(485, 0);
  });

  it('renders amount text alongside label', async () => {
    let component: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      component = ReactTestRenderer.create(<LevelGuideOverlay />);
    });
    const json = JSON.stringify(component!.toJSON());
    expect(json).toContain('30ml');
    expect(json).toContain('컵 가득');
  });

  it('does not render G wrapper elements (no grouped line+text)', async () => {
    let component: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      component = ReactTestRenderer.create(<LevelGuideOverlay />);
    });
    const json = JSON.stringify(component!.toJSON());
    expect(json).not.toContain('"G"');
  });
});

// Helper to recursively find all elements of a given type
function findAllByType(tree: any, type: string): any[] {
  const results: any[] = [];
  if (!tree) return results;
  if (Array.isArray(tree)) {
    tree.forEach((child) => results.push(...findAllByType(child, type)));
    return results;
  }
  if (tree.type === type) {
    results.push(tree);
  }
  if (tree.children) {
    tree.children.forEach((child: any) => results.push(...findAllByType(child, type)));
  }
  return results;
}
