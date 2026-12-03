import { API_BASE_URL } from "../config/axios";

const endpoint = `${API_BASE_URL}telemetry/player`;

export async function sendTelemetryBatch(batch) {
  if (typeof window === "undefined") return true;
  const body = JSON.stringify({
    sessions: batch.sessions ?? [],
    vitals: batch.vitals ?? [],
    apiTimings: batch.apiTimings ?? [],
  });
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    try {
      const accepted = navigator.sendBeacon(endpoint, new Blob([body], { type: "application/json" }));
      if (accepted) return true;
    } catch {
      // Continue with the keepalive fetch fallback.
    }
  }
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
      credentials: "omit",
    });
    return response.ok;
  } catch {
    return false;
  }
}
