// src/utils/promotionFrequencyManager.js
// Quản lý tần suất hiện Promotion Popup. MODULE THUẦN: không import React, không đụng DOM trực tiếp
// (storage + đồng hồ được truyền vào qua createFrequencyManager → dễ test bằng storage giả).
//
// LocalStorage, một key duy nhất, có version:
//   { v: 1, campaigns: { [campaignId]: { lastShownAt, nextShowAt, viewCount } }, globalNextShowAt }
//
// Cách chọn globalNextShowAt:
//   • Chỉ được đặt khi một popup THỰC SỰ hiện: globalNextShowAt = now + GLOBAL_MIN_GAP_MS (30 phút).
//   • Mục đích duy nhất: chống "dồn popup" (mở tab mới / phiên mới liên tiếp thấy popup ngay).
//   • dismiss / click KHÔNG đụng tới nó, chỉ cập nhật nextShowAt của ĐÚNG campaign đó
//     → đóng campaign A không bao giờ khoá campaign B quá 30 phút; cooldown dài hạn nằm ở từng campaign.

export const STORAGE_KEY = 'uiamovie.promo.v1';
export const SESSION_KEY = 'uiamovie.promo.session';
export const SCHEMA_VERSION = 1;

export const GLOBAL_MIN_GAP_MS = 30 * 60 * 1000;      // hằng số FE: khoảng nghỉ ngắn giữa 2 popup bất kỳ
export const STALE_STATE_MS = 30 * 24 * 3600 * 1000;  // dọn state campaign không còn trong API sau 30 ngày
const HOUR_MS = 3600 * 1000;
const MAX_FUTURE_MS = (8760 + 24) * HOUR_MS;          // cooldown tối đa BE cho phép = 8760 giờ
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const ID_RE = /^[0-9a-zA-Z-]{8,64}$/;                 // chặn khoá lạ như "__proto__"

const emptyState = () => ({ v: SCHEMA_VERSION, campaigns: {}, globalNextShowAt: 0 });

const isTs = (n, now, max = MAX_FUTURE_MS) => Number.isFinite(n) && n >= 0 && n <= now + max;
const isCount = (n) => Number.isInteger(n) && n >= 0 && n <= 1_000_000;

/** Kiểm tra schema + timestamp; trả state sạch hoặc null nếu hỏng hẳn. Mục hỏng lẻ tẻ bị bỏ riêng. */
export function sanitizeState(raw, now) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.v !== SCHEMA_VERSION) return null;
  if (!raw.campaigns || typeof raw.campaigns !== 'object' || Array.isArray(raw.campaigns)) return null;
  const out = emptyState();
  out.globalNextShowAt = isTs(raw.globalNextShowAt, now) ? raw.globalNextShowAt : 0;
  Object.entries(raw.campaigns).forEach(([id, c]) => {
    if (!ID_RE.test(id) || !c || typeof c !== 'object') return;
    if (!isTs(c.lastShownAt, now, CLOCK_SKEW_MS) || !isTs(c.nextShowAt, now) || !isCount(c.viewCount)) return;
    out.campaigns[id] = { lastShownAt: c.lastShownAt, nextShowAt: c.nextShowAt, viewCount: c.viewCount };
  });
  return out;
}

/**
 * Một campaign có được hiện không (chưa tính cờ phiên và globalNextShowAt):
 *   now >= nextShowAt  VÀ  (maxShows == null HOẶC viewCount < maxShows)
 *   VÀ (nếu có showIntervalHours > 0: now - lastShownAt >= showIntervalHours)
 */
export function isCampaignEligible(state, campaign, now) {
  const c = state.campaigns[campaign.id];
  if (!c) return true; // campaign mới → xét độc lập
  if (now < c.nextShowAt) return false;
  if (campaign.maxShows != null && c.viewCount >= campaign.maxShows) return false;
  if (campaign.showIntervalHours > 0 && c.lastShownAt > 0 && now - c.lastShownAt < campaign.showIntervalHours * HOUR_MS) return false;
  return true;
}

const hoursToMs = (h) => (Number.isFinite(h) && h > 0 ? h * HOUR_MS : 0); // 0 giờ = không ẩn

export function createFrequencyManager({
  getLocal = () => window.localStorage,
  getSession = () => window.sessionStorage,
  clock = () => Date.now(),
} = {}) {
  let memState = emptyState(); // bản sao trong bộ nhớ (fallback khi storage không ghi được)
  let persisted = true;        // lần ghi gần nhất có thành công không
  let memSessionUsed = false;

  function load(now = clock()) {
    if (!persisted) return memState;
    try {
      const raw = getLocal().getItem(STORAGE_KEY);
      if (raw == null) { memState = emptyState(); return memState; }
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch { parsed = null; }
      const clean = sanitizeState(parsed, now);
      if (!clean) { // JSON hỏng / sai schema → reset về rỗng
        memState = emptyState();
        try { getLocal().removeItem(STORAGE_KEY); } catch { /* bỏ qua */ }
        return memState;
      }
      memState = clean;
      return memState;
    } catch {
      return memState; // storage bị chặn khi đọc → dùng bản trong bộ nhớ
    }
  }

  function save(state) {
    memState = state;
    try {
      getLocal().setItem(STORAGE_KEY, JSON.stringify(state));
      persisted = true;
    } catch {
      persisted = false; // quota / private mode → giữ in-memory, không hiện lặp trong phiên
    }
  }

  // ── Cờ "đã hiện popup trong phiên này" (sessionStorage + biến module) ──
  function isSessionUsed() {
    if (memSessionUsed) return true;
    try { return getSession().getItem(SESSION_KEY) === '1'; } catch { return false; }
  }
  function markSessionUsed() {
    memSessionUsed = true;
    try { getSession().setItem(SESSION_KEY, '1'); } catch { /* đã có biến module */ }
  }

  /** Campaign ĐẦU TIÊN (theo thứ tự ưu tiên của API) đủ điều kiện, hoặc null. */
  function pickCampaign(candidates, { exclude, now = clock() } = {}) {
    if (!Array.isArray(candidates) || candidates.length === 0) return null;
    if (isSessionUsed()) return null;
    const state = load(now);
    if (now < state.globalNextShowAt) return null;
    return candidates.find((b) => b?.id && !exclude?.has(b.id) && isCampaignEligible(state, b, now)) ?? null;
  }

  /**
   * Gọi khi popup THỰC SỰ hiển thị. Đọc lại storage (tab khác có thể vừa hiện) → nếu vẫn đủ điều kiện thì
   * lastShownAt = now, viewCount += 1, ghi storage. Trả `shownAt`, hoặc null nếu không được hiện nữa.
   * Gọi xong mới gửi event `view`.
   */
  function claimShow(campaign, now = clock()) {
    if (isSessionUsed()) return null;
    const state = load(now);
    if (now < state.globalNextShowAt || !isCampaignEligible(state, campaign, now)) return null;
    const prev = state.campaigns[campaign.id];
    state.campaigns[campaign.id] = { lastShownAt: now, nextShowAt: prev?.nextShowAt ?? 0, viewCount: (prev?.viewCount ?? 0) + 1 };
    state.globalNextShowAt = now + GLOBAL_MIN_GAP_MS;
    save(state);
    markSessionUsed();
    return now;
  }

  function setNextShow(campaign, hours, now) {
    const state = load(now);
    const prev = state.campaigns[campaign.id] ?? { lastShownAt: now, nextShowAt: 0, viewCount: 1 };
    state.campaigns[campaign.id] = { ...prev, nextShowAt: now + hoursToMs(hours) };
    save(state); // chỉ đổi nextShowAt của đúng campaign này
  }
  /** Đóng bằng X / ESC / click nền. */
  const recordDismiss = (campaign, now = clock()) => setNextShow(campaign, campaign.dismissCooldownHours, now);
  /** Bấm CTA. */
  const recordInteraction = (campaign, now = clock()) => setNextShow(campaign, campaign.interactionCooldownHours, now);

  /** Xoá state campaign không còn trong danh sách API và đã quá cũ (> 30 ngày). */
  function pruneStale(activeIds, now = clock()) {
    const state = load(now);
    const keep = new Set(activeIds ?? []);
    let changed = false;
    Object.entries(state.campaigns).forEach(([id, c]) => {
      if (!keep.has(id) && now - c.lastShownAt > STALE_STATE_MS) { delete state.campaigns[id]; changed = true; }
    });
    if (changed) save(state);
  }

  /** Nghe thay đổi từ tab khác. Trả hàm huỷ. */
  function subscribe(cb) {
    if (typeof window === 'undefined') return () => {};
    const onStorage = (e) => { if (e.key === null || e.key === STORAGE_KEY) cb(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }

  return { load, pickCampaign, claimShow, recordDismiss, recordInteraction, pruneStale, subscribe, isSessionUsed };
}

// Instance dùng chung cho app
export const promotionFrequency = createFrequencyManager();