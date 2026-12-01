// src/hooks/admin/useAdminSystemMetrics.js
// Admin → Telemetry → Hệ thống (CPU, RAM, độ trễ API, database). Cùng khuôn với useAdminAds / useAdminTelemetry.
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys, STALE } from "../../config/queryKeys";
import telemetryService from "../../services/telemetryService";

const keys = queryKeys.admin.telemetry;

export const SYSTEM_RANGES = [
  { key: "1h", label: "1 giờ", minutes: 60 },
  { key: "6h", label: "6 giờ", minutes: 360 },
  { key: "24h", label: "24 giờ", minutes: 1440 },
];

export function useAdminSystemMetrics(rangeKey) {
  const range = SYSTEM_RANGES.find((r) => r.key === rangeKey) ?? SYSTEM_RANGES[0];
  return useQuery({
    queryKey: keys.system(range.key),
    queryFn: () => telemetryService.getSystem({ minutes: range.minutes }),
    staleTime: STALE.admin,
    refetchInterval: 15_000,
    placeholderData: keepPreviousData, // đổi khoảng thời gian không nháy trắng
  });
}

/** Trả về hàm làm mới toàn bộ dữ liệu telemetry (player + hệ thống, mọi khoảng thời gian). */
export function useRefreshSystemMetrics() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: keys.all });
}