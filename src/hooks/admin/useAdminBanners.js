// src/hooks/admin/useAdminBanners.js
// TanStack Query cho Admin → Banner. Cùng quy ước với useAdminUsers:
//   • key lấy từ queryKeys.admin.banners.*; gốc "admin" tự reset khi đổi tài khoản
//   • PHÂN TRANG SERVER: page + bộ lọc nằm trong key, giữ trang cũ khi tải trang mới (keepPreviousData),
//     tự prefetch trang kế, huỷ request cũ bằng AbortSignal
//   • ghi dữ liệu = mutation; bật/tắt vá thẳng cache các trang đang xem rồi đồng bộ lại từ BE
//   • ghi xong luôn làm mới cache công khai (queryKeys.banners.publicAll) để <PromoBanner /> cập nhật
import { useCallback, useEffect } from 'react';
import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import bannerService from '../../services/bannerService';
import { STALE, queryKeys } from '../../config/queryKeys';
import { invalidatePopupCampaigns } from '../../services/promotionService';

const parseList = (res) => {
  const items = Array.isArray(res) ? res : (res?.items ?? res?.data?.items ?? []);
  return { items, total: res?.total ?? res?.data?.total ?? items.length };
};

// ── Query options (dùng chung cho useQuery và prefetchQuery → key không bao giờ lệch) ──
/** filter: { page, pageSize, search, isActive, placement } → { items, total } */
const bannersListOptions = (filter) =>
  queryOptions({
    queryKey: queryKeys.admin.banners.list(filter),
    queryFn: async ({ signal }) => parseList(await bannerService.getList(filter, { signal })),
    staleTime: STALE.admin,
  });

export function useAdminBanners({ page, pageSize, search, isActive, placement }) {
  const qc = useQueryClient();

  const query = useQuery({
    ...bannersListOptions({ page, pageSize, search, isActive, placement }),
    placeholderData: keepPreviousData, // đổi trang / lọc: giữ dữ liệu cũ (làm mờ) thay vì nháy skeleton
    refetchOnWindowFocus: true,
  });

  // Prefetch trang kế → bấm "sau" là có ngay
  const total = query.data?.total;
  const isPlaceholder = query.isPlaceholderData;
  useEffect(() => {
    if (total != null && !isPlaceholder && page * pageSize < total) {
      qc.prefetchQuery(bannersListOptions({ page: page + 1, pageSize, search, isActive, placement }));
    }
  }, [qc, total, isPlaceholder, page, pageSize, search, isActive, placement]);

  return query;
}

/** Làm mới cả cache admin lẫn cache công khai (nút "Làm mới" + sau mỗi lần ghi). */
export function useRefreshBanners() {
  const qc = useQueryClient();
  return useCallback(() => {
    qc.invalidateQueries({ queryKey: queryKeys.admin.banners.all });
    qc.invalidateQueries({ queryKey: queryKeys.banners.publicAll });
    invalidatePopupCampaigns(); // cache popup trong bộ nhớ (promotionService)
  }, [qc]);
}

// ── Cache helpers ────────────────────────────────────────────────────────────
/** Ghi `patch` vào banner trong MỌI trang danh sách đang cache. */
const patchBanner = (qc, id, patch) => {
  qc.setQueriesData({ queryKey: queryKeys.admin.banners.lists() }, (old) =>
    old?.items ? { ...old, items: old.items.map((b) => (b.id === id ? { ...b, ...patch } : b)) } : old,
  );
};

// Mutation chung: component tự toast / đóng modal nên bỏ qua log toàn cục
const base = (key) => ({
  mutationKey: ['admin', 'banners', key],
  meta: { silent: true },
});

// ── Mutations ────────────────────────────────────────────────────────────────
export function useBannerMutations() {
  const qc = useQueryClient();
  const refresh = useRefreshBanners();

  // Tạo / sửa / xoá: URL ảnh, thứ tự, tổng số do BE quyết định → tải lại thay vì vá.
  const create = useMutation({ ...base('create'), mutationFn: (dto) => bannerService.create(dto), onSuccess: refresh });
  const update = useMutation({ ...base('update'), mutationFn: ({ id, dto }) => bannerService.update(id, dto), onSuccess: refresh });
  const remove = useMutation({ ...base('delete'), mutationFn: (id) => bannerService.remove(id), onSuccess: refresh });

  /** variables: banner (cần id + isActive hiện tại) */
  const toggleActive = useMutation({
    ...base('toggle'),
    mutationFn: (b) => bannerService.update(b.id, { isActive: !b.isActive }),
    onSuccess: (_d, b) => {
      patchBanner(qc, b.id, { isActive: !b.isActive }); // phản hồi tức thì
      refresh(); // rồi đồng bộ giá trị thật từ BE (kể cả cache công khai)
    },
  });

  return { create, update, remove, toggleActive };
}