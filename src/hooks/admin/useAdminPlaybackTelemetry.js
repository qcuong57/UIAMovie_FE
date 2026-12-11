import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { queryKeys, STALE } from "../../config/queryKeys";
import telemetryService from "../../services/telemetryService";
import { getWindow, TELEMETRY_RANGES } from "./useAdminTelemetry";

export function useAdminPlaybackTelemetry(rangeKey) {
  const range = TELEMETRY_RANGES.find((item) => item.key === rangeKey) ?? TELEMETRY_RANGES[0];
  return useQuery({
    queryKey: queryKeys.admin.telemetry.playback(range.key),
    queryFn: () => {
      const to = Date.now();
      const { start } = getWindow(range, to);
      return telemetryService.getPlaybackDashboard({
        from: new Date(start).toISOString(),
        to: new Date(to).toISOString(),
      });
    },
    staleTime: STALE.admin,
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
}
