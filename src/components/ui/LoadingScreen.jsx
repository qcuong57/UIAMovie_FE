// src/components/ui/LoadingScreen.jsx
// Loading screen mở trang — cùng ngôn ngữ thiết kế với LandingPage:
// tường poster chạy dọc xen kẽ + vignette + logo "UIA MOVIE" mask-reveal.
// Không thanh tiến trình, không chữ phụ: nhịp mở trang là poster hiện dần
// theo cột → logo hạ nhẹ vào vị trí → glow đỏ "thở" chậm trong lúc chờ.
//
// HOÀN TOÀN DỰA VÀO DATA THẬT — không tự đếm giờ rồi tự tắt. Component ở lại
// cho đến khi component cha unmount nó (tức là fetch data xong).
//
// Hiệu ứng thoát (kiểu intro Netflix): chữ "UIA MOVIE" đứng yên một nhịp rồi
// từng chữ cái TRẢI RA hai phía (chữ càng xa tâm bay càng xa), mờ dần; sau đó
// cả màn (poster + glow) fade ra để lộ trang. Chỉ opacity + transform, nền
// luôn tối, không flash trắng → không chói mắt.
//
// Cách dùng đúng: bọc trong <AnimatePresence> ở component cha, chỉ render
// khi `loading === true`.
//
//   <AnimatePresence>
//     {loading && <LoadingScreen key="loading" posters={LANDING_POSTERS} />}
//   </AnimatePresence>
//   {!loading && !error && <ActualPageContent />}
//
// `posters` (tuỳ chọn): mảng URL poster dọc; mặc định dùng các ô gradient.
//
// Reuse : PosterWall, textLinesContainerVariants / textLineVariants /
//         fadeInVariants (variants.js), TRANSITION_GLOW (transitions.js),
//         MOTION (motionConfig.js), tokens homeTokens.js.
// Extend: variants.js (+ letterSpreadVariants, thêm cuối file, không sửa cũ).
// Create: hằng số cục bộ LETTER_SPREAD_* (chỉ màn này dùng).

import React, { memo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { C, FONT_DISPLAY } from "../../context/homeTokens";
import PosterWall from "../common/PosterWall";
import { MOTION } from "../../motion-configs/motionConfig";
import {
  textLinesContainerVariants,
  textLineVariants,
  fadeInVariants,
  letterSpreadVariants,
} from "../../motion-configs/variants";
import { TRANSITION_GLOW } from "../../motion-configs/transitions";
import { useIsMobile } from "../../hooks/common/useIsMobile";

const T_ENTER = { duration: MOTION.duration.slow, ease: MOTION.ease.cinematic };

// Logo tách thành từng chữ để trải ra lúc thoát. " " là khoảng trắng giữa 2 từ.
const LOGO_LETTERS = [
  ..."UIA".split("").map((ch) => ({ ch, accent: true })),
  { ch: " ", accent: false },
  ..."MOVIE".split("").map((ch) => ({ ch, accent: false })),
];
const LOGO_MID = (LOGO_LETTERS.length - 1) / 2;
// px mỗi bước lệch tâm: ~±250px ở chữ ngoài cùng (desktop), ~±110px (mobile)
const LETTER_SPREAD_DESKTOP = 60;
const LETTER_SPREAD_MOBILE = 28;
const EMPTY_POSTERS = [];

const LoadingScreen = memo(function LoadingScreen({ posters = EMPTY_POSTERS }) {
  const reducedMotion = useReducedMotion();
  const isMobile = useIsMobile(640);
  const distance = isMobile ? LETTER_SPREAD_MOBILE : LETTER_SPREAD_DESKTOP;

  // Giữ nguyên ~0.4s cho chữ bắt đầu trải, rồi cả màn mờ dần đến hết (1.1s)
  const screenExit = {
    opacity: 0,
    transition: reducedMotion
      ? { duration: MOTION.duration.fast }
      : { duration: MOTION.duration.curtain * 0.6, delay: MOTION.duration.curtain * 0.4, ease: "easeOut" },
  };

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={screenExit}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        overflow: "hidden", // PosterWall được phóng to hơn màn hình
        backgroundColor: C.bg,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 20px",
      }}
      aria-hidden="true"
    >
      {/* Backdrop: tường poster + vignette (cùng công thức với LandingPage) */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        <PosterWall posters={posters} compact loading="lazy" />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(60% 55% at 50% 48%, rgba(229,24,30,0.22), transparent 70%), radial-gradient(90% 80% at 50% 50%, rgba(0,0,0,0.55), #000 85%)",
          }}
        />
      </div>

      {/* Glow đỏ: lớp ngoài hiện dần, lớp trong "thở" chậm (chỉ animate opacity) */}
      <motion.div
        variants={fadeInVariants}
        initial="hidden"
        animate="visible"
        transition={{ ...T_ENTER, delay: 0.15 }}
        aria-hidden="true"
        style={{ position: "absolute", pointerEvents: "none" }}
      >
        <motion.div
          animate={reducedMotion ? { opacity: 0.7 } : { opacity: [0.5, 0.95, 0.5] }}
          transition={TRANSITION_GLOW}
          style={{
            width: isMobile ? 300 : 520,
            height: isMobile ? 300 : 520,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${C.accentGlow}, transparent 68%)`,
          }}
        />
      </motion.div>

      {/* Logo: mask-reveal bằng textLine variants (giống headline LandingPage) */}
      <motion.div
        initial={reducedMotion ? false : { scale: 1.05 }}
        animate={{ scale: 1 }}
        transition={{ duration: MOTION.duration.curtain, ease: MOTION.ease.cinematic }}
        style={{ position: "relative" }}
      >
      <motion.div
        variants={textLinesContainerVariants}
        initial="hidden"
        animate="visible"
        style={{
          fontFamily: FONT_DISPLAY,
          fontWeight: 900,
          fontSize: isMobile
            ? "clamp(2rem, 12vw, 3rem)"
            : "clamp(2.6rem, 7vw, 4.8rem)",
          letterSpacing: "-0.03em",
          lineHeight: 1.06,
        }}
      >
        {/* clip-path âm theo chiều ngang: vẫn che mask-reveal theo chiều dọc,
            nhưng không cắt chữ khi chúng trải ra hai bên lúc thoát */}
        <span style={{ display: "block", clipPath: "inset(0 -100vw)", paddingBottom: "0.06em" }}>
          <motion.span
            variants={reducedMotion ? fadeInVariants : textLineVariants}
            style={{ display: "block", whiteSpace: "nowrap" }}
          >
            {LOGO_LETTERS.map(({ ch, accent }, i) => (
              <motion.span
                key={i}
                variants={letterSpreadVariants}
                exit="spread"
                custom={{ offset: i - LOGO_MID, distance, reduced: reducedMotion }}
                style={{
                  display: "inline-block",
                  width: ch === " " ? "0.08em" : undefined,
                  color: accent ? C.accent : C.text,
                }}
              >
                {ch}
              </motion.span>
            ))}
          </motion.span>
        </span>
      </motion.div>
      </motion.div>
    </motion.div>
  );
});

export default LoadingScreen;
