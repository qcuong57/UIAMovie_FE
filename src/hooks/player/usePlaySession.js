// src/hooks/player/usePlaySession.js
// Mở 1 play session cho nội dung đang xem. Server chốt lịch quảng cáo và cấp playSessionId.
// Trả { status: "idle"|"starting"|"ready"|"error", data, error, restart }.

import { useCallback, useEffect, useRef, useState } from "react";
import playSessionService from "../../services/playSessionService";
import { setPlaySession, clearPlaySession } from "../../services/playSessionStore";

export default function usePlaySession({ contentType, contentId, parentId }) {
  const [state, setState] = useState({ status: "idle", data: null, error: null });
  const [nonce, setNonce] = useState(0);
  const generationRef = useRef(0);
  const requestKey = `${contentType ?? ""}:${contentId ?? ""}:${parentId ?? ""}:${nonce}`;
  const restart = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    const generation = ++generationRef.current;
    if (!contentType || !contentId) {
      setState({ status: "idle", data: null, error: null, key: requestKey });
      return undefined;
    }
    let cancelled = false;
    let startedId = null;
    const controller = new AbortController();
    const isStale = () => cancelled || generation !== generationRef.current;
    setState({ status: "starting", data: null, error: null, key: requestKey });

    playSessionService
      .start({ contentType, contentId, parentId, signal: controller.signal })
      .then((data) => {
        if (isStale()) return;
        startedId = data.playSessionId;
        setPlaySession({ id: startedId }); // đặt TRƯỚC khi state "ready" kích hoạt việc xin link
        setState({ status: "ready", data, error: null, key: requestKey });
      })
      .catch((error) => {
        if (!isStale()) setState({ status: "error", data: null, error, key: requestKey });
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (generationRef.current === generation) generationRef.current += 1;
      clearPlaySession(startedId);
    };
  }, [contentType, contentId, parentId, nonce, requestKey]);

  return { ...(state.key === requestKey ? state : { status: "starting", data: null, error: null }), restart };
}
