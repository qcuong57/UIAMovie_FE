// src/components/admin/telemetry/TelemetryUi.jsx
// Dùng chung cho các tab Telemetry. Biểu đồ dùng recharts với đúng kiểu của admin dashboard
// (lưới nét đứt, AXIS_TICK, Legend tròn, màu từ adminTokens); thẻ/KPI/Segmented lấy thẳng từ ../dashboard.
import React, { memo, useId, useMemo } from "react";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { Info } from "lucide-react";
import { T, FONT_BODY as FONT } from "../../../context/adminTokens";
import { useIsMobile } from "../../../hooks/common/useIsMobile";
import { AXIS_TICK } from "../dashboard/ChartComponents";

// ── Format ────────────────────────────────────────────────────────────────────
const nf = new Intl.NumberFormat("vi-VN");
export const pad = (n) => String(n).padStart(2, "0");
export const fmtInt = (n) => nf.format(Math.round(n || 0));
export const fmtMs = (ms) =>
  ms == null ? "—" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
export const fmtPct = (r) => (r == null ? "—" : `${(r * 100).toFixed(1)}%`);
export const fmtHours = (s) => `${nf.format(Math.round((s / 3600) * 10) / 10)} giờ`;

export const fmtMb = (v) =>
  v == null ? "—" : v >= 1024 ? `${(v / 1024).toFixed(2)} GB` : `${Math.round(v)} MB`;
export const fmtCpu = (v) => (v == null ? "—" : `${v.toFixed(1)}%`);
/** Tổng thời gian xử lý (ms) → "850 ms" / "12,4 s" / "3,2 phút" */
export const fmtDuration = (ms) =>
  ms < 1000 ? `${Math.round(ms)} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${(ms / 60_000).toFixed(1)} phút`;

// ── Mức đánh giá ──────────────────────────────────────────────────────────────
export const LEVEL_COLOR = { good: T.accent, mid: T.gold, poor: T.red };

// Ngưỡng chỉ để gắn nhãn / tô màu cho dễ đọc (không phải chuẩn): chỉnh theo thực tế hệ thống của bạn.
export const level = (v, good, mid) => (v == null ? null : v <= good ? "good" : v <= mid ? "mid" : "poor");
export const colorOf = (lv) => (lv ? LEVEL_COLOR[lv] : T.text);

export const VERDICT = { good: "Tốt", mid: "Tạm được", poor: "Chậm" };

/** "Tốt · " / "" — ghép vào hint của KPI để thay cho màu số (KpiGrid không tô màu giá trị). */
export const verdict = (lv, words = VERDICT) => (lv ? `${words[lv]} · ` : "");

export const TELEMETRY_CSS = `
  .tl-spin { animation: spin 0.8s linear infinite; }
  .tl-row:hover { background: ${T.surfaceHov}; }
`;

// ── Tooltip: cùng kiểu ChartTooltip của dashboard nhưng có đơn vị (ms, %, MB...) ─
const TlTooltip = ({ active, payload, fmts }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: T.text, borderRadius: 10, padding: "10px 14px",
      boxShadow: T.shadowLg, fontFamily: FONT, minWidth: 130,
    }}>
      <p style={{ fontSize: 11, color: "rgba(255,255,255,0.6)", margin: "0 0 6px", fontWeight: 600 }}>
        {payload[0]?.payload?.tip}
      </p>
      {payload.map((p, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 14, marginBottom: 3 }}>
          <span style={{ fontSize: 12, color: "rgba(255,255,255,0.75)" }}>{p.name}</span>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#fff" }}>
            {p.value == null ? "—" : (fmts[p.dataKey] ?? fmtInt)(p.value)}
          </span>
        </div>
      ))}
    </div>
  );
};

/**
 * Biểu đồ theo thời gian.
 *  type:   "bar" | "line" | "area"
 *  data:   [{ label (trục X), tip (tooltip), ...giá trị theo key }]  — giá trị null = đứt đoạn
 *  series: [{ key, name, color, fmt? }]
 *  fmt:    định dạng mặc định cho trục Y + tooltip
 */
export const TlChart = memo(function TlChart({
  type = "line", data, series, fmt = fmtInt, domain, allowDecimals = true, height,
}) {
  const isMobile = useIsMobile();
  const uid = useId().replace(/:/g, "");
  const fmts = useMemo(
    () => Object.fromEntries(series.map((s) => [s.key, s.fmt ?? fmt])),
    [series, fmt],
  );
  const h = height ?? (isMobile ? 190 : 220);
  const dots = data.length <= 40; // nhiều điểm thì bỏ chấm cho gọn (như ViewTrendCard)
  const margin = { top: 8, right: 8, left: 0, bottom: 0 };

  const axes = [
    <CartesianGrid key="grid" strokeDasharray="3 3" stroke={T.border} vertical={false} />,
    <XAxis key="x" dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={16} />,
    <YAxis
      key="y"
      width={isMobile ? 44 : 54}
      tick={AXIS_TICK}
      axisLine={false}
      tickLine={false}
      allowDecimals={allowDecimals}
      domain={domain}
      tickFormatter={fmt}
    />,
    <Tooltip
      key="tip"
      content={<TlTooltip fmts={fmts} />}
      cursor={type === "bar" ? { fill: "rgba(0,0,0,0.04)" } : undefined}
    />,
    series.length > 1 ? (
      <Legend key="legend" iconSize={8} iconType="circle" wrapperStyle={{ fontFamily: FONT, fontSize: 12, paddingTop: 8 }} />
    ) : null,
  ];

  let chart;
  if (type === "bar") {
    chart = (
      <BarChart data={data} margin={margin} barCategoryGap="24%">
        {axes}
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} fillOpacity={0.88} radius={[4, 4, 0, 0]} maxBarSize={28} />
        ))}
      </BarChart>
    );
  } else if (type === "area") {
    chart = (
      <AreaChart data={data} margin={margin}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={s.color} stopOpacity={0.25} />
              <stop offset="95%" stopColor={s.color} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        {axes}
        {series.map((s) => (
          <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} fill={`url(#${uid}-${s.key})`} />
        ))}
      </AreaChart>
    );
  } else {
    chart = (
      <LineChart data={data} margin={margin}>
        {axes}
        {series.map((s) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stroke={s.color}
            strokeWidth={2.5}
            dot={dots ? { r: 3, fill: s.color } : false}
            activeDot={{ r: 5 }}
            connectNulls={false}
          />
        ))}
      </LineChart>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={h}>
      {chart}
    </ResponsiveContainer>
  );
});

// ── Thành phần giao diện còn lại ──────────────────────────────────────────────

export const GhostBtn = ({ onClick, icon: Icon, spinning, disabled, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    style={{
      height: 38,
      padding: "0 14px",
      display: "inline-flex",
      alignItems: "center",
      gap: 7,
      background: T.surface,
      border: `1px solid ${T.borderMed}`,
      borderRadius: 10,
      fontFamily: FONT,
      fontSize: 13,
      fontWeight: 700,
      color: T.text,
      cursor: disabled ? "default" : "pointer",
      opacity: disabled ? 0.6 : 1,
    }}
  >
    <Icon size={14} className={spinning ? "tl-spin" : undefined} />
    {children}
  </button>
);

export const LevelDot = ({ level }) => (
  <span
    style={{
      display: "inline-block",
      width: 8,
      height: 8,
      borderRadius: "50%",
      background: LEVEL_COLOR[level] ?? T.textMuted,
      marginRight: 7,
    }}
  />
);

export const InfoBanner = ({ children }) => (
  <div
    style={{
      display: "flex",
      gap: 10,
      alignItems: "flex-start",
      padding: "10px 14px",
      background: T.accentLight,
      border: `1px solid ${T.borderFocus}`,
      borderRadius: 10,
      fontFamily: FONT,
      fontSize: 12.5,
      color: T.accentText,
      lineHeight: 1.5,
    }}
  >
    <Info size={15} style={{ flexShrink: 0, marginTop: 2 }} />
    <span>{children}</span>
  </div>
);

/** Khung xếp dọc / lưới như dashboard (không phụ thuộc CSS class của dashboard). */
export const Stack = ({ children }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>{children}</div>
);
export const Grid2 = ({ children }) => {
  const isMobile = useIsMobile();
  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 16 }}>
      {children}
    </div>
  );
};

/** Lưới theo tỉ lệ cột (vd. "3fr 2fr"); mobile xếp 1 cột. */
export const Cols = ({ ratio = "1fr 1fr", children }) => {
  const isMobile = useIsMobile();
  const tpl = ratio.split(" ").map((r) => `minmax(0, ${r})`).join(" ");
  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : tpl, gap: 16 }}>{children}</div>
  );
};

export const thStyle = { padding: "8px 10px", fontWeight: 600 };
export const tdStyle = { padding: "11px 10px" };