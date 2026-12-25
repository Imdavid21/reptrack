import { useCallback, useEffect, useRef } from 'react';

/** One animation at a time. Starting a new one, or unmounting, stops the last. */
export function useAnimation() {
  const frame = useRef(0);
  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  }, []);
  useEffect(() => stop, [stop]);

  /** Calls `step` with 0 to 1 over `duration` ms. A duration of 0 goes straight to the end. */
  const run = useCallback((duration: number, step: (progress: number) => void, done?: () => void) => {
    stop();
    if (duration <= 0) {
      step(1);
      done?.();
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - start) / duration));
      step(progress);
      if (progress < 1) frame.current = requestAnimationFrame(tick);
      else {
        frame.current = 0;
        done?.();
      }
    };
    frame.current = requestAnimationFrame(tick);
  }, [stop]);

  return { run, stop };
}

export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
