// src/components/admin/telemetry/PlayerTelemetryView.jsx
// QoE của player + Web Vitals, từ dữ liệu BE gom theo giờ (GET /api/telemetry/player).
import React, { useMemo, useState } from "react";
import { RefreshCw, Users, Clock, Gauge, PauseCircle, AlertTriangle, Eye, Play, CircleCheck, TrendingUp } from "lucide-react";
import {
  useAdminTelemetry,
  useRefreshTelemetry,
  TELEMETRY_RANGES,
  VITAL_NAMES,
} from "../../../hooks/admin/useAdminTelemetry";
import { useAdminPlaybackTelemetry } from "../../../hooks/admin/useAdminPlaybackTelemetry";
import { T, ACCENT, ACCENT2, ACCENT3, ACCENT4, FONT_TITLE } from "../../../context/adminTokens";
import { Card } from "../dashboard/Card";
import { StatCard } from "../dashboard/StatCard";
import { Segmented } from "../dashboard/DashboardPrimitives";
import {
  pad, fmtInt, fmtMs, fmtPct, fmtHours, LEVEL_COLOR, verdict,
  TlChart, GhostBtn, LevelDot, InfoBanner, Stack, Grid2, thStyle, tdStyle,
} from "./TelemetryUi";

const slotLabel = (t, hourly) => {
  const d = new Date(t);
  return hourly ? `${pad(d.getHours())}h` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};
const slotTitle = (t, hourly) => {
  const d = new Date(t);
  const day = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return hourly ? `${pad(d.getHours())}:00 · ${day}` : day;
};

// Khớp bucket histogram player.startup ở BE: ≤2 s tốt, ≤5 s tạm được
const startupLevel = (ms) => (ms == null ? null : ms <= 2000 ? "good" : ms <= 5000 ? "mid" : "poor");

// Ngưỡng Web Vitals chuẩn của Google
const VITALS = [
  { name: "LCP", label: "Hiển thị nội dung chính", good: 2500, poor: 4000, isMs: true },
  { name: "INP", label: "Độ trễ tương tác", good: 200, poor: 500, isMs: true },
  { name: "CLS", label: "Dịch chuyển bố cục", good: 0.1, poor: 0.25, isMs: false },
  { name: "TTFB", label: "Thời gian phản hồi đầu tiên", good: 800, poor: 1800, isMs: true },
  { name: "FCP", label: "Hiển thị nội dung đầu tiên", good: 1800, poor: 3000, isMs: true },
].filter((v) => VITAL_NAMES.includes(v.name));

const vitalLevel = (value, m) => (value <= m.good ? "good" : value <= m.poor ? "mid" : "poor");

const RANGE_OPTIONS = TELEMETRY_RANGES.map((r) => ({ key: r.key, label: r.label }));

export default function PlayerTelemetryView() {
  const [rangeKey, setRangeKey] = useState("24h");
  const q = useAdminTelemetry(rangeKey);
  const playbackQ = useAdminPlaybackTelemetry(rangeKey);
  const refresh = useRefreshTelemetry();
  const data = q.data;
  const playback = playbackQ.data;

  const hasVitals = !!data && VITALS.some((m) => data.vitals[m.name]?.samples > 0);
  const hasData = !!data && (data.totals.sessions > 0 || hasVitals);

  const rows = useMemo(
    () =>
      (data?.slots ?? []).map((s) => ({
        label: slotLabel(s.t, data.hourly),
        tip: slotTitle(s.t, data.hourly),
        sessions: s.sessions,
        stalls: s.stalls,
        errors: s.errors,
        startup: s.startupSamples ? s.startupTotal / s.startupSamples : null,
      })),
    [data],
  );

  const t = data?.totals;
  const avgStartup = t && t.startupSamples ? t.startupTotal / t.startupSamples : null;
  const stallPerHour = t && t.watchSeconds > 0 ? t.stalls / (t.watchSeconds / 3600) : null;
  const errRate = t && t.sessions ? t.errors / t.sessions : null;

  const kpis = [
    {
      label: "Phiên xem",
      value: data ? fmtInt(t.sessions) : null,
      hint: "phiên có xem hoặc có lỗi",
      icon: Users,
      color: ACCENT,
    },
    {
      label: "Thời gian xem",
      value: data ? fmtHours(t.watchSeconds) : null,
      hint: "nội dung chính, không tính quảng cáo",
      icon: Clock,
      color: ACCENT3,
    },
    {
      label: "Khởi động trung bình",
      value: data ? fmtMs(avgStartup) : null,
      hint: data ? `${verdict(startupLevel(avgStartup))}${fmtInt(t.startupSamples)} mẫu` : "",
      icon: Gauge,
      color: ACCENT2,
    },
    {
      label: "Stall mỗi giờ xem",
      value: data ? (stallPerHour == null ? "—" : stallPerHour.toFixed(2)) : null,
      hint: data ? `${fmtInt(t.stalls)} lần đứng hình` : "",
      icon: PauseCircle,
      color: ACCENT4,
    },
    {
      label: "Lỗi mỗi phiên",
      value: data ? fmtPct(errRate) : null,
      hint: data ? `${fmtInt(t.errors)} lỗi` : "",
      icon: AlertTriangle,
      color: T.red,
    },
  ];

  const playbackKpis = [
    { label: "Lượt mở chi tiết", value: playback ? fmtInt(playback.detailOpens) : null, hint: "được backend xác nhận", icon: Eye, color: ACCENT },
    { label: "Lượt bắt đầu phát", value: playback ? fmtInt(playback.playbackStarts) : null, hint: "đã cấp playback URL", icon: Play, color: ACCENT2 },
    { label: "Hoàn tất", value: playback ? fmtInt(playback.completed) : null, hint: "ngưỡng 90% do server xác nhận", icon: CircleCheck, color: ACCENT3 },
    { label: "Thời gian xem", value: playback ? fmtHours(playback.watchSeconds) : null, hint: "tổng từ heartbeat hợp lệ", icon: Clock, color: ACCENT4 },
    { label: "Tỷ lệ bắt đầu", value: playback ? `${Number(playback.startRate ?? 0).toFixed(1)}%` : null, hint: "playback starts / detail opens", icon: TrendingUp, color: ACCENT },
    { label: "Tỷ lệ hoàn tất", value: playback ? `${Number(playback.completionRate ?? 0).toFixed(1)}%` : null, hint: "completed / playback starts", icon: Gauge, color: T.blue },
  ];

  const err = q.isError && !data;
  const fetching = q.isPlaceholderData;
  const chartStyle = { opacity: fetching ? 0.6 : 1, transition: "opacity .15s" };
  const cardProps = {
    loading: q.isPending,
    error: err,
    onRetry: refresh,
    isEmpty: !!data && !hasData,
    emptyText: "Chưa có dữ liệu trong khoảng này",
    skeletonRows: 5,
    style: chartStyle,
  };

  return (
    <Stack>
      <div
        data-dash-filters=""
        style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}
      >
        <Segmented label="Khoảng thời gian" options={RANGE_OPTIONS} value={rangeKey} onChange={setRangeKey} />
        <GhostBtn onClick={refresh} icon={RefreshCw} spinning={q.isFetching} disabled={q.isFetching}>
          Làm mới
        </GhostBtn>
      </div>

      <InfoBanner>
        Số liệu được gom trong bộ nhớ của từng instance server và mất khi server khởi động lại. Chỉ có dữ liệu khi
        người xem gửi telemetry từ player. Tự cập nhật mỗi phút.
      </InfoBanner>

      <h3 style={{ fontFamily: FONT_TITLE, color: T.text, margin: "4px 0 -4px" }}>Playback analytics · server-confirmed</h3>
      {playbackQ.isError && !playback && (
        <InfoBanner>Không tải được playback analytics. Kiểm tra quyền Admin, backend và migration telemetry.</InfoBanner>
      )}
      <div
        data-dash-kpis=""
        style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}
      >
        {playbackKpis.map((item) => (
          <StatCard key={item.label} {...item} loading={playbackQ.isPending} />
        ))}
      </div>

      <Grid2>
        <Card
          title="Lỗi theo nội dung"
          loading={playbackQ.isPending}
          error={playbackQ.isError && !playback}
          onRetry={refresh}
          isEmpty={!!playback && !playback.errorsByContent?.length}
          emptyText="Chưa có lỗi playback trong khoảng này"
          skeletonRows={3}
        >
          {(playback?.errorsByContent ?? []).map((item, index) => (
            <div key={`${item.contentType}-${item.contentId}-${item.errorCode}-${index}`} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
              <span style={{ color: T.text, fontSize: 12, overflowWrap: "anywhere" }}>{item.contentType} · {item.contentId ?? "unknown"} · {item.errorCode}</span>
              <strong style={{ color: T.red, flexShrink: 0 }}>{fmtInt(item.count)}</strong>
            </div>
          ))}
        </Card>
        <Card
          title="Lỗi theo thiết bị / trình duyệt"
          loading={playbackQ.isPending}
          error={playbackQ.isError && !playback}
          onRetry={refresh}
          isEmpty={!!playback && !playback.errorsByDeviceBrowser?.length}
          emptyText="Chưa có lỗi playback trong khoảng này"
          skeletonRows={3}
        >
          {(playback?.errorsByDeviceBrowser ?? []).map((item, index) => (
            <div key={`${item.device}-${item.browser}-${item.errorCode}-${index}`} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
              <span style={{ color: T.text, fontSize: 12 }}>{item.device} · {item.browser} · {item.errorCode}</span>
              <strong style={{ color: T.red, flexShrink: 0 }}>{fmtInt(item.count)}</strong>
            </div>
          ))}
        </Card>
      </Grid2>

      <h3 style={{ fontFamily: FONT_TITLE, color: T.text, margin: "4px 0 -4px" }}>Chất lượng phát · client QoE</h3>

      <div
        data-dash-kpis=""
        style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}
      >
        {kpis.map((item) => (
          <StatCard key={item.label} {...item} loading={q.isPending} />
        ))}
      </div>

      <Grid2>
        <Card title="Phiên xem" subtitle={data?.hourly ? "Theo giờ" : "Theo ngày"} {...cardProps}>
          <TlChart type="bar" data={rows} allowDecimals={false} series={[{ key: "sessions", name: "Phiên xem", color: ACCENT }]} />
        </Card>
        <Card title="Thời gian khởi động trung bình" subtitle="Từ lúc bấm Play đến khung hình đầu của phim" {...cardProps}>
          <TlChart type="line" data={rows} fmt={fmtMs} series={[{ key: "startup", name: "Khởi động", color: ACCENT2 }]} />
        </Card>
        <Card title="Stall" subtitle="Số lần đứng hình để tải thêm dữ liệu" {...cardProps}>
          <TlChart type="bar" data={rows} allowDecimals={false} series={[{ key: "stalls", name: "Stall", color: ACCENT4 }]} />
        </Card>
        <Card title="Lỗi phát" subtitle="Mã lỗi hợp lệ gửi từ player" {...cardProps}>
          <TlChart type="bar" data={rows} allowDecimals={false} series={[{ key: "errors", name: "Lỗi", color: T.red }]} />
        </Card>
      </Grid2>

      <Card
        title="Web Vitals"
        subtitle="Giá trị trung bình; ngưỡng theo chuẩn Google"
        loading={q.isPending}
        error={err}
        onRetry={refresh}
        isEmpty={!!data && !hasVitals}
        emptyText="Chưa có dữ liệu Web Vitals"
        skeletonRows={5}
      >
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 520 }}>
            <thead>
              <tr style={{ textAlign: "left", color: T.textMuted, fontSize: 12 }}>
                <th style={thStyle}>Chỉ số</th>
                <th style={thStyle}>Trung bình</th>
                <th style={thStyle}>Mẫu</th>
                <th style={thStyle}>Mức "poor"</th>
              </tr>
            </thead>
            <tbody>
              {VITALS.map((m) => {
                const v = data?.vitals[m.name];
                const has = v && v.samples > 0;
                const avg = has ? v.total / v.samples : null;
                const lv = has ? vitalLevel(avg, m) : null;
                return (
                  <tr key={m.name} className="tl-row" style={{ borderTop: `1px solid ${T.border}` }}>
                    <td style={tdStyle}>
                      <div style={{ fontFamily: FONT_TITLE, fontWeight: 700, color: T.text }}>{m.name}</div>
                      <div style={{ fontSize: 12, color: T.textMuted }}>{m.label}</div>
                    </td>
                    <td style={{ ...tdStyle, fontWeight: 700, color: lv ? LEVEL_COLOR[lv] : T.textMuted }}>
                      {has && <LevelDot level={lv} />}
                      {has ? (m.isMs ? fmtMs(avg) : avg.toFixed(3)) : "—"}
                    </td>
                    <td style={{ ...tdStyle, color: T.textSub }}>{has ? fmtInt(v.samples) : "—"}</td>
                    <td style={{ ...tdStyle, color: T.textSub }}>{has ? fmtPct(v.poor / v.samples) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </Stack>
  );
}
