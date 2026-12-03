// src/services/telemetryService.js
// Khớp với TelemetryController.cs
//   GET /api/telemetry/player?from&to  [Admin] → mảng bucket theo giờ (UTC), tối đa 31 ngày.
//   GET /api/telemetry/system?minutes  [Admin] → CPU, RAM, độ trễ API, database của backend.
// (POST /api/telemetry/player là nơi client gửi dữ liệu lên — không dùng ở trang admin.)
import axiosInstance from "../config/axios";

const telemetryService = {
  getPlayer: async ({ from, to } = {}) => {
    const params = {};
    // Luôn gửi ISO có hậu tố "Z" (UTC). BE coi DateTime không có múi giờ là giờ VN (GMT+7),
    // nên không được gửi chuỗi thiếu "Z" ở đây.
    if (from) params.from = from;
    if (to) params.to = to;
    // Interceptor đã trả về body; BE trả thẳng mảng (không bọc { data }).
    const res = await axiosInstance.get("/telemetry/player", { params });
    return Array.isArray(res) ? res : (res?.data ?? []);
  },

  getPlaybackDashboard: async ({ from, to } = {}) => {
    const res = await axiosInstance.get("/admin/telemetry/playback", { params: { from, to } });
    return res?.data ?? res;
  },

  getSystem: async ({ minutes = 60 } = {}) => {
    // BE trả thẳng object (không bọc { data }).
    const res = await axiosInstance.get("/telemetry/system", { params: { minutes } });
    return res?.points ? res : (res?.data ?? res);
  },
};

export default telemetryService;
