// src/hooks/useAdManager.js
// Quảng cáo dùng chung cho MovieVideoPlayer / EpisodeVideoPlayer.
//
// KIẾN TRÚC SINGLE-VIDEO: ad và phim phát trên CÙNG một <video> (videoRef).
// Vào ad break: swap v.src = ad.videoUrl. Hết break: trả nguồn phim, seek về vị trí cũ, play tiếp.
//
// Lịch quảng cáo lấy từ BE (Fixed hoặc Random). Ở chế độ Random BE chia mid-roll theo % của thời lượng
// được gửi lên; hook quy đổi các offset đó sang thời lượng THẬT của video (offset × thật / đã gửi), nên
// video 2 phút hay 2 tiếng đều được chia đúng tỉ lệ dù số gửi lên có lệch.
//   durationSeconds          thời lượng THẬT do <video> báo — ưu tiên
//   (Lịch quảng cáo nay do play session của server chốt; thời lượng dựng lịch = session.data.planDurationSeconds.)
//                            mà <video> chưa báo. Số thật về muộn thì CHỈ quy đổi offset, không lấy lại lịch
//                            (tránh bốc ngẫu nhiên lần nữa giữa chừng).
//
// Quy ước với player:
//   (a) gọi tryStartPreRoll() ĐỒNG BỘ trong gesture của lần Play đầu (iOS)
//   (b) bỏ qua logic của phim khi isAdPlayingRef.current === true (canplay/timeupdate/pause/ended)
//   (c) gọi triggerPostRoll() khi phim hết; true = đang phát post-roll
//   (d) đăng ký beforeAdRef.current = () => tháo hls.js, hook gọi nó TRƯỚC khi đổi src sang ad

import { useState, useEffect, useRef, useCallback } from "react";
import playSessionService from "../../services/playSessionService";

const AD_RETRIES = 2; // nạp lại 1 ad khi lỗi/kẹt; hết mức này thì CHẶN phim (không nhảy sang phim)
const COMPLETE_RETRY_EXTRA_SEC = 5; // báo ad xong bị server từ chối vì quá sớm → thử lại mỗi 1s, tối đa (thời lượng ad + chừng này)
const COMPLETE_TRANSIENT_RETRY_MS = 2000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const AD_STALL_TIMEOUT_MS = 15000; // ad chưa chạy được giây nào sau mức này = kẹt → nạp lại (mạng tiệm net chậm nên để rộng)
const MIDROLL_LATE_TOLERANCE_SEC = 5; // quá offset hơn mức này = đã bị bỏ lỡ (resume/seek) → không phát

const PHASE = { PRE: "preroll", MID: "midroll", POST: "postroll" };
const keyOf = (ad) => ad.slotId ?? ad.adId;

// Log chẩn đoán: localStorage.setItem("debugAds","1") trong Console rồi tải lại trang.
const log = (...args) => {
  try {
    if (localStorage.getItem("debugAds")) console.info("[ads]", ...args);
  } catch {
    /* ignore */
  }
};

const IDLE_AD_UI = { progress: 0, timeLeft: 0, skippable: false, skipCountdown: 0 };

export function useAdManager({
  session, // usePlaySession(): { status, data, error, restart } — lịch quảng cáo do SERVER chốt
  videoRef,
  contentUrl,
  useMse = false, // hls.js đang quản lý nguồn phim
  resumeSeconds = 0, // vị trí resume (seek lại sau pre-roll)
  durationSeconds = 0, // thời lượng THẬT do <video> báo (0 = chưa biết) → quy đổi offset mid-roll
  onPreRollDone, // pre-roll xong mà chưa có link phim → player đi xin link
  onPostRollEnd, // post-roll phát xong (player lưu 100% / hiện next-episode)
}) {
  // ── Lịch quảng cáo đến từ play session, hook không tự gọi API nữa ──
  const allAds = session?.status === "ready" ? (session.data?.ads ?? null) : null;
  const sessionId = session?.data?.playSessionId ?? null;
  const planDuration = session?.data?.planDurationSeconds ?? 0; // thời lượng server dùng để dựng lịch

  // ── State (chỉ để render UI) ─────────────────────────────────
  const [currentAd, setCurrentAd] = useState(null);
  const [adUi, setAdUi] = useState(IDLE_AD_UI);
  // Lỗi khiến KHÔNG được phát phim: "playback" (ad không chạy) | "hidden" (overlay bị ẩn). Lỗi lấy lịch = session.status "error".
  const [adError, setAdError] = useState(null);
  const [adAttempt, setAdAttempt] = useState(0); // đổi → gắn lại listener/watchdog cho lần nạp lại ad
  // ── Ref: trạng thái điều khiển, đọc đồng bộ trong listener ───
  const isAdPlayingRef = useRef(false); // true suốt ad break (kể cả giữa 2 ad liên tiếp)
  const queueRef = useRef([]); // các ad còn lại trong break
  const phaseRef = useRef(null);
  const mainResumeTimeRef = useRef(0);
  const allAdsRef = useRef(null);
  const preRollFiredRef = useRef(false);
  const postRollFiredRef = useRef(false);
  const midRollFiredRef = useRef(new Set());
  const beforeAdRef = useRef(null); // core đăng ký: tháo hls.js trước khi swap src sang ad
  const adRetriesRef = useRef(0);
  const currentAdRef = useRef(null);
  const sessionIdRef = useRef(null);
  sessionIdRef.current = sessionId;

  // Báo start/complete lên server theo THỨ TỰ (ad sau chỉ được start khi ad trước đã complete).
  // Server đo thời gian thật giữa hai lần báo; báo xong quá sớm → 409 TOO_EARLY → chờ rồi báo lại.
  const reportChain = useRef(Promise.resolve());
  const report = useCallback((job) => {
    reportChain.current = reportChain.current.then(job).catch(() => {});
    return reportChain.current;
  }, []);
  const reportStart = useCallback(
    (ad) => {
      const sid = sessionIdRef.current;
      if (!sid || !ad?.grantRef) return;
      report(() => playSessionService.adStarted(sid, ad.grantRef));
    },
    [report],
  );
  const reportComplete = useCallback(
    async (ad) => {
      const sid = sessionIdRef.current;
      if (!sid || !ad?.grantRef) throw new Error("Missing play session or ad grant reference");
      await reportChain.current;
      const maxTries = (ad.durationSeconds || 0) + COMPLETE_RETRY_EXTRA_SEC;
      let tooEarlyTries = 0;
      while (sessionIdRef.current === sid) {
        try {
          await playSessionService.adCompleted(sid, ad.grantRef);
          return;
        } catch (e) {
          const status = e?.response?.status;
          const code = e?.response?.data?.code;
          if (status === 409 && code === "TOO_EARLY") {
            if (tooEarlyTries >= maxTries) throw e;
            tooEarlyTries += 1;
            await wait(1000);
            continue;
          }
          if (!status || status >= 500) {
            await wait(COMPLETE_TRANSIENT_RETRY_MS);
            continue;
          }
          throw e;
        }
      }
      throw new Error("Play session changed before ad completion was confirmed");
    },
    [],
  );

  // Giá trị mới nhất cho callback ổn định (không phải khai báo từng ref + effect đồng bộ)
  const latest = useRef({});
  latest.current = { contentUrl, useMse, resumeSeconds, onPostRollEnd, onPreRollDone };

  allAdsRef.current = allAds;

  // Đổi session (đổi nội dung / mở lại session) → reset toàn bộ trạng thái đã phát
  useEffect(() => {
    preRollFiredRef.current = false;
    postRollFiredRef.current = false;
    midRollFiredRef.current = new Set();
    currentAdRef.current = null;
    setAdError(null);
    log("play session", sessionId, {
      pre: allAds?.preRoll?.length,
      mid: allAds?.midRoll?.length,
      post: allAds?.postRoll?.length,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // Hệ số quy đổi offset BE (theo thời lượng server dùng) → thời lượng thật. 1 khi chưa biết số thật hoặc đã khớp.
  const midScale = durationSeconds > 0 && planDuration > 0 ? durationSeconds / planDuration : 1;
  const midScaleRef = useRef(1);
  midScaleRef.current = midScale;

  // ── Phát 1 ad trên videoRef ──────────────────────────────────
  // play() phải gọi đồng bộ ngay sau load() để còn nằm trong user gesture (iOS).
  const playAdOnVideo = useCallback(
    (ad) => {
      const v = videoRef.current;
      if (!v) return false;
      isAdPlayingRef.current = true;
      currentAdRef.current = ad;
      reportStart(ad);
      setCurrentAd(ad);
      setAdUi({
        progress: 0,
        timeLeft: ad.durationSeconds ?? 0,
        skippable: (ad.skipAfterSeconds ?? Infinity) <= 0,
        skipCountdown: ad.skipAfterSeconds ?? 0,
      });

      // MSE: tháo hls.js (đồng bộ) TRƯỚC khi đổi src, nếu không MediaSource còn mở sẽ tranh <video>
      if (latest.current.useMse) beforeAdRef.current?.();

      v.pause();
      v.src = ad.videoUrl;
      v.currentTime = 0;
      v.load();
      log("phát ad", ad.videoUrl);
      v.play().catch((e) => log("ad play() bị từ chối", e?.name, e?.message));
      return true;
    },
    [videoRef],
  );

  const startBreak = useCallback(
    (ads, phase, resumeAt = 0) => {
      const [first, ...rest] = (ads ?? []).filter((a) => a?.videoUrl);
      if (!first) return false;
      queueRef.current = rest;
      adRetriesRef.current = 0;
      phaseRef.current = phase;
      mainResumeTimeRef.current = resumeAt;
      return playAdOnVideo(first);
    },
    [playAdOnVideo],
  );

  // ── Hết break → trả video về phim ────────────────────────────
  const resumeContent = useCallback(() => {
    const v = videoRef.current;
    const phase = phaseRef.current;
    phaseRef.current = null;
    queueRef.current = [];
    isAdPlayingRef.current = false;
    setCurrentAd(null);
    setAdUi(IDLE_AD_UI);
    const { useMse: mse, contentUrl: url, resumeSeconds: resumeAt, onPostRollEnd: onPostEnd } = latest.current;

    // Pre-roll xong mà CHƯA có link phim (server chỉ cấp link sau khi pre-roll được báo xong):
    // nhả <video>, đợi báo cáo cuối cùng tới server rồi mới để player đi xin link.
    if (phase === PHASE.PRE && !url) {
      if (v) {
        v.removeAttribute("src");
        v.load();
      }
      reportChain.current.then(() => latest.current.onPreRollDone?.());
      return;
    }

    if (!v) return;

    // MSE: KHÔNG đặt src m3u8 (Chrome có thể tự phát native song song với hls.js → 2 nguồn tranh nhau);
    // useHlsSource tự attachMedia lại khi isAd = false, và loadedmetadata bên dưới bắn khi stream sẵn sàng.
    // Native (iOS) / MP4: đặt lại src.
    if (!mse) {
      if (url) v.src = url;
      v.load();
    }
    v.addEventListener(
      "loadedmetadata",
      () => {
        if (phase === PHASE.POST) {
          // Phim đã hết từ trước post-roll: đưa về cuối, KHÔNG play lại
          if (Number.isFinite(v.duration)) v.currentTime = v.duration;
          onPostEnd?.();
          return;
        }
        if (phase === PHASE.MID) v.currentTime = mainResumeTimeRef.current;
        else if (phase === PHASE.PRE && resumeAt > 0) v.currentTime = resumeAt; // load() đã đưa về 0
        v.play().catch(() => {});
      },
      { once: true },
    );
  }, [videoRef]);

  // Ad kết thúc / bị skip / lỗi → ad kế tiếp hoặc quay về phim
  const advance = useCallback(async () => {
    if (!isAdPlayingRef.current) return;
    const completedAd = currentAdRef.current;
    try {
      await reportComplete(completedAd);
    } catch (error) {
      const status = error?.response?.status;
      setAdError(status === 400 || status === 403 || status === 410 ? "completion-fatal" : "completion");
      return;
    }
    if (!isAdPlayingRef.current || currentAdRef.current !== completedAd) return;
    const next = queueRef.current.shift();
    if (next) {
      adRetriesRef.current = 0;
      playAdOnVideo(next);
    } else resumeContent();
  }, [playAdOnVideo, reportComplete, resumeContent]);

  // Ad lỗi / kẹt → nạp lại tối đa AD_RETRIES lần; vẫn hỏng thì CHẶN (không nhảy sang phim).
  // Ad bị extension chặn URL cũng rơi vào đây.
  const failAd = useCallback(
    (ad, why) => {
      if (!isAdPlayingRef.current) return;
      if (adRetriesRef.current < AD_RETRIES) {
        adRetriesRef.current += 1;
        log("ad lỗi → nạp lại", adRetriesRef.current, why);
        playAdOnVideo(ad);
        setAdAttempt((n) => n + 1); // currentAd không đổi → ép effect bên dưới chạy lại
        return;
      }
      log("ad lỗi hẳn → chặn", why);
      videoRef.current?.pause();
      setAdError("playback");
    },
    [playAdOnVideo, videoRef],
  );

  // ── Listener trên videoRef, chỉ tồn tại khi đang có ad ───────
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !currentAd) return undefined;

    let dead = false;
    let failed = false;
    // Trì hoãn 1 tick để listener "ended" của player vẫn thấy isAdPlayingRef = true và bỏ qua
    let advanceTimer;
    const advanceLater = () => {
      clearTimeout(advanceTimer);
      advanceTimer = setTimeout(() => advance(), 0);
    };
    const fail = (why) => {
      if (failed) return; // error + watchdog cùng bắn → chỉ tính 1 lần
      failed = true;
      setTimeout(() => !dead && failAd(currentAd, why), 600);
    };

    if (v.error) {
      log("video ad LỖI code", v.error.code, v.currentSrc);
      fail("error");
      return () => {
        dead = true;
      };
    }

    const onError = () => {
      log("video ad LỖI code", v.error?.code, v.currentSrc);
      fail("error");
    };
    const onTime = () => {
      const total = currentAd.durationSeconds || v.duration || 1;
      const elapsed = v.currentTime;
      setAdUi((prev) => {
        const next = {
          ...prev,
          progress: Math.min(100, (elapsed / total) * 100),
          timeLeft: Math.max(0, Math.ceil(total - elapsed)),
        };
        if (currentAd.skipAfterSeconds != null) {
          next.skipCountdown = Math.max(0, Math.ceil(currentAd.skipAfterSeconds - elapsed));
          if (elapsed >= currentAd.skipAfterSeconds) next.skippable = true;
        }
        return next;
      });
    };

    // Watchdog: ad chưa chạy được giây nào → nạp lại (không đụng ad đang chạy bình thường)
    const stall = setTimeout(() => {
      if (v.currentTime > 0) return;
      log("ad kẹt", v.currentSrc, v.readyState);
      fail("stall");
    }, AD_STALL_TIMEOUT_MS);

    v.addEventListener("timeupdate", onTime);
    v.addEventListener("ended", advanceLater);
    v.addEventListener("error", onError);
    return () => {
      dead = true;
      clearTimeout(advanceTimer);
      clearTimeout(stall);
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("ended", advanceLater);
      v.removeEventListener("error", onError);
    };
  }, [currentAd, advance, failAd, adAttempt, videoRef]);

  // ── Pre-roll: player gọi đồng bộ trong gesture của lần Play đầu ──
  const tryStartPreRoll = useCallback(() => {
    if (preRollFiredRef.current) return false;
    preRollFiredRef.current = true;
    const ads = allAdsRef.current;
    log("tryStartPreRoll", { adsLoaded: !!ads, count: ads?.preRoll?.length ?? 0 });
    return startBreak(ads?.preRoll, PHASE.PRE);
  }, [startBreak]);

  // ── Mid-roll ─────────────────────────────────────────────────
  // Offset BE chia theo % của `planDuration`; × midScale để ra giây trên video thật.
  // Resume/seek vượt qua offset → coi như đã bỏ lỡ, KHÔNG phát dồn.
  // hasVideo: <video> chỉ mount khi đã có link phát; thiếu dep này listener có thể không bao giờ gắn.
  const hasVideo = !!contentUrl;
  useEffect(() => {
    const midRoll = allAds?.midRoll;
    if (!midRoll?.length || !hasVideo) return undefined;
    const v = videoRef.current;
    if (!v) return undefined;

    const atOf = (ad) => (ad.midRollOffsetSeconds == null ? null : ad.midRollOffsetSeconds * midScale);

    const markPassed = () => {
      if (isAdPlayingRef.current) return;
      const t = v.currentTime;
      midRoll.forEach((ad) => {
        const at = atOf(ad);
        if (at != null && t >= at) midRollFiredRef.current.add(keyOf(ad));
      });
    };
    const onTime = () => {
      if (isAdPlayingRef.current || v.seeking) return;
      const t = v.currentTime;
      const due = midRoll.filter((ad) => {
        const at = atOf(ad);
        return at != null && t >= at && !midRollFiredRef.current.has(keyOf(ad));
      });
      if (!due.length) return;
      due.forEach((ad) => midRollFiredRef.current.add(keyOf(ad)));
      // Chỉ phát ad vừa tới; ad đã trôi xa (resume/seek) bị bỏ qua
      const fresh = due.filter((ad) => t - atOf(ad) <= MIDROLL_LATE_TOLERANCE_SEC);
      log("midroll", { t, scale: midScale, due: due.length, fresh: fresh.length });
      if (fresh.length) startBreak(fresh, PHASE.MID, t);
    };

    log("mid-roll (giây trên video thật)", midRoll.map((ad) => Math.round(atOf(ad) ?? -1)));
    markPassed();
    v.addEventListener("seeked", markPassed);
    v.addEventListener("timeupdate", onTime);
    return () => {
      v.removeEventListener("seeked", markPassed);
      v.removeEventListener("timeupdate", onTime);
    };
  }, [allAds, hasVideo, midScale, startBreak, videoRef]);

  // ── Post-roll: gọi từ onEnded của phim ───────────────────────
  const triggerPostRoll = useCallback(() => {
    if (postRollFiredRef.current) return false;
    postRollFiredRef.current = true;
    const ads = allAdsRef.current;
    log("triggerPostRoll", { count: ads?.postRoll?.length ?? 0 });
    return startBreak(ads?.postRoll, PHASE.POST);
  }, [startBreak]);

  const skipAd = useCallback(() => {
    if (adError) return;
    if (adUi.skippable) advance();
  }, [adError, adUi.skippable, advance]);

  // AdOverlay gọi khi phát hiện overlay bị ẩn / gỡ khỏi DOM (extension chặn quảng cáo) → dừng phim
  const reportOverlayHidden = useCallback(() => {
    if (!isAdPlayingRef.current) return;
    log("overlay bị ẩn → chặn");
    videoRef.current?.pause();
    setAdError((e) => e ?? "hidden");
  }, [videoRef]);

  // Nút "Thử lại" trong màn chặn (chạy trong user gesture nên play() được phép)
  const retryAds = useCallback(() => {
    if (session?.status === "error") {
      session.restart();
    } else if (adError === "playback" && currentAd) {
      adRetriesRef.current = 0;
      setAdError(null);
      playAdOnVideo(currentAd);
      setAdAttempt((n) => n + 1);
    } else if (adError === "completion") {
      setAdError(null);
      advance();
    } else if (adError === "hidden") {
      setAdError(null);
      videoRef.current?.play().catch(() => {});
    }
  }, [session, adError, currentAd, playAdOnVideo, videoRef, advance]);

  return {
    isAdPlayingRef,
    beforeAdRef,
    currentAd,
    adProgress: adUi.progress,
    adTimeLeft: adUi.timeLeft,
    adSkippable: adUi.skippable,
    adSkipCountdown: adUi.skipCountdown,
    adError: session?.status === "error" ? "fetch" : adError, // null | "fetch" | "playback" | "hidden" — != null thì phải hiện màn chặn
    midScaleRef, // hệ số quy đổi thời lượng thật → thang của server (dùng khi gửi vị trí heartbeat)
    retryAds,
    reportOverlayHidden,
    // Sẵn sàng cho user bấm Play: premium, hoặc lịch đã lấy xong (thành công / rỗng). Lỗi mạng KHÔNG còn mở khoá.
    adsReady: session?.status === "ready",
    tryStartPreRoll,
    triggerPostRoll,
    skipAd,
  };
}
