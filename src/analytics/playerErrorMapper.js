import { PLAYER_ERROR_CODES } from "./types.js";

export function mapMediaError(code) {
  switch (code) {
    case 1: return "MEDIA_ERR_ABORTED";
    case 2: return PLAYER_ERROR_CODES.MEDIA_ERR_NETWORK;
    case 3: return PLAYER_ERROR_CODES.MEDIA_ERR_DECODE;
    case 4: return PLAYER_ERROR_CODES.MEDIA_ERR_SRC_NOT_SUPPORTED;
    default: return null;
  }
}

export function mapHlsError(type, details) {
  const value = `${type ?? ""} ${details ?? ""}`.toLowerCase();
  if (value.includes("manifest") && value.includes("load")) return PLAYER_ERROR_CODES.MANIFEST_LOAD_ERROR;
  if (value.includes("frag") && value.includes("load")) return "FRAG_LOAD_ERROR";
  if (value.includes("network")) return PLAYER_ERROR_CODES.HLS_NETWORK_ERROR;
  if (value.includes("media")) return PLAYER_ERROR_CODES.HLS_MEDIA_ERROR;
  return "HLS_OTHER_ERROR";
}

export function getPlayerDevice() {
  return typeof navigator !== "undefined" && /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
    ? "mobile"
    : "desktop";
}

export function getPlayerBrowser() {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent;
  if (/edg\//i.test(ua)) return "edge";
  if (/opr\//i.test(ua)) return "opera";
  if (/firefox\//i.test(ua)) return "firefox";
  if (/chrome\//i.test(ua)) return "chrome";
  if (/safari\//i.test(ua)) return "safari";
  return "unknown";
}
