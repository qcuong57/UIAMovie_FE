// src/components/common/PromoBanner.jsx
// <PromoBanner placement="HomeHero" />  |  "HomeMiddle"  |  "PricingPage"  |  "PlayerPage"  |  "TopBar"  |  "MovieDetail"  |  "Browse"
// Không có banner hợp lệ → không render gì. Có banner → mở ra mượt (không giật layout).
//
// Ảnh upload KHÔNG cần đúng size: khung luôn theo tỉ lệ thật của ảnh (imageWidth/Height do admin form gửi lên).
// Bảng dưới chỉ là kích thước khuyến nghị / tỉ lệ dự phòng khi banner cũ chưa có size:
//   HomeHero    1920×720  / mobile 960×1200
//   TopBar      1920×80   / mobile 960×120
//   HomeMiddle  1920×400  / mobile 960×480
//   PricingPage 1600×500  / mobile 960×600
//   PlayerPage  970×250   / mobile 640×200
//
// Carousel:
//   • Trượt ngang (slide) + kéo/vuốt bằng chuột & cảm ứng, phím ← →
//   • Tự chuyển mỗi ROTATE_MS — dừng khi hover / focus bàn phím / kéo / tab ẩn
//   • Nút trước/sau + chấm điều hướng (góc dưới trái) chỉ hiện khi hover / focus (mobile: khi đang vuốt)
//   • Thông tin động: nhãn "Quảng cáo" góc trên trái (prop adLabel, truyền null để ẩn) + thẻ glass góc dưới phải
//     [badge · phụ đề (subtitleText | subtitle | description) · giá ưu đãi lớn + giá gốc gạch ngang · CTA đỏ có mũi tên]

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { animate, motion, useMotionValue } from 'framer-motion';
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useBanners } from '../../hooks/common/useBanners';
import { trackBannerClick, trackBannerView } from '../../services/promotionService';
import useBannerViewable from '../../hooks/common/useBannerViewable';
import { selectBanners } from '../../utils/bannerTargeting';
import { MOTION } from '../../motion-configs/motionConfig';
import { C, FONT_DISPLAY } from '../../context/homeTokens';

const ROTATE_MS = 6000;
const SWIPE_RATIO = 0.2; // kéo quá 20% bề rộng (hoặc vuốt đủ nhanh) thì chuyển slide
const MOBILE_QUERY = '(max-width: 640px)'; // phải trùng media của <source>

const INK = '#0b0b0c';
const ACCENT_HOVER = '#c4141a';
const CORNER_GAP = 12; // khoảng cách thẻ / chấm điều hướng tới mép banner

// [desktop, mobile] — khớp BannerPlacementRules (Width/Height)
const RATIO = {
  HomeHero: ['1920 / 720', '960 / 1200'],
  TopBar: ['1920 / 80', '960 / 120'],
  HomeMiddle: ['1920 / 400', '960 / 480'],
  PricingPage: ['1600 / 500', '960 / 600'],
  PlayerPage: ['970 / 250', '640 / 200'],
  MovieDetail: ['1600 / 400', '960 / 480'],
  Browse: ['1920 / 300', '960 / 360'],
};

// Chiều cao tối đa [desktop, mobile] (px): ảnh cao hơn mức này vẫn giữ nguyên tỉ lệ, phần thừa hai bên lấp bằng backgroundColor
const MAX_H = {
  HomeHero: [760, 560],
  TopBar: [110, 72],
  HomeMiddle: [560, 400],
  PricingPage: [560, 420],
  PlayerPage: [300, 220],
  MovieDetail: [420, 340],
  Browse: [320, 260],
};

const ratioNum = (str) => { const [a, b] = str.split('/').map(Number); return a / b; };

// Tỉ lệ thật của ảnh theo kích thước server lưu (mobile dùng ảnh mobile nếu có)
const bannerDims = (b, mobile) => {
  const m = mobile && b.mobileImageUrl;
  const w = m ? b.mobileImageWidth : b.imageWidth;
  const h = m ? b.mobileImageHeight : b.imageHeight;
  return w > 0 && h > 0 ? w / h : null;
};
const sizeKey = (b, mobile) => `${b.id}:${mobile && b.mobileImageUrl ? 'm' : 'd'}`;

const isInternal = (url) => typeof url === 'string' && url.startsWith('/') && !url.startsWith('//');

function useMedia(query) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

// Hover đặt ở thẻ cha (.pb-wrap) để toàn bộ thẻ kích hoạt hiệu ứng. Tôn trọng prefers-reduced-motion.
const PB_CSS = `
.pb-card{transition:border-color .2s ease,transform .25s ease,background-color .2s ease}
.pb-cta{transition:background-color .2s ease,transform .2s ease}
.pb-cta svg{transition:transform .2s ease}
.pb-wrap:hover .pb-card,.pb-wrap:focus-visible .pb-card{border-color:rgba(255,255,255,.34);transform:translateY(-2px)}
.pb-wrap:hover .pb-cta,.pb-wrap:focus-visible .pb-cta{background:${ACCENT_HOVER}}
.pb-wrap:hover .pb-cta svg,.pb-wrap:focus-visible .pb-cta svg{transform:translateX(3px)}
.pb-nav{display:flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;border:1px solid rgba(255,255,255,.18);border-radius:50%;background:rgba(10,10,12,.88);color:#e8eaf0;cursor:pointer}
.pb-nav:hover{border-color:rgba(255,255,255,.4)}
.pb-nav,.pb-ctl{transition:opacity .2s ease,border-color .15s ease}
.pb-nav:focus-visible,.pb-dot:focus-visible,.pb-wrap:focus-visible{outline:2px solid ${C.accent};outline-offset:-2px}
.pb-nav:focus-visible,.pb-dot:focus-visible{outline-offset:2px}
@media (prefers-reduced-motion: reduce){.pb-card,.pb-cta,.pb-cta svg,.pb-nav,.pb-ctl{transition:none}.pb-wrap:hover .pb-card,.pb-wrap:hover .pb-cta svg{transform:none}}
`;

// shield: ref báo "vừa kéo" → chặn click nhầm vào link khi người dùng đang vuốt
function Wrap({ banner, children, style, className = '', active = true, shield }) {
  const url = banner.linkUrl;
  const cls = `pb-wrap ${className}`.trim();
  if (!url) return <div className={cls} style={style}>{children}</div>;
  const common = {
    className: cls,
    style,
    draggable: false,
    'aria-label': banner.title,
    tabIndex: active ? 0 : -1,
    onClick: (e) => {
      if (shield?.current) { e.preventDefault(); return; }
      trackBannerClick(banner.id);
    },
  };
  return isInternal(url)
    ? <Link to={url} {...common}>{children}</Link>
    : <a href={url} target={banner.openInNewTab ? '_blank' : undefined} rel="noopener noreferrer sponsored" {...common}>{children}</a>;
}

// ── Ảnh responsive qua Cloudinary: mỗi thiết bị tải đúng cỡ, tự chọn định dạng/chất lượng, không bao giờ phóng to (c_limit) ──
const DESKTOP_WIDTHS = [640, 1024, 1440, 1920, 2560];
const MOBILE_WIDTHS = [480, 720, 960];

const isCloudinary = (u) => typeof u === 'string' && u.includes('res.cloudinary.com') && u.includes('/upload/');
const cldAt = (u, w) => u.replace('/upload/', `/upload/f_auto,q_auto,c_limit,w_${w}/`);
const cldSet = (u, widths, maxW) => {
  if (!isCloudinary(u)) return undefined;
  // Không tạo cỡ lớn hơn ảnh gốc (giữ lại 1 cỡ đầu tiên ≥ ảnh gốc để vẫn dùng được hết độ phân giải)
  const list = maxW ? [...widths.filter((w) => w < maxW), maxW] : widths;
  return [...new Set(list)].map((w) => `${cldAt(u, w)} ${w}w`).join(', ');
};

function Img({ banner, style, eager, onLoad }) {
  const desktopSet = cldSet(banner.imageUrl, DESKTOP_WIDTHS, banner.imageWidth);
  const mobileSet = cldSet(banner.mobileImageUrl, MOBILE_WIDTHS, banner.mobileImageWidth);
  return (
    <picture>
      {banner.mobileImageUrl && (
        <source media={MOBILE_QUERY} srcSet={mobileSet || banner.mobileImageUrl} sizes={mobileSet ? '100vw' : undefined} />
      )}
      <img
        src={isCloudinary(banner.imageUrl) ? cldAt(banner.imageUrl, 1920) : banner.imageUrl}
        srcSet={desktopSet}
        sizes={desktopSet ? '(min-width: 1440px) 1440px, 100vw' : undefined}
        fetchpriority={eager ? 'high' : undefined}
        alt={banner.altText || banner.title}
        width={banner.imageWidth || undefined}
        height={banner.imageHeight || undefined}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onLoad={onLoad}
        draggable={false}
        style={style}
      />
    </picture>
  );
}

// Thẻ thông tin hiện khi có badge / phụ đề / giá / CTA (tiêu đề đã có trong ảnh + aria-label)
const getSubtitle = (b) => b.subtitleText || b.subtitle || b.description || '';
const hasInfo = (b) => Boolean(b.badgeText || b.ctaText || b.plan || getSubtitle(b));

/**
 * Lớp thông tin trên banner — Premium Advertising UI (Netflix / Disney+ / các sàn thương mại lớn):
 *  • Góc trên TRÁI: nhãn trung tính "Quảng cáo".
 *  • Góc dưới PHẢI: MỘT thẻ glass (nền tối bán trong suốt, blur, viền sáng, bo góc lớn) gồm 4 tầng:
 *        [badge giảm giá]
 *        phụ đề (tối đa 2 dòng)
 *        GIÁ ƯU ĐÃI (lớn)  giá gốc gạch ngang (trung tính)        [CTA đỏ  ➜]
 *  • Cả thẻ là một link (click được toàn bộ); hover: sáng viền, nâng nhẹ, CTA đổi màu mượt, mũi tên nhích.
 *  • Banner mobile dạng ngang (thấp) → chế độ compact một hàng để không che artwork.
 */
function InfoCorner({ banner, isMobile, reduceMotion, shield, adLabel, ratio }) {
  const { badgeText, ctaText, plan } = banner;
  const subtitle = getSubtitle(banner);
  const showCard = hasInfo(banner);
  const compact = isMobile && ratio > 1.4; // khung mobile thấp (vd. PlayerPage 640×200)
  const fade = {
    initial: { opacity: 0, y: reduceMotion ? 0 : 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduceMotion ? 0 : MOTION.duration.fast, ease: MOTION.ease.cinematic },
  };

  const badge = badgeText && (
    <span
      style={{
        alignSelf: 'flex-start', background: C.accent, color: '#fff',
        fontWeight: 800, fontSize: isMobile ? 10.5 : 11.5, letterSpacing: 0.3, lineHeight: 1,
        padding: isMobile ? '4px 7px' : '5px 9px', borderRadius: 4, whiteSpace: 'nowrap',
      }}
    >
      {badgeText}
    </span>
  );

  const price = plan && (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 8, minWidth: 0, whiteSpace: 'nowrap' }}>
      <span style={{ fontWeight: 800, fontSize: compact ? 15 : isMobile ? 20 : 26, lineHeight: 1.05, letterSpacing: -0.4, color: '#fff' }}>
        {plan.priceDisplay}
      </span>
      {plan.originalPriceDisplay && !compact && (
        <span style={{ textDecoration: 'line-through', color: 'rgba(255,255,255,0.5)', fontSize: isMobile ? 11.5 : 13, fontWeight: 500 }}>
          {plan.originalPriceDisplay}
        </span>
      )}
    </span>
  );

  const cta = ctaText ? (
    <span
      className="pb-cta"
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexShrink: 0,
        height: compact ? 30 : isMobile ? 36 : 40, padding: compact ? '0 10px' : isMobile ? '0 12px' : '0 16px',
        borderRadius: 6, background: C.accent, color: '#fff', fontWeight: 700,
        fontSize: compact ? 12 : isMobile ? 12.5 : 13.5, whiteSpace: 'nowrap',
      }}
    >
      {ctaText}
      <ArrowRight size={compact ? 14 : 16} strokeWidth={2.5} aria-hidden="true" />
    </span>
  ) : null;

  return (
    <>
      {adLabel && (
        <span
          style={{
            position: 'absolute', top: CORNER_GAP, left: CORNER_GAP, zIndex: 2, pointerEvents: 'none',
            background: 'rgba(11,11,12,0.72)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.92)',
            fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: isMobile ? 10 : 11, letterSpacing: 0.2,
            padding: isMobile ? '2px 6px' : '3px 8px', borderRadius: 4, lineHeight: 1.3,
          }}
        >
          {adLabel}
        </span>
      )}

      {showCard && (
        <motion.div
          {...fade}
          style={{
            position: 'absolute', right: CORNER_GAP, bottom: CORNER_GAP, zIndex: 2,
            width: compact ? 'auto' : isMobile ? 'min(240px, calc(100% - 24px))' : 'min(320px, calc(100% - 24px))',
            maxWidth: `calc(100% - ${CORNER_GAP * 2}px)`,
          }}
        >
          <Wrap banner={banner} shield={shield} style={{ display: 'block', textDecoration: 'none', fontFamily: FONT_DISPLAY }}>
            <div
              className="pb-card"
              style={{
                display: 'flex', flexDirection: 'column', gap: compact ? 0 : isMobile ? 8 : 10,
                padding: compact ? '8px 8px 8px 12px' : isMobile ? '12px' : '16px 16px 16px 18px',
                borderRadius: 8, color: '#fff',
                background: 'rgba(12,12,14,0.94)',
                border: '1px solid rgba(255,255,255,0.14)',
              }}
            >
              {compact ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {badge}{price}{cta}
                </div>
              ) : (
                <>
                  {badge}
                  {subtitle && (
                    <span
                      style={{
                        color: 'rgba(255,255,255,0.78)', fontSize: isMobile ? 12 : 13, lineHeight: 1.4, fontWeight: 500,
                        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                      }}
                    >
                      {subtitle}
                    </span>
                  )}
                  {(plan || cta) && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 2 }}>
                      {price || <span />}
                      {cta}
                    </div>
                  )}
                </>
              )}
            </div>
          </Wrap>
        </motion.div>
      )}
    </>
  );
}

/** Mở ra bằng chiều cao 0 → auto: banner đến muộn không đẩy nội dung bên dưới nhảy cái bụp. */
function Reveal({ children }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div style={{ display: 'grid', gridTemplateRows: open ? '1fr' : '0fr', transition: 'grid-template-rows 0.3s ease' }}>
      <div style={{ minHeight: 0, overflow: 'hidden' }}>{children}</div>
    </div>
  );
}

/** Nút trước/sau hai bên — chỉ hiện khi hover / focus bàn phím / đang kéo (giống BackdropCarousel). */
function ArrowButton({ side, label, visible, onClick }) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      className="pb-nav"
      aria-label={label}
      onClick={onClick}
      style={{
        position: 'absolute', top: '50%', [side]: 12, transform: 'translateY(-50%)', zIndex: 2,
        opacity: visible ? 1 : 0, pointerEvents: visible ? 'auto' : 'none',
      }}
    >
      <Icon size={18} strokeWidth={2.5} aria-hidden="true" />
    </button>
  );
}

/**
 * Khung banner luôn khớp tỉ lệ ảnh thật (không cắt, không méo):
 *  1) kích thước server lưu → 2) kích thước tự đo khi ảnh tải xong → 3) tỉ lệ chuẩn của vị trí.
 * Carousel dùng tỉ lệ của banner đầu; ảnh khác tỉ lệ được "contain" + nền backgroundColor (không bị cắt).
 * wrapperStyle: khoảng cách ngoài, chỉ áp khi CÓ banner (không để lại khoảng trống khi rỗng).
 */
export default function PromoBanner({ placement, className, style, wrapperStyle, adLabel = 'Quảng cáo', maxHeight, fit, genres }) {
  const { data: rawBanners } = useBanners(placement);
  const isMobile = useMedia(MOBILE_QUERY);
  // Lọc theo thiết bị + thể loại của trang (prop genres) + chọn 1 banner mỗi nhóm A/B
  const genreKey = (genres ?? []).join('|');
  const banners = useMemo(
    () => selectBanners(rawBanners, { isMobile, genres, placement }),
    [rawBanners, isMobile, genreKey, placement], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const reduceMotion = useMedia('(prefers-reduced-motion: reduce)');

  const [idx, setIdx] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const [dismissedId, setDismissedId] = useState(null);
  const [natural, setNatural] = useState({});
  const [width, setWidth] = useState(0);

  const x = useMotionValue(0);
  const viewportRef = useRef(null);
  const wrapRef = useRef(null);
  const dragged = useRef(false);

  const count = banners.length;
  const safeIdx = count ? Math.min(idx, count - 1) : 0;
  const current = banners[safeIdx];

  // Đóng TopBar theo từng banner (id) → banner mới thay vào vẫn hiện lại
  const dismissKey = current ? `banner-dismissed:${current.id}` : null;
  useEffect(() => {
    if (placement !== 'TopBar' || !dismissKey) return;
    try { setDismissedId(sessionStorage.getItem(dismissKey) === '1' ? current.id : null); } catch { setDismissedId(null); }
  }, [placement, dismissKey, current?.id]);

  useEffect(() => {
    const on = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // Chỉ tính lượt xem khi banner nằm trong màn hình ≥ 50% và ở lại ≥ 1 giây (service khử trùng 1 view / banner / phiên)
  const viewable = useBannerViewable(wrapRef, count > 0);
  useEffect(() => {
    if (!current || !viewable || tabHidden || dismissedId === current.id) return;
    trackBannerView(current.id);
  }, [current?.id, viewable, tabHidden, dismissedId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Đo bề rộng khung để trượt theo pixel (cần cho kéo/vuốt)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [count]);

  const slideTo = useCallback(
    (i) => animate(x, -i * width, reduceMotion ? { duration: 0 } : { duration: MOTION.duration.normal, ease: MOTION.ease.cinematic }),
    [x, width, reduceMotion],
  );

  // Đổi slide (nút, đoạn tiến trình, phím, tự chuyển) → trượt tới vị trí mới
  useEffect(() => {
    if (!width) return undefined;
    const controls = slideTo(safeIdx);
    return () => controls.stop();
  }, [safeIdx, width, slideTo]);

  const go = useCallback((n) => setIdx((i) => (count ? (i + n + count) % count : 0)), [count]);

  // Tự chuyển: dừng khi hover / focus bàn phím / đang kéo / tab ẩn. safeIdx trong deps → bấm tay thì đếm lại từ đầu
  useEffect(() => {
    if (count < 2 || placement === 'TopBar' || hovered || focused || dragging || tabHidden || reduceMotion) return undefined;
    const t = setInterval(() => go(1), ROTATE_MS);
    return () => clearInterval(t);
  }, [count, placement, hovered, focused, dragging, tabHidden, reduceMotion, go, safeIdx]);

  if (!count) return null;

  const defCap = (MAX_H[placement] ?? MAX_H.HomeMiddle)[isMobile ? 1 : 0];
  const fallbackRatio = ratioNum((RATIO[placement] ?? RATIO.HomeMiddle)[isMobile ? 1 : 0]);
  const base = placement === 'TopBar' ? current : banners[0];
  // Ưu tiên: prop của chỗ đặt > cài đặt của banner (admin) > mặc định theo vị trí. Mobile luôn dùng mặc định.
  const capH = maxHeight ?? (!isMobile && base.maxHeight ? base.maxHeight : defCap);
  const fitOf = (b) => fit ?? (b.fitMode === 'cover' ? 'cover' : 'contain');
  const ratio = natural[sizeKey(base, isMobile)] ?? bannerDims(base, isMobile) ?? fallbackRatio;
  const onImgLoad = (b) => (e) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    if (!(w > 0 && h > 0)) return;
    const k = sizeKey(b, isMobile);
    setNatural((p) => (p[k] ? p : { ...p, [k]: w / h }));
  };

  // ── Thanh trên cùng ──
  if (placement === 'TopBar') {
    if (dismissedId === current.id) return null;
    const close = () => {
      setDismissedId(current.id);
      try { sessionStorage.setItem(dismissKey, '1'); } catch { /* ignore */ }
    };
    return (
      <div ref={wrapRef} style={wrapperStyle}>
        <style>{PB_CSS}</style>
        <div
          className={className}
          style={{ position: 'relative', width: '100%', aspectRatio: ratio, maxHeight: isMobile ? 72 : 110, background: current.backgroundColor || INK, overflow: 'hidden', ...style }}
        >
          <Wrap banner={current} style={{ display: 'block', width: '100%', height: '100%' }}>
            <Img eager banner={current} onLoad={onImgLoad(current)} style={{ width: '100%', height: '100%', objectFit: fitOf(current), display: 'block' }} />
          </Wrap>
          <button
            type="button" onClick={close} aria-label="Đóng"
            style={{ position: 'absolute', top: '50%', right: 8, transform: 'translateY(-50%)', width: 24, height: 24, borderRadius: 2, border: 'none', cursor: 'pointer', background: 'rgba(11,11,12,0.7)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={14} />
          </button>
        </div>
      </div>
    );
  }

  // ── Carousel / banner ngang ──
  const multi = count > 1;
  const showCtl = hovered || focused || dragging;

  const onDragStart = () => { dragged.current = true; setDragging(true); };
  const onDragEnd = (_, { offset, velocity }) => {
    const power = offset.x + velocity.x * 0.25; // vuốt nhanh cũng tính
    let target = safeIdx;
    if (power < -width * SWIPE_RATIO) target = Math.min(safeIdx + 1, count - 1);
    else if (power > width * SWIPE_RATIO) target = Math.max(safeIdx - 1, 0);
    setIdx(target);
    slideTo(target); // luôn snap — kể cả khi giữ nguyên slide (kéo chưa đủ ngưỡng)
    setDragging(false);
    setTimeout(() => { dragged.current = false; }, 0); // sau khi click (nếu có) đã bị chặn
  };

  const onKeyDown = (e) => {
    if (!multi) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  };

  return (
    <div ref={wrapRef} style={wrapperStyle}>
      <style>{PB_CSS}</style>
      <Reveal>
        <div
          className={className}
          role="region"
          aria-roledescription="carousel"
          aria-label="Ưu đãi"
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHovered(true); }}
          onPointerLeave={() => setHovered(false)}
          onFocus={(e) => setFocused(Boolean(e.target.matches?.(':focus-visible')))}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
          style={{
            position: 'relative', width: '100%', overflow: 'hidden',
            borderRadius: 6, background: '#0f0f10',
            border: `1px solid ${C.border}`, ...style,
          }}
        >
          {/* ── Vùng ảnh: track trượt ngang, kéo/vuốt được ── */}
          <div ref={viewportRef} style={{ position: 'relative', width: '100%', aspectRatio: ratio, maxHeight: capH, overflow: 'hidden' }}>
            <motion.div
              drag={multi ? 'x' : false}
              dragConstraints={{ left: -(count - 1) * width, right: 0 }}
              dragElastic={0.12}
              dragMomentum={false}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              style={{ x, display: 'flex', width: '100%', height: '100%', touchAction: 'pan-y', cursor: multi ? 'grab' : 'default' }}
              whileTap={multi ? { cursor: 'grabbing' } : undefined}
            >
              {banners.map((b, i) => {
                const active = i === safeIdx;
                return (
                  <div
                    key={b.id}
                    role="group"
                    aria-roledescription="slide"
                    aria-label={`${i + 1} / ${count}`}
                    aria-hidden={!active}
                    style={{ position: 'relative', flex: '0 0 100%', height: '100%', overflow: 'hidden', background: b.backgroundColor || undefined }}
                  >
                    <Wrap banner={b} active={active && !hasInfo(b)} shield={dragged} style={{ display: 'block', width: '100%', height: '100%' }}>
                      <Img eager={i === 0} banner={b} onLoad={onImgLoad(b)} style={{ width: '100%', height: '100%', objectFit: fitOf(b), display: 'block' }} />
                    </Wrap>
                  </div>
                );
              })}
            </motion.div>

            {multi && !isMobile && (
              <>
                <ArrowButton side="left" label="Banner trước" visible={showCtl} onClick={() => go(-1)} />
                <ArrowButton side="right" label="Banner sau" visible={showCtl} onClick={() => go(1)} />
              </>
            )}

            {/* Chấm điều hướng: góc dưới TRÁI (nhường góc phải cho thẻ thông tin) */}
            {multi && (
              <div
                className="pb-ctl"
                style={{
                  position: 'absolute', bottom: CORNER_GAP, left: CORNER_GAP, zIndex: 2,
                  display: 'flex', background: 'rgba(11,11,12,0.7)', borderRadius: 3, padding: '0 4px',
                  opacity: showCtl ? 1 : 0, pointerEvents: showCtl ? 'auto' : 'none',
                }}
              >
                {banners.map((b, i) => (
                  <button
                    key={b.id} type="button" className="pb-dot" aria-label={`Banner ${i + 1}`} aria-current={i === safeIdx}
                    onClick={() => setIdx(i)}
                    style={{ height: 20, padding: '0 3px', border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                  >
                    <span style={{ display: 'block', width: i === safeIdx ? 18 : 8, height: 3, background: i === safeIdx ? '#fff' : 'rgba(255,255,255,0.45)', transition: 'width 0.2s' }} />
                  </button>
                ))}
              </div>
            )}

            {/* Thẻ thông tin góc dưới phải — nằm ngoài track nên không bị kéo theo khi vuốt; key=id để animate khi đổi slide */}
            <InfoCorner key={current.id} banner={current} isMobile={isMobile} reduceMotion={reduceMotion} shield={dragged} adLabel={adLabel} ratio={ratio} />
          </div>
        </div>
      </Reveal>
    </div>
  );
}
