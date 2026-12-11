export default function TelemetryCharts({ movieErrors = [], clientErrors = [] }) {
  return (
    <section aria-label="Thống kê lỗi telemetry">
      <h3>Lỗi theo nội dung</h3>
      {movieErrors.length ? movieErrors.map((item) => <p key={item.contentId}>{item.contentTitle ?? item.contentId}: {item.count}</p>) : <p>Chưa có dữ liệu từ API.</p>}
      <h3>Lỗi theo thiết bị và trình duyệt</h3>
      {clientErrors.length ? clientErrors.map((item) => <p key={`${item.device}-${item.browser}-${item.errorCode}`}>{item.device} · {item.browser} · {item.errorCode}: {item.count}</p>) : <p>Chưa có dữ liệu từ API.</p>}
    </section>
  );
}
