export default function TelemetryFilters({ range, onChange }) {
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
      <label>Từ ngày <input type="date" value={range.from} onChange={(e) => onChange({ ...range, from: e.target.value })} /></label>
      <label>Đến ngày <input type="date" value={range.to} onChange={(e) => onChange({ ...range, to: e.target.value })} /></label>
    </div>
  );
}
