// src/hooks/admin/useAdminTelemetry.js
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys, STALE } from "../../config/queryKeys";
import telemetryService from "../../services/telemetryService";

const keys = queryKeys.admin.telemetry;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const VN_OFFSET = 7 * HOUR;

export const TELEMETRY_RANGES = [
  { key: "24h", label: "24 giờ", hourly: true, count: 24 },
  { key: "7d", label: "7 ngày", hourly: false, count: 7 },
  { key: "30d", label: "30 ngày", hourly: false, count: 30 },
];

export const VITAL_NAMES = ["LCP", "INP", "CLS", "TTFB", "FCP"];

/** Cửa sổ thời gian: 24h theo giờ UTC; 7/30 ngày theo ngày Việt Nam (GMT+7). */
export function getWindow(range, now = Date.now()) {
  if (range.hourly) {
    const end = Math.floor(now / HOUR) * HOUR;
    return { start: end - (range.count - 1) * HOUR, step: HOUR };
  }
  const vnMidnightUtc = Math.floor((now + VN_OFFSET) / DAY) * DAY - VN_OFFSET;
  return { start: vnMidnightUtc - (range.count - 1) * DAY, step: DAY };
}

/** Gộp bucket giờ của BE thành các ô đều nhau (ô trống = 0) để biểu đồ liền mạch. */
export function buildSeries(buckets, range, now = Date.now()) {
  const { start, step } = getWindow(range, now);
  const slots = Array.from({ length: range.count }, (_, i) => ({
    t: start + i * step,
    sessions: 0,
    watchSeconds: 0,
    errors: 0,
    stalls: 0,
    startupTotal: 0,
    startupSamples: 0,
  }));
  const vitals = Object.fromEntries(
    VITAL_NAMES.map((n) => [n, { total: 0, samples: 0, poor: 0 }]),
  );

  for (const b of buckets ?? []) {
    const ts = new Date(b.hourUtc).getTime();
    const idx = Math.floor((ts - start) / step);
    if (!Number.isFinite(idx) || idx < 0 || idx >= slots.length) continue;
    const s = slots[idx];
    s.sessions += b.sessions || 0;
    s.watchSeconds += b.watchSeconds || 0;
    s.errors += b.errors || 0;
    s.stalls += b.stalls || 0;
    s.startupTotal += b.startupMsTotal || 0;
    s.startupSamples += b.startupSamples || 0;
    for (const n of VITAL_NAMES) {
      const v = b.vitals?.[n];
      if (!v) continue;
      vitals[n].total += v.total || 0;
      vitals[n].samples += v.samples || 0;
      vitals[n].poor += v.poor || 0;
    }
  }

  const totals = slots.reduce(
    (a, s) => ({
      sessions: a.sessions + s.sessions,
      watchSeconds: a.watchSeconds + s.watchSeconds,
      errors: a.errors + s.errors,
      stalls: a.stalls + s.stalls,
      startupTotal: a.startupTotal + s.startupTotal,
      startupSamples: a.startupSamples + s.startupSamples,
    }),
    { sessions: 0, watchSeconds: 0, errors: 0, stalls: 0, startupTotal: 0, startupSamples: 0 },
  );

  return { hourly: !!range.hourly, slots, totals, vitals, fetchedAt: now };
}

export function useAdminTelemetry(rangeKey) {
  const range = TELEMETRY_RANGES.find((r) => r.key === rangeKey) ?? TELEMETRY_RANGES[0];
  return useQuery({
    queryKey: keys.player(range.key),
    queryFn: async () => {
      const now = Date.now();
      const { start } = getWindow(range, now);
      const buckets = await telemetryService.getPlayer({
        from: new Date(start).toISOString(),
        to: new Date(now).toISOString(),
      });
      return buildSeries(buckets, range, now);
    },
    staleTime: STALE.admin,
    refetchInterval: 60_000,
    placeholderData: keepPreviousData, // đổi khoảng thời gian không nháy trắng
  });
}

/** Trả về hàm làm mới toàn bộ dữ liệu telemetry (mọi khoảng thời gian). */
export function useRefreshTelemetry() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: keys.all });
}
