// src/hooks/common/useBanners.js
// Hook CÔNG KHAI: banner đang hiển thị của một vị trí. Dùng ở nhiều trang (home, pricing, player, topbar) → để trong common.
import { useQuery } from '@tanstack/react-query';
import bannerService from '../../services/bannerService';
import { queryKeys } from '../../config/queryKeys';

/** Lỗi → mảng rỗng (PromoBanner không render gì), không làm hỏng trang. */
export function useBanners(placement) {
  return useQuery({
    queryKey: queryKeys.banners.public(placement),
    queryFn: async () => {
      const res = await bannerService.getActive(placement);
      return Array.isArray(res) ? res : (res?.data ?? []);
    },
    staleTime: 2 * 60 * 1000, // hẹn giờ lệch tối đa vài phút là chấp nhận được
    retry: false,
  });
}