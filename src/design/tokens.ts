/**
 * Phase 1 subset of the approved dark palette (build prompt section 3). Phase 2 replaces this
 * file with the full token set; do not add ad-hoc colours here.
 */
export const colors = {
  bg: '#0E0F13',
  surface: '#16181F',
  border: '#23262F',
  text: '#F3F4F6',
  textSecondary: '#9BA1AE',
  accent: '#7CE3B1',
  critical: '#FF8A8A',
} as const;

export const space = { s: 8, m: 16, l: 20, xl: 24 } as const;
export const radius = { button: 16, card: 20 } as const;
