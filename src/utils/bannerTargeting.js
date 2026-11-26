// src/utils/bannerTargeting.js
// Lọc banner phía người xem: theo thiết bị, theo thể loại phim của trang, và chọn 1 banner cho mỗi nhóm A/B.
// (Đối tượng khách/free/premium, hẹn giờ, điều kiện gói đã được SERVER lọc sẵn.)

const AB_KEY = 'banner_ab_v1';

const readAb = () => {
  try { return JSON.parse(localStorage.getItem(AB_KEY) || '{}'); } catch { return {}; }
};
const writeAb = (o) => {
  try { localStorage.setItem(AB_KEY, JSON.stringify(o)); } catch { /* storage bị chặn → chọn lại mỗi lần, vẫn đúng */ }
};

const norm = (s) => String(s).trim().toLowerCase();
export const parseGenres = (s) => (s ? s.split(',').map(norm).filter(Boolean) : []);

/**
 * @param list      banner server trả về cho 1 vị trí
 * @param isMobile  đang ở màn hình mobile?
 * @param genres    thể loại của trang hiện tại (tên). Không truyền = trang không có thể loại.
 * @param placement dùng để tách bộ nhớ A/B theo vị trí
 */
export function selectBanners(list, { isMobile = false, genres, placement = '' } = {}) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const pageGenres = (genres ?? []).map(norm);

  const eligible = list.filter((b) => {
    const device = b.device ?? 'all';
    if (device === 'mobile' && !isMobile) return false;
    if (device === 'desktop' && isMobile) return false;
    const want = parseGenres(b.targetGenres);
    if (want.length && !want.some((w) => pageGenres.includes(w))) return false; // nhắm thể loại mà trang không khớp → ẩn
    return true;
  });

  // A/B: các banner cùng abGroup → mỗi người chỉ thấy 1 cái (chọn ngẫu nhiên 1 lần rồi nhớ)
  const groups = {};
  eligible.forEach((b) => { if (b.abGroup) (groups[b.abGroup] ||= []).push(b); });
  const abNames = Object.keys(groups).filter((n) => groups[n].length > 1);
  if (abNames.length === 0) return eligible;

  const saved = readAb();
  let changed = false;
  const keep = new Set();
  abNames.forEach((n) => {
    const key = `${placement}:${n}`;
    const arr = groups[n];
    let pick = arr.find((b) => b.id === saved[key]);
    if (!pick) {
      pick = arr[Math.floor(Math.random() * arr.length)];
      saved[key] = pick.id;
      changed = true;
    }
    keep.add(pick.id);
  });
  if (changed) writeAb(saved);

  return eligible.filter((b) => !abNames.includes(b.abGroup) || keep.has(b.id));
}

// ── Popup: khớp targetPages với location.pathname ───────────────────────────
// "/" chỉ khớp đúng trang chủ; mục khác khớp tiền tố tại ranh giới "/" ("/movies" khớp "/movies/abc", KHÔNG khớp "/moviesx"). Trống = mọi trang.
const cleanPath = (p) => { const s = String(p ?? '').trim().toLowerCase(); return s.length > 1 ? s.replace(/\/+$/, '') : s; };

export function matchesTargetPages(targetPages, pathname) {
  const raw = String(targetPages ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (raw.length === 0) return true;
  const path = cleanPath(pathname) || '/';
  return raw.filter((s) => s.startsWith('/')).map(cleanPath).some((it) => (
    it === '/' ? path === '/' : path === it || path.startsWith(`${it}/`)
  ));
}