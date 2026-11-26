// src/services/bannerService.js
import axiosInstance from "../config/axios";

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Giá trị từ <input type="datetime-local"> ("2026-12-01T00:00") không có offset.
 * Gắn +07:00 để server không phụ thuộc múi giờ trình duyệt. Date object → ISO UTC.
 */
export const toVnIso = (v) => {
  if (!v) return undefined;
  if (v instanceof Date) return v.toISOString();
  if (/([zZ]|[+-]\d{2}:\d{2})$/.test(v)) return v; // đã có offset
  const withSeconds = v.length === 16 ? `${v}:00` : v; // yyyy-MM-ddTHH:mm → thêm giây
  return `${withSeconds}+07:00`;
};

// Field text mà "" nghĩa là XOÁ (chỉ áp dụng khi update)
const CLEARABLE = [
  ["Subtitle", "subtitle"],
  ["CtaText", "ctaText"],
  ["BadgeText", "badgeText"],
  ["AltText", "altText"],
  ["BackgroundColor", "backgroundColor"],
  ["PlanId", "planId"],
  ["TargetGenres", "targetGenres"],
  ["AbGroup", "abGroup"],
];

const buildForm = (dto, mode = "create") => {
  const f = new FormData();
  const has = (v) => v !== undefined && v !== null && v !== "";
  const add = (k, v) => {
    if (has(v)) f.append(k, v);
  };
  const addBool = (k, v) => {
    if (typeof v === "boolean") f.append(k, v);
  };

  add("Title", dto.title);
  add("Placement", dto.placement);
  add("Audience", dto.audience);
  add("LinkUrl", dto.linkUrl);
  add("DisplayOrder", dto.displayOrder);
  add("FitMode", dto.fitMode);
  add("Device", dto.device);
  add("MaxShows", dto.maxShows);
  add("ShowIntervalHours", dto.showIntervalHours);
  add("MaxHeight", dto.maxHeight);
  add("StartAt", toVnIso(dto.startAt));
  add("EndAt", toVnIso(dto.endAt));
  addBool("IsActive", dto.isActive);
  addBool("OpenInNewTab", dto.openInNewTab);
  addBool("ShowPlanPrice", dto.showPlanPrice);

  // Nội dung động: update thì gửi cả "" để xoá; create thì bỏ qua giá trị rỗng
  CLEARABLE.forEach(([key, prop]) => {
    const v = dto[prop];
    if (mode === "update") {
      if (v !== undefined && v !== null) f.append(key, v);
    } else {
      add(key, v);
    }
  });

  // Ảnh: file hoặc URL https (file thắng nếu có cả hai)
  add("ImageUrl", dto.imageUrl);
  add("MobileImageUrl", dto.mobileImageUrl);
  if (dto.imageFile) f.append("ImageFile", dto.imageFile);
  if (dto.mobileImageFile) f.append("MobileImageFile", dto.mobileImageFile);
  add("ImageWidth", dto.imageWidth);
  add("ImageHeight", dto.imageHeight);
  add("MobileImageWidth", dto.mobileImageWidth);
  add("MobileImageHeight", dto.mobileImageHeight);

  if (dto.clearMaxHeight) f.append("ClearMaxHeight", "true");
  if (dto.clearFrequency) f.append("ClearFrequency", "true");
  if (dto.clearLink) f.append("ClearLink", "true");
  if (dto.clearStartAt) f.append("ClearStartAt", "true");
  if (dto.clearEndAt) f.append("ClearEndAt", "true");
  if (dto.clearMobileImage) f.append("ClearMobileImage", "true");
  return f;
};

const MULTIPART = {
  headers: { "Content-Type": "multipart/form-data" },
  timeout: 120000,
};

// ── Tracking (view / click) ──────────────────────────────────────────────────

const SESSION_KEY = "banner_session_id";
const getSessionId = () => {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = (
        crypto?.randomUUID?.() ??
        `${Date.now()}-${Math.random().toString(36).slice(2)}`
      ).slice(0, 64);
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
};

const seenViews = new Set(); // 1 view / banner / phiên trang
let queue = [];
let timer = null;

const send = (events, { beacon = false } = {}) => {
  if (events.length === 0) return;
  const body = { events };
  if (beacon && navigator.sendBeacon) {
    // sendBeacon không gửi được Authorization → ghi nhận ẩn danh khi rời trang
    const url = `${axiosInstance.defaults.baseURL ?? ""}/banners/events`;
    const blob = new Blob([JSON.stringify(body)], { type: "application/json" });
    if (navigator.sendBeacon(url, blob)) return;
  }
  axiosInstance.post("/banners/events", body).catch(() => {}); // tracking không được làm hỏng UI
};

const flush = (opts) => {
  clearTimeout(timer);
  timer = null;
  const batch = queue.splice(0, 50);
  send(batch, opts);
  if (queue.length) flush(opts);
};

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => flush({ beacon: true }));
}

const track = (bannerId, type) => {
  if (!bannerId) return;
  if (type === "view") {
    if (seenViews.has(bannerId)) return;
    seenViews.add(bannerId);
  }
  queue.push({ bannerId, type, sessionId: getSessionId() });
  if (queue.length >= 20) flush();
  else if (!timer) timer = setTimeout(() => flush(), 3000);
};

// ── API ──────────────────────────────────────────────────────────────────────

const bannerService = {
  /**
   * Public: banner đang hiển thị của 1 vị trí. Nếu đã đăng nhập, axios gửi kèm token
   * để server lọc theo đối tượng (Guest/Free/Premium) và điều kiện mua gói.
   */
  getActive: (placement) =>
    axiosInstance.get("/banners", { params: { placement } }),

  /** Kích thước ảnh khuyến nghị + số banner tối đa mỗi vị trí (cho form admin). */
  getPlacements: () => axiosInstance.get("/banners/placements"),

  /** Ghi nhận lượt hiển thị (gọi khi banner vào viewport) / click. Tự gom lô. */
  trackView: (bannerId) => track(bannerId, "view"),
  trackClick: (bannerId) => {
    track(bannerId, "click");
    flush();
  },

  // ── Admin ──
  getList: ({
    page = 1,
    pageSize = 20,
    search = "",
    isActive,
    placement,
  } = {}) => {
    const params = { page, pageSize };
    if (search) params.search = search;
    if (isActive != null) params.isActive = isActive;
    if (placement) params.placement = placement;
    return axiosInstance.get("/banners/admin", { params }); // { items, total }
  },
  getById: (id) => axiosInstance.get(`/banners/${id}`),
  create: (dto) =>
    axiosInstance.post("/banners", buildForm(dto, "create"), MULTIPART),
  update: (id, dto) =>
    axiosInstance.put(`/banners/${id}`, buildForm(dto, "update"), MULTIPART),
  setActive: (id, isActive) =>
    axiosInstance.patch(`/banners/${id}/active`, { isActive }),
  remove: (id) => axiosInstance.delete(`/banners/${id}`),

  /** Thống kê view/click/CTR/đơn/doanh thu. from/to dạng 'yyyy-MM-dd' (to bao gồm). */
  getStats: ({ from, to } = {}) => {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    return axiosInstance.get("/banners/admin/stats", { params });
  },

  async trackEvents(events, { keepalive = false } = {}) {
    const body = { events };
    if (keepalive && typeof fetch === "function") {
      // sống sót khi rời trang; getUri dựng đúng baseURL của axios instance
      return fetch(api.getUri({ url: "/banners/events" }), {
        method: "POST",
        keepalive: true,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    }
    return api.post("/banners/events", body);
  },
  
};

export default bannerService;
