// src/components/player/VideoPlayer.jsx
// Shell dùng chung cho Movie + Episode: chỉ ghép hook + component, không biết phim hay tập.
// Khác biệt giữa hai loại nằm hết ở props (xem MovieVideoPlayer / EpisodeVideoPlayer).

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import "./player.css";

import { useIsMobile } from "../../../hooks/common/useIsMobile";
import { useIsTouch } from "../../../hooks/common/useIsTouch";
import { shouldUseMse } from "../../../utils/hls";
import { useAdManager } from "../../../hooks/player/useAdManager";
import usePlayback from "../../../hooks/player/usePlayback";
import usePlaySession from "../../../hooks/player/usePlaySession";
import { setPositionProvider } from "../../../services/playSessionStore";
import useSubtitles from "../../../hooks/player/useSubtitles";
import AdOverlay from "../shared/AdOverlay";
import PlaybackGate from "../shared/PlaybackGate";

import useVideoPlayerCore from "../../../hooks/player/useVideoPlayerCore";
import useFullscreen from "../../../hooks/player/useFullscreen";
import useControlsVisibility from "../../../hooks/player/useControlsVisibility";
import usePlayerShortcuts from "../../../hooks/player/usePlayerShortcuts";
import useWatchProgress from "../../../hooks/player/useWatchProgress";
import useSkipMarkers from "../../../hooks/player/useSkipMarkers";
import useDevToolsGuard from "../../../hooks/player/useDevToolsGuard";
import usePlaybackHeartbeat from "../../../hooks/player/usePlaybackHeartbeat";

import PlayerControls from "./controls/PlayerControls";
import CenterPlayIcon from "./controls/CenterPlayIcon";
import SkipFlash from "./controls/SkipFlash";
import SkipButton from "./controls/SkipButton";
import SubtitleOverlay from "./controls/SubtitleOverlay";
import ErrorOverlay from "./controls/ErrorOverlay";
import ResumePrompt from "./controls/ResumePrompt";

/**
 * @param {{
 *   playbackKey: string|null,                 // null = chưa sẵn sàng; đổi key = tải lại
 *   playbackLoader: () => Promise<object>,
 *   adContent: { type: "Movie"|"Episode", id: any, parentId?: any },
 *   subtitleService: object, subtitleOwnerId: any,
 *   backdropUrl?: string,
 *   accent?: string,                          // màu nhấn → CSS variable --vp-accent
 *   fallbackDurationSec?: number,
 *   resumeSeconds?: number,
 *   onSaveProgress?: (p: { seconds: number, completed: boolean, durationSeconds: number }) => Promise<any> | void,
 *   onFlushProgress?: (p: { seconds: number, completed: boolean, durationSeconds: number }) => void, // đóng tab / pagehide
 *   skipMarkers?: { introStart, introEnd, recapStart, recapEnd },
 *   onHeartbeat?: (secondsSinceLastBeat: number) => Promise<{ isCountedAsView: boolean }>, // đếm view (BE)
 *   onHeartbeatFlush?: (secondsSinceLastBeat: number) => void, // gửi nốt giây dư khi đóng tab/đổi trang
 *   renderOverlay?: (ctx: { isAd: boolean, secondsLeft: number }) => React.ReactNode,
 * }} props
 *
 * Lưu ý: nên đặt `key={id nội dung}` khi dùng, để đổi phim/tập thì player remount và
 * lưu tiến độ của nội dung cũ đúng cách (xem wrapper).
 */
export default function VideoPlayer({
  playbackKey,
  playbackLoader,
  adContent = {},
  subtitleService,
  subtitleOwnerId,
  backdropUrl,
  accent,
  fallbackDurationSec = 0,
  resumeSeconds = 0,
  resumeOffer = 0, // giây đã xem lấy từ server → hiện popup hỏi (chỉ khi resumeSeconds = 0)
  onSaveProgress,
  onFlushProgress,
  skipMarkers,
  onHeartbeat,
  onHeartbeatFlush,
  renderOverlay,
}) {
  const narrow = useIsMobile();
  const touch = useIsTouch();
  const isMobile = narrow || touch; // điện thoại xoay ngang / iPad vẫn là mobile
  const videoRef = useRef(null);
  const wrapRef = useRef(null);
  const saveRef = useRef(null);
  const tapRef = useRef({ t: 0, side: null, timer: null }); // double tap trái/phải = tua 10s
  useEffect(() => () => clearTimeout(tapRef.current.timer), []);

  // Menu đang mở: "sub" | "speed" | "quality" | "settings" (mobile) | null — mở cái này tự đóng cái kia
  const [openMenu, setOpenMenu] = useState(null);
  const toggleMenu = useCallback((n) => setOpenMenu((m) => (m === n ? null : n)), []);
  const closeMenu = useCallback(() => setOpenMenu(null), []);

  // Lựa chọn trong popup: null = chưa chọn | "resume" | "restart"
  const [resumeChoice, setResumeChoice] = useState(null);
  const effectiveResume =
    resumeSeconds > 0 ? resumeSeconds : resumeChoice === "resume" ? resumeOffer : 0;

  // ── Dữ liệu: playback → ads → core ──
  // refresh: lấy link ký mới ngầm khi CDN từ chối link (đổi public_id, mất quyền Premium...)
  // Play session: SERVER chốt lịch quảng cáo; link phim chỉ được cấp SAU khi xem hết pre-roll.
  // Có pre-roll → "adStage": vẫn render <video> (chưa có link) để phát quảng cáo; xong mới xin link.
  const sess = usePlaySession({
    contentType: adContent.type,
    contentId: adContent.id ?? null,
    parentId: adContent.parentId ?? null,
  });
  const sessReady = sess.status === "ready";
  const sessionId = sess.data?.playSessionId ?? null;
  const sidRef = useRef(null);
  sidRef.current = sessionId;
  const needsPreRoll = sessReady && (sess.data?.ads?.preRoll?.length ?? 0) > 0;
  const [preRollDoneFor, setPreRollDoneFor] = useState(null);
  const adStage = needsPreRoll && preRollDoneFor !== sessionId;
  const autoPlayRef = useRef(false); // vừa xem xong pre-roll → tự phát phim khi link sẵn sàng
  const handlePreRollDone = useCallback(() => {
    autoPlayRef.current = true;
    setPreRollDoneFor(sidRef.current);
  }, []);
  const linkKey = sessReady && !adStage ? playbackKey : null;

  const { status, playback, error, reload, refresh } = usePlayback(playbackLoader, linkKey);
  const videoUrl = status === "ready" ? (playback?.playbackUrl ?? null) : null;

  // Server từ chối link (428: session hết hạn / chưa xem đủ) → mở session mới, tối đa 2 lần
  const restartsRef = useRef(0);
  useEffect(() => {
    if (status === "blocked" && playback?.blockReason === "ADS_REQUIRED" && restartsRef.current < 2) {
      restartsRef.current += 1;
      setPreRollDoneFor(null);
      sess.restart();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, playback?.blockReason]);

  const { show, setShow, resetTimer, hideNow } = useControlsVisibility(videoRef);

  // Thời lượng THẬT do <video> báo, dùng để BE dựng mid-roll theo %. playback.durationSeconds và runtime TMDB
  // đều có thể lấy từ DB (không phải file thực tế) nên chỉ là dự phòng: lệch thì mid-roll nằm sau cuối
  // video và không bao giờ phát.
  const [mediaDuration, setMediaDuration] = useState(0);

  const adManager = useAdManager({
    session: sess,
    videoRef,
    contentUrl: videoUrl,
    useMse: shouldUseMse(videoUrl, playback?.isHls),
    resumeSeconds: effectiveResume,
    durationSeconds: mediaDuration,
    onPreRollDone: handlePreRollDone,
    // Post-roll xong: làm đúng việc onEnded của phim (hiện controls, lưu 100%)
    onPostRollEnd: () => {
      setShow(true);
      saveRef.current?.(100, true);
    },
  });

  const core = useVideoPlayerCore({
    videoRef,
    videoUrl,
    playback,
    adManager,
    resumeSeconds: effectiveResume,
    fallbackDurationSec,
    onRefreshSource: refresh,
    videoMounted: !!videoUrl || adStage,
    onPause: (pct) => saveRef.current?.(pct),
    onEnded: () => {
      setShow(true);
      saveRef.current?.(100, true);
    },
  });
  const { hasVideo, isAd, playing } = core;
  useEffect(() => {
    if (core.mediaDuration > 0) setMediaDuration(core.mediaDuration);
  }, [core.mediaDuration]);

  // Heartbeat gửi kèm vị trí PHIM (quy về thang của server) để server biết mid-roll nào đã tới.
  // playbackService đọc qua playSessionStore nên wrapper Movie/Episode không phải đổi.
  useEffect(() => {
    setPositionProvider(() => {
      const v = videoRef.current;
      if (!v || adManager.isAdPlayingRef.current) return undefined;
      return v.currentTime / (adManager.midScaleRef.current || 1);
    });
    return () => setPositionProvider(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Vừa xem xong pre-roll: link phim về → phát tiếp ngay khi sẵn sàng
  useEffect(() => {
    if (!videoUrl || !autoPlayRef.current) return undefined;
    const v = videoRef.current;
    if (!v) return undefined;
    const go = () => {
      autoPlayRef.current = false;
      if (!adManager.isAdPlayingRef.current) v.play().catch(() => {});
    };
    v.addEventListener("canplay", go, { once: true });
    return () => v.removeEventListener("canplay", go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl]);

  // Popup chỉ hiện khi chưa phát gì (nếu user đã bấm play trước khi lịch sử tải xong thì thôi)
  const promptOpen =
    resumeOffer > 0 && resumeSeconds === 0 && resumeChoice === null &&
    !core.hasStarted && !playing && !isAd;

  // ── Đếm view: chỉ tính khi nội dung chính đang phát (không tính quảng cáo / pause / tab ẩn) ──
  // Phải gọi TRƯỚC early-return `if (!videoUrl)` để không vi phạm rules of hooks.
  // Callback bọc qua ref → identity ổn định, hook heartbeat không bị reset timer mỗi lần render
  const hbRef = useRef({});
  hbRef.current = { onHeartbeat, onHeartbeatFlush, sessionId };
  const sendHb = useCallback((s) => hbRef.current.onHeartbeat?.(s, hbRef.current.sessionId), []);
  const flushHb = useCallback((s) => hbRef.current.onHeartbeatFlush?.(s, hbRef.current.sessionId), []);
  usePlaybackHeartbeat({
    enabled: !!onHeartbeat && !!videoUrl,
    isPlaying: !!playing && !isAd,
    send: sendHb,
    flush: flushHb,
  });

  const { save } = useWatchProgress({
    videoRef,
    progressRef: core.progressRef,
    playing,
    videoReady: hasVideo,
    isAdPlayingRef: adManager.isAdPlayingRef,
    fallbackDurationSec: playback?.durationSeconds || fallbackDurationSec,
    onSave: onSaveProgress,
    onFlush: onFlushProgress,
  });
  saveRef.current = save;

  const { isFullscreen, isFakeFullscreen, toggleFullscreen } = useFullscreen({
    wrapRef,
    videoRef,
    hasVideo: hasVideo || adStage,
  });

  const subs = useSubtitles({
    service: subtitleService,
    ownerId: subtitleOwnerId ?? null,
    videoRef,
    videoMounted: hasVideo,
    isAdPlayingRef: adManager.isAdPlayingRef,
  });

  const skip = useSkipMarkers({ videoRef, hasVideo, markers: skipMarkers });

  // Rào cản nhẹ chống DevTools (chỉ production). Phải gọi TRƯỚC early-return `if (!videoUrl)`.
  const devtoolsOpen = useDevToolsGuard({
    enabled: hasVideo && process.env.NODE_ENV === "production", // Vite: import.meta.env.PROD
    onDetect: () => videoRef.current?.pause(),
  });

  usePlayerShortcuts({
    enabled: (hasVideo || adStage) && !promptOpen, // popup đang mở → khoá phím Space/mũi tên
    handlers: {
      onTogglePlay: core.togglePlay,
      onSeekBack: () => core.skipBy(-10),
      onSeekForward: () => core.skipBy(10),
      onToggleFullscreen: toggleFullscreen,
      onToggleMute: () => core.setMuted((m) => !m),
      onToggleSubtitleMenu: () => toggleMenu("sub"),
    },
  });

  // Mobile: chạm video chỉ hiện/ẩn controls (tránh pause nhầm); desktop: toggle play
  const handleVideoTap = (e) => {
    if (isAd) return;
    // Desktop, hoặc lần chạm đầu khi chưa phát (phải play() ngay trong user gesture của iOS)
    if (!isMobile || (!core.hasStarted && videoRef.current?.paused)) return core.togglePlay();

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    // 40% trái = lùi, 40% phải = tiến, 20% giữa = không tua
    const side = x < rect.width * 0.4 ? "back" : x > rect.width * 0.6 ? "fwd" : "mid";
    const now = Date.now();
    const tap = tapRef.current;

    // Chạm lần 2 (3, 4… để tua liên tục) trong 300ms, cùng một bên → tua 10s
    if (side !== "mid" && tap.side === side && now - tap.t < 300) {
      clearTimeout(tap.timer);
      tap.t = now;
      core.skipBy(side === "back" ? -10 : 10);
      return;
    }

    // Chạm đơn: chờ 260ms xem có phải double tap không rồi mới hiện/ẩn controls
    tap.t = now;
    tap.side = side;
    clearTimeout(tap.timer);
    tap.timer = setTimeout(() => {
      if (!show) resetTimer();
      else hideNow();
    }, 260);
  };

  // Bấm nút trong popup = user gesture → play() ngay (iOS bắt buộc)
  const chooseResume = () => {
    setResumeChoice("resume");
    const v = videoRef.current;
    // Đã có metadata → seek ngay; chưa có → applyResume ở loadedmetadata sẽ lo (effectiveResume đã đổi)
    if (v && v.readyState >= 1) v.currentTime = resumeOffer;
    core.togglePlay();
  };
  const chooseRestart = () => {
    setResumeChoice("restart");
    core.togglePlay();
  };

  // Mobile không có mousemove → tự hẹn giờ ẩn controls khi bắt đầu phát
  useEffect(() => {
    if (isMobile && playing && !isAd) resetTimer();
  }, [isMobile, playing, isAd, resetTimer]);

  // ── Chưa có link phát: đang tải / paywall / lỗi ──
  if (!videoUrl && !adStage) {
    const sessFailed = sess.status === "error";
    return (
      <PlaybackGate
        status={sessFailed ? "error" : !sessReady ? "loading" : status}
        playback={playback}
        error={sessFailed ? sess.error : error}
        onRetry={sessFailed ? sess.restart : reload}
        backdropUrl={backdropUrl}
      />
    );
  }

  const curSec = Math.floor((core.progress / 100) * core.totalSec);
  const displayProgress = isAd ? (adManager.adProgress ?? 0) : core.progress;
  const rootClass = [
    "vp-root",
    isFakeFullscreen && "vp-root--fake-fs",
    !show && "vp-root--idle",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={wrapRef}
      className={rootClass}
      style={accent ? { "--vp-accent": accent } : undefined}
      // Chỉ chuột mới dùng hover. Trên cảm ứng, "mousemove" giả sinh ngay trước click sẽ bật
      // controls lên rồi handleVideoTap lại ẩn đi → không bao giờ gọi lại được controls.
      onPointerMove={(e) => e.pointerType === "mouse" && resetTimer()}
      onPointerLeave={(e) =>
        e.pointerType === "mouse" && !videoRef.current?.paused && setShow(false)
      }
    >
      <video
        ref={videoRef}
        className="vp-video"
        src={core.useMse ? undefined : videoUrl} // hls.js tự gắn blob khi useMse
        preload="auto" // iOS Safari cần "auto" để tải metadata sớm
        playsInline
        webkit-playsinline="true"
        x-webkit-airplay="allow"
        disableRemotePlayback
        onClick={handleVideoTap}
      />

      <ErrorOverlay error={core.videoError} />

      {!core.hasStarted && !playing && backdropUrl && (
        <img className="vp-backdrop" src={backdropUrl} alt="" />
      )}

      <SubtitleOverlay
        cue={subs.activeCue}
        visible={!!subs.selSubId && !isAd}
        controlsShown={show}
        isFullscreen={isFullscreen}
        isMobile={isMobile}
      />

      <SkipButton
        visible={skip.showSkipIntro && !isAd}
        label="Bỏ qua intro"
        onClick={skip.skipIntro}
        controlsShown={show}
      />
      <SkipButton
        visible={skip.showSkipRecap && !isAd}
        label="Bỏ qua recap"
        onClick={skip.skipRecap}
        controlsShown={show}
      />

      {renderOverlay?.({ isAd, secondsLeft: core.secondsLeft })}

      <CenterPlayIcon
        isAd={isAd}
        playing={playing}
        centerIcon={core.centerIcon}
        onToggle={core.togglePlay}
      />
      <SkipFlash skipFlash={core.skipFlash} isMobile={isMobile} />

      <AdOverlay adManager={adManager} showControls={show} compact={isMobile} />

      <AnimatePresence>
        {show && (
          <PlayerControls
            isMobile={isMobile}
            onActivity={resetTimer}
            transport={{
              playing,
              isAd,
              adsReady: adManager.adsReady,
              onTogglePlay: core.togglePlay,
              onSkip: core.skipBy,
            }}
            volume={{
              muted: core.muted,
              vol: core.vol,
              onToggleMute: () => core.setMuted((m) => !m),
              onChange: (v) => {
                core.setVol(v);
                if (v > 0) core.setMuted(false);
              },
            }}
            time={{ curSec, totalSec: core.totalSec }}
            seekbar={{
              progress: displayProgress,
              buffered: core.buffered,
              onSeek: core.seekToRatio,
            }}
            subtitles={{
              list: subs.subtitles,
              selId: subs.selSubId,
              loading: subs.loading,
              onSelect: subs.selectSubtitle,
            }}
            speed={{ rate: core.playbackRate, onSelect: core.setPlaybackRate }}
            quality={{
              levels: core.levels,
              level: core.level,
              autoHeight: core.autoHeight,
              onSelect: core.setLevel,
            }}
            fullscreen={{ active: isFullscreen || isFakeFullscreen, onToggle: toggleFullscreen }}
            menu={{ open: openMenu, toggle: toggleMenu, close: closeMenu }}
          />
        )}
      </AnimatePresence>

      {devtoolsOpen && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 100,
            background: "#000",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: 24,
          }}
        >
          Vui lòng đóng công cụ dành cho nhà phát triển để tiếp tục xem.
        </div>
      )}

      <ResumePrompt
        open={promptOpen}
        seconds={resumeOffer}
        onResume={chooseResume}
        onRestart={chooseRestart}
      />
    </div>
  );
}
