// src/services/playSessionService.js
// Client cho play session (khớp PlaySessionController: /api/playback/session).
// axiosInstance có interceptor trả thẳng response.data → dùng bodyOf như playbackService.

import axiosInstance from "../config/axios";
import { guestHeaders } from "../utils/guestId";

const bodyOf = (res) => res?.data ?? res;
// guest định danh bằng X-Guest-Id / cookie → mọi request đều phải gửi kèm
const opts = () => ({ withCredentials: true, headers: guestHeaders() });

const playSessionService = {
  /**
   * Bắt đầu lượt xem. contentType: "Movie" | "Episode"; Episode cần parentId (id của bộ).
   * Trả { playSessionId, requiresAds, ads:{preRoll,midRoll,postRoll}, expiresInSeconds, planDurationSeconds }.
   */
  start: async ({ contentType, contentId, parentId, signal }) =>
    bodyOf(
      await axiosInstance.post(
        "/playback/session",
        { contentType, contentId, parentId: parentId ?? null },
        { ...opts(), signal },
      ),
    ),

  adStarted: (sessionId, grantRef) =>
    axiosInstance.post(`/playback/session/${sessionId}/ads/${grantRef}/start`, null, opts()).then(bodyOf),

  /** 409 { code: "TOO_EARLY" } nếu báo xong sớm hơn thời gian thật. */
  adCompleted: (sessionId, grantRef) =>
    axiosInstance.post(`/playback/session/${sessionId}/ads/${grantRef}/complete`, null, opts()).then(bodyOf),
};

export default playSessionService;
