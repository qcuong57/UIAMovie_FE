// src/components/common/PromotionPopup.jsx
// Chỉ lo UI. Logic hiện/ẩn, tần suất, tracking nằm ở usePromotionPopup.
// Gắn MỘT lần trong layout: <PromotionPopup />  (xem AppRouter → WithNavbar)
// Hai kiểu hiển thị tự chọn theo nội dung admin nhập:
//   • Có phụ đề / nhãn / nút CTA → ảnh + tấm trắng bên dưới (kiểu Yandex)
//   • Không có chữ               → chỉ ảnh, bấm ảnh là đi tới link (kiểu Shopee)
// Animation dùng framer-motion + token có sẵn (motionConfig, transitions); style inline như phần còn lại của dự án.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import usePromotionPopup, { isInternalUrl } from '../../hooks/common/usePromotionPopup';
import { MOTION } from '../../motion-configs/motionConfig';
import {
  TRANSITION_BUTTON_TAP, TRANSITION_MODAL_BACKDROP, TRANSITION_MODAL_CONTENT, TRANSITION_SPRING_SMOOTH,
} from '../../motion-configs/transitions';
import { C, FONT_BODY } from '../../context/homeTokens';

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const RING = '.promo-ring:focus-visible{outline:2px solid #fff;outline-offset:3px;box-shadow:0 0 0 5px rgba(0,0,0,.55)}';

// ── Variants (hidden → visible → exit), lan xuống con qua label ──────────────
const backdropV = {
  hidden:  { backgroundColor: 'rgba(0,0,0,0)',    backdropFilter: 'blur(0px)', WebkitBackdropFilter: 'blur(0px)', transition: TRANSITION_MODAL_BACKDROP },
  visible: { backgroundColor: 'rgba(0,0,0,0.74)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', transition: TRANSITION_MODAL_BACKDROP },
};
const cardV = {
  hidden:  { opacity: 0, y: 18, scale: 0.95 },
  visible: { opacity: 1, y: 0, scale: 1, transition: TRANSITION_MODAL_CONTENT },
  exit:    { opacity: 0, y: 8, scale: 0.97, transition: { duration: MOTION.duration.fast * 0.6, ease: MOTION.ease.cinematic } },
};
const imageV = { // ảnh "zoom-out" nhẹ khi mở: cảm giác điện ảnh
  hidden:  { scale: 1.08 },
  visible: { scale: 1, transition: { duration: MOTION.duration.slow, ease: MOTION.ease.cinematic } },
};
const panelV = {
  hidden:  {},
  visible: { transition: { staggerChildren: MOTION.stagger.tight, delayChildren: 0.12 } },
};
const itemV = {
  hidden:  { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: MOTION.duration.fast, ease: MOTION.ease.cinematic } },
};
const closeV = {
  hidden:  { opacity: 0, scale: 0.6 },
  visible: { opacity: 1, scale: 1, transition: { ...TRANSITION_SPRING_SMOOTH, delay: 0.25 } },
};
// Giảm chuyển động: chỉ fade rất ngắn
const calmV = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.01 } },
  exit:    { opacity: 0, transition: { duration: 0.01 } },
};

// ── Style ────────────────────────────────────────────────────────────────────
const S = {
  root: { position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overscrollBehavior: 'contain' },
  card: { width: 'min(90vw, 420px)', display: 'flex', flexDirection: 'column', alignItems: 'center', outline: 'none' },
  media: { width: '100%', maxHeight: 'min(62vh, 520px)', borderRadius: 22, overflow: 'hidden' },
  fill: { display: 'block', width: '100%', height: '100%' },
  panel: { width: '100%', marginTop: 4, padding: 18, borderRadius: 22, background: '#fff', color: '#111', display: 'flex', flexDirection: 'column', gap: 12, fontFamily: FONT_BODY, boxShadow: '0 20px 50px rgba(0,0,0,.35)' },
  badge: { alignSelf: 'flex-start', padding: '3px 10px', borderRadius: 999, background: C.accentSoft, color: C.accent, fontSize: 11.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase' },
  sub: { margin: 0, fontSize: 16, lineHeight: 1.45, fontWeight: 600, color: '#141414' },
  cta: { display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, padding: '0 18px', borderRadius: 16, textDecoration: 'none', background: C.accent, color: '#fff', fontWeight: 800, fontSize: 16 },
  close: { flex: 'none', marginTop: 16, width: 52, height: 52, borderRadius: '50%', border: 0, cursor: 'pointer', display: 'grid', placeItems: 'center', background: '#fff', color: '#111', boxShadow: '0 8px 24px rgba(0,0,0,.3)' },
};

function PopupView({ campaign: b, imageSrc, ratio, onPresented, onDismiss, onCta, onClosing }) {
  const calm = useReducedMotion();
  const closingRef = useRef(false);
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const returnFocus = useRef(typeof document !== 'undefined' ? document.activeElement : null);
  const pick = (v) => (calm ? calmV : v);

  const beginClose = useCallback(() => { closingRef.current = true; onClosing(); }, [onClosing]);
  const dismiss = useCallback(() => { if (closingRef.current) return; onDismiss(); beginClose(); }, [onDismiss, beginClose]);
  const cta = useCallback((e) => {
    if (closingRef.current) { e.preventDefault(); return; }
    onCta(e); beginClose();
  }, [onCta, beginClose]);

  // ESC · focus trap · khoá cuộn nền · trả focus
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (closeRef.current ?? dialogRef.current)?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); dismiss(); return; }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0]; const last = items[items.length - 1]; const a = document.activeElement;
      if (!dialogRef.current.contains(a)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    const back = returnFocus.current;
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      if (back && typeof back.focus === 'function') setTimeout(() => back.focus({ preventScroll: true }), 0);
    };
  }, [dismiss]);

  const url = b.linkUrl;
  const external = url && !isInternalUrl(url);
  const newTab = !!b.openInNewTab;
  const linkProps = url ? {
    href: url,
    target: newTab ? '_blank' : undefined,
    rel: newTab || external ? 'noopener noreferrer' : undefined,
    onClick: cta,
  } : null;
  const hasPanel = !!(b.subtitle || b.badgeText || (linkProps && b.ctaText));
  const img = (
    <motion.img src={imageSrc} alt={b.altText || b.title} draggable={false} variants={pick(imageV)}
      style={{ ...S.fill, objectFit: b.fitMode === 'cover' ? 'cover' : 'contain' }} />
  );

  return (
    <motion.div
      style={S.root} role="presentation" onClick={dismiss}
      variants={pick(backdropV)} initial="hidden" animate="visible" exit="hidden"
    >
      <style>{RING}</style>
      <motion.div
        ref={dialogRef} role="dialog" aria-modal="true" aria-label={b.altText || b.title} tabIndex={-1}
        style={S.card} variants={pick(cardV)} onClick={(e) => e.stopPropagation()}
        // `view` chỉ ghi khi animation vào thực sự bắt đầu (không phải lúc mount, không phải lúc thoát)
        onAnimationStart={(def) => { if (def === 'visible' && !closingRef.current) onPresented(); }}
      >
        <div style={{ ...S.media, aspectRatio: ratio, background: b.backgroundColor || 'transparent' }}>
          {linkProps
            ? <a {...linkProps} className="promo-ring" style={{ ...S.fill, cursor: 'pointer' }} aria-label={b.ctaText || b.altText || b.title}>{img}</a>
            : img}
        </div>

        {hasPanel && (
          <motion.div style={S.panel} variants={pick(panelV)}>
            {b.badgeText && <motion.span style={S.badge} variants={pick(itemV)}>{b.badgeText}</motion.span>}
            {b.subtitle && <motion.p style={S.sub} variants={pick(itemV)}>{b.subtitle}</motion.p>}
            {linkProps && b.ctaText && (
              <motion.a {...linkProps} className="promo-ring" style={S.cta} variants={pick(itemV)}
                whileHover={calm ? undefined : { scale: 1.02, filter: 'brightness(1.08)' }}
                whileTap={calm ? undefined : { scale: 0.97, transition: TRANSITION_BUTTON_TAP }}>
                {b.ctaText}
              </motion.a>
            )}
          </motion.div>
        )}

        <motion.button
          ref={closeRef} type="button" className="promo-ring" style={S.close} aria-label="Đóng" onClick={dismiss}
          variants={pick(closeV)}
          whileHover={calm ? undefined : { rotate: 90, transition: TRANSITION_SPRING_SMOOTH }}
          whileTap={calm ? undefined : { scale: 0.92 }}
        >
          <X size={22} />
        </motion.button>
      </motion.div>
    </motion.div>
  );
}

export default function PromotionPopup() {
  const { active, onPresented, onDismiss, onCta, onExited } = usePromotionPopup();
  const [closedToken, setClosedToken] = useState(null); // đã bấm đóng → để AnimatePresence chạy animation thoát
  const show = !!active && closedToken !== active.token;
  return (
    <AnimatePresence onExitComplete={onExited}>
      {show && (
        <PopupView
          key={active.token} campaign={active.campaign} imageSrc={active.imageSrc} ratio={active.ratio}
          onPresented={onPresented} onDismiss={onDismiss} onCta={onCta}
          onClosing={() => setClosedToken(active.token)}
        />
      )}
    </AnimatePresence>
  );
}