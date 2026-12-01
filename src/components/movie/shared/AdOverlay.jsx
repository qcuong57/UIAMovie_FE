// src/components/shared/AdOverlay.jsx
//
// Kiến trúc: SINGLE-VIDEO. Ad chạy trực tiếp trên videoRef của player —
// useAdManager swap src + gắn toàn bộ listener (timeupdate, ended) lên
// chính videoRef đó. AdOverlay chỉ render UI overlay thuần, không có
// <video> riêng và không cần biết gì về việc phát video.
//
// Thiết kế: Netflix thật — phẳng tuyệt đối (không glass, gradient, glow, accent màu mè).
// Style nằm trong AdOverlay.css; responsive qua prop `compact` + `showControls`.
//
// Layout:
//   TOP-LEFT    : nhãn "Quảng cáo" + giây còn lại
//   TOP-RIGHT   : link "Bỏ quảng cáo"
//   BOTTOM      : hàng flex — thẻ thương hiệu (trái, tự co) + nút skip / đếm ngược (phải)
//
// Usage:
//   <AdOverlay adManager={adManager} showControls={show} compact={isMobile} />

import React, { useEffect, useRef } from "react";
import { SkipForward, Lock } from "lucide-react";
import "./AdOverlay.css";

const getDomain = (link) => {
  if (!link) return null;
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
};

// ── Brand tag (logo + tên + domain) ────────────────────────────────────────
const BrandTag = ({ ad }) => {
  const logoUrl = ad.brandImageUrl ?? ad.advertiserLogoUrl;
  const brandName = ad.title ?? ad.advertiserName;
  const link = ad.clickThroughUrl;
  if (!brandName && !link) return null;

  const domain = getDomain(link);

  return (
    <a
      className="sp-brand"
      href={link ?? "#"}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
    >
      {logoUrl ? (
        <img className="sp-brand__logo" src={logoUrl} alt="" />
      ) : (
        <div className="sp-brand__logo sp-brand__logo--placeholder">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#fff"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="2" y="3" width="20" height="14" rx="2" />
            <path d="M8 21h8M12 17v4" />
          </svg>
        </div>
      )}

      <div className="sp-brand__text">
        {brandName && <span className="sp-brand__name">{brandName}</span>}
        {domain && <span className="sp-brand__domain">{domain}</span>}
        {link && <span className="sp-brand__cta">Tìm hiểu thêm</span>}
      </div>
    </a>
  );
};

// ── Skip / countdown / non-skippable ───────────────────────────────────────
const SkipControl = ({ ad, skippable, countdown, onSkip }) => {
  if (ad.skipAfterSeconds == null) {
    return (
      <div className="sp-chip">
        <span className="sp-chip__text sp-chip__text--faint">Không thể bỏ qua</span>
      </div>
    );
  }
  if (!skippable) {
    return (
      <div className="sp-chip">
        <span className="sp-chip__text">Bỏ qua sau {countdown}s</span>
      </div>
    );
  }
  return (
    <button
      className="sp-skip"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSkip();
      }}
    >
      Bỏ qua quảng cáo
      <SkipForward size={13} color="#000" strokeWidth={2} />
    </button>
  );
};

const GATE_COPY = {
  fetch: {
    title: "Không tải được quảng cáo",
    desc: "Phim miễn phí cần hiển thị quảng cáo. Hãy tắt trình chặn quảng cáo cho trang này (hoặc kiểm tra mạng) rồi thử lại, hoặc nâng cấp Premium để xem không quảng cáo.",
  },
  playback: {
    title: "Quảng cáo không phát được",
    desc: "Có thể trình chặn quảng cáo hoặc mạng đang chặn video quảng cáo. Tắt trình chặn cho trang này rồi thử lại, hoặc nâng cấp Premium.",
  },
  completion: {
    title: "Chưa xác nhận được quảng cáo",
    desc: "Giữ nguyên player và thử gửi xác nhận lại để tiếp tục xem.",
  },
  "completion-fatal": {
    title: "Không thể xác nhận quảng cáo",
    desc: "Phiên phát không còn hợp lệ. Hãy tải lại player để bắt đầu phiên mới.",
  },
  hidden: {
    title: "Quảng cáo đang bị ẩn",
    desc: "Trình chặn quảng cáo đã ẩn phần quảng cáo. Tắt nó cho trang này để tiếp tục xem, hoặc nâng cấp Premium.",
  },
};

const AdOverlay = ({ adManager, showControls = false, compact = false }) => {
  const {
    currentAd,
    adTimeLeft,
    adSkippable,
    adSkipCountdown,
    skipAd,
    adError,
    retryAds,
    reportOverlayHidden,
  } = adManager;

  const rootRef = useRef(null);
  const labelRef = useRef(null);

  // Phát hiện extension ẩn / gỡ overlay: 2 lần kiểm tra liên tiếp (1s/lần) thấy ẩn → dừng phim
  useEffect(() => {
    if (!currentAd || adError || !reportOverlayHidden) return undefined;
    let hits = 0;
    const isHidden = (el) => {
      if (!el || !el.isConnected) return true;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return (
        cs.display === "none" ||
        cs.visibility === "hidden" ||
        parseFloat(cs.opacity) < 0.1 ||
        r.width < 20 ||
        r.height < 10
      );
    };
    const id = setInterval(() => {
      if (document.hidden) return;
      hits = isHidden(rootRef.current) || isHidden(labelRef.current) ? hits + 1 : 0;
      if (hits >= 2) {
        hits = 0;
        reportOverlayHidden();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [currentAd, adError, reportOverlayHidden]);

  if (!currentAd && !adError) return null;

  const rootClass = [
    "sp-overlay",
    compact && "sp-overlay--compact",
    showControls && "sp-overlay--lifted", // đẩy hàng dưới lên khỏi thanh điều khiển
  ]
    .filter(Boolean)
    .join(" ");

  const copy = GATE_COPY[adError];

  return (
    <div ref={rootRef} className={rootClass}>
      {currentAd && (
        <>
          <div className="sp-overlay__label" ref={labelRef}>
            <span className="sp-overlay__label-title">Quảng cáo</span>
            <span className="sp-overlay__label-time">· {adTimeLeft}s</span>
          </div>

          <a className="sp-overlay__premium" href="/premium" target="_blank" rel="noopener noreferrer">
            <Lock size={12} strokeWidth={2} />
            Bỏ quảng cáo
          </a>

          <div className="sp-overlay__bottom">
            <BrandTag ad={currentAd} />
            <div className="sp-overlay__action">
              <SkipControl
                ad={currentAd}
                skippable={adSkippable}
                countdown={adSkipCountdown}
                onSkip={skipAd}
              />
            </div>
          </div>
        </>
      )}

      {copy && (
        <div className="sp-overlay__gate" role="alert">
          <p className="sp-overlay__gate-title">{copy.title}</p>
          <p className="sp-overlay__gate-desc">{copy.desc}</p>
          <div className="sp-overlay__gate-actions">
            {adError !== "completion-fatal" && <button
              className="sp-skip"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                retryAds();
              }}
            >
              Thử lại
            </button>}
            <a className="sp-chip sp-overlay__gate-link" href="/premium" target="_blank" rel="noopener noreferrer">
              Nâng cấp Premium
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdOverlay;
