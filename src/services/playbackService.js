// src/services/playbackService.js
// Playback API — khớp PlaybackController.cs  (route: /api/playback)
// axiosInstance đã có baseURL = ".../api" nên chỉ cần "/playback/...".

import axiosInstance from "../config/axios";
import { getAccessToken } from "../config/tokenStore";
import { guestHeaders } from "../utils/guestId";
import { getPlaySessionId, getPositionSeconds, PLAY_SESSION_HEADER } from "./playSessionStore";

// axiosInstance có response interceptor trả thẳng response.data → body đã được bóc sẵn.
// Heartbeat BE trả DTO trần (không có envelope) nên `res.data` sẽ là undefined: phải lấy `res`.
const bodyOf = (res) => res?.data ?? res;

// Play session: server chỉ cấp link phim khi có session đã xem hết pre-roll (xem playSessionService).
// Guest định danh bằng X-Guest-Id / cookie → GET cũng phải gửi kèm.
const reqOpts = () => {
  const id = getPlaySessionId();
  return {
    withCredentials: true,
    headers: { ...guestHeaders(), ...(id ? { [PLAY_SESSION_HEADER]: id } : {}) },
  };
};
// Gắn heartbeat với phiên phát thật + vị trí phim (để server biết mid-roll nào đã tới)
const sessionBody = (sessionId = getPlaySessionId()) => ({
  playSessionId: sessionId ?? undefined,
  positionSeconds: getPositionSeconds(),
});

// Gửi nốt heartbeat khi đóng tab/đổi trang. fetch + keepalive không đi qua interceptor axios
// nên tự gắn token, X-Guest-Id và credentials. Best-effort: không refresh token, không chờ kết quả.
function flushBeat(path, body) {
  try {
    const sessionId = body?.playSessionId;
    const headers = {
      "Content-Type": "application/json",
      ...guestHeaders(),
      ...(sessionId ? { [PLAY_SESSION_HEADER]: sessionId } : {}),
    };
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    fetch(`${axiosInstance.defaults.baseURL}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "include",
    }).catch(() => {});
  } catch {
    /* best-effort */
  }
}

// ── Chuẩn hoá response + bắt 401/403 (đặt cùng file để không phụ thuộc utils/playback.js) ──
/**
 * Chuẩn hóa response từ Playback API về một object đồng nhất.
 * Chấp nhận cả 3 dạng: DTO thẳng (200), { message, code, data } (401/403), hoặc axios response.
 */
function normalizePlayback(res) {
  if (!res) return null;
  const raw = res.data?.data ?? res.data ?? res;

  const playbackUrl = raw.playbackUrl || raw.videoUrl || null;
  const isHls =
    raw.streamingType?.toUpperCase() === "HLS" ||
    (typeof playbackUrl === "string" && playbackUrl.includes(".m3u8"));

  return {
    contentType: raw.contentType || null,
    contentId: raw.contentId || null,
    parentId: raw.parentId || null,
    title: raw.title || null,
    isPremium: raw.isPremium ?? false,
    canWatch: raw.canWatch ?? false,
    requiresPremium: raw.requiresPremium ?? false,
    blockReason: raw.blockReason || raw.code || null,
    message: raw.message || null,
    playbackUrl,
    videoUrl: playbackUrl, // Tương thích component cũ
    streamingType: isHls ? "HLS" : raw.streamingType || "MP4",
    isHls,
    videoId: raw.videoId || null,
    provider: raw.provider || "Cloudinary",
    quality: raw.quality || null,
    durationSeconds: raw.durationSeconds || null,
    seasonNumber: raw.seasonNumber || null,
    episodeNumber: raw.episodeNumber || null,
    episodeTitle: raw.episodeTitle || null,
  };
}

// Dựng object "bị chặn" từ body lỗi 401/403. BE gửi kèm `data` (PlaybackResponseDTO
// đầy đủ: title, episodeTitle, isPremium...) nên gộp vào để UI paywall có thông tin hiển thị.
function buildBlocked(errData, fallbackReason, fallbackMessage) {
  const base = normalizePlayback(errData?.data) ?? {};
  return {
    ...base,
    canWatch: false,
    requiresPremium: true,
    blockReason: errData?.code || base.blockReason || fallbackReason,
    message: errData?.message || fallbackMessage,
    playbackUrl: null,
    videoUrl: null,
    isHls: false,
  };
}

/**
 * Thực thi request gọi playback; bắt 401/403 để UI hiển thị paywall thay vì crash.
 * 404 / lỗi mạng → throw (usePlayback sẽ chuyển thành trạng thái "error").
 */
async function fetchPlayback(requestFn) {
  try {
    const res = await requestFn();
    return normalizePlayback(res);
  } catch (error) {
    const status = error?.response?.status;
    const errData = error?.response?.data;

    if (status === 401) {
      return buildBlocked(errData, "LOGIN_REQUIRED", "Vui lòng đăng nhập để xem nội dung này.");
    }
    if (status === 403) {
      return buildBlocked(errData, "PREMIUM_REQUIRED", "Nội dung này yêu cầu gói thành viên Premium.");
    }
    // 428: server chưa cấp link vì còn quảng cáo chưa xem / session hết hạn → player tự mở session mới
    if (status === 428) {
      return buildBlocked(errData, "ADS_REQUIRED", "Vui lòng xem hết quảng cáo trước khi phát phim.");
    }
    throw error;
  }
}

const playbackService = {
  /**
   * POST /api/playback/heartbeat — đếm view phim.
   * withCredentials BẮT BUỘC: guest được định danh bằng cookie HttpOnly "guest_id".
   * Không đi qua fetchPlayback → trả thẳng { accumulatedSeconds, isCountedAsView }.
   */
  sendMovieHeartbeat: async (movieId, secondsSinceLastBeat, playSessionId) => {
    const sessionId = playSessionId ?? getPlaySessionId();
    const res = await axiosInstance.post(
      "/playback/heartbeat",
      { movieId, secondsSinceLastBeat, ...sessionBody(sessionId) },
      {
        withCredentials: true,
        headers: {
          ...guestHeaders(),
          ...(sessionId ? { [PLAY_SESSION_HEADER]: sessionId } : {}),
        },
      },
    );
    return bodyOf(res);
  },

  /** Gửi nốt giây dư khi đóng tab/đổi trang (fetch keepalive, không chờ kết quả). */
  flushMovieHeartbeat: (movieId, secondsSinceLastBeat, playSessionId) =>
    flushBeat("playback/heartbeat", { movieId, secondsSinceLastBeat, ...sessionBody(playSessionId ?? getPlaySessionId()) }),

  /** POST /api/playback/heartbeat/tvshow — đếm view phim bộ (tính theo show/ngày, runtime theo tập). */
  sendEpisodeHeartbeat: async (tvShowId, episodeId, secondsSinceLastBeat, playSessionId) => {
    const sessionId = playSessionId ?? getPlaySessionId();
    const res = await axiosInstance.post(
      "/playback/heartbeat/tvshow",
      { tvShowId, episodeId, secondsSinceLastBeat, ...sessionBody(sessionId) },
      {
        withCredentials: true,
        headers: {
          ...guestHeaders(),
          ...(sessionId ? { [PLAY_SESSION_HEADER]: sessionId } : {}),
        },
      },
    );
    return bodyOf(res);
  },

  flushEpisodeHeartbeat: (tvShowId, episodeId, secondsSinceLastBeat, playSessionId) =>
    flushBeat("playback/heartbeat/tvshow", { tvShowId, episodeId, secondsSinceLastBeat, ...sessionBody(playSessionId ?? getPlaySessionId()) }),

  /** GET /api/playback/movie/{movieId} */
  getMoviePlayback: (movieId) =>
    fetchPlayback(() => axiosInstance.get(`/playback/movie/${movieId}`, reqOpts())),

  /** GET /api/playback/tv/{tvShowId}/episode/{episodeId} */
  getEpisodePlayback: (tvShowId, episodeId) =>
    fetchPlayback(() =>
      axiosInstance.get(`/playback/tv/${tvShowId}/episode/${episodeId}`, reqOpts()),
    ),

  /** GET /api/playback/tv/{tvShowId}/season/{n}/episode/{m} */
  getEpisodePlaybackByNumber: (tvShowId, seasonNumber, episodeNumber) =>
    fetchPlayback(() =>
      axiosInstance.get(
        `/playback/tv/${tvShowId}/season/${seasonNumber}/episode/${episodeNumber}`,
        reqOpts(),
      ),
    ),
};

export { normalizePlayback, fetchPlayback };
export default playbackService;
