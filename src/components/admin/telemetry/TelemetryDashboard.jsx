import { TELEMETRY_RANGES } from "../../../hooks/admin/useAdminTelemetry";
import { useAdminPlaybackTelemetry } from "../../../hooks/admin/useAdminPlaybackTelemetry";
import TelemetryCharts from "./TelemetryCharts";

export default function TelemetryDashboard({ range = "24h", onRangeChange }) {
  const query = useAdminPlaybackTelemetry(range);
  const data = query.data;
  const metrics = [
    ["Lượt mở chi tiết", data?.detailOpens],
    ["Lượt bắt đầu phát", data?.playbackStarts],
    ["Hoàn tất", data?.completed],
    ["Thời gian xem (giây)", data?.watchSeconds],
    ["Tỷ lệ bắt đầu", data ? `${Number(data.startRate ?? 0).toFixed(1)}%` : null],
    ["Tỷ lệ hoàn tất", data ? `${Number(data.completionRate ?? 0).toFixed(1)}%` : null],
  ];

  return (
    <section aria-label="Playback analytics server confirmed">
      <label>
        Khoảng thời gian
        <select value={range} onChange={(event) => onRangeChange?.(event.target.value)} disabled={!onRangeChange}>
          {TELEMETRY_RANGES.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
        </select>
      </label>
      {query.isError && <p role="alert">Không thể tải playback analytics từ backend.</p>}
      {query.isPending ? <p>Đang tải dữ liệu…</p> : (
        <div>
          {metrics.map(([label, value]) => <article key={label}><h3>{label}</h3><p>{value ?? "—"}</p></article>)}
        </div>
      )}
      <TelemetryCharts movieErrors={data?.errorsByContent ?? []} clientErrors={data?.errorsByDeviceBrowser ?? []} />
    </section>
  );
}
