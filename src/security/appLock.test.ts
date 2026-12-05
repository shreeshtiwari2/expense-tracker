import { RELOCK_AFTER_MS, shouldRelock } from './appLock';

describe('shouldRelock', () => {
  const t = 1_000_000;

  it('does not relock when the app never went to background', () => {
    expect(shouldRelock(null, t)).toBe(false);
  });

  it('does not relock inside the 1 minute grace period', () => {
    expect(shouldRelock(t, t + RELOCK_AFTER_MS - 1)).toBe(false);
  });

  it('relocks at exactly 1 minute and after', () => {
    expect(RELOCK_AFTER_MS).toBe(60_000);
    expect(shouldRelock(t, t + RELOCK_AFTER_MS)).toBe(true);
    expect(shouldRelock(t, t + 10 * RELOCK_AFTER_MS)).toBe(true);
  });

  it('fails closed when the clock goes backwards', () => {
    expect(shouldRelock(t, t - 1)).toBe(true);
  });
});
