// src/components/layout/MobileBottomNav.jsx
// Thanh điều hướng icon-only dạng floating pill, hỗ trợ safe area trên iPhone.
// Dùng portal vì <nav> cha có backdrop-filter → fixed bên trong sẽ bị nhốt theo nav.
// Tối ưu:
//  • memo ở cả nav lẫn từng tab → Navbar render lại mỗi lần gõ phím cũng KHÔNG kéo theo bottom nav.
//  • Phản hồi chạm (scale khi nhấn) bằng CSS :active thay cho whileTap của 5 motion.button.
//  • touch-action: manipulation → bỏ độ trễ chạm; chỉ indicator dùng layout animation.
import React, { memo, useCallback } from "react";
import { createPortal } from "react-dom";
import { motion as Motion, useReducedMotion } from "framer-motion";
import { Home, CalendarClock, Newspaper, Heart, Search } from "lucide-react";
import { useLocation } from "react-router-dom";

const isActivePath = (pathname, path) =>
  path === "/"
    ? pathname === "/"
    : pathname === path || pathname.startsWith(path + "/");

const TABS = [
  { key: "home", label: "Trang chủ", Icon: Home, path: "/" },
  { key: "soon", label: "Sắp chiếu", Icon: CalendarClock, path: "/coming-soon" },
  { key: "search", label: "Tìm kiếm", Icon: Search },
  { key: "news", label: "Tin tức", Icon: Newspaper, path: "/announcements" },
  { key: "fav", label: "Yêu thích", Icon: Heart, path: "/favorites", protected: true },
];

const CSS = `
@keyframes mbnIn{from{opacity:0;translate:0 10px}to{opacity:1;translate:0 0}}
.mbn{animation:mbnIn .28s cubic-bezier(.22,1,.36,1) both}
.mbn-tab{transition:transform .14s ease,color .18s ease;touch-action:manipulation}
.mbn-tab:active{transform:scale(.94)}
.mbn-tab:focus-visible{outline:2px solid rgba(255,255,255,.72);outline-offset:-5px}
@media (prefers-reduced-motion:reduce){.mbn{animation:none}.mbn-tab{transition:none}}
`;

const CSS_STYLE_ID = "mobile-bottom-nav-styles";
if (typeof document !== "undefined" && !document.getElementById(CSS_STYLE_ID)) {
  const style = document.createElement("style");
  style.id = CSS_STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

const NAV_STYLE = {
  position: "fixed",
  left: 16,
  right: 16,
  bottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
  zIndex: 9990,
  boxSizing: "border-box",
  width: "auto",
  maxWidth: 420,
  margin: "0 auto",
  height: 60,
  padding: "4px 8px",
  display: "flex",
  alignItems: "center",
  borderRadius: 28,
  background: "rgba(17,17,20,0.88)",
  backdropFilter: "blur(22px) saturate(150%)",
  WebkitBackdropFilter: "blur(22px) saturate(150%)",
  border: "1px solid rgba(255,255,255,0.11)",
  boxShadow: "0 10px 32px rgba(0,0,0,0.42), 0 2px 8px rgba(0,0,0,0.24)",
};

const PILL_TRANSITION = { type: "spring", stiffness: 420, damping: 36, mass: 0.7 };
const PILL_STYLE = {
  position: "absolute",
  inset: "4px 5px",
  borderRadius: 14,
  background: "rgba(229,24,30,0.13)",
  border: "1px solid rgba(229,24,30,0.12)",
};

const ICON_STYLE = { position: "relative", zIndex: 1, transition: "transform .18s ease" };
const BTN_BASE = {
  position: "relative",
  flex: 1,
  minWidth: 0,
  height: 52,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "none",
  border: "none",
  borderRadius: 16,
  cursor: "pointer",
  fontFamily: "'DM Sans', sans-serif",
  WebkitTapHighlightColor: "transparent",
};
const BTN_ACTIVE = { ...BTN_BASE, color: "#fff" };
const BTN_IDLE = { ...BTN_BASE, color: "rgba(255,255,255,0.5)" };

const TabButton = memo(function TabButton({ tab, active, onPress }) {
  const { Icon } = tab;
  const reduceMotion = useReducedMotion();
  return (
    <button
      type="button"
      className="mbn-tab"
      onClick={() => onPress(tab)}
      aria-label={tab.label}
      aria-current={active ? "page" : undefined}
      style={active ? BTN_ACTIVE : BTN_IDLE}
    >
      {active && (
        <Motion.span
          layoutId="bottom-nav-pill"
          transition={reduceMotion ? { duration: 0 } : PILL_TRANSITION}
          style={PILL_STYLE}
        />
      )}
      <Icon
        size={22}
        strokeWidth={active ? 2.3 : 1.8}
        style={{ ...ICON_STYLE, transform: active ? "scale(1.04)" : "scale(1)" }}
        fill={active && (tab.key === "fav" || tab.key === "home") ? "currentColor" : "none"}
      />
    </button>
  );
});

const MobileBottomNav = ({ searchOpen, onNavigate, onHome, onGuarded, onSearch }) => {
  const { pathname } = useLocation();

  const handlePress = useCallback(
    (t) => {
      if (t.key === "search") return onSearch();
      if (t.path === "/") return onHome();
      if (t.protected) return onGuarded(t.path);
      onNavigate(t.path);
    },
    [onSearch, onHome, onGuarded, onNavigate],
  );

  return createPortal(
    <nav aria-label="Điều hướng chính" data-bottom-nav className="mbn" style={NAV_STYLE}>
      {TABS.map((t) => {
        const active = t.key === "search" ? !!searchOpen : !searchOpen && isActivePath(pathname, t.path);
        return <TabButton key={t.key} tab={t} active={active} onPress={handlePress} />;
      })}
    </nav>,
    document.body,
  );
};

export default memo(MobileBottomNav);
