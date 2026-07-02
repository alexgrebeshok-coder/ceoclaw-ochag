import { useRef } from "react";

/**
 * Tracks in-flight async requests so only the latest one may commit state.
 */
export function useLatestRequestGate() {
  const generationRef = useRef(0);

  const gateRef = useRef({
    next() {
      generationRef.current += 1;
      return generationRef.current;
    },
    isLatest(generation: number) {
      return generation === generationRef.current;
    },
    current() {
      return generationRef.current;
    },
  });

  return gateRef.current;
}
