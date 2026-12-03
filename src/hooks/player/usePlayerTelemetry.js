import { useCallback, useEffect, useRef } from "react";
import { enqueuePlayerSession } from "../../analytics/telemetryQueue.js";
import { getPlayerBrowser, getPlayerDevice } from "../../analytics/playerErrorMapper.js";

const ALLOWED_ERRORS = new Set([
  "HLS_NETWORK_ERROR", "HLS_MEDIA_ERROR", "HLS_OTHER_ERROR", "HLS_UNSUPPORTED",
  "FRAG_LOAD_ERROR", "MANIFEST_LOAD_ERROR", "LINK_REJECTED", "PLAY_REJECTED",
  "MEDIA_ERR_ABORTED", "MEDIA_ERR_NETWORK", "MEDIA_ERR_DECODE", "MEDIA_ERR_SRC_NOT_SUPPORTED",
]);

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const createSessionState = (metadata) => ({
  metadata,
  contentPlayAt: null, adPlayAt: null, startupMs: null, adMs: null,
  activeAt: null, watchMs: 0, stallAt: null, stallCount: 0, stallMs: 0,
  errors: new Set(), finished: false, quality: null, lastLevel: null, levelSwitches: 0,
});

export default function usePlayerTelemetry({ videoRef, contentId, contentType, platform, adPlayingRef, isAd }) {
  const metadataRef = useRef({ contentId, contentType, platform });
  const stateRef = useRef(null);
  if (stateRef.current == null) stateRef.current = createSessionState({ contentId, contentType, platform });

  const recordError = useCallback((code) => {
    if (ALLOWED_ERRORS.has(code)) stateRef.current.errors.add(code);
  }, []);

  const reportQuality = useCallback((height, level) => {
    const state = stateRef.current;
    if (Number.isFinite(height) && height > 0) state.quality = height;
    if (Number.isInteger(level) && level >= 0) {
      if (state.lastLevel != null && state.lastLevel !== level) state.levelSwitches += 1;
      state.lastLevel = level;
    }
  }, []);

  const finish = useCallback(() => {
    const state = stateRef.current;
    if (state.finished) return;
    const timestamp = now();
    if (state.activeAt != null) state.watchMs += Math.max(0, timestamp - state.activeAt);
    if (state.stallAt != null) state.stallMs += Math.max(0, timestamp - state.stallAt);
    state.activeAt = null;
    state.stallAt = null;
    state.finished = true;
    const metadata = state.metadata;
    const normalizedKind = String(metadata.contentType ?? "").replace(/[^a-z]/gi, "").toLowerCase();
    enqueuePlayerSession({
      contentId: metadata.contentId,
      kind: normalizedKind.includes("episode") ? "episode" : "movie",
      platform: metadata.platform,
      device: getPlayerDevice(),
      browser: getPlayerBrowser(),
      startupMs: state.startupMs,
      adMs: state.adMs,
      stallCount: state.stallCount,
      stallMs: state.stallMs,
      watchSeconds: state.watchMs / 1000,
      quality: state.quality,
      levelSwitches: state.levelSwitches,
      errors: [...state.errors],
    });
  }, []);

  useEffect(() => {
    const current = { contentId, contentType, platform };
    const previous = metadataRef.current;
    if (previous.contentId === current.contentId && previous.contentType === current.contentType) {
      metadataRef.current = current;
      return;
    }
    finish();
    metadataRef.current = current;
    stateRef.current = createSessionState(current);
  }, [contentId, contentType, platform, finish]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    // React StrictMode replays effect setup after its development-only cleanup.
    if (stateRef.current.finished) stateRef.current = createSessionState(metadataRef.current);
    const isAd = () => !!adPlayingRef?.current;
    const settlePlayback = () => {
      const state = stateRef.current;
      if (state.activeAt != null) {
        state.watchMs += Math.max(0, now() - state.activeAt);
        state.activeAt = null;
      }
    };
    const settleStall = () => {
      const state = stateRef.current;
      if (state.stallAt != null) {
        state.stallMs += Math.max(0, now() - state.stallAt);
        state.stallAt = null;
      }
    };
    const onPlay = () => {
      let state = stateRef.current;
      if (state.finished) {
        state = createSessionState(metadataRef.current);
        stateRef.current = state;
      }
      if (isAd()) {
        if (state.adPlayAt == null) state.adPlayAt = now();
      } else if (state.contentPlayAt == null) {
        state.contentPlayAt = now();
      }
    };
    const onPlaying = () => {
      const state = stateRef.current;
      if (isAd()) {
        if (state.adMs == null && state.adPlayAt != null) state.adMs = Math.max(0, now() - state.adPlayAt);
        return;
      }
      const timestamp = now();
      if (state.startupMs == null && state.contentPlayAt != null) {
        state.startupMs = Math.max(0, timestamp - state.contentPlayAt);
      }
      if (state.stallAt != null) {
        state.stallMs += Math.max(0, timestamp - state.stallAt);
        state.stallAt = null;
      }
      if (!document.hidden && !video.paused) state.activeAt = timestamp;
    };
    const onStall = () => {
      if (isAd()) return;
      settlePlayback();
      const state = stateRef.current;
      if (state.stallAt == null) {
        state.stallCount += 1;
        state.stallAt = now();
      }
    };
    const onPause = () => {
      if (isAd()) return;
      settlePlayback();
      settleStall();
    };
    const onEnded = () => { if (!isAd()) finish(); };
    const onVisibility = () => {
      const state = stateRef.current;
      if (document.hidden) {
        settlePlayback();
        settleStall();
      }
      else if (!video.paused && !isAd()) state.activeAt = now();
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onStall);
    video.addEventListener("stalled", onStall);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", finish);
    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onStall);
      video.removeEventListener("stalled", onStall);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", finish);
      finish();
    };
  }, [videoRef, adPlayingRef, finish]);

  useEffect(() => {
    if (!isAd) return;
    const state = stateRef.current;
    if (state.activeAt != null) {
      state.watchMs += Math.max(0, now() - state.activeAt);
      state.activeAt = null;
    }
    if (state.stallAt != null) {
      state.stallMs += Math.max(0, now() - state.stallAt);
      state.stallAt = null;
    }
  }, [isAd]);

  return { recordError, reportQuality, finish };
}
