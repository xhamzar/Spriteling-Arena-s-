import type { Theme } from '../core/types.ts';

/** Storybook watercolour: soft pastels, feathered edges, no glow, gentle motion. */
export const storybook: Theme = {
  id: 'storybook',
  title: 'Storybook',
  about: 'Watercolour pastels with soft feathered edges, no additive glow and gentle, unhurried motion. Suits cosy and illustrated games.',
  roles: {
    core: '#fff6ea', primary: '#f59eb8', secondary: '#8db8f0', accent: '#f7d472', dark: '#5a5078', light: '#f2eaf8',
    good: '#7ed49e', bad: '#f07a82', gold: '#f5ce69', ink: '#443659',
  },
  onLight: {
    core: '#b8527a', primary: '#e37498', secondary: '#6694db', accent: '#e0a838', dark: '#615585', light: '#9fa8cf',
    good: '#4ba873', bad: '#d65465', gold: '#cf992b',
  },
  sprites: { spark: 'petal', mote: 'glow', puff: 'smoke', shard: 'petal', flare: 'glow' },
  edge: 0.92,
  outline: 0,
  glow: 0,
  fps: 0,
  pixel: 0,
  chunk: 1.25,
  solid: 0,
  motion: { speed: 0.78, snap: 0.08 },
  sound: { pitch: 1.08, bright: 0.55 },
  font: { family: 'Georgia, "Palatino Linotype", "Book Antiqua", serif', weight: 700, outline: 0.06 },
  styles: ['storybook', 'watercolour', 'watercolor', 'pastel', 'picture-book', 'cozy', 'whimsical'],
};
