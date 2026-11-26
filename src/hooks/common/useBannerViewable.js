// src/hooks/common/useBannerViewable.js
// Banner chỉ được tính 1 lượt xem khi THẬT SỰ nằm trong màn hình: ≥ 50% diện tích (hoặc ≥ 50% chiều cao màn hình
// nếu banner rất cao) và ở lại ≥ 1 giây. Chuẩn đo "viewable impression" của các nền tảng quảng cáo.
import { useEffect, useState } from 'react';

export default function useBannerViewable(ref, enabled = true, { threshold = 0.5, dwellMs = 1000 } = {}) {
  const [viewable, setViewable] = useState(false);

  useEffect(() => {
    if (!enabled) { setViewable(false); return undefined; }
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setViewable(true); return undefined; } // trình duyệt cũ: coi như đã thấy

    let timer = null;
    const io = new IntersectionObserver(([e]) => {
      clearTimeout(timer);
      const enough = e.isIntersecting
        && (e.intersectionRatio >= threshold || e.intersectionRect.height >= window.innerHeight * threshold);
      if (enough) timer = setTimeout(() => setViewable(true), dwellMs);
      else setViewable(false);
    }, { threshold: [0, 0.25, threshold, 0.75, 1] });
    io.observe(el);
    return () => { clearTimeout(timer); io.disconnect(); };
  }, [ref, enabled, threshold, dwellMs]);

  return viewable;
}