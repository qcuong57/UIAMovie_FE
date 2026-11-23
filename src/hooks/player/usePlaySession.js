// src/hooks/player/usePlaySession.js
// Mở 1 play session cho nội dung đang xem. Server chốt lịch quảng cáo và cấp playSessionId.
// Trả { status: "idle"|"starting"|"ready"|"error", data, error, restart }.

import { useCallback, useEffect, useState } from "react";
import playSessionService from "../../services/playSessionService";
import { setPlaySession, clearPlaySession } from "../../services/playSessionStore";

export default function usePlaySession({ contentType, contentId, parentId }) {
  const [state, setState] = useState({ status: "idle", data: null, error: null });
  const [nonce, setNonce] = useState(0);
  const restart = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!contentType || !contentId) {
      setState({ status: "idle", data: null, error: null });
      return undefined;
    }
    let cancelled = false;
    let startedId = null;
    setState({ status: "starting", data: null, error: null });

    playSessionService
      .start({ contentType, contentId, parentId })
      .then((data) => {
        if (cancelled) return;
        startedId = data.playSessionId;
        setPlaySession({ id: startedId }); // đặt TRƯỚC khi state "ready" kích hoạt việc xin link
        setState({ status: "ready", data, error: null });
      })
      .catch((error) => {
        if (!cancelled) setState({ status: "error", data: null, error });
      });

    return () => {
      cancelled = true;
      clearPlaySession(startedId);
    };
  }, [contentType, contentId, parentId, nonce]);

  return { ...state, restart };
}