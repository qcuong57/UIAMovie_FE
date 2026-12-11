// Thanh banner dính đáy màn hình — CHỈ hiện trên mobile. Gắn 1 lần ở layout gốc:  <StickyBanner />
// Đẩy lên trên thanh điều hướng đáy của app (bottomOffset). Người dùng đóng được; đóng rồi không hiện lại trong phiên đó.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useBanners } from '../../hooks/common/useBanners';
import { trackBannerClick, trackBannerView } from '../../services/promotionService';
import useBannerViewable from '../../hooks/common/useBannerViewable';
import { selectBanners } from '../../utils/bannerTargeting';

const MOBILE_QUERY = '(max-width: 640px)';
const CLOSED_KEY = 'sticky_banner_closed';
const INK = '#0b0b0c';

const isInternal = (u) => typeof u === 'string' && u.startsWith('/') && !u.startsWith('//');
const cld = (u, w) => (u?.includes('res.cloudinary.com') && u.includes('/upload/')
  ? u.replace('/upload/', `/upload/f_auto,q_auto,c_limit,w_${w}/`) : u);

const useIsMobile = () => {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
};

export default function StickyBanner({ bottomOffset = 68, rightInset = 64 }) {
  const isMobile = useIsMobile();
  const { data: raw } = useBanners('StickyBottom');
  const banner = useMemo(() => selectBanners(raw, { isMobile, placement: 'StickyBottom' })[0], [raw, isMobile]);
  const boxRef = useRef(null);
  const [closed, setClosed] = useState(() => {
    try { return sessionStorage.getItem(CLOSED_KEY) === '1'; } catch { return false; }
  });

  const visible = isMobile && banner && !closed;
  const viewable = useBannerViewable(boxRef, !!visible, { threshold: 0.9 }); // thanh cố định luôn trong màn hình; chờ ≥ 1 giây rồi mới tính
  useEffect(() => { if (visible && viewable) trackBannerView(banner.id); }, [visible, viewable, banner?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!visible) return null;

  const close = () => {
    setClosed(true);
    try { sessionStorage.setItem(CLOSED_KEY, '1'); } catch { /* bỏ qua */ }
  };
  const url = banner.linkUrl;
  const onClick = () => trackBannerClick(banner.id);
  const src = cld(banner.mobileImageUrl || banner.imageUrl, 960);
  const w = banner.mobileImageWidth || banner.imageWidth;
  const h = banner.mobileImageHeight || banner.imageHeight;
  const img = (
    <img src={src} alt={banner.altText || banner.title} width={w || undefined} height={h || undefined}
      draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
  );
  const fill = { display: 'block', width: '100%', height: '100%' };

  return (
    <div ref={boxRef} style={{
      position: 'fixed', left: 8, right: rightInset, bottom: `calc(${bottomOffset}px + env(safe-area-inset-bottom, 0px))`,
      zIndex: 900, aspectRatio: w && h ? `${w} / ${h}` : '8 / 1', maxHeight: 96,
      background: banner.backgroundColor || INK, borderRadius: 6, overflow: 'hidden',
    }}>
      {url
        ? (isInternal(url)
          ? <Link to={url} onClick={onClick} style={fill}>{img}</Link>
          : <a href={url} target={banner.openInNewTab ? '_blank' : undefined} rel="noopener noreferrer sponsored" onClick={onClick} style={fill}>{img}</a>)
        : img}
      <button type="button" onClick={close} aria-label="Đóng" style={{
        position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 4, border: 0, cursor: 'pointer',
        background: 'rgba(0,0,0,0.78)', color: '#fff', display: 'grid', placeItems: 'center',
      }}>
        <X size={14} />
      </button>
    </div>
  );
}
