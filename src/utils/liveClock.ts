type LiveTimeListener = (timeSec: number) => void;

const listeners = new Set<LiveTimeListener>();
let latestTimeSec: number | null = null;

/**
 * Publishes the live playback timecode at native rAF cadence without forcing
 * React tree re-renders. Consumers update DOM refs directly.
 */
export function publishLiveTime(timeSec: number): void {
  latestTimeSec = timeSec;
  listeners.forEach((fn) => fn(timeSec));
}

export function subscribeLiveTime(fn: LiveTimeListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getLatestLiveTime(): number | null {
  return latestTimeSec;
}
