// src/components/admin/telemetry/SystemMetricsView.jsx
// CPU, RAM, độ trễ API, database của backend (GET /api/telemetry/system), trình bày bằng các thẻ như dashboard.
import React, { useMemo, useState } from "react";
import { RefreshCw, Cpu, MemoryStick, Activity, Timer, Database, Plug } from "lucide-react";
import {
  useAdminSystemMetrics,
  useRefreshSystemMetrics,
  SYSTEM_RANGES,
} from "../../../hooks/admin/useAdminSystemMetrics";
import { T, ACCENT, ACCENT2, ACCENT3, ACCENT4 } from "../../../context/adminTokens";
import { StatCard } from "../dashboard/StatCard";
import { Segmented } from "../dashboard/DashboardPrimitives";
import {
  pad, fmtInt, fmtMs, fmtPct, fmtMb, fmtCpu, level, verdict,
  GhostBtn, InfoBanner, Stack, Cols,
} from "./TelemetryUi";
import {
  ResourceTrendCard,
  ResourceUsageCard,
  ApiPerformanceCard,
  DatabaseCard,
  TopRoutesCard,
  CompositionCard,
} from "./SystemCards";

const RANGE_OPTIONS = SYSTEM_RANGES.map((r) => ({ key: r.key, label: r.label }));

const fmtUptime = (s) => {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d} ngày ${h} giờ` : h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
};

const CPU_WORDS = { good: "Bình thường", mid: "Cao", poor: "Rất cao" };
const ERR_WORDS = { good: "Ổn", mid: "Đáng chú ý", poor: "Nhiều lỗi" };

const pointLabel = (t) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const pointTip = (t) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};

export default function SystemMetricsView() {
  const [rangeKey, setRangeKey] = useState("1h");
  const q = useAdminSystemMetrics(rangeKey);
  const refresh = useRefreshSystemMetrics();
  const data = q.data;

  const rows = useMemo(
    () =>
      (data?.points ?? []).map((p) => ({
        label: pointLabel(p.t),
        tip: pointTip(p.t),
        requests: p.requests,
        errors5xx: p.errors5xx,
        avgMs: p.avgMs,
        p95Ms: p.p95Ms,
        cpu: p.cpuPercent,
        ram: p.ramMb,
        heap: p.heapMb,
        dbQueries: p.dbQueries,
        dbAvgMs: p.dbAvgMs,
        dbP95Ms: p.dbP95Ms,
        dbUsed: p.dbUsed,
        dbIdle: p.dbIdle,
      })),
    [data],
  );

  const now = data?.now;
  const sum = data?.summary;
  const errRate = sum && sum.requests ? sum.errors5xx / sum.requests : null;
  const cpuLv = level(now?.cpuPercent, 70, 90);
  const apiLv = level(sum?.p95Ms, 500, 1500);
  const dbLv = level(sum?.dbP95Ms, 100, 500);
  const errLv = level(errRate == null ? null : errRate * 100, 1, 5);

  const kpis = [
    {
      label: "CPU hiện tại",
      value: data ? fmtCpu(now.cpuPercent) : null,
      hint: data ? `${verdict(cpuLv, CPU_WORDS)}${data.processorCount} lõi · chạy ${fmtUptime(data.uptimeSeconds)}` : "",
      icon: Cpu,
      color: ACCENT2,
    },
    {
      label: "RAM của process",
      value: data ? fmtMb(now.ramMb) : null,
      hint: data ? `heap .NET ${fmtMb(now.heapMb)} · ${fmtInt(now.threads)} thread` : "",
      icon: MemoryStick,
      color: ACCENT3,
    },
    {
      label: "Request",
      value: data ? fmtInt(sum.requests) : null,
      hint: data ? `${verdict(errLv, ERR_WORDS)}${fmtInt(sum.errors5xx)} lỗi 5xx (${fmtPct(errRate)})` : "",
      icon: Activity,
      color: ACCENT,
    },
    {
      label: "Độ trễ API p95",
      value: data ? fmtMs(sum.p95Ms) : null,
      hint: data ? `${verdict(apiLv)}trung bình ${fmtMs(sum.avgMs)}` : "",
      icon: Timer,
      color: ACCENT4,
    },
    {
      label: "Truy vấn DB p95",
      value: data ? fmtMs(sum.dbP95Ms) : null,
      hint: data ? `${verdict(dbLv)}${fmtInt(sum.dbQueries)} truy vấn · ${fmtInt(sum.dbFailed)} lỗi` : "",
      icon: Database,
      color: T.blue,
    },
    {
      label: "Kết nối DB đang dùng",
      value: data ? `${fmtInt(now.dbUsed)}${now.dbMax > 0 ? ` / ${fmtInt(now.dbMax)}` : ""}` : null,
      hint: data ? `${fmtInt(now.dbIdle)} rảnh · ${fmtInt(now.dbPending)} đang chờ` : "",
      icon: Plug,
      color: T.blue,
    },
  ];

  // Cùng cách truyền trạng thái như ContentSection: loading / error / onRetry
  const state = { loading: q.isPending, error: q.isError && !data, onRetry: refresh };
  const fetching = q.isPlaceholderData;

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
        Số liệu của chính server này
        {data?.instanceId && (
          <>
            {" "}(instance <code>{data.instanceId}</code>)
          </>
        )}
        , gom trong bộ nhớ và mất khi khởi động lại; nếu chạy nhiều instance thì chỉ thấy instance vừa trả lời (bấm
        Làm mới có thể rơi vào instance khác). Endpoint, request và độ trễ chỉ tính trong khoảng thời gian đã chọn.
        p95 là giá trị gần đúng. Tự cập nhật mỗi 15 giây. Muốn xem lâu dài và theo dõi từng request qua các tầng,
        dùng nút mở dashboard bên trên.
      </InfoBanner>

      <div
        data-dash-kpis=""
        style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}
      >
        {kpis.map((item) => (
          <StatCard key={item.label} {...item} loading={q.isPending} />
        ))}
      </div>

      <Cols ratio="3fr 2fr">
        <ResourceTrendCard rows={rows} processorCount={data?.processorCount} fetching={fetching} {...state} />
        <ResourceUsageCard now={now} summary={sum} {...state} />
      </Cols>

      <Cols ratio="1fr 1fr">
        <ApiPerformanceCard rows={rows} summary={sum} fetching={fetching} {...state} />
        <DatabaseCard rows={rows} summary={sum} fetching={fetching} {...state} />
      </Cols>

      <Cols ratio="3fr 2fr">
        <TopRoutesCard routes={data?.routes} {...state} />
        <CompositionCard summary={sum} now={now} {...state} />
      </Cols>
    </Stack>
  );
}