// src/components/admin/AdminTelemetry.jsx
// Vỏ trang Telemetry: chuyển giữa "Hệ thống" (CPU, RAM, API, database) và "Player" (QoE, Web Vitals).
// Dashboard bên ngoài (Grafana/Jaeger...): đặt VITE_OBSERVABILITY_URL trong .env của FE để hiện nút mở.
import React, { useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  T,
  FONT_BODY as FONT,
  FONT_TITLE,
  DASHBOARD_GLOBAL_CSS,
} from "../../context/adminTokens";
import { useIsMobile } from "../../hooks/common/useIsMobile";
import { Segmented } from "./dashboard/DashboardPrimitives";
import { TELEMETRY_CSS } from "./telemetry/TelemetryUi";
import SystemMetricsView from "./telemetry/SystemMetricsView";
import PlayerTelemetryView from "./telemetry/PlayerTelemetryView";

const VIEWS = [
  { key: "system", label: "Hệ thống" },
  { key: "player", label: "Player" },
];

const OBSERVABILITY_URL = import.meta.env.VITE_OBSERVABILITY_URL;

export default function AdminTelemetry() {
  const isMobile = useIsMobile();
  const [view, setView] = useState("system");

  return (
    <div data-page="" style={{ padding: isMobile ? "20px 16px 32px" : 28, fontFamily: FONT }}>
      {/* Cùng CSS với dashboard: font + keyframes spin/shimmer cho Card, KpiGrid, skeleton */}
      <style>{DASHBOARD_GLOBAL_CSS}</style>
      <style>{TELEMETRY_CSS}</style>

      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          marginBottom: 20,
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h2
            style={{
              fontFamily: FONT_TITLE,
              fontSize: 24,
              fontWeight: 800,
              color: T.text,
              margin: 0,
              letterSpacing: "-0.03em",
            }}
          >
            Telemetry
          </h2>
          <p style={{ fontFamily: FONT, fontSize: 13, color: T.textMuted, margin: "4px 0 0" }}>
            Sức khoẻ backend và chất lượng trải nghiệm của người xem
          </p>
        </div>
        <div data-admin-actions="" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Segmented label="Loại telemetry" options={VIEWS} value={view} onChange={setView} />
          {OBSERVABILITY_URL && (
            <a
              href={OBSERVABILITY_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                height: 38,
                padding: "0 14px",
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                background: T.accent,
                border: `1px solid ${T.accent}`,
                borderRadius: 10,
                fontFamily: FONT,
                fontSize: 13,
                fontWeight: 700,
                color: "#fff",
                textDecoration: "none",
              }}
            >
              <ExternalLink size={14} />
              Mở dashboard
            </a>
          )}
        </div>
      </div>

      {view === "system" ? <SystemMetricsView /> : <PlayerTelemetryView />}
    </div>
  );
}