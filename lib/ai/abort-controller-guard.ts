/**
 * Clears abortControllerRef only when it still points at the run that finished.
 * Prevents a stale finally from wiping a newer run's controller.
 */
export function clearAbortControllerIfCurrent(
  ref: { current: AbortController | null },
  controller: AbortController
): void {
  if (ref.current === controller) {
    ref.current = null;
  }
}
