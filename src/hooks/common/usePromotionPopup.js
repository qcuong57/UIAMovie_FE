// src/hooks/common/usePromotionPopup.js
// Quyết định HIỆN campaign nào và KHI NÀO. Không có UI.
import { useCallback, useEffect, useRef, useState } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';
import { getPopupCampaigns, trackPromoEvent } from '../../services/promotionService';
import { promotionFrequency as freq } from '../../utils/promotionFrequencyManager';
import { selectBanners, matchesTargetPages } from '../../utils/bannerTargeting';

const PLAYER_ROUTES = ['/movie/:id', '/tvshow/:id']; // trang xem phim (khớp AppRouter); /info KHÔNG phải player
export const isPlayerPath = (p) => PLAYER_ROUTES.some((path) => matchPath({ path, end: true }, p));
export const isInternalUrl = (u) => typeof u === 'string' && u.startsWith('/') && !u.startsWith('//');

const MOBILE_QUERY = '(max-width: 767px)';
const isMobileViewport = () => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches;

const cld = (u, w) => (u?.includes('res.cloudinary.com') && u.includes('/upload/')
  ? u.replace('/upload/', `/upload/f_auto,q_auto,c_limit,w_${w}/`) : u);

// ── "Cổng" chờ trang tải xong ────────────────────────────────────────────────
// Router gọi popupGate.hold() khi đang hiện màn hình loading (Suspense fallback); popup không hiện trong lúc đó
// và đợi thêm SETTLE_MS sau khi cổng mở để nội dung kịp hiện ra.
const SETTLE_MS = 600;
const RETRY_MS = 500;
export const popupGate = {
  holds: 0,
  freeAt: 0,
  subs: new Set(),
  hold() {
    popupGate.holds += 1;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      popupGate.holds = Math.max(0, popupGate.holds - 1);
      if (popupGate.holds === 0) { popupGate.freeAt = Date.now(); popupGate.subs.forEach((f) => f()); }
    };
  },
  subscribe(f) { popupGate.subs.add(f); return () => popupGate.subs.delete(f); },
};
// Trang đang bị khoá cuộn bởi thứ khác (intro, modal...) → chưa hiện
const scrollLocked = () => typeof document !== 'undefined'
  && (document.body.style.overflow === 'hidden' || document.documentElement.style.overflow === 'hidden');

let entryAt = null;          // mốc trang tải xong (window load) của phiên: delay tính từ đây, chuyển trang không đếm lại
const brokenIds = new Set(); // campaign có ảnh lỗi → bỏ qua trong phiên

function preload(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(true)); };
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

function buildView(b) {
  const mobile = isMobileViewport() && !!b.mobileImageUrl;
  const w = mobile ? b.mobileImageWidth : b.imageWidth;
  const h = mobile ? b.mobileImageHeight : b.imageHeight;
  return {
    imageSrc: cld(mobile ? b.mobileImageUrl : b.imageUrl, mobile ? 900 : 1080),
    ratio: w && h ? `${w} / ${h}` : '1 / 1',
  };
}

function candidatesFor(list, pathname) {
  // device + A/B (ổn định trong phiên) trước, rồi mới lọc trang → nhóm A/B không đổi theo trang
  const base = selectBanners(list, { isMobile: isMobileViewport(), placement: 'Popup' });
  return base.filter((b) => matchesTargetPages(b.targetPages, pathname));
}

export default function usePromotionPopup() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [active, setActive] = useState(null); // { token, campaign, imageSrc, ratio }
  const [tick, setTick] = useState(0);
  const activeRef = useRef(null);
  const presentedRef = useRef(null); // { token, shownAt, closed }
  activeRef.current = active;

  // Cổng loading mở lại → xét lại
  useEffect(() => popupGate.subscribe(() => setTick((t) => t + 1)), []);

  // Tab khác ghi storage → xét lại (đọc lại trước khi hiện)
  useEffect(() => freq.subscribe(() => setTick((t) => t + 1)), []);

  // Đang hiện mà vào trang xem phim → gỡ ngay (không ghi thêm event)
  useEffect(() => { if (active && isPlayerPath(pathname)) setActive(null); }, [active, pathname]);

  useEffect(() => {
    // Chưa tải xong trang (ảnh, font, script) → chờ sự kiện load; mốc tính delay bắt đầu từ lúc tải xong
    if (document.readyState !== 'complete') {
      const onLoad = () => setTick((t) => t + 1);
      window.addEventListener('load', onLoad, { once: true });
      return () => window.removeEventListener('load', onLoad);
    }
    if (entryAt == null) entryAt = Date.now();
    if (active || isPlayerPath(pathname) || freq.isSessionUsed()) return undefined;

    let cancelled = false;
    let timer = null;
    let delayMs = 0;

    const pickFresh = async () => {
      const list = await getPopupCampaigns();
      if (cancelled) return null;
      freq.pruneStale(list.map((b) => b.id));
      return freq.pickCampaign(candidatesFor(list, pathname), { exclude: brokenIds });
    };

    const present = async () => {
      timer = null;
      if (cancelled || document.visibilityState !== 'visible') return;
      // Đang loading / bị khoá cuộn → chưa hiện; cổng mở sẽ tự xét lại, khoá cuộn thì thử lại sau ít phút
      if (popupGate.holds > 0) return;
      if (scrollLocked()) { timer = setTimeout(present, RETRY_MS); return; }
      const settle = popupGate.freeAt + SETTLE_MS - Date.now();
      if (settle > 0) { timer = setTimeout(present, settle); return; }
      const b = await pickFresh();
      if (!b || cancelled) return;
      const wait = entryAt + (b.displayDelaySeconds ?? 0) * 1000 - Date.now();
      if (wait > 50) { timer = setTimeout(present, wait); return; }
      const view = buildView(b);
      const ok = await preload(view.imageSrc);
      if (cancelled) return;
      if (!ok) { brokenIds.add(b.id); setTick((t) => t + 1); return; } // ảnh lỗi: không hiện, không ghi impression
      if (document.visibilityState !== 'visible' || isPlayerPath(pathname) || freq.isSessionUsed()) return;
      if (popupGate.holds > 0 || scrollLocked()) { setTick((t) => t + 1); return; } // trong lúc tải ảnh, trang lại loading
      setActive({ token: `${b.id}:${Date.now()}`, campaign: b, ...view });
    };

    const schedule = () => {
      clearTimeout(timer); timer = null;
      if (cancelled || document.visibilityState !== 'visible') return; // chờ tab hiện lại
      timer = setTimeout(present, Math.max(0, entryAt + delayMs - Date.now()));
    };

    (async () => {
      const first = await pickFresh();
      if (!first || cancelled) return;
      delayMs = (first.displayDelaySeconds ?? 0) * 1000;
      document.addEventListener('visibilitychange', schedule);
      schedule();
    })();

    return () => { cancelled = true; clearTimeout(timer); document.removeEventListener('visibilitychange', schedule); };
  }, [pathname, active, tick]);

  /** Popup đã thực sự hiện (sau khi animation vào bắt đầu): ghi storage rồi mới gửi `view`. */
  const onPresented = useCallback(() => {
    const cur = activeRef.current;
    if (!cur || presentedRef.current?.token === cur.token) return; // chống StrictMode / gọi đôi
    const shownAt = freq.claimShow(cur.campaign, Date.now());
    if (shownAt == null) { presentedRef.current = { token: cur.token, closed: true }; setActive(null); return; }
    presentedRef.current = { token: cur.token, shownAt, closed: false };
    trackPromoEvent('view', cur.campaign.id, shownAt);
  }, []);

  const settle = (kind) => {
    const p = presentedRef.current; const cur = activeRef.current;
    if (!p || p.closed || !cur || p.token !== cur.token) return null;
    p.closed = true; // dismiss/click chỉ một lần cho mỗi lần hiện
    const b = cur.campaign; const now = Date.now();
    if (kind === 'dismiss') { freq.recordDismiss(b, now); trackPromoEvent('dismiss', b.id, p.shownAt); }
    else { freq.recordInteraction(b, now); trackPromoEvent('click', b.id, p.shownAt); }
    return { b, p };
  };

  const onDismiss = useCallback(() => { settle('dismiss'); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onCta = useCallback((e) => {
    const s = settle('click');
    if (!s) return;
    const url = s.b.linkUrl;
    const internal = isInternalUrl(url);
    // Link ngoài: conversion ngay sau click. Link nội bộ: trang đích tự gửi (useBannerConversion).
    if (!internal) trackPromoEvent('conversion', s.b.id, s.p.shownAt);
    const plain = !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0);
    if (internal && !s.b.openInNewTab && plain) { e.preventDefault(); navigate(url); }
  }, [navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  const onExited = useCallback(() => setActive(null), []);

  return { active, onPresented, onDismiss, onCta, onExited };
}