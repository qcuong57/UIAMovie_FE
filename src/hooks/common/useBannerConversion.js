// src/hooks/common/useBannerConversion.js
// MỘT chỗ duy nhất ghi `conversion`: trang đích mở ra với ?banner={id}. Mount một lần trong AppRouter.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPromoEvent } from '../../services/promotionService';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function useBannerConversion() {
  const { key, search } = useLocation();
  useEffect(() => {
    const id = new URLSearchParams(search).get('banner');
    if (!id || !GUID.test(id)) return;
    if (key === 'default') { // lần nạp trang đầu (tab mới / F5): chặn gửi lại khi reload
      const k = `uiamovie.promo.conv.${id}`;
      try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { /* bỏ qua */ }
    }
    trackPromoEvent('conversion', id, key); // tracker chống trùng theo (banner, location.key) → an toàn với StrictMode
  }, [key, search]);
}