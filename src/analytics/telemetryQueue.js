import { sendTelemetryBatch } from "./telemetrySender.js";

const BATCH_SIZE = 20;
const MAX_ATTEMPTS = 3;
const ALLOWED_ERRORS = new Set([
  "HLS_NETWORK_ERROR", "HLS_MEDIA_ERROR", "HLS_OTHER_ERROR", "HLS_UNSUPPORTED",
  "FRAG_LOAD_ERROR", "MANIFEST_LOAD_ERROR", "LINK_REJECTED", "PLAY_REJECTED",
  "MEDIA_ERR_ABORTED", "MEDIA_ERR_NETWORK", "MEDIA_ERR_DECODE", "MEDIA_ERR_SRC_NOT_SUPPORTED",
]);
const queue = { sessions: [], vitals: [], apiTimings: [] };
let flushing = false;

const isGuid = (value) =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function enqueuePlayerSession(session) {
  if (!session || (!session.watchSeconds && session.startupMs == null && !session.errors?.length)) return;
  queue.sessions.push({
    ...(isGuid(session.contentId) ? { contentId: session.contentId } : {}),
    kind: session.kind === "episode" ? "episode" : "movie",
    platform: session.platform === "native" ? "native" : "mse",
    device: session.device,
    browser: session.browser,
    ...(Number.isFinite(session.quality) && session.quality > 0 ? { quality: Math.round(session.quality) } : {}),
    ...(Number.isFinite(session.startupMs) ? { startupMs: Math.max(0, session.startupMs) } : {}),
    ...(Number.isFinite(session.adMs) ? { adMs: Math.max(0, session.adMs) } : {}),
    stallCount: Math.max(0, Math.floor(session.stallCount || 0)),
    stallMs: Math.max(0, session.stallMs || 0),
    watchSeconds: Math.max(0, session.watchSeconds || 0),
    levelSwitches: Math.max(0, Math.floor(session.levelSwitches || 0)),
    errors: [...new Set((session.errors ?? []).filter((code) => ALLOWED_ERRORS.has(code)))].slice(0, 10),
  });
  void flushTelemetry();
}

export function enqueueVitals(vitals) {
  const names = new Set(["LCP", "INP", "CLS", "TTFB", "FCP"]);
  const ratings = new Set(["good", "needs-improvement", "poor"]);
  queue.vitals.push(...(Array.isArray(vitals) ? vitals : []).filter((vital) =>
    names.has(vital?.name) && Number.isFinite(vital.value) && vital.value >= 0,
  ).map((vital) => ({
    name: vital.name,
    value: vital.value,
    ...(ratings.has(vital.rating) ? { rating: vital.rating } : {}),
    ...(typeof vital.route === "string" && vital.route.startsWith("/") && !vital.route.startsWith("//") && !vital.route.includes("\\")
      ? { route: vital.route.split(/[?#]/, 1)[0].slice(0, 80) }
      : {}),
    ...(vital.device === "mobile" || vital.device === "desktop" ? { device: vital.device } : {}),
  })));
  if (queue.vitals.length >= BATCH_SIZE) void flushTelemetry();
}

export function enqueueApiTimings(apiTimings) {
  queue.apiTimings.push(...(Array.isArray(apiTimings) ? apiTimings : []).filter((timing) =>
    typeof timing?.route === "string" && timing.route.startsWith("/") && !timing.route.startsWith("//") && !timing.route.includes("\\") &&
    ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(String(timing.method).toUpperCase()) &&
    Number.isFinite(timing.status) && Number.isFinite(timing.durationMs) && timing.durationMs >= 0,
  ).map((timing) => ({
    route: timing.route.split(/[?#]/, 1)[0].slice(0, 80),
    method: String(timing.method).toUpperCase(),
    status: Math.max(0, Math.floor(timing.status)),
    durationMs: timing.durationMs,
  })));
  if (queue.apiTimings.length >= BATCH_SIZE) void flushTelemetry();
}

export async function flushTelemetry() {
  if (flushing || !queue.sessions.length && !queue.vitals.length && !queue.apiTimings.length) return;
  flushing = true;
  try {
    while (queue.sessions.length || queue.vitals.length || queue.apiTimings.length) {
      const batch = {
        sessions: queue.sessions.splice(0, BATCH_SIZE),
        vitals: queue.vitals.splice(0, BATCH_SIZE),
        apiTimings: queue.apiTimings.splice(0, BATCH_SIZE),
      };
      let sent = false;
      for (let attempt = 0; attempt < MAX_ATTEMPTS && !sent; attempt += 1) {
        sent = await sendTelemetryBatch(batch);
        if (!sent && attempt < MAX_ATTEMPTS - 1) {
          await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
        }
      }
    }
  } finally {
    flushing = false;
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { void flushTelemetry(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushTelemetry();
  });
}
