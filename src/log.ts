export type Log = (step: string, data?: Record<string, unknown>) => void;

// One JSON line per step, all sharing the request, hotel and morning. Callers pass IDs and counts, never guest names or log text.
export const makeLog = (base: Record<string, unknown>): Log => (step, data = {}) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), step, ...base, ...data }));
