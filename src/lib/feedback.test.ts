import { expect, it } from 'vitest';
import { renderCue } from './feedback';

it('separa os sinais de navegação da confirmação longa em diferentes aparelhos', () => {
  for (const rate of [22050, 44100, 48000]) {
    for (const cue of ['start', 'select', 'back', 'success'] as const) {
      const samples = renderCue(cue, rate);
      const seconds = samples.length / rate;
      if (cue === 'success') expect(seconds).toBeGreaterThan(0.9);
      else expect(seconds).toBeLessThan(0.2);
      expect(samples[0]).toBe(0);
      expect(Math.abs(samples[samples.length - 1])).toBe(0);
      const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
      expect(peak).toBeGreaterThan(0.08);
      expect(peak).toBeLessThan(0.32);
    }
  }
});
it('mantém intervalos audíveis entre os pulsos e sustenta o final', () => {
  const signal = renderCue('success', 48000);
  const peak = (a: number, b: number) =>
    signal.slice(48 * a, 48 * b).reduce((max, s) => Math.max(max, Math.abs(s)), 0);
  expect(peak(62, 70)).toBe(0);
  expect(peak(432, 449)).toBe(0);
  expect(peak(800, 890)).toBeGreaterThan(0.12);
});
