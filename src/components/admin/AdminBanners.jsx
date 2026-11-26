// src/components/admin/AdminBanners.jsx
// Quản lý banner quảng bá. Cùng khuôn AdminAds: react-query + một biến `dialog` ({ type, banner }).
// Modal tạo/sửa + xoá để chung file cho gọn; tách ra src/components/admin/banners/ nếu muốn.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, RefreshCw, Search, Pencil, Trash2, X, Save, ImageIcon, Link as LinkIcon, Clock, Eye, EyeOff, AlertCircle, BarChart3 } from 'lucide-react';
import { useAdminBanners, useBannerMutations, useRefreshBanners } from '../../hooks/admin/useAdminBanners';
import bannerService from '../../services/bannerService';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from './common/Toast';
import { T, FONT_BODY as FONT, FONT_TITLE, ADMIN_GOOGLE_FONTS } from '../../context/adminTokens';
import { useIsMobile } from '../../hooks/common/useIsMobile';
import { useDebouncedValue } from '../../hooks/common/useDebouncedValue';
import AdminPagination from '../common/AdminPagination';
import { ActionBtn } from './user/ActionBtn';
import ConfirmDeleteModal, { InfoBox, IrreversibleNote } from './common/ConfirmDeleteModal';

const PAGE_SIZE = 15;

const PLACEMENTS = [
  { value: 'HomeHero', label: 'Trang chủ — dưới hero (carousel)' },
  { value: 'HomeMiddle', label: 'Trang chủ — banner giữa' },
  { value: 'PricingPage', label: 'Trang nạp gói / bảng giá' },
  { value: 'PlayerPage', label: 'Trang xem phim' },
  { value: 'Popup', label: 'Popup khuyến mãi (giữa màn hình)' },
  { value: 'MovieDetail', label: 'Trang chi tiết phim' },
  { value: 'Browse', label: 'Trang tìm kiếm / duyệt phim' },
  { value: 'StickyBottom', label: 'Thanh dính đáy (chỉ mobile)' },
];
const placementLabel = (v) => PLACEMENTS.find((p) => p.value === v)?.label ?? v;

// ── Chọn vị trí dạng thẻ (cùng kiểu "Kiểu bố trí" ở Bộ sưu tập) ─────────────
const PLACEMENT_INFO = {
  HomeHero:    { name: 'Dưới hero',       desc: 'Carousel lớn ngay dưới hero trang chủ' },
  HomeMiddle:  { name: 'Giữa trang chủ',  desc: 'Banner ngang giữa các hàng phim' },
  PricingPage: { name: 'Trang bảng giá',  desc: 'Đầu trang nạp gói / bảng giá' },
  PlayerPage:  { name: 'Trang xem phim',  desc: 'Dưới / cạnh trình phát' },
  Popup:       { name: 'Popup khuyến mãi', desc: 'Hộp giữa màn hình, tối đa 1 popup / phiên, có giới hạn tần suất' },
  MovieDetail: { name: 'Chi tiết phim',   desc: 'Dưới thông tin phim ở trang chi tiết' },
  Browse:      { name: 'Tìm kiếm / duyệt', desc: 'Đầu trang tìm kiếm, thể loại, quốc gia' },
  StickyBottom: { name: 'Dính đáy mobile', desc: 'Thanh nhỏ cố định phía dưới, chỉ hiện trên mobile' },
};

const PICKER_CSS = `
.ab-card{transition:border-color .15s,background .15s,transform .15s}
.ab-card:hover{transform:translateY(-1px)}
.ab-card:focus-visible{outline:2px solid ${T.accent};outline-offset:2px}
`;

/** Hình trang web thu nhỏ, đoạn được tô đậm = chỗ banner xuất hiện. */
function PlacementThumb({ placement, active, w = 76 }) {
  const c = active ? T.accent : T.textMuted;
  const f = c + '33';
  const R = (k, x, y, width, h, fill, rx = 1.5) => <rect key={k} x={x} y={y} width={width} height={h} rx={rx} fill={fill} />;
  const cards = (y, h, n = 3) => Array.from({ length: n }, (_, i) => {
    const gap = 2.5;
    const cw = (52 - gap * (n - 1)) / n;
    return R(`c${y}${i}`, 4 + i * (cw + gap), y, cw, h, f);
  });
  const shapes = {
    HomeHero: [R('nav', 4, 3, 52, 3, f), R('hero', 4, 8, 52, 10, f, 2.5), R('hl', 4, 20, 52, 7, c, 2), ...cards(29, 7)],
    HomeMiddle: [R('nav', 4, 3, 52, 3, f), ...cards(8, 6, 4), R('hl', 4, 17, 52, 8, c, 2), ...cards(28, 7, 4)],
    PricingPage: [R('nav', 4, 3, 52, 3, f), R('hl', 4, 8, 52, 7, c, 2), ...cards(18, 17)],
    MovieDetail: [R('nav', 4, 3, 52, 3, f), R('pl', 4, 8, 24, 16, f, 2), R('hl', 4, 27, 52, 7, c, 2), ...cards(18, 7, 4)],
    Browse: [R('nav', 4, 3, 52, 3, f), R('hl', 4, 8, 52, 5, c, 2), ...cards(16, 7, 4), ...cards(28, 7, 4)],
    StickyBottom: [R('nav', 4, 3, 52, 3, f), ...cards(8, 7, 4), R('hl', 4, 30, 52, 4, c, 2), R('bar', 4, 35, 52, 3, f)],
    Popup: [R('nav', 4, 3, 52, 3, f), R('ov', 4, 8, 52, 28, f, 1), R('pop', 21, 11, 18, 18, c, 2)],
    PlayerPage: [
      R('nav', 4, 3, 52, 3, f),
      R('pl', 4, 8, 52, 17, f, 2.5),
      <path key="play" d="M26 13.5 l8 3.5 l-8 3.5 z" fill={c} opacity="0.7" />,
      R('hl', 4, 28, 52, 8, c, 2),
    ],
  };
  return (
    <svg width={w} height={(w * 2) / 3} viewBox="0 0 60 40" aria-hidden="true">
      {shapes[placement] ?? R('x', 4, 8, 52, 24, f, 3)}
    </svg>
  );
}

function PlacementPicker({ value, onChange, rules }) {
  const isMobile = useIsMobile();
  return (
    <div
      role="radiogroup" aria-label="Vị trí hiển thị"
      style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(165px, 1fr))', gap: 8 }}
    >
      {PLACEMENTS.map((p) => {
        const on = value === p.value;
        const info = PLACEMENT_INFO[p.value] ?? { name: p.label, desc: '' };
        const r = rules?.[p.value];
        return (
          <button
            key={p.value} type="button" role="radio" aria-checked={on} className="ab-card"
            onClick={() => onChange(p.value)}
            style={{ textAlign: 'left', padding: 10, borderRadius: 10, cursor: 'pointer', fontFamily: FONT, background: on ? T.accent + '10' : T.surface, border: `1.5px solid ${on ? T.accent : T.border}` }}
          >
            <div style={{ background: T.surfaceAlt, borderRadius: 7, display: 'grid', placeItems: 'center', padding: '6px 0', marginBottom: 8 }}>
              <PlacementThumb placement={p.value} active={on} w={76} />
            </div>
            <p style={{ margin: '0 0 2px', fontFamily: FONT, fontSize: 13, fontWeight: 700, color: T.text }}>{info.name}</p>
            <p style={{ margin: 0, fontFamily: FONT, fontSize: 11.5, color: T.textMuted, lineHeight: 1.4 }}>{info.desc}</p>
            {r && <p style={{ margin: '6px 0 0', fontFamily: FONT, fontSize: 11, fontWeight: 600, color: on ? T.accent : T.textSub }}>{r.desktop} · tối đa {r.maxItems}</p>}
          </button>
        );
      })}
    </div>
  );
}

const AUDIENCES = [
  { value: 'All', label: 'Tất cả mọi người', short: 'Mọi người' },
  { value: 'Guest', label: 'Khách (chưa đăng nhập)', short: 'Khách' },
  { value: 'Free', label: 'Thành viên Free / hết hạn Premium', short: 'Free' },
  { value: 'Premium', label: 'Đang Premium', short: 'Premium' },
];
const audienceShort = (v) => AUDIENCES.find((a) => a.value === v)?.short ?? v ?? 'Mọi người';

// Dự phòng khi chưa tải được GET /banners/placements (khớp BannerPlacementRules ở backend)
const FALLBACK_RULES = {
  HomeHero: { desktop: '1920×720', mobile: '960×1200', maxItems: 8 },
  HomeMiddle: { desktop: '1920×400', mobile: '960×480', maxItems: 3 },
  PricingPage: { desktop: '1600×500', mobile: '960×600', maxItems: 3 },
  PlayerPage: { desktop: '970×250', mobile: '640×200', maxItems: 2 },
  Popup: { desktop: '1080×1080', mobile: '1080×1080', maxItems: 5 },
  MovieDetail: { desktop: '1600×400', mobile: '960×480', maxItems: 2 },
  Browse: { desktop: '1920×300', mobile: '960×360', maxItems: 2 },
  StickyBottom: { desktop: '960×120', mobile: '960×120', maxItems: 1 },
};

/** Kích thước khuyến nghị + số banner tối đa mỗi vị trí — lấy từ server, có fallback. */
function usePlacementRules() {
  const { data } = useQuery({
    queryKey: ['banner-placements'],
    queryFn: async () => { const r = await bannerService.getPlacements(); return r?.data ?? r; },
    staleTime: 60 * 60 * 1000,
  });
  return useMemo(() => {
    const map = { ...FALLBACK_RULES };
    if (Array.isArray(data)) {
      data.forEach((r) => {
        map[r.placement] = { desktop: `${r.width}×${r.height}`, mobile: `${r.mobileWidth}×${r.mobileHeight}`, maxItems: r.maxItems };
      });
    }
    return map;
  }, [data]);
}

/** Đọc kích thước thật (px) của File hoặc URL ảnh. Lỗi → null. */
const readImageSize = (src) => new Promise((resolve) => {
  const isFile = typeof src !== 'string';
  const url = isFile ? URL.createObjectURL(src) : src;
  const img = new Image();
  img.onload = () => {
    if (isFile) URL.revokeObjectURL(url);
    resolve({ width: img.naturalWidth, height: img.naturalHeight });
  };
  img.onerror = () => { if (isFile) URL.revokeObjectURL(url); resolve(null); };
  img.src = url;
});

// ── Thời gian (server trả UTC; admin nhập/xem theo GIỜ VIỆT NAM UTC+7) ──────
const VN_OFFSET_MS = 7 * 3600 * 1000;
const HAS_OFFSET = /([zZ]|[+-]\d{2}:\d{2})$/;
const parseIso = (iso) => new Date(HAS_OFFSET.test(iso) ? iso : `${iso}Z`); // thiếu offset → coi là UTC

function timeState(b) {
  if (!b.isActive) return { text: 'Đã tắt', color: T.textMuted, bg: T.surfaceAlt };
  const now = Date.now();
  if (b.startAt && parseIso(b.startAt).getTime() > now) return { text: 'Sắp diễn ra', color: '#2563EB', bg: '#EFF6FF' };
  if (b.endAt && parseIso(b.endAt).getTime() < now) return { text: 'Đã hết hạn', color: '#D97706', bg: '#FFFBEB' };
  return { text: 'Đang hiển thị', color: '#16A34A', bg: '#F0FDF4' };
}

const fmtDT = (iso) =>
  iso ? parseIso(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;

// ISO(UTC) → "yyyy-MM-ddTHH:mm" giờ VN cho <input type="datetime-local">.
// Khi lưu, bannerService.toVnIso tự gắn +07:00 nên KHÔNG đổi sang UTC ở đây.
const toVnInput = (iso) => (iso ? new Date(parseIso(iso).getTime() + VN_OFFSET_MS).toISOString().slice(0, 16) : '');
const vnDay = (offsetDays = 0) => new Date(Date.now() + VN_OFFSET_MS + offsetDays * 86400000).toISOString().slice(0, 10);

// ── Atoms ────────────────────────────────────────────────────────────────────
const labelStyle = { fontFamily: FONT, fontSize: 11, fontWeight: 700, color: T.textMuted, textTransform: 'uppercase', letterSpacing: '0.07em' };
const inputStyle = (error) => ({
  height: 42, padding: '0 14px', background: T.surface, borderRadius: 10, color: T.text, outline: 'none',
  border: `1px solid ${error ? 'rgba(220,38,38,0.5)' : T.border}`, fontFamily: FONT, fontSize: 13.5, width: '100%', boxSizing: 'border-box',
});

function Field({ label, hint, error, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      <label style={{ ...labelStyle, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</label>
      {children}
      {error
        ? <p style={{ fontFamily: FONT, fontSize: 11.5, color: T.red, margin: 0 }}>{error}</p>
        : hint ? <p style={{ fontFamily: FONT, fontSize: 11.5, color: T.textMuted, margin: 0 }}>{hint}</p> : null}
    </div>
  );
}

/** Lưới 2 cột: các ô bắt đầu cùng một mép trên, nhãn luôn 1 dòng nên không bị lệch. */
function Row({ children }) {
  return <div data-admin-grid2="" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignItems: 'start' }}>{children}</div>;
}

const CHEVRON_BG = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a8a8a' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E\")";
/** <select> cùng chiều cao / bo góc / viền với <input> (42px). */
const selectInput = (error) => ({
  ...inputStyle(error), background: undefined, backgroundColor: T.surface, cursor: 'pointer',
  appearance: 'none', WebkitAppearance: 'none', padding: '0 34px 0 14px',
  backgroundImage: CHEVRON_BG, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center', backgroundSize: '12px',
});

function SectionTitle({ children }) {
  return <p style={{ ...labelStyle, margin: '6px 0 -4px', paddingTop: 12, borderTop: `1px solid ${T.border}`, color: T.textSub }}>{children}</p>;
}

function Check({ checked, onChange, children }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: FONT, fontSize: 13, color: T.textSub, cursor: 'pointer' }}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

const PAGE_RE = /^\/[^\s\\,]*$/;
const checkPage = (p) => (p.length > 40 ? 'Tối đa 40 ký tự' : p.startsWith('//') || !PAGE_RE.test(p) ? 'Dạng /duong-dan, không khoảng trắng' : null);

/** Nhập danh sách đường dẫn dạng thẻ: Enter hoặc dấu phẩy để thêm; trống = mọi trang. */
function PagesTagInput({ value, onChange, error }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState(null);
  const add = (raw) => {
    const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    let next = [...value];
    for (const p of parts) {
      const bad = checkPage(p);
      if (bad) { setProblem(`"${p}": ${bad}`); return; }
      if (!next.some((x) => x.toLowerCase() === p.toLowerCase())) next.push(p);
    }
    if (next.length > 20) { setProblem('Tối đa 20 trang đích'); return; }
    setProblem(null); setText(''); onChange(next);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {value.map((p) => (
          <span key={p} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 6px 4px 10px', borderRadius: 99, background: T.surfaceAlt, border: `1px solid ${T.border}`, fontFamily: FONT, fontSize: 12.5, color: T.text }}>
            {p}
            <button type="button" aria-label={`Bỏ ${p}`} onClick={() => onChange(value.filter((x) => x !== p))}
              style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, display: 'grid', placeItems: 'center', color: T.textMuted }}><X size={12} /></button>
          </span>
        ))}
      </div>
      <input value={text} placeholder="/ , /browse , /movie … rồi Enter" style={inputStyle(error || problem)}
        onChange={(e) => { setText(e.target.value); setProblem(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } }}
        onBlur={() => add(text)} />
      {(error || problem) && <p style={{ fontFamily: FONT, fontSize: 11.5, color: T.red, margin: 0 }}>{error || problem}</p>}
    </div>
  );
}

const intOrNull = (s) => { const t = String(s ?? '').trim(); return t === '' ? null : parseInt(t, 10); };
const rangeErr = (s, min, max, msg) => { const t = String(s ?? '').trim(); return t && !(/^\d+$/.test(t) && +t >= min && +t <= max) ? msg : null; };

// ── Ô nhập khoảng thời gian: người dùng nhập theo Giờ / Ngày / Tuần, state form vẫn là SỐ GIỜ (BE không đổi) ──
const DURATION_UNITS = [{ id: 'h', label: 'Giờ', mult: 1 }, { id: 'd', label: 'Ngày', mult: 24 }, { id: 'w', label: 'Tuần', mult: 168 }];
const pickUnit = (hours) => {
  const h = parseInt(hours, 10);
  if (!Number.isFinite(h) || h <= 0) return 'd';
  return [...DURATION_UNITS].reverse().find((u) => h % u.mult === 0)?.id ?? 'h';
};
const toDisplay = (hours, mult) => { const h = parseInt(hours, 10); return Number.isFinite(h) ? String(+(h / mult).toFixed(2)) : ''; };
/** Mô tả dễ đọc: 168 → "7 ngày", 36 → "1 ngày 12 giờ". */
const humanHours = (hours) => {
  const h = parseInt(hours, 10);
  if (!Number.isFinite(h)) return '';
  if (h === 0) return 'không ẩn';
  const d = Math.floor(h / 24); const r = h % 24;
  return [d && `${d} ngày`, r && `${r} giờ`].filter(Boolean).join(' ');
};

/** value / onChange: chuỗi SỐ GIỜ ('' = để trống). */
function DurationInput({ value, onChange, placeholder, error }) {
  const [unit, setUnit] = useState(() => pickUnit(value));
  const [text, setText] = useState(() => toDisplay(value, DURATION_UNITS.find((u) => u.id === pickUnit(value)).mult));
  const lastEmitted = useRef(value ?? '');
  const mult = DURATION_UNITS.find((u) => u.id === unit).mult;

  // Giá trị bị đổi từ bên ngoài (mở lại modal, "Đặt lại mặc định") → chọn lại đơn vị phù hợp
  useEffect(() => {
    if ((value ?? '') === lastEmitted.current) return;
    lastEmitted.current = value ?? '';
    const u = DURATION_UNITS.find((x) => x.id === pickUnit(value));
    setUnit(u.id); setText(toDisplay(value, u.mult));
  }, [value]);

  const emit = (t, m) => {
    const num = parseFloat(t);
    const hours = t.trim() === '' || !Number.isFinite(num) ? '' : String(Math.round(num * m));
    lastEmitted.current = hours;
    onChange(hours);
  };
  const onText = (e) => {
    const t = e.target.value.replace(',', '.');
    if (!/^\d*\.?\d{0,2}$/.test(t)) return;
    setText(t); emit(t, mult);
  };
  const onUnit = (e) => {
    const u = DURATION_UNITS.find((x) => x.id === e.target.value);
    setUnit(u.id);
    if ((value ?? '') !== '') setText(toDisplay(value, u.mult)); // giữ nguyên thời lượng, chỉ đổi cách hiển thị
  };

  const summary = (value ?? '') !== '' && parseInt(value, 10) > 0 ? humanHours(value) : '';
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 96px', gap: 8 }}>
        <input value={text} onChange={onText} inputMode="decimal" placeholder={placeholder} style={inputStyle(error)} />
        <select value={unit} onChange={onUnit} aria-label="Đơn vị thời gian" style={selectInput(error)}>
          {DURATION_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select>
      </div>
      {summary && <p style={{ fontFamily: FONT, fontSize: 11.5, color: T.textSub, margin: 0 }}>= {summary} ({value} giờ)</p>}
    </>
  );
}

let _itemKey = 0;
const nextKey = () => { _itemKey += 1; return _itemKey; };

const newItem = (b) => ({
  key: nextKey(),
  title: b?.title ?? '',
  imageFile: null, imageUrl: '', imageDim: null,
  mobileFile: null, mobileUrl: '', mobileDim: null, clearMobile: false,
  // admin: linkUrl là link đã sinh deep link → sửa phải dùng rawLinkUrl (giá trị admin đã nhập)
  linkUrl: b ? (b.rawLinkUrl ?? '') : '',
  openInNewTab: b?.openInNewTab ?? false,
  subtitle: b?.subtitle ?? '', ctaText: b?.ctaText ?? '', badgeText: b?.badgeText ?? '', altText: b?.altText ?? '',
  backgroundColor: b?.backgroundColor ?? '',
  fitMode: b?.fitMode ?? 'contain',
  maxHeight: b?.maxHeight ? String(b.maxHeight) : '',
  device: b?.device ?? 'all',
  targetGenres: b?.targetGenres ?? '',
  abGroup: b?.abGroup ?? '',
});

/**
 * Ô ảnh: bấm khung để chọn file, HOẶC dán URL https ngay bên dưới — dán xong hiện ảnh luôn (giống PersonAddModal).
 * Chọn file thì xoá URL và ngược lại (server cũng ưu tiên file khi có cả hai).
 */
function ImageField({ label, file, url, currentUrl, onFile, onUrl, onClear, onDim, hint, error, urlPlaceholder }) {
  const ref = useRef();
  const reported = useRef('');
  const [blob, setBlob] = useState(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    if (!file) { setBlob(null); return undefined; }
    const u = URL.createObjectURL(file);
    setBlob(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const typed = (url ?? '').trim();
  const typedOk = /^https:\/\/\S+$/i.test(typed);
  const shown = blob || (typedOk ? typed : null) || currentUrl || null;
  const isNew = !!(blob || (typedOk && shown === typed));
  useEffect(() => { setBroken(false); }, [shown]);

  const heavy = file && file.size > 500 * 1024;
  const urlProblem = typed && !/^https:\/\//i.test(typed) ? 'URL ảnh phải bắt đầu bằng https://'
    : broken && isNew && !blob ? 'Không tải được ảnh từ URL này' : null;

  return (
    <Field label={label} hint={hint} error={error || urlProblem}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {heavy && (
          <p style={{ margin: 0, fontFamily: FONT, fontSize: 11.5, color: T.warning ?? '#b45309' }}>
            File nặng {(file.size / 1024).toFixed(0)} KB — nên dưới 500 KB để trang tải nhanh (nén WebP/JPG chất lượng 80–85%).
          </p>
        )}
        <div
          role="button" tabIndex={0}
          onClick={() => ref.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ref.current?.click(); } }}
          style={{
            position: 'relative', height: 132, borderRadius: 10, overflow: 'hidden', cursor: 'pointer',
            border: `1px ${shown && !broken ? 'solid' : 'dashed'} ${T.border}`, background: T.surfaceAlt,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f?.type.startsWith('image/')) onFile(f); }} />
          {shown && !broken ? (
            <img
              src={shown} alt=""
              onLoad={(e) => {
                if (!isNew || reported.current === shown) return;
                reported.current = shown;
                onDim?.({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight });
              }}
              onError={() => setBroken(true)}
              style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: T.textMuted, fontFamily: FONT, fontSize: 12.5 }}>
              <ImageIcon size={20} style={{ opacity: 0.5 }} />
              Bấm để chọn ảnh (PNG, JPG, WebP)
            </div>
          )}
          {file && (
            <span style={{ position: 'absolute', left: 8, bottom: 8, padding: '3px 8px', borderRadius: 5, background: 'rgba(0,0,0,0.72)', color: '#fff', fontFamily: FONT, fontSize: 11 }}>
              {file.name} · {(file.size / 1024).toFixed(0)} KB
            </span>
          )}
          {onClear && currentUrl && !file && !typed && (
            <button type="button" onClick={(e) => { e.stopPropagation(); onClear(); }}
              style={{ position: 'absolute', top: 8, right: 8, border: `1px solid ${T.border}`, background: T.surface, borderRadius: 6, padding: '4px 10px', fontFamily: FONT, fontSize: 12, cursor: 'pointer', color: T.red }}>
              Gỡ ảnh
            </button>
          )}
        </div>
        <input
          value={url ?? ''} onChange={(e) => onUrl(e.target.value)}
          placeholder={urlPlaceholder ?? 'Hoặc dán URL ảnh https://…'}
          style={inputStyle(!!urlProblem)}
        />
      </div>
    </Field>
  );
}

const COLOR_PRESETS = ['#000000', '#0B0B0C', '#1F1F23', '#0B1E14', '#14213D', '#3B0A0A', '#E50914', '#FFFFFF'];

/** Chọn màu bằng bảng màu (không phải nhập mã): ô chọn tự do + vài màu có sẵn + bỏ chọn. */
function ColorField({ value, onChange }) {
  const valid = /^#[0-9a-fA-F]{6}$/.test(value ?? '');
  const cur = valid ? value.toUpperCase() : '';
  const box = { width: 28, height: 28, borderRadius: 6, flexShrink: 0, cursor: 'pointer', padding: 0 };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 42 }}>
      <label title="Chọn màu tuỳ ý" style={{ ...box, width: 42, height: 42, borderRadius: 10, position: 'relative', overflow: 'hidden', border: `1px solid ${T.border}`, background: valid ? cur : T.surfaceAlt }}>
        {!valid && <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: T.textMuted, fontSize: 18, lineHeight: 1 }}>+</span>}
        <input type="color" value={valid ? cur.toLowerCase() : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }} />
      </label>
      {COLOR_PRESETS.map((c) => (
        <button key={c} type="button" title={c} onClick={() => onChange(c)}
          style={{ ...box, background: c, border: `1px solid ${T.border}`, outline: cur === c ? `2px solid ${T.accent}` : 'none', outlineOffset: 2 }} />
      ))}
      <button type="button" onClick={() => onChange('')} disabled={!valid}
        style={{ border: `1px solid ${T.border}`, background: T.surface, borderRadius: 6, height: 28, padding: '0 10px', fontFamily: FONT, fontSize: 12, color: valid ? T.textSub : T.textMuted, cursor: valid ? 'pointer' : 'default' }}>
        Bỏ chọn
      </button>
      {valid && <span style={{ fontFamily: FONT, fontSize: 12, color: T.textMuted }}>{cur}</span>}
    </div>
  );
}

/** Một banner trong form: tạo mới có thể có nhiều khối; sửa chỉ có 1 khối (không viền). */
function BannerItem({ item, index, total, creating, banner, sz, placement, errors, onChange, onRemove }) {
  const [showText, setShowText] = useState(() => !!(item.subtitle || item.ctaText || item.badgeText || item.altText));
  const [showAdv, setShowAdv] = useState(() => !!(item.device !== 'all' || item.targetGenres || item.abGroup));
  const set = (k) => (v) => onChange({ [k]: v });
  const card = creating ? { border: `1px solid ${T.border}`, borderRadius: 12, padding: 14, background: T.surfaceAlt } : {};
  return (
    <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {creating && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 24 }}>
          <span style={{ ...labelStyle, color: T.text }}>Banner {index + 1}{total > 1 ? ` / ${total}` : ''}</span>
          {total > 1 && (
            <button type="button" onClick={onRemove} aria-label="Xoá banner này"
              style={{ width: 24, height: 24, borderRadius: 6, border: `1px solid ${T.border}`, background: T.surface, color: T.textSub, cursor: 'pointer', display: 'grid', placeItems: 'center', padding: 0 }}>
              <X size={13} />
            </button>
          )}
        </div>
      )}

      <Field label="Tiêu đề" error={errors.title}>
        <input value={item.title} onChange={(e) => set('title')(e.target.value)} placeholder="VD: Giảm 30% gói Premium Năm" style={inputStyle(errors.title)} />
      </Field>

      <ImageField
        label="Ảnh desktop (PC)"
        file={item.imageFile} url={item.imageUrl} currentUrl={banner?.imageUrl}
        onFile={(f) => onChange({ imageFile: f, imageUrl: '', imageDim: null })}
        onUrl={(v) => onChange({ imageUrl: v, imageFile: null, imageDim: null })}
        onDim={(d) => onChange({ imageDim: d })}
        hint={sizeHint(item.imageDim, sz.desktop, banner?.imageWidth, banner?.imageHeight)}
        error={errors.image}
      />
      <ImageField
        label="Ảnh mobile (tuỳ chọn)"
        file={item.mobileFile} url={item.mobileUrl} currentUrl={item.clearMobile ? null : banner?.mobileImageUrl}
        onFile={(f) => onChange({ mobileFile: f, mobileUrl: '', mobileDim: null, clearMobile: false })}
        onUrl={(v) => onChange({ mobileUrl: v, mobileFile: null, mobileDim: null, clearMobile: false })}
        onClear={() => onChange({ clearMobile: true })}
        onDim={(d) => onChange({ mobileDim: d })}
        hint={`${sizeHint(item.mobileDim, sz.mobile, banner?.mobileImageWidth, banner?.mobileImageHeight)} · trống = dùng ảnh desktop`}
        urlPlaceholder="Hoặc dán URL ảnh mobile https://…"
      />

      <Field label="Link khi bấm vào" hint="/packages hoặc https://… (trống = không có link)" error={errors.linkUrl}>
        <input value={item.linkUrl} onChange={(e) => set('linkUrl')(e.target.value)} placeholder="/packages" style={inputStyle(errors.linkUrl)} />
      </Field>
      <Check checked={item.openInNewTab} onChange={set('openInNewTab')}>Mở link trong tab mới</Check>

      <Field label="Màu nền" hint="Hiện lúc ảnh đang tải và ở phần trống khi ảnh không lấp đầy khung">
        <ColorField value={item.backgroundColor} onChange={set('backgroundColor')} />
      </Field>

      <Row>
        <Field label="Cách đặt ảnh" hint={item.fitMode === 'cover' ? 'Lấp đầy khung, có thể bị cắt mép' : 'Giữ nguyên toàn bộ ảnh, không cắt'}>
          <select value={item.fitMode} onChange={(e) => set('fitMode')(e.target.value)} style={selectInput(false)}>
            <option value="contain">Vừa khung (không cắt)</option>
            <option value="cover">Lấp đầy (cắt mép)</option>
          </select>
        </Field>
        <Field label="Chiều cao tối đa (px)" hint="Trống = mặc định theo vị trí" error={errors.maxHeight}>
          <input value={item.maxHeight} onChange={(e) => set('maxHeight')(e.target.value)} inputMode="numeric" placeholder="vd 560" style={inputStyle(errors.maxHeight)} />
        </Field>
      </Row>

      <button type="button" onClick={() => setShowAdv((v) => !v)}
        style={{ alignSelf: 'flex-start', border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: FONT, fontSize: 12.5, fontWeight: 600, color: T.textSub }}>
        {showAdv ? '− Ẩn nhắm đối tượng nâng cao' : '+ Nhắm đối tượng nâng cao (thiết bị, thể loại, A/B)'}
      </button>
      {showAdv && (
        <>
          <Row>
            <Field label="Thiết bị" hint="Mobile = màn hình < 768px">
              <select value={item.device} onChange={(e) => set('device')(e.target.value)} style={selectInput(false)}>
                <option value="all">Mọi thiết bị</option>
                <option value="desktop">Chỉ máy tính</option>
                <option value="mobile">Chỉ điện thoại</option>
              </select>
            </Field>
            <Field label="Nhóm A/B" hint="Các banner cùng nhóm: mỗi người chỉ thấy 1 cái. So sánh CTR ở tab thống kê">
              <input value={item.abGroup} onChange={(e) => set('abGroup')(e.target.value)} placeholder="vd: promo-t12" maxLength={40} style={inputStyle(false)} />
            </Field>
          </Row>
          <Field
            label="Thể loại phim nhắm tới"
            hint={placement === 'MovieDetail'
              ? 'Cách nhau bằng dấu phẩy, ghi đúng tên thể loại (vd: Hành động, Kinh dị). Trống = mọi phim'
              : 'Chỉ có tác dụng ở vị trí "Chi tiết phim". Ở vị trí khác, banner có nhắm thể loại sẽ bị ẩn'}
            error={errors.targetGenres}
          >
            <input value={item.targetGenres} onChange={(e) => set('targetGenres')(e.target.value)} placeholder="Hành động, Kinh dị" style={inputStyle(errors.targetGenres)} />
          </Field>
        </>
      )}

      <button type="button" onClick={() => setShowText((v) => !v)}
        style={{ alignSelf: 'flex-start', border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: FONT, fontSize: 12.5, fontWeight: 600, color: T.textSub }}>
        {showText ? '− Ẩn chữ trên ảnh' : '+ Thêm chữ trên ảnh (phụ đề, nút, nhãn)'}
      </button>
      {showText && (
        <>
          <Field label="Phụ đề">
            <input value={item.subtitle} onChange={(e) => set('subtitle')(e.target.value)} placeholder="VD: Xem phim không quảng cáo cả năm" style={inputStyle(false)} />
          </Field>
          <Row>
            <Field label="Nút CTA">
              <input value={item.ctaText} onChange={(e) => set('ctaText')(e.target.value)} placeholder="Đăng ký ngay" style={inputStyle(false)} />
            </Field>
            <Field label="Nhãn (badge)">
              <input value={item.badgeText} onChange={(e) => set('badgeText')(e.target.value)} placeholder="-30%, MỚI" style={inputStyle(false)} />
            </Field>
          </Row>
          <Field label="Alt text" hint="Trống = dùng tiêu đề">
            <input value={item.altText} onChange={(e) => set('altText')(e.target.value)} style={inputStyle(false)} />
          </Field>
        </>
      )}
    </div>
  );
}

/** Kích thước khuyến nghị chỉ để tham khảo; ảnh giữ nguyên tỉ lệ gốc. Cảnh báo nếu ảnh quá nhỏ (dễ bị mờ). */
function sizeHint(dim, recommended, savedW, savedH) {
  const d = dim ?? (savedW && savedH ? { width: savedW, height: savedH } : null);
  const rw = parseInt(String(recommended).split('×')[0], 10);
  if (!d) return `Tuỳ ý, khuyến nghị rộng ≥ ${rw}px`;
  const small = rw && d.width < rw * 0.75;
  return `Ảnh ${d.width}×${d.height}${small ? ` · hơi nhỏ, dễ bị mờ (nên rộng ≥ ${rw}px)` : ''}`;
}

// ── Modal tạo / sửa ──────────────────────────────────────────────────────────
function BannerFormModal({ open, banner, onClose, onDone }) {
  const toast = useToast();
  const { create, update } = useBannerMutations();
  const editing = !!banner;

  const [form, setForm] = useState({});
  const [items, setItems] = useState([]);
  const [errors, setErrors] = useState({});
  const [itemErrors, setItemErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const saving = busy || create.isPending || update.isPending;

  useEffect(() => {
    if (!open) return;
    setForm({
      placement: banner?.placement ?? 'HomeHero',
      audience: banner?.audience ?? 'All',
      startAt: toVnInput(banner?.startAt),
      endAt: toVnInput(banner?.endAt),
      displayOrder: String(banner?.displayOrder ?? 0),
      planId: banner?.planId ?? '',
      showPlanPrice: banner?.showPlanPrice ?? false,
      isActive: banner?.isActive ?? true,
      maxShows: banner?.maxShows ? String(banner.maxShows) : '',
      showIntervalHours: banner?.showIntervalHours != null ? String(banner.showIntervalHours) : '',
      // admin trả giá trị RAW: null = đang dùng mặc định → để trống (sửa: trống = giữ nguyên)
      displayDelaySeconds: banner?.displayDelaySeconds != null ? String(banner.displayDelaySeconds) : '',
      dismissCooldownHours: banner?.dismissCooldownHours != null ? String(banner.dismissCooldownHours) : '',
      interactionCooldownHours: banner?.interactionCooldownHours != null ? String(banner.interactionCooldownHours) : '',
      targetPages: (banner?.targetPages ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      resetFrequency: false,
    });
    setItems([newItem(banner)]);
    setErrors({}); setItemErrors({}); setBusy(false);
  }, [open, banner]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const patchItem = (key, patch) => setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  const removeItem = (key) => setItems((list) => list.filter((it) => it.key !== key));
  const rules = usePlacementRules();
  const sz = rules[form.placement] ?? rules.HomeHero;
  const maxNew = Math.min(sz.maxItems || 10, 10);
  const canAdd = !editing && items.length < maxNew;
  const addItem = () => setItems((list) => (list.length < maxNew ? [...list, newItem(null)] : list));

  const validate = () => {
    const e = {};
    if (form.startAt && form.endAt && form.endAt <= form.startAt) e.endAt = 'Phải sau thời điểm bắt đầu';
    if (form.displayOrder !== '' && isNaN(+form.displayOrder)) e.displayOrder = 'Phải là số';
    const ms = (form.maxShows ?? '').trim();
    if (ms && !(/^\d+$/.test(ms) && +ms >= 1 && +ms <= 20)) e.maxShows = 'Số nguyên từ 1 đến 20';
    const iv = (form.showIntervalHours ?? '').trim();
    if (iv && !(/^\d+$/.test(iv) && +iv <= 8760)) e.showIntervalHours = 'Tối đa 365 ngày (8760 giờ)';
    if (form.placement === 'Popup') {
      const d1 = rangeErr(form.displayDelaySeconds, 0, 300, 'Số giây từ 0 đến 300');
      const d2 = rangeErr(form.dismissCooldownHours, 0, 8760, 'Tối đa 365 ngày (8760 giờ)');
      const d3 = rangeErr(form.interactionCooldownHours, 0, 8760, 'Tối đa 365 ngày (8760 giờ)');
      if (d1) e.displayDelaySeconds = d1;
      if (d2) e.dismissCooldownHours = d2;
      if (d3) e.interactionCooldownHours = d3;
      const tp = form.targetPages ?? [];
      if (tp.length > 20) e.targetPages = 'Tối đa 20 trang đích';
      else { const bad = tp.find((p) => checkPage(p)); if (bad) e.targetPages = `"${bad}" không hợp lệ`; }
    }
    const ie = {};
    items.forEach((it) => {
      const x = {};
      if (!it.title.trim()) x.title = 'Tiêu đề không được để trống';
      if (!editing && !it.imageFile && !it.imageUrl.trim()) x.image = 'Chọn ảnh hoặc dán URL ảnh https';
      const link = it.linkUrl.trim();
      if (link && !(/^https?:\/\//i.test(link) || (link.startsWith('/') && !link.startsWith('//'))))
        x.linkUrl = 'Nhập http(s)://… hoặc đường dẫn nội bộ như /packages';
      const mh = it.maxHeight.trim();
      if (mh && !(/^\d+$/.test(mh) && +mh >= 80 && +mh <= 2000)) x.maxHeight = 'Số nguyên từ 80 đến 2000';
      const gl = it.targetGenres.split(',').map((g) => g.trim()).filter(Boolean);
      if (gl.length > 10 || gl.some((g) => g.length > 40)) x.targetGenres = 'Tối đa 10 thể loại, mỗi tên ≤ 40 ký tự';
      if (it.imageUrl.trim() && !/^https:\/\//i.test(it.imageUrl.trim())) x.image = 'URL ảnh phải bắt đầu bằng https://';
      if (it.mobileUrl.trim() && !/^https:\/\//i.test(it.mobileUrl.trim())) x.mobile = 'URL ảnh phải bắt đầu bằng https://';
      if (Object.keys(x).length) ie[it.key] = x;
    });
    return { e, ie };
  };

  const buildDto = async (it, displayOrder) => {
    const dto = {
      title: it.title.trim(),
      placement: form.placement,
      displayOrder,
      isActive: form.isActive,
      planId: form.planId.trim(),
      showPlanPrice: !!form.planId.trim() && !!form.showPlanPrice,
      audience: form.audience,
      openInNewTab: !!it.openInNewTab,
      // update: "" = xoá; create: "" bị bỏ qua (xem buildForm)
      subtitle: it.subtitle.trim(),
      ctaText: it.ctaText.trim(),
      badgeText: it.badgeText.trim(),
      altText: it.altText.trim(),
      backgroundColor: it.backgroundColor,
      fitMode: it.fitMode,
      device: it.device,
      targetGenres: it.targetGenres.split(',').map((g) => g.trim()).filter(Boolean).join(','), // update: "" = xoá
      abGroup: it.abGroup.trim(),
      imageFile: it.imageFile, mobileImageFile: it.mobileFile,
    };
    if (form.placement === 'Popup') {
      if (editing && form.resetFrequency) {
        dto.clearFrequency = true; // về mặc định hệ thống
      } else {
        // trống = không gửi (sửa: giữ nguyên; tạo mới: dùng mặc định BE)
        const f = {
          maxShows: intOrNull(form.maxShows), showIntervalHours: intOrNull(form.showIntervalHours),
          displayDelaySeconds: intOrNull(form.displayDelaySeconds), dismissCooldownHours: intOrNull(form.dismissCooldownHours),
          interactionCooldownHours: intOrNull(form.interactionCooldownHours),
        };
        Object.entries(f).forEach(([k, v]) => { if (v != null) dto[k] = v; });
      }
      const pages = (form.targetPages ?? []).join(',');
      if (pages) dto.targetPages = pages;
      else if (editing && banner?.targetPages) dto.targetPages = ''; // xoá → mọi trang
    } else if (editing) dto.clearFrequency = true;
    if (!it.imageFile && it.imageUrl.trim()) dto.imageUrl = it.imageUrl.trim();
    if (!it.mobileFile && it.mobileUrl.trim()) dto.mobileImageUrl = it.mobileUrl.trim();

    // Kích thước THẬT của ảnh → FE public dựa vào đó để giữ đúng tỉ lệ (không ép cứng theo vị trí)
    let d = it.imageDim, m = it.mobileDim;
    if (!d && (it.imageFile || dto.imageUrl)) d = await readImageSize(it.imageFile ?? dto.imageUrl);
    if (!m && (it.mobileFile || dto.mobileImageUrl)) m = await readImageSize(it.mobileFile ?? dto.mobileImageUrl);
    if (d && (it.imageFile || dto.imageUrl)) { dto.imageWidth = d.width; dto.imageHeight = d.height; }
    if (m && (it.mobileFile || dto.mobileImageUrl)) { dto.mobileImageWidth = m.width; dto.mobileImageHeight = m.height; }

    const mh = it.maxHeight.trim();
    if (mh) dto.maxHeight = parseInt(mh, 10); else if (editing) dto.clearMaxHeight = true;
    const link = it.linkUrl.trim();
    if (link) dto.linkUrl = link; else if (editing) dto.clearLink = true;
    if (form.startAt) dto.startAt = form.startAt; else if (editing) dto.clearStartAt = true;
    if (form.endAt) dto.endAt = form.endAt; else if (editing) dto.clearEndAt = true;
    if (it.clearMobile && !it.mobileFile && !dto.mobileImageUrl) dto.clearMobileImage = true;
    return dto;
  };

  const save = async () => {
    const { e, ie } = validate();
    setErrors(e); setItemErrors(ie);
    if (Object.keys(e).length || Object.keys(ie).length) return;

    setBusy(true);
    const base = parseInt(form.displayOrder || '0', 10);
    let created = 0;
    try {
      if (editing) {
        await update.mutateAsync({ id: banner.id, dto: await buildDto(items[0], base) });
        toast.success('Đã cập nhật banner');
      } else {
        for (let i = 0; i < items.length; i += 1) {
          await create.mutateAsync(await buildDto(items[i], base + i)); // eslint-disable-line no-await-in-loop
          created += 1;
        }
        toast.success(items.length > 1 ? `Đã tạo ${items.length} banner` : 'Đã tạo banner');
      }
      onDone?.();
    } catch (err) {
      // Đã tạo được một số banner → bỏ chúng khỏi form để bấm lưu lại không bị tạo trùng
      if (created > 0) setItems((list) => list.slice(created));
      const msg = getApiErrorMessage(err, 'Có lỗi xảy ra');
      toast.error(created > 0 ? `Đã tạo ${created}/${items.length} banner. ${msg}` : msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <style>{ADMIN_GOOGLE_FONTS}</style>
          <style>{PICKER_CSS}</style>
          <motion.div key="bd" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => !saving && onClose()}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 299, backdropFilter: 'blur(3px)' }} />
          <motion.div key="modal" data-admin-modal="" role="dialog" aria-modal="true"
            initial={{ opacity: 0, scale: 0.97, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ type: 'spring', stiffness: 340, damping: 30 }}
            style={{ position: 'fixed', inset: 0, margin: 'auto', width: 'min(680px, calc(100vw - 24px))', height: 'fit-content', maxHeight: '92vh', zIndex: 300, background: T.surface, borderRadius: 16, border: `1px solid ${T.border}`, boxShadow: T.shadowLg, display: 'flex', flexDirection: 'column', fontFamily: FONT, overflow: 'hidden' }}>
            <div style={{ padding: '18px 20px', borderBottom: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <p style={{ fontSize: 11, color: T.textMuted, letterSpacing: '0.1em', textTransform: 'uppercase', margin: '0 0 3px', fontWeight: 600 }}>Banner</p>
                <h2 style={{ fontSize: 17, fontWeight: 700, color: T.text, margin: 0, fontFamily: FONT_TITLE }}>{editing ? 'Chỉnh sửa banner' : 'Thêm banner mới'}</h2>
              </div>
              <button type="button" onClick={onClose} disabled={saving} aria-label="Đóng"
                style={{ width: 32, height: 32, borderRadius: '50%', background: T.surfaceAlt, border: `1px solid ${T.border}`, cursor: 'pointer', color: T.textSub, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={15} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field label="Vị trí hiển thị" hint={sz.maxItems ? `Tối đa ${sz.maxItems} banner ở vị trí này` : undefined}>
                <PlacementPicker value={form.placement ?? 'HomeHero'} onChange={set('placement')} rules={rules} />
              </Field>

              {items.map((it, idx) => (
                <BannerItem
                  key={it.key} item={it} index={idx} total={items.length} creating={!editing}
                  banner={editing ? banner : null} sz={sz} placement={form.placement} errors={itemErrors[it.key] ?? {}}
                  onChange={(patch) => patchItem(it.key, patch)} onRemove={() => removeItem(it.key)}
                />
              ))}

              {canAdd && (
                <button type="button" onClick={addItem}
                  style={{ height: 42, borderRadius: 10, border: `1px dashed ${T.border}`, background: 'transparent', cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600, color: T.textSub, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <Plus size={14} /> Thêm banner khác ({items.length}/{maxNew})
                </button>
              )}

              <SectionTitle>{items.length > 1 ? 'Áp dụng cho tất cả banner ở trên' : 'Hiển thị & đối tượng'}</SectionTitle>

              <Field label="Đối tượng thấy banner">
                <select value={form.audience ?? 'All'} onChange={(e) => set('audience')(e.target.value)} style={selectInput(false)}>
                  {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                </select>
              </Field>

              <Row>
                <Field label="Bắt đầu" hint="Trống = hiển thị ngay">
                  <input type="datetime-local" value={form.startAt ?? ''} onChange={(e) => set('startAt')(e.target.value)} style={inputStyle(false)} />
                </Field>
                <Field label="Kết thúc" hint="Trống = không giới hạn" error={errors.endAt}>
                  <input type="datetime-local" value={form.endAt ?? ''} onChange={(e) => set('endAt')(e.target.value)} style={inputStyle(errors.endAt)} />
                </Field>
              </Row>

              <Row>
                <Field label={items.length > 1 ? 'Độ ưu tiên bắt đầu (số nhỏ hơn hiện trước)' : 'Độ ưu tiên (số nhỏ hơn hiện trước)'} hint={items.length > 1 ? 'Các banner sau tự tăng dần' : 'Popup: campaign ưu tiên cao bị giới hạn tần suất thì xét campaign kế tiếp'} error={errors.displayOrder}>
                  <input type="number" value={form.displayOrder ?? '0'} onChange={(e) => set('displayOrder')(e.target.value)} style={inputStyle(errors.displayOrder)} />
                </Field>
                <Field label="Mã gói liên quan" hint="Tuỳ chọn">
                  <input value={form.planId ?? ''} onChange={(e) => set('planId')(e.target.value)} placeholder="yearly_premium" style={inputStyle(false)} />
                </Field>
              </Row>
              {form.planId?.trim() && (
                <>
                  <Check checked={form.showPlanPrice} onChange={set('showPlanPrice')}>Hiển thị giá / tên gói động trên banner</Check>
                  <p style={{ margin: '-6px 0 0', fontFamily: FONT, fontSize: 11.5, color: T.textMuted }}>
                    Banner gắn gói sẽ tự ẩn khi gói tắt, ngoài thời gian áp dụng hoặc người xem không đủ điều kiện mua. Link trống → tự sinh /packages?plan=…
                  </p>
                </>
              )}

              {form.placement === 'Popup' && (
                <>
                  <SectionTitle>Popup · tần suất & trang hiển thị</SectionTitle>
                  <Row>
                    <Field label="Chờ trước khi hiện (giây)" hint="Tính từ lúc vào site, 0–300" error={errors.displayDelaySeconds}>
                      <input value={form.displayDelaySeconds ?? ''} onChange={(e) => set('displayDelaySeconds')(e.target.value)} inputMode="numeric" placeholder="Mặc định 8" style={inputStyle(errors.displayDelaySeconds)} />
                    </Field>
                    <Field label="Số lần hiện tối đa / người" hint="Trống = không giới hạn số lần (1–20)" error={errors.maxShows}>
                      <input value={form.maxShows ?? ''} onChange={(e) => set('maxShows')(e.target.value)} inputMode="numeric" placeholder="vd 3" style={inputStyle(errors.maxShows)} />
                    </Field>
                  </Row>
                  <Row>
                    <Field label="Ẩn sau khi đóng" hint="0 = không ẩn" error={errors.dismissCooldownHours}>
                      <DurationInput value={form.dismissCooldownHours ?? ''} onChange={set('dismissCooldownHours')} placeholder="Mặc định 1 ngày" error={errors.dismissCooldownHours} />
                    </Field>
                    <Field label="Ẩn sau khi bấm CTA" hint="0 = không ẩn" error={errors.interactionCooldownHours}>
                      <DurationInput value={form.interactionCooldownHours ?? ''} onChange={set('interactionCooldownHours')} placeholder="Mặc định 7 ngày" error={errors.interactionCooldownHours} />
                    </Field>
                  </Row>
                  <Field label="Khoảng cách giữa 2 lần hiện" hint="Trống = không áp dụng. Tối đa 365 ngày" error={errors.showIntervalHours}>
                    <DurationInput value={form.showIntervalHours ?? ''} onChange={set('showIntervalHours')} placeholder="Không áp dụng" error={errors.showIntervalHours} />
                  </Field>
                  <Field label="Trang hiển thị" hint="Khớp theo tiền tố đường dẫn; “/” chỉ là trang chủ. Trống = mọi trang (trừ lúc đang xem phim)" error={errors.targetPages}>
                    <PagesTagInput value={form.targetPages ?? []} onChange={set('targetPages')} error={errors.targetPages} />
                  </Field>
                  {editing && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <button type="button"
                        onClick={() => setForm((f) => ({ ...f, resetFrequency: !f.resetFrequency, maxShows: '', showIntervalHours: '', displayDelaySeconds: '', dismissCooldownHours: '', interactionCooldownHours: '' }))}
                        style={{ border: `1px solid ${T.border}`, background: form.resetFrequency ? T.accent + '12' : T.surface, borderRadius: 8, height: 34, padding: '0 14px', fontFamily: FONT, fontSize: 12.5, fontWeight: 600, color: form.resetFrequency ? T.accent : T.textSub, cursor: 'pointer' }}>
                        {form.resetFrequency ? '✓ Sẽ đặt lại mặc định khi lưu (bấm để huỷ)' : 'Đặt lại mặc định'}
                      </button>
                      <span style={{ fontFamily: FONT, fontSize: 11.5, color: T.textMuted }}>Để trống một ô = giữ nguyên giá trị hiện tại.</span>
                    </div>
                  )}
                </>
              )}

              <Check checked={form.isActive} onChange={set('isActive')}>Bật banner (vẫn phải trong khung giờ mới hiển thị)</Check>
            </div>

            <div style={{ padding: '14px 20px', borderTop: `1px solid ${T.border}`, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={onClose} disabled={saving}
                style={{ padding: '8px 16px', borderRadius: 8, background: T.surfaceAlt, border: `1px solid ${T.border}`, cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600, color: T.textSub }}>
                Hủy
              </button>
              <button type="button" onClick={save} disabled={saving}
                style={{ padding: '8px 18px', borderRadius: 8, background: saving ? T.accentLight : T.accent, border: 'none', cursor: saving ? 'wait' : 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600, color: saving ? T.accentText : '#fff', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Save size={13} /> {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : items.length > 1 ? `Tạo ${items.length} banner` : 'Tạo banner'}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

// ── Modal xoá ────────────────────────────────────────────────────────────────
function BannerDeleteModal({ banner, onClose, onDeleted }) {
  const toast = useToast();
  const { remove } = useBannerMutations();
  const onConfirm = async () => {
    try {
      await remove.mutateAsync(banner.id);
      toast.success(`Đã xóa banner "${banner.title}"`);
      onDeleted?.();
      onClose();
    } catch (e) {
      toast.error(getApiErrorMessage(e, 'Có lỗi xảy ra khi xóa'));
    }
  };
  return (
    <ConfirmDeleteModal open={!!banner} title="Xóa banner" confirmLabel="Xóa banner" busy={remove.isPending} onConfirm={onConfirm} onClose={onClose}>
      {banner && (
        <>
          <InfoBox title={banner.title}>
            <p style={{ fontFamily: FONT, fontSize: 11.5, color: T.textMuted, margin: 0 }}>{placementLabel(banner.placement)}</p>
          </InfoBox>
          <IrreversibleNote>Ảnh trên Cloudinary cũng sẽ bị xóa vĩnh viễn.</IrreversibleNote>
        </>
      )}
    </ConfirmDeleteModal>
  );
}

// ── Trang danh sách ──────────────────────────────────────────────────────────
const NO_BANNERS = []; // tham chiếu ổn định khi chưa có dữ liệu
const COLS = ['Banner', 'Vị trí', 'Đối tượng', 'Thời gian', 'Thứ tự', 'Trạng thái', ''];
const STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'true', label: 'Đang bật' },
  { value: 'false', label: 'Đã tắt' },
];

const shimmer = (delay = 0) => ({
  background: `linear-gradient(90deg, ${T.surfaceAlt} 25%, ${T.surfaceHov} 50%, ${T.surfaceAlt} 75%)`,
  backgroundSize: '400px 100%',
  animation: `shimmer 1.4s infinite ${delay}s`,
});

const selectStyle = (hasVal) => ({
  height: 42, padding: '0 34px 0 14px', borderRadius: 11, background: T.surface, border: `1px solid ${T.border}`,
  color: hasVal ? T.text : T.textMuted, fontFamily: FONT, fontSize: 13.5, outline: 'none', cursor: 'pointer',
  boxShadow: T.shadow, transition: 'border-color 0.15s', appearance: 'none',
});
const focusOn = (e) => { e.target.style.borderColor = `${T.accent}80`; };
const focusOff = (e) => { e.target.style.borderColor = T.border; };

function ChevronSVG() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.textMuted} strokeWidth="2"
      style={{ position: 'absolute', right: 11, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

const timeText = (b) => (b.startAt || b.endAt ? `${fmtDT(b.startAt) ?? 'ngay'} → ${fmtDT(b.endAt) ?? 'không hạn'}` : 'Không hẹn giờ');

function Thumb({ src, width }) {
  return (
    <div style={{ width, aspectRatio: '21 / 8', borderRadius: 9, overflow: 'hidden', flexShrink: 0, background: T.surfaceAlt, border: `1px solid ${T.border}` }}>
      <img src={src} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
    </div>
  );
}

function StatusPill({ banner, onToggle, busy }) {
  const st = timeState(banner);
  return (
    <button type="button" onClick={() => onToggle(banner)} disabled={busy} title={banner.isActive ? 'Bấm để tắt' : 'Bấm để bật'}
      style={{ border: 'none', cursor: busy ? 'wait' : 'pointer', padding: '4px 10px', borderRadius: 99, fontFamily: FONT, fontSize: 11.5, fontWeight: 700, color: st.color, background: st.bg, opacity: busy ? 0.6 : 1, whiteSpace: 'nowrap' }}>
      {st.text}
    </button>
  );
}

function RowActions({ banner, onEdit, onDelete }) {
  return (
    <div style={{ display: 'flex', gap: 5 }}>
      <ActionBtn icon={Pencil} variant="edit" onClick={() => onEdit(banner)} title="Chỉnh sửa" />
      <ActionBtn icon={Trash2} variant="danger" onClick={() => onDelete(banner)} title="Xóa" />
    </div>
  );
}

function MobileBannerList({ loading, loadError, error, refetch, items, isPlaceholderData, emptyText, h }) {
  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} style={{ height: 96, borderRadius: 14, border: `1px solid ${T.border}`, ...shimmer(i * 0.1) }} />
        ))}
      </div>
    );
  }
  if (loadError) {
    return (
      <div style={{ padding: '48px 0', textAlign: 'center' }}>
        <AlertCircle size={22} color={T.red} style={{ margin: '0 auto 10px' }} />
        <p style={{ fontFamily: FONT, fontSize: 13.5, color: T.red, margin: '0 0 12px' }}>{getApiErrorMessage(error, 'Không tải được danh sách banner')}</p>
        <button type="button" onClick={() => refetch()} style={{ padding: '7px 16px', borderRadius: 8, background: T.surface, border: `1px solid ${T.border}`, cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600, color: T.textSub }}>Thử lại</button>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div style={{ padding: '56px 0', textAlign: 'center' }}>
        <Search size={22} color={T.textMuted} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
        <p style={{ fontFamily: FONT, fontSize: 13.5, color: T.textMuted, margin: 0 }}>{emptyText}</p>
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: isPlaceholderData ? 0.55 : 1, transition: 'opacity 0.15s' }}>
      {items.map((b) => (
        <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: 12, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14, boxShadow: T.shadow, padding: 12 }}>
          <Thumb src={b.imageUrl} width="100%" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
            <p title={b.title} style={{ margin: 0, fontFamily: FONT, fontSize: 14, fontWeight: 700, color: T.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.title}</p>
            <p style={{ margin: 0, fontFamily: FONT, fontSize: 12, color: T.textSub }}>{placementLabel(b.placement)} · {audienceShort(b.audience)} · thứ tự {b.displayOrder}</p>
            <p style={{ margin: 0, fontFamily: FONT, fontSize: 11.5, color: T.textMuted, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <Clock size={11} /> {timeText(b)}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <StatusPill banner={b} onToggle={h.onToggle} busy={h.isToggling(b)} />
            <RowActions banner={b} onEdit={h.onEdit} onDelete={h.onDelete} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// ── Thống kê: view / click / CTR / đơn / doanh thu ────────────────────────────
const fmtInt = (n) => (n ?? 0).toLocaleString('vi-VN');
const fmtPct = (r) => `${((r ?? 0) * 100).toFixed(1)}%`;
const fmtVnd = (n) => `${fmtInt(n)}đ`;

function BannerStats({ isMobile }) {
  const [range, setRange] = useState(() => ({ from: vnDay(-29), to: vnDay(0) }));
  const { data, isPending, isError, error, refetch, isFetching, isPlaceholderData } = useQuery({
    queryKey: ['admin-banner-stats', range.from, range.to],
    queryFn: async () => {
      const r = await bannerService.getStats(range);
      const d = r?.data ?? r;
      return Array.isArray(d) ? d : (d?.items ?? []);
    },
    placeholderData: (prev) => prev,
  });
  const rows = data ?? NO_BANNERS;
  const t = useMemo(() => {
    const sum = rows.reduce((a, r) => ({
      views: a.views + (r.views ?? 0), clicks: a.clicks + (r.clicks ?? 0),
      dismisses: a.dismisses + (r.dismisses ?? 0), conversions: a.conversions + (r.conversions ?? 0),
      created: a.created + (r.ordersCreated ?? 0), paid: a.paid + (r.ordersPaid ?? 0), revenue: a.revenue + (r.revenue ?? 0),
    }), { views: 0, clicks: 0, dismisses: 0, conversions: 0, created: 0, paid: 0, revenue: 0 });
    return { ...sum, dismissRate: sum.views ? sum.dismisses / sum.views : 0, ctr: sum.views ? sum.clicks / sum.views : 0, conv: sum.clicks ? sum.paid / sum.clicks : 0 };
  }, [rows]);

  const dateInput = { ...inputStyle(false), width: 150 };
  const th = { padding: '12px 14px', textAlign: 'right', fontFamily: FONT, fontSize: 11, fontWeight: 600, color: T.textMuted, letterSpacing: '0.06em', textTransform: 'uppercase', borderBottom: `1px solid ${T.border}`, whiteSpace: 'nowrap' };
  const td = { padding: '12px 14px', textAlign: 'right', fontFamily: FONT, fontSize: 13, color: T.textSub, whiteSpace: 'nowrap' };
  const cards = [
    { label: 'Lượt xem', value: fmtInt(t.views) },
    { label: 'Lượt click', value: fmtInt(t.clicks) },
    { label: 'CTR', value: fmtPct(t.ctr) },
    { label: 'Đóng popup', value: `${fmtInt(t.dismisses)} · ${fmtPct(t.dismissRate)}` },
    { label: 'Đến trang đích', value: fmtInt(t.conversions) },
    { label: 'Đơn đã trả tiền', value: `${fmtInt(t.paid)} / ${fmtInt(t.created)}` },
    { label: 'Doanh thu', value: fmtVnd(t.revenue) },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
        <Field label="Từ ngày"><input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} style={dateInput} /></Field>
        <Field label="Đến ngày (gồm)"><input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} style={dateInput} /></Field>
        {[['7 ngày', -6], ['30 ngày', -29], ['90 ngày', -89]].map(([label, off]) => (
          <button key={label} type="button" onClick={() => setRange({ from: vnDay(off), to: vnDay(0) })}
            style={{ height: 42, padding: '0 14px', borderRadius: 10, background: T.surface, border: `1px solid ${T.border}`, cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600, color: T.textSub }}>
            {label}
          </button>
        ))}
        <button type="button" onClick={() => refetch()} disabled={isFetching}
          style={{ height: 42, display: 'flex', alignItems: 'center', gap: 6, padding: '0 14px', borderRadius: 10, background: T.surface, border: `1px solid ${T.border}`, cursor: isFetching ? 'wait' : 'pointer', fontFamily: FONT, fontSize: 13, color: T.textSub }}>
          <RefreshCw size={13} /> Tải lại
        </button>
      </div>

      {isError && !data ? (
        <div style={{ padding: '48px 0', textAlign: 'center' }}>
          <AlertCircle size={22} color={T.red} style={{ margin: '0 auto 10px' }} />
          <p style={{ fontFamily: FONT, fontSize: 13.5, color: T.red, margin: '0 0 12px' }}>{getApiErrorMessage(error, 'Không tải được thống kê')}</p>
          <button type="button" onClick={() => refetch()} style={{ padding: '7px 16px', borderRadius: 8, background: T.surface, border: `1px solid ${T.border}`, cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600, color: T.textSub }}>Thử lại</button>
        </div>
      ) : isPending ? (
        <div style={{ height: 220, borderRadius: 14, border: `1px solid ${T.border}`, ...shimmer() }} />
      ) : (
        <div style={{ opacity: isPlaceholderData ? 0.55 : 1, transition: 'opacity 0.15s' }}>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${isMobile ? 130 : 160}px, 1fr))`, gap: 10, marginBottom: 16 }}>
            {cards.map((c) => (
              <div key={c.label} style={{ padding: '12px 16px', borderRadius: 12, background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
                <p style={{ fontFamily: FONT, fontSize: 11, color: T.textMuted, margin: '0 0 2px' }}>{c.label}</p>
                <p style={{ fontFamily: FONT_TITLE, fontSize: 18, fontWeight: 700, color: T.text, letterSpacing: '-0.02em', margin: 0 }}>{c.value}</p>
              </div>
            ))}
          </div>
          <div style={{ background: T.surface, borderRadius: 16, border: `1px solid ${T.border}`, boxShadow: T.shadow, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
              <thead>
                <tr style={{ background: T.surfaceAlt }}>
                  <th style={{ ...th, textAlign: 'left' }}>Banner</th>
                  {['Xem', 'Click', 'CTR', 'Đóng', 'Tỉ lệ đóng', 'Đến trang đích', 'Đơn tạo', 'Đơn trả tiền', 'Chuyển đổi', 'Doanh thu'].map((c) => <th key={c} style={th}>{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={11} style={{ padding: '48px 0', textAlign: 'center', fontFamily: FONT, fontSize: 13.5, color: T.textMuted }}>Chưa có dữ liệu trong khoảng này</td></tr>
                ) : rows.map((r) => (
                  <tr key={r.bannerId} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <td style={{ ...td, textAlign: 'left', color: T.text, fontWeight: 600, maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.title}>{r.title}</td>
                    <td style={td}>{fmtInt(r.views)}</td>
                    <td style={td}>{fmtInt(r.clicks)}</td>
                    <td style={td}>{fmtPct(r.ctr)}</td>
                    <td style={td}>{fmtInt(r.dismisses)}</td>
                    <td style={td}>{r.views ? fmtPct((r.dismisses ?? 0) / r.views) : '—'}</td>
                    <td style={td}>{fmtInt(r.conversions)}</td>
                    <td style={td}>{fmtInt(r.ordersCreated)}</td>
                    <td style={td}>{fmtInt(r.ordersPaid)}</td>
                    <td style={td}>{fmtPct(r.conversionRate)}</td>
                    <td style={{ ...td, color: T.text, fontWeight: 600 }}>{fmtVnd(r.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ fontFamily: FONT, fontSize: 11.5, color: T.textMuted, margin: '10px 2px 0' }}>
            CTR = click / xem · Chuyển đổi = đơn trả tiền / click · Đóng = X / ESC / click nền · Đến trang đích = đã mở trang đích sau khi click. Mỗi banner chỉ tính 1 lượt xem / phiên; click trên đơn lấy từ link có <code>banner=…</code>.
          </p>
        </div>
      )}
    </div>
  );
}

export default function AdminBanners() {
  const isMobile = useIsMobile();
  const toast = useToast();

  // ── UI state (bộ lọc + đích của từng modal) ──────────────────────────────
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 350).trim(); // chỉ gọi API khi ngừng gõ
  const [statusFilter, setStatusFilter] = useState('');
  const [placement, setPlacement] = useState('');
  const [dialog, setDialog] = useState(null); // { type: 'form' | 'delete', banner? }
  const [tab, setTab] = useState('list'); // 'list' | 'stats'

  // Trang gắn với chữ ký bộ lọc: đổi bộ lọc → tự về trang 1, KHÔNG cần useEffect (hết cảnh fetch 2 lần).
  const filterSig = `${search}|${statusFilter}|${placement}`;
  const [pageState, setPageState] = useState({ sig: filterSig, page: 1 });
  const page = pageState.sig === filterSig ? pageState.page : 1;
  const setPage = (p) => setPageState({ sig: filterSig, page: p });

  // ── Server state (TanStack Query) ────────────────────────────────────────
  const { data, isPending, isError, error, isFetching, isPlaceholderData, refetch } = useAdminBanners({
    page,
    pageSize: PAGE_SIZE,
    search,
    isActive: statusFilter === '' ? undefined : statusFilter === 'true',
    placement: placement || undefined,
  });
  const items = data?.items ?? NO_BANNERS;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const loadError = isError && !data;
  const hasFilter = !!(search || statusFilter || placement);
  const emptyText = hasFilter ? 'Không có banner nào khớp bộ lọc' : 'Chưa có banner nào';

  const refresh = useRefreshBanners();
  const { toggleActive } = useBannerMutations();

  const closeDialog = useCallback(() => setDialog(null), []);

  // Xoá người cuối của trang → lùi 1 trang
  const handleDeleted = () => { if (items.length === 1 && page > 1) setPage(page - 1); };

  const handleToggle = async (b) => {
    try {
      await toggleActive.mutateAsync(b);
      // Đang lọc theo trạng thái: banner vừa đổi sẽ rời khỏi trang → lùi 1 trang nếu trang trống
      if (statusFilter !== '' && items.length === 1 && page > 1) setPage(page - 1);
      toast.success(b.isActive ? `Đã tắt "${b.title}"` : `Đã bật "${b.title}"`);
    } catch (e) {
      toast.error(getApiErrorMessage(e, 'Không thể đổi trạng thái'));
    }
  };

  const handlers = {
    onToggle: handleToggle,
    onEdit: (b) => setDialog({ type: 'form', banner: b }),
    onDelete: (b) => setDialog({ type: 'delete', banner: b }),
    isToggling: (b) => toggleActive.isPending && toggleActive.variables?.id === b.id,
  };

  // ── Derived stats (trang hiện tại; tổng từ API) ──
  const states = items.map((b) => timeState(b).text);
  const showingCount = states.filter((t) => t === 'Đang hiển thị').length;
  const upcomingCount = states.filter((t) => t === 'Sắp diễn ra').length;
  const offCount = states.filter((t) => t === 'Đã tắt' || t === 'Đã hết hạn').length;

  return (
    <div data-page="" style={{ padding: isMobile ? '20px 16px 32px' : '28px 32px 64px', maxWidth: 1200, fontFamily: FONT }}>
      <style>{ADMIN_GOOGLE_FONTS}</style>

      {/* ── Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 22 }}>
        <div>
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: '0 0 3px', fontFamily: FONT, letterSpacing: '0.04em', textTransform: 'uppercase' }}>Quản lý</p>
          <h2 style={{ fontFamily: FONT_TITLE, fontSize: 23, fontWeight: 700, color: T.text, letterSpacing: '-0.03em', display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
            Banner
            <span style={{ fontSize: 13.5, fontWeight: 500, color: T.textMuted, letterSpacing: 0, fontFamily: FONT }}>· {total.toLocaleString('vi-VN')}</span>
          </h2>
        </div>
        <div data-admin-actions="" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={refresh} disabled={isFetching}
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: FONT, fontSize: 13, fontWeight: 500, color: T.textSub, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 9, padding: '8px 16px', cursor: isFetching ? 'wait' : 'pointer' }}>
            <RefreshCw size={14} /> Làm mới
          </button>
          <button type="button" onClick={() => setDialog({ type: 'form', banner: null })}
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: FONT, fontSize: 13, fontWeight: 600, color: '#fff', background: T.accent, border: `1px solid ${T.accent}`, borderRadius: 9, padding: '8px 16px', cursor: 'pointer' }}>
            <Plus size={14} /> Thêm banner
          </button>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div role="tablist" style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 11, background: T.surfaceAlt, border: `1px solid ${T.border}`, marginBottom: 18 }}>
        {[['list', 'Danh sách', ImageIcon], ['stats', 'Thống kê', BarChart3]].map(([key, label, Icon]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600,
              background: tab === key ? T.surface : 'transparent', color: tab === key ? T.text : T.textMuted, boxShadow: tab === key ? T.shadow : 'none' }}>
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>

      {tab === 'stats' ? <BannerStats isMobile={isMobile} /> : (
      <>
      {/* ── Stat chips ── */}
      {!isPending && total > 0 && (
        <div data-admin-stats="" style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
          {[
            { icon: Eye, label: 'Đang hiển thị trên trang', short: 'Hiển thị', value: showingCount, accent: T.accent },
            { icon: Clock, label: 'Sắp diễn ra trên trang', short: 'Sắp diễn ra', value: upcomingCount, accent: T.blue },
            { icon: EyeOff, label: 'Tắt / hết hạn trên trang', short: 'Tắt / hết hạn', value: offCount, accent: T.gold },
          ].map(({ icon: Icon, label, short, value, accent }) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderRadius: 12, background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
              <div style={{ width: 32, height: 32, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `${accent}15` }}>
                <Icon size={14} color={accent} />
              </div>
              <div>
                <p style={{ fontFamily: FONT, fontSize: 11, color: T.textMuted, margin: '0 0 1px' }}>{isMobile ? short : label}</p>
                <p style={{ fontFamily: FONT_TITLE, fontSize: 17, fontWeight: 700, color: T.text, letterSpacing: '-0.02em', margin: 0 }}>{value}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Filters ── */}
      <div data-admin-filters="" style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 200, position: 'relative' }}>
          <Search size={14} color={T.textMuted} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
          <input placeholder="Tìm theo tiêu đề…" aria-label="Tìm banner" value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
            onFocus={focusOn} onBlur={focusOff}
            style={{ width: '100%', height: 42, padding: '0 14px 0 38px', borderRadius: 11, background: T.surface, border: `1px solid ${T.border}`, fontFamily: FONT, fontSize: 13.5, color: T.text, outline: 'none', boxShadow: T.shadow, transition: 'border-color 0.15s', boxSizing: 'border-box' }} />
        </div>
        <div style={{ position: 'relative' }}>
          <select value={placement} onChange={(e) => setPlacement(e.target.value)} onFocus={focusOn} onBlur={focusOff}
            style={{ ...selectStyle(placement), minWidth: isMobile ? 150 : 200 }}>
            <option value="">Mọi vị trí</option>
            {PLACEMENTS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          <ChevronSVG />
        </div>
        <div style={{ position: 'relative' }}>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} onFocus={focusOn} onBlur={focusOff}
            style={{ ...selectStyle(statusFilter), minWidth: 170 }}>
            {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ChevronSVG />
        </div>
      </div>

      {/* ── Table (desktop) / Cards (mobile) ── */}
      {isMobile ? (
        <MobileBannerList loading={isPending} loadError={loadError} error={error} refetch={refetch} items={items}
          isPlaceholderData={isPlaceholderData} emptyText={emptyText} h={handlers} />
      ) : (
        <div style={{ background: T.surface, borderRadius: 16, border: `1px solid ${T.border}`, boxShadow: T.shadow, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: T.surfaceAlt }}>
                {COLS.map((c) => (
                  <th key={c || 'actions'} style={{ padding: '12px 18px', textAlign: 'left', fontFamily: FONT, fontSize: 11, fontWeight: 600, color: T.textMuted, letterSpacing: '0.06em', textTransform: 'uppercase', borderBottom: `1px solid ${T.border}` }}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody style={{ opacity: isPlaceholderData ? 0.55 : 1, transition: 'opacity 0.15s' }}>
              {isPending ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx} style={{ borderBottom: `1px solid ${T.border}` }}>
                    {[260, 150, 90, 170, 40, 100, 70].map((w, j) => (
                      <td key={j} style={{ padding: '15px 18px' }}>
                        <div style={{ height: 13, width: w, maxWidth: '100%', borderRadius: 6, ...shimmer() }} />
                      </td>
                    ))}
                  </tr>
                ))
              ) : loadError ? (
                <tr>
                  <td colSpan={COLS.length} style={{ padding: '56px 0', textAlign: 'center' }}>
                    <AlertCircle size={22} color={T.red} style={{ margin: '0 auto 10px' }} />
                    <p style={{ fontFamily: FONT, fontSize: 13.5, color: T.red, margin: '0 0 12px' }}>{getApiErrorMessage(error, 'Không tải được danh sách banner')}</p>
                    <button type="button" onClick={() => refetch()}
                      style={{ padding: '7px 16px', borderRadius: 8, background: T.surface, border: `1px solid ${T.border}`, cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600, color: T.textSub }}>
                      Thử lại
                    </button>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={COLS.length} style={{ padding: '64px 0', textAlign: 'center' }}>
                    <Search size={22} color={T.textMuted} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
                    <p style={{ fontFamily: FONT, fontSize: 13.5, color: T.textMuted, margin: 0 }}>{emptyText}</p>
                  </td>
                </tr>
              ) : (
                items.map((b, i) => (
                  <motion.tr key={b.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.02 }}
                    style={{ borderBottom: `1px solid ${T.border}`, transition: 'background 0.1s' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = T.surfaceHov; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                    <td style={{ padding: '12px 18px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <Thumb src={b.imageUrl} width={120} />
                        <div style={{ minWidth: 0 }}>
                          <p title={b.title} style={{ margin: 0, fontFamily: FONT, fontSize: 13.5, fontWeight: 600, color: T.text, maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.title}</p>
                          {(b.rawLinkUrl ?? b.linkUrl) && (
                            <p title={b.rawLinkUrl ?? b.linkUrl} style={{ margin: '3px 0 0', fontFamily: FONT, fontSize: 11.5, color: T.blue, display: 'flex', alignItems: 'center', gap: 4, maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <LinkIcon size={11} style={{ flexShrink: 0 }} /> {b.rawLinkUrl ?? b.linkUrl}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '12px 18px', fontFamily: FONT, fontSize: 12.5, color: T.textSub }}>{placementLabel(b.placement)}</td>
                    <td style={{ padding: '12px 18px', fontFamily: FONT, fontSize: 12.5, color: T.textSub }}>
                      {audienceShort(b.audience)}
                      {b.planId && <span style={{ display: 'block', marginTop: 2, fontSize: 11, color: T.textMuted }}>Gói: {b.planId}</span>}
                    </td>
                    <td style={{ padding: '12px 18px', fontFamily: FONT, fontSize: 12, color: T.textMuted }}>{timeText(b)}</td>
                    <td style={{ padding: '12px 18px', fontFamily: FONT, fontSize: 13, color: T.textSub }}>{b.displayOrder}</td>
                    <td style={{ padding: '12px 18px' }}>
                      <StatusPill banner={b} onToggle={handlers.onToggle} busy={handlers.isToggling(b)} />
                    </td>
                    <td style={{ padding: '12px 18px' }}>
                      <RowActions banner={b} onEdit={handlers.onEdit} onDelete={handlers.onDelete} />
                    </td>
                  </motion.tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <AdminPagination page={page} totalPages={totalPages} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} isFetching={isFetching} itemLabel="banner" />

      </>
      )}

      {/* ── Modals ── */}
      <BannerFormModal
        open={dialog?.type === 'form'}
        banner={dialog?.type === 'form' ? dialog.banner : null}
        onClose={closeDialog}
        onDone={closeDialog}
      />
      <BannerDeleteModal banner={dialog?.type === 'delete' ? dialog.banner : null} onClose={closeDialog} onDeleted={handleDeleted} />
    </div>
  );
}