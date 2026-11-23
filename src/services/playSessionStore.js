// src/services/playSessionStore.js
// Giữ play session đang dùng ở cấp module để playbackService (GET link + heartbeat) tự gắn vào request,
// không phải sửa các wrapper Movie/Episode. Mỗi lúc chỉ có 1 player đang phát.

export const PLAY_SESSION_HEADER = "X-Play-Session";

let session = null; // { id }
let positionProvider = () => undefined;

export const setPlaySession = (s) => {
  session = s;
};
export const getPlaySessionId = () => session?.id ?? null;

/** Chỉ xoá nếu vẫn là session đó (tránh player cũ unmount xoá nhầm session của player mới). */
export const clearPlaySession = (id) => {
  if (!id || session?.id === id) session = null;
};

export const setPositionProvider = (fn) => {
  positionProvider = typeof fn === "function" ? fn : () => undefined;
};
export const getPositionSeconds = () => {
  try {
    const p = positionProvider();
    return Number.isFinite(p) ? Math.max(0, Math.floor(p)) : undefined;
  } catch {
    return undefined;
  }
};