export const TELEMETRY_DASHBOARD_METRICS = Object.freeze([
  "detailOpens",
  "playbackStarts",
  "watchSeconds",
  "startRate",
  "completionRate",
]);

export function createTelemetryRange(from, to) {
  return { from, to };
}
