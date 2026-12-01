// src/components/admin/telemetry/SystemCards.jsx
// Các thẻ của tab "Hệ thống", cùng khuôn với thẻ ở dashboard: Card có tab, thanh tiến độ + khung đánh giá
// (như RatingDistCard), danh sách xếp hạng phân trang (như ContentCard / TopReviewedCard), donut (như GenreDonutCard).
import React, { useMemo, useState } from "react";
import { T, ACCENT, ACCENT2, ACCENT3, ACCENT4, FONT_BODY as FONT, FONT_TITLE } from "../../../context/adminTokens";
import { Card, Paginated } from "../dashboard/Card";
import { GenreDonut } from "../dashboard/ChartComponents";
import {
  fmtInt, fmtMs, fmtPct, fmtMb, fmtDuration, level, colorOf, LEVEL_COLOR, TlChart,
} from "./TelemetryUi";

const RANK_COLORS = ["#D97706", "#71717A", "#92400E"];

// ── Xu hướng tài nguyên: CPU | RAM ────────────────────────────────────────────
export const ResourceTrendCard = ({ rows, processorCount, fetching, loading, error, onRetry }) => {
  const [tab, setTab] = useState("cpu");
  return (
    <Card
      title="Tài nguyên server"
      subtitle={tab === "cpu" ? `% trên ${processorCount ?? "—"} lõi, lấy mẫu mỗi 15 giây` : "Bộ nhớ process và heap .NET"}
      loading={loading}
      error={error}
      onRetry={onRetry}
      skeletonRows={5}
      style={{ opacity: fetching ? 0.6 : 1, transition: "opacity .15s" }}
      tabs={[
        { key: "cpu", label: "CPU" },
        { key: "ram", label: "RAM" },
      ]}
      activeTab={tab}
      onTabChange={setTab}
    >
      {tab === "cpu" ? (
        <TlChart
          type="area"
          data={rows}
          domain={[0, 100]}
          fmt={(v) => `${Math.round(v)}%`}
          series={[{ key: "cpu", name: "CPU", color: ACCENT2 }]}
        />
      ) : (
        <TlChart
          type="line"
          data={rows}
          fmt={fmtMb}
          series={[
            { key: "ram", name: "Process", color: ACCENT3 },
            { key: "heap", name: "Heap .NET", color: ACCENT4 },
          ]}
        />
      )}
    </Card>
  );
};

// ── Mức sử dụng hiện tại: thanh tiến độ + khung đánh giá ──────────────────────
const UsageBar = ({ label, pct, color, valueText }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 9 }}>
    <span style={{ fontFamily: FONT, fontSize: 12, fontWeight: 600, color: T.textSub, width: 78, textAlign: "right", flexShrink: 0 }}>
      {label}
    </span>
    <div style={{ flex: 1, height: 8, borderRadius: 99, background: T.bg, overflow: "hidden" }}>
      <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: "100%", borderRadius: 99, background: color, transition: "width .4s ease-out" }} />
    </div>
    <span style={{ fontFamily: FONT, fontSize: 12, color: T.textMuted, width: 64, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
      {valueText}
    </span>
  </div>
);

const STATUS = {
  good: { text: "Hệ thống ổn định", color: ACCENT, bg: T.accentLight, border: "#c6e8d5" },
  mid: { text: "Tải khá cao", color: T.gold, bg: "#FFFBEB", border: "#FDE68A" },
  poor: { text: "Cần kiểm tra ngay", color: T.red, bg: "#FEF2F2", border: "#FECACA" },
};
const WORST = { good: 0, mid: 1, poor: 2 };

export const ResourceUsageCard = ({ now, summary, loading, error, onRetry }) => {
  const errRate = summary && summary.requests ? summary.errors5xx / summary.requests : null;
  const cpuLv = level(now?.cpuPercent, 70, 90);
  const apiLv = level(summary?.p95Ms, 500, 1500);
  const errLv = level(errRate == null ? null : errRate * 100, 1, 5);
  const overall = [cpuLv, apiLv, errLv].reduce((w, lv) => (lv && WORST[lv] > WORST[w] ? lv : w), "good");
  const st = STATUS[overall];

  const heapPct = now && now.ramMb > 0 ? (now.heapMb / now.ramMb) * 100 : 0;
  const dbPct = now && now.dbMax > 0 ? (now.dbUsed / now.dbMax) * 100 : null;

  return (
    <Card title="Mức sử dụng hiện tại" subtitle="Giá trị mới nhất" loading={loading} error={error} onRetry={onRetry} skeletonRows={5}>
      {now && (
        <>
          <UsageBar label="Heap / RAM" pct={heapPct} color={ACCENT3} valueText={fmtMb(now.heapMb)} />
          {dbPct != null && (
            <UsageBar
              label="Kết nối DB"
              pct={dbPct}
              color={LEVEL_COLOR[level(dbPct, 70, 90)]}
              valueText={`${fmtInt(now.dbUsed)}/${fmtInt(now.dbMax)}`}
            />
          )}
          <UsageBar
            label="Lỗi 5xx"
            pct={errRate == null ? 0 : errRate * 100}
            color={LEVEL_COLOR[errLv ?? "good"]}
            valueText={fmtPct(errRate)}
          />
          <div style={{ marginTop: 12, padding: "9px 12px", borderRadius: 8, background: st.bg, border: `1px solid ${st.border}` }}>
            <p style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: 700, margin: 0, color: st.color }}>{st.text}</p>
            <p style={{ fontFamily: FONT, fontSize: 11.5, color: T.textMuted, margin: "2px 0 0" }}>
              API p95 {fmtMs(summary?.p95Ms)} · {fmtPct(errRate)} lỗi 5xx
            </p>
          </div>
        </>
      )}
    </Card>
  );
};

// ── API: Request | Độ trễ | Lỗi 5xx ───────────────────────────────────────────
export const ApiPerformanceCard = ({ rows, summary, fetching, loading, error, onRetry }) => {
  const [tab, setTab] = useState("requests");
  return (
    <Card
      title="API"
      subtitle={
        tab === "requests" ? "Số request vào API" : tab === "latency" ? "Trung bình và p95 (gần đúng theo bucket)" : "Request server trả lỗi"
      }
      loading={loading}
      error={error}
      onRetry={onRetry}
      skeletonRows={5}
      style={{ opacity: fetching ? 0.6 : 1, transition: "opacity .15s" }}
      tabs={[
        { key: "requests", label: "Request", count: summary ? fmtInt(summary.requests) : undefined },
        { key: "latency", label: "Độ trễ" },
        { key: "errors", label: "Lỗi 5xx", count: summary ? fmtInt(summary.errors5xx) : undefined },
      ]}
      activeTab={tab}
      onTabChange={setTab}
    >
      {tab === "requests" && (
        <TlChart type="area" data={rows} allowDecimals={false} series={[{ key: "requests", name: "Request", color: ACCENT }]} />
      )}
      {tab === "latency" && (
        <TlChart
          type="line"
          data={rows}
          fmt={fmtMs}
          series={[
            { key: "avgMs", name: "Trung bình", color: ACCENT3 },
            { key: "p95Ms", name: "p95", color: ACCENT4 },
          ]}
        />
      )}
      {tab === "errors" && (
        <TlChart type="bar" data={rows} allowDecimals={false} series={[{ key: "errors5xx", name: "Lỗi 5xx", color: T.red }]} />
      )}
    </Card>
  );
};

// ── Database: Độ trễ | Truy vấn | Kết nối ─────────────────────────────────────
export const DatabaseCard = ({ rows, summary, fetching, loading, error, onRetry }) => {
  const [tab, setTab] = useState("latency");
  return (
    <Card
      title="Database"
      subtitle={
        tab === "latency" ? "Thời gian mỗi truy vấn: trung bình và p95" : tab === "queries" ? "Số truy vấn thực thi" : "Đang dùng (cao nhất) và rảnh"
      }
      loading={loading}
      error={error}
      onRetry={onRetry}
      skeletonRows={5}
      style={{ opacity: fetching ? 0.6 : 1, transition: "opacity .15s" }}
      tabs={[
        { key: "latency", label: "Độ trễ" },
        { key: "queries", label: "Truy vấn", count: summary ? fmtInt(summary.dbQueries) : undefined },
        { key: "connections", label: "Kết nối" },
      ]}
      activeTab={tab}
      onTabChange={setTab}
    >
      {tab === "latency" && (
        <TlChart
          type="line"
          data={rows}
          fmt={fmtMs}
          series={[
            { key: "dbAvgMs", name: "Trung bình", color: T.blue },
            { key: "dbP95Ms", name: "p95", color: ACCENT4 },
          ]}
        />
      )}
      {tab === "queries" && (
        <TlChart type="bar" data={rows} allowDecimals={false} series={[{ key: "dbQueries", name: "Truy vấn", color: T.blue }]} />
      )}
      {tab === "connections" && (
        <TlChart
          type="line"
          data={rows}
          allowDecimals={false}
          series={[
            { key: "dbUsed", name: "Đang dùng", color: T.blue },
            { key: "dbIdle", name: "Rảnh", color: T.textMuted },
          ]}
        />
      )}
    </Card>
  );
};

// ── Endpoint xếp hạng (như ContentCard / TopReviewedCard) ─────────────────────
const SORTS = {
  time: (a, b) => b.totalMs - a.totalMs,
  slow: (a, b) => (b.p95Ms ?? -1) - (a.p95Ms ?? -1),
  errors: (a, b) => b.errors5xx - a.errors5xx,
  requests: (a, b) => b.count - a.count,
};

const RouteRow = ({ route, rank, tab }) => {
  const p95Color = colorOf(level(route.p95Ms, 500, 1500));
  const badge =
    tab === "time"
      ? { text: fmtDuration(route.totalMs), color: ACCENT }
      : tab === "slow"
        ? { text: `p95 ${fmtMs(route.p95Ms)}`, color: p95Color === T.text ? ACCENT : p95Color }
        : tab === "errors"
          ? { text: `${fmtInt(route.errors5xx)} lỗi`, color: T.red }
          : { text: `${fmtInt(route.count)} request`, color: ACCENT3 };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
      <span style={{
        fontFamily: FONT_TITLE, fontSize: 13, fontWeight: 800, width: 18, textAlign: "center", flexShrink: 0,
        color: rank < 3 ? RANK_COLORS[rank] : T.textMuted,
      }}>
        {rank + 1}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{
          fontFamily: FONT_TITLE, fontSize: 12.5, fontWeight: 700, color: T.text, margin: 0,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>
          /{route.route}
        </p>
        <p style={{ fontFamily: FONT, fontSize: 11.5, color: T.textMuted, margin: "2px 0 0" }}>
          {fmtInt(route.count)} request · TB {fmtMs(route.avgMs)} · p95 {fmtMs(route.p95Ms)}
          {route.errors5xx > 0 && ` · ${fmtInt(route.errors5xx)} lỗi 5xx`}
        </p>
      </div>
      <span style={{
        fontFamily: FONT, fontSize: 11, fontWeight: 700, flexShrink: 0, color: badge.color,
        background: `${badge.color}15`, padding: "2px 8px", borderRadius: 99, border: `1px solid ${badge.color}30`,
      }}>
        {badge.text}
      </span>
    </div>
  );
};

export const TopRoutesCard = ({ routes, loading, error, onRetry }) => {
  const [tab, setTab] = useState("time");
  const lists = useMemo(() => {
    const list = routes ?? [];
    return {
      time: [...list].sort(SORTS.time),
      slow: [...list].sort(SORTS.slow),
      errors: list.filter((r) => r.errors5xx > 0).sort(SORTS.errors),
      requests: [...list].sort(SORTS.requests),
    };
  }, [routes]);

  return (
    <Card
      title="Endpoint"
      subtitle="Trong khoảng thời gian đã chọn, tối đa 15 endpoint tốn nhiều thời gian xử lý nhất"
      loading={loading}
      error={error}
      onRetry={onRetry}
      skeletonRows={6}
      tabs={[
        { key: "time", label: "Tốn thời gian", count: lists.time.length },
        { key: "slow", label: "Chậm nhất", count: lists.slow.length },
        { key: "errors", label: "Lỗi 5xx", count: lists.errors.length },
        { key: "requests", label: "Nhiều request", count: lists.requests.length },
      ]}
      activeTab={tab}
      onTabChange={setTab}
    >
      <Paginated
        key={tab}
        items={lists[tab]}
        pageSize={6}
        emptyText={tab === "errors" ? "Không có endpoint nào lỗi 5xx" : "Chưa có request nào"}
        renderItem={(r, i, rank) => <RouteRow key={r.route} route={r} rank={rank} tab={tab} />}
      />
    </Card>
  );
};

// ── Cơ cấu: Request | Kết nối DB (như GenreDonutCard) ─────────────────────────
export const CompositionCard = ({ summary, now, loading, error, onRetry }) => {
  const [tab, setTab] = useState("requests");

  const requestSlices = summary
    ? [
        { label: "Không lỗi 5xx", value: summary.requests - summary.errors5xx, color: ACCENT },
        { label: "Lỗi 5xx", value: summary.errors5xx, color: T.red },
      ].filter((s) => s.value > 0)
    : [];
  const dbSlices = now
    ? [
        { label: "Đang dùng", value: now.dbUsed, color: T.blue },
        { label: "Rảnh", value: now.dbIdle, color: ACCENT3 },
      ].filter((s) => s.value > 0)
    : [];
  const slices = tab === "requests" ? requestSlices : dbSlices;

  return (
    <Card
      title="Cơ cấu"
      loading={loading}
      error={error}
      onRetry={onRetry}
      skeletonRows={6}
      isEmpty={slices.length === 0}
      emptyText={tab === "requests" ? "Chưa có request nào" : "Chưa có số liệu kết nối database"}
      tabs={[
        { key: "requests", label: "Request" },
        { key: "connections", label: "Kết nối DB" },
      ]}
      activeTab={tab}
      onTabChange={setTab}
    >
      <GenreDonut slices={slices} />
    </Card>
  );
};