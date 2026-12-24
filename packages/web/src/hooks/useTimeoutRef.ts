import { useCallback, useEffect, useMemo, useRef } from 'react';

/**
 * Leak-free timeout manager (PIT-19 & PIT-31 compliant):
 * - Automatically clears any previous pending timer on re-trigger and on component unmount.
 * - Returns a referentially stable `useMemo` handle so callers can safely include it in
 *   `useEffect` / `useCallback` dependency arrays without triggering infinite re-render loops.
 */
export function useTimeoutRef() {
  const timerRef = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const schedule = useCallback(
    (callback: () => void, delayMs: number) => {
      clear();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        callback();
      }, delayMs);
    },
    [clear]
  );

  useEffect(() => clear, [clear]);

  return useMemo(() => ({ schedule, clear, timerRef }), [schedule, clear]);
}
