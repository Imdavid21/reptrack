import { describe, expect, it } from 'vitest';
import { suggestProgression } from './progression';

describe('weight suggestions', () => {
  it('keep quarter kilos', () => {
    expect(suggestProgression('Cable Curl', '3x8-12', { weight: 11.25, reps: 9 }).weight).toBe('11.25kg');
    expect(suggestProgression('Cable Curl', '3x8-12', { weight: 11.25, reps: 12 }).weight).toBe('13.75kg');
    expect(suggestProgression('Cable Curl', '3x8-12', { weight: 20, reps: 9 }).weight).toBe('20kg');
  });
});
