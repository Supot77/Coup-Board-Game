export const RESPONSE_TIMEOUT_OPTIONS = [15, 30, 45, 60] as const;
export const DEFAULT_RESPONSE_TIMEOUT_SECONDS = 15;

export function getResponseTimeoutSeconds(value: unknown): number {
  return typeof value === 'number' && RESPONSE_TIMEOUT_OPTIONS.some(seconds => seconds === value)
    ? value : DEFAULT_RESPONSE_TIMEOUT_SECONDS;
}

export function timestampMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    const result = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(result) ? result : null;
  }
  return null;
}

export function responseDeadlineMillis(room: { responseStartedAt?: unknown; responseTimeoutSeconds?: unknown }): number | null {
  const start = timestampMillis(room.responseStartedAt);
  return start === null ? null : start + getResponseTimeoutSeconds(room.responseTimeoutSeconds) * 1000;
}

export function getResponseSecondsLeft(room: Parameters<typeof responseDeadlineMillis>[0], now = Date.now()): number | null {
  const deadline = responseDeadlineMillis(room);
  if (deadline === null) return null;
  const maxSeconds = getResponseTimeoutSeconds(room.responseTimeoutSeconds);
  return Math.min(maxSeconds, Math.max(0, Math.ceil((deadline - now) / 1000)));
}

export interface ClockSampleRoom {
  responseWindowId?: unknown;
  responseStartedAt?: unknown;
  lastActivityAt?: unknown;
  hostSeenAt?: unknown;
}

export function createServerClockTracker(initialOffsetMs = 0) {
  let offsetMs = Number.isFinite(initialOffsetMs) ? initialOffsetMs : 0;
  let initialized = false;
  let lastWindowId: string | null = null;
  let lastWindowStartMs: number | null = null;
  let lastActivityMs: number | null = null;
  let lastHostSeenMs: number | null = null;

  return {
    getOffsetMs: () => offsetMs,
    now: (localNow = Date.now()) => localNow + offsetMs,
    observe(room: ClockSampleRoom, localNow = Date.now()): number {
      const windowId = typeof room.responseWindowId === 'string' && room.responseWindowId ? room.responseWindowId : null;
      const windowStartMs = timestampMillis(room.responseStartedAt);
      const activityMs = timestampMillis(room.lastActivityAt);
      const hostSeenMs = timestampMillis(room.hostSeenAt);

      if (!initialized) {
        initialized = true;
      } else if (windowId && windowId !== lastWindowId && windowStartMs !== null
        && (lastWindowStartMs === null || windowStartMs > lastWindowStartMs)) {
        offsetMs = windowStartMs - localNow;
      } else if (activityMs !== null && lastActivityMs !== null && activityMs > lastActivityMs) {
        offsetMs = activityMs - localNow;
      } else if (hostSeenMs !== null && lastHostSeenMs !== null && hostSeenMs > lastHostSeenMs) {
        offsetMs = hostSeenMs - localNow;
      }

      if (windowId) lastWindowId = windowId;
      if (windowStartMs !== null && (lastWindowStartMs === null || windowStartMs > lastWindowStartMs)) {
        lastWindowStartMs = windowStartMs;
      }
      if (activityMs !== null && (lastActivityMs === null || activityMs > lastActivityMs)) {
        lastActivityMs = activityMs;
      }
      if (hostSeenMs !== null && (lastHostSeenMs === null || hostSeenMs > lastHostSeenMs)) {
        lastHostSeenMs = hostSeenMs;
      }
      return offsetMs;
    },
  };
}
