// src/hooks/premium/usePremiumQueries.js
// Dữ liệu Premium & thanh toán, cùng quy ước với useHomeQueries:
// mỗi nguồn là một query độc lập (cache riêng, lỗi riêng); thao tác ghi là mutation.
//
// Phạm vi cache (xem queryClient.js → PUBLIC_QUERY_ROOTS):
//   - premium.plans  : gốc "premium" KHÔNG công khai → tự RESET khi đổi tài khoản
//                      (isEligible / ineligibleReason phụ thuộc người dùng).
//   - me.subscription, me.paymentOrder(code): gốc "me" → cũng tự reset khi đổi tài khoản.
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Crown, Gift, Zap } from "lucide-react";

import paymentService from "../../services/paymentService";
import authService from "../../services/authService";
import { useIsLoggedIn } from "../user/useStoredUser";
import { queryKeys, STALE } from "../../config/queryKeys";
import { unwrapList } from "../../utils/queryHelpers";

// ── Chuyển gói từ API → dữ liệu thẻ ──────────────────────────────────────────
const periodOf = (days) =>
  days === 30 ? "/tháng" : days === 365 ? "/năm" : `/${days} ngày`;

/** Giá quy về mỗi tháng, để so sánh các gói có thời hạn khác nhau. */
export const perMonth = (p) => (p.priceVnd * 30) / Math.max(1, p.durationDays);

/**
 * API → dữ liệu thẻ. Nhãn tiết kiệm: ưu tiên mức giảm so với giá gốc admin đặt;
 * nếu không có thì so giá/tháng với gói trả phí đắt nhất (chỉ khi chênh >= 5%).
 */
const buildPlans = (apiPlans) => {
  const paid = apiPlans.filter((p) => p.priceVnd > 0 && !p.isTrial);
  const ref = paid.length ? Math.max(...paid.map(perMonth)) : 0;

  return apiPlans.map((p) => {
    const free = p.priceVnd === 0;
    let badge = null;
    if (p.originalPriceVnd > p.priceVnd) {
      badge = `Giảm ${Math.round((1 - p.priceVnd / p.originalPriceVnd) * 100)}%`;
    } else if (!free && !p.isTrial && ref > 0) {
      const save = Math.round((1 - perMonth(p) / ref) * 100);
      if (save >= 5) badge = `Tiết kiệm ${save}%`;
    } else if (free) {
      badge = "Dùng thử";
    }

    return {
      id: p.planId,
      key: p.planId,
      name: p.name,
      description: p.description,
      price: p.priceVnd,
      originalPrice: p.originalPriceVnd,
      durationDays: p.durationDays,
      period: free ? null : periodOf(p.durationDays),
      badge,
      featured: !!p.isMostPopular,
      cta: free ? "Dùng thử miễn phí" : p.isMostPopular ? "Bắt đầu ngay" : "Chọn gói này",
      icon: free ? Zap : p.durationDays >= 300 ? Gift : Crown,
      isTrial: !!p.isTrial || free,
      isEligible: p.isEligible !== false,
      ineligibleReason: p.ineligibleReason || null,
      allowedEmailDomains: p.allowedEmailDomains || [],
      endsAt: p.endsAt,
      // ≈ giá/tháng cho gói dài hạn
      monthlyHint:
        !free && p.durationDays >= 300 ? Math.round(perMonth(p) / 100) * 100 : null,
      features: p.features || [],
    };
  });
};

// select ở mức module → tham chiếu ổn định, không tính lại vô ích
const selectPlans = (d) => buildPlans(unwrapList(d));

// ── Gói đang bán ─────────────────────────────────────────────────────────────
// Gửi kèm token nên BE trả isEligible / ineligibleReason cho từng gói.
export const usePremiumPlans = (options) =>
  useQuery({
    queryKey: queryKeys.premium.plans,
    queryFn: () => paymentService.getPlans(),
    select: selectPlans,
    staleTime: STALE.user,
    refetchOnWindowFocus: true, // gói có thể vừa ngừng bán / hết lượt
    ...options,
  });

// ── Trạng thái Premium của người dùng (chỉ khi đã đăng nhập) ──────────────────
// BE trả { isPremium, subscriptionType, planId, expiredAt, daysRemaining, isExpiringSoon }
export const useSubscriptionStatus = () => {
  const loggedIn = useIsLoggedIn();
  return useQuery({
    queryKey: queryKeys.me.subscription,
    queryFn: () => paymentService.getSubscriptionStatus(),
    enabled: loggedIn,
    staleTime: STALE.user,
    refetchOnWindowFocus: true,
  });
};

// ── Tạo đơn (chỉ khi người dùng bấm "Thanh toán") ─────────────────────────────
export const useCreateOrder = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["payment", "create-order"],
    mutationFn: ({ planId, paymentProvider }) =>
      paymentService.createOrder({ planId, paymentProvider }),

    // Gói 0đ / dùng thử: BE đã kích hoạt xong → đồng bộ hồ sơ + làm mới trạng thái & điều kiện gói.
    onSuccess: async (result) => {
      if (result?.paymentMethod !== "none") return;
      try {
        await authService.refreshPremiumStatus();
      } catch {
        /* làm mới lỗi không làm việc kích hoạt bị coi là thất bại */
      }
      qc.invalidateQueries({ queryKey: queryKeys.me.subscription });
      qc.invalidateQueries({ queryKey: queryKeys.premium.plans });
    },

    // Gói có thể vừa ngừng bán / hết lượt: cập nhật lại điều kiện
    onError: () => {
      qc.invalidateQueries({ queryKey: queryKeys.premium.plans });
    },
    meta: { silent: true }, // trang tự hiện toast
  });
};

// ── Xác minh kết quả thanh toán (thăm dò đơn theo orderCode) ──────────────────
const POLL_INTERVAL_MS = 2000;
const MAX_POLLS_WHEN_URL_SUCCESS = 10;
const isFinalStatus = (s) => s === "success" || s === "failed" || s === "expired";

/** `status` trên URL cho biết cổng báo "có vẻ thành công" (chưa xác minh). */
export const isUrlSuccessHint = (status) =>
  status === "success" || status === "pending_confirm";

/**
 * Tra đơn cho tới khi có kết quả cuối (success / failed / expired) hoặc hết lượt thăm dò.
 * - URL báo thành công (SePay thường redirect trước khi IPN tới BE): thăm dò tối đa 10 lần.
 * - URL báo thất bại / hủy: chỉ tra một lần (phòng khi IPN đã xác nhận thành công).
 * - Lỗi mạng tạm thời tính là một lần thử hỏng, không retry riêng (tránh nhân đôi số lần gọi).
 * Trả { status, exhausted, restart }.
 */
export const useOrderVerification = ({ orderCode, urlStatus, enabled = true }) => {
  const qc = useQueryClient();
  const key = queryKeys.me.paymentOrder(orderCode);
  const maxPolls = isUrlSuccessHint(urlStatus) ? MAX_POLLS_WHEN_URL_SUCCESS : 1;

  const q = useQuery({
    queryKey: key,
    enabled: !!orderCode && enabled,
    queryFn: async () => (await paymentService.getOrderByCode(orderCode)) ?? null,
    retry: false,
    staleTime: 0,
    gcTime: 0, // luôn tra mới mỗi lần vào trang
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: true, // người dùng có thể đang mở app ngân hàng ở tab khác
    refetchInterval: (query) => {
      if (isFinalStatus(query.state.data?.status)) return false;
      const attempts = query.state.dataUpdateCount + query.state.errorUpdateCount;
      return attempts >= maxPolls ? false : POLL_INTERVAL_MS;
    },
  });

  const state = qc.getQueryState(key);
  const attempts = (state?.dataUpdateCount ?? 0) + (state?.errorUpdateCount ?? 0);
  const exhausted = enabled && !q.isFetching && attempts >= maxPolls;

  // "Kiểm tra lại": đưa query về trạng thái ban đầu (đếm lại từ 0) và tải lại.
  const restart = () => qc.resetQueries({ queryKey: key });

  return { status: q.data?.status, exhausted, restart };
};