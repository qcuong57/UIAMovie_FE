// src/services/promotionService.js
// (1) Lấy campaign popup (placement Popup) với cache trong bộ nhớ: KHÔNG gọi lại mỗi lần đổi trang.
// (2) Tracking view/click/dismiss/conversion: gom lô, FE tự chống trùng, keepalive cho click/dismiss/conversion.
// Lỗi API → trả [] (êm, không hiện gì) và thử lại sau 1 phút. Cố ý KHÔNG dùng react-query persist
// để popup không bao giờ dựng từ dữ liệu cũ đã lưu ở localStorage.
import bannerService from './bannerService';

const TTL_MS = 5 * 60 * 1000;      // khớp cache server 5 phút
const ERROR_TTL_MS = 60 * 1000;

let cache = { data: null, at: 0, ttl: TTL_MS };
let inflight = null;

export function getPopupCampaigns() {
  if (cache.data && Date.now() - cache.at < cache.ttl) return Promise.resolve(cache.data);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await bannerService.getActive('Popup');
      const list = Array.isArray(res) ? res : (res?.data ?? []);
      cache = { data: Array.isArray(list) ? list : [], at: Date.now(), ttl: TTL_MS };
    } catch {
      cache = { data: [], at: Date.now(), ttl: ERROR_TTL_MS };
    } finally {
      inflight = null;
    }
    return cache.data;
  })();
  return inflight;
}

/** Gọi sau khi admin sửa banner (xem useRefreshBanners) để lần sau lấy dữ liệu mới. */
export function invalidatePopupCampaigns() {
  cache = { data: null, at: 0, ttl: TTL_MS };
}

// ── Tracking ─────────────────────────────────────────────────────────────────
// Mỗi (type, bannerId, key) chỉ gửi 1 lần (key = shownAt của lần hiện, hoặc location.key với conversion).
// view gom lô ~1 giây; pagehide / tab ẩn → xả hàng đợi. Lỗi tracking nuốt hết, không ảnh hưởng UI.
const SID_KEY = 'uiamovie.promo.sid';
const URGENT = new Set(['click', 'dismiss', 'conversion']);
const BATCH_MAX = 20;
const FLUSH_MS = 1000;

const sent = new Set();
const queue = [];
let timer = null;
let memSid = null;
let flushing = false;
let flushOnUnload = false;
let retryTimer = null;
let bannerClickSequence = 0;

export function getSessionId() {
  if (memSid) return memSid;
  try { memSid = sessionStorage.getItem(SID_KEY); } catch { /* bỏ qua */ }
  if (!memSid) {
    memSid = (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`).slice(0, 64);
    try { sessionStorage.setItem(SID_KEY, memSid); } catch { /* bỏ qua */ }
  }
  return memSid;
}

async function flush({ keepalive = false } = {}) {
  clearTimeout(timer); timer = null;
  if (flushing) {
    flushOnUnload ||= keepalive;
    return;
  }
  flushing = true;
  try {
    while (queue.length) {
      const events = queue.splice(0, BATCH_MAX);
      try {
        await bannerService.trackEvents(events, { keepalive });
      } catch {
        queue.unshift(...events);
        break;
      }
    }
  } finally {
    flushing = false;
    if (flushOnUnload && queue.length) {
      flushOnUnload = false;
      queueMicrotask(() => flush({ keepalive: true }));
    } else if (queue.length && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => flush(), 2000);
    }
  }
}

/** @param {'view'|'click'|'dismiss'|'conversion'} type */
export function trackPromoEvent(type, bannerId, key = '') {
  if (!bannerId) return;
  const dedupe = `${type}:${bannerId}:${key}`;
  if (sent.has(dedupe)) return;
  sent.add(dedupe);
  queue.push({ bannerId, type, sessionId: getSessionId() });
  if (URGENT.has(type)) flush({ keepalive: true });
  else if (!timer) timer = setTimeout(() => flush(), FLUSH_MS);
}

/** Track visible banner impressions through the same queue as popup events. */
export function trackBannerView(bannerId) {
  trackPromoEvent('view', bannerId, 'banner-view');
}

/** Track every banner click while keeping repeated clicks distinct. */
export function trackBannerClick(bannerId) {
  bannerClickSequence += 1;
  trackPromoEvent('click', bannerId, `banner-click-${bannerClickSequence}`);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flush({ keepalive: true }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush({ keepalive: true }); });
}
