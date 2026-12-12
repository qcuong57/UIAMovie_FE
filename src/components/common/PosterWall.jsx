// src/components/common/PosterWall.jsx
// Poster backdrop for the logged-out LandingPage.
// Vertical columns that drift in opposite directions (up / down / up …).
//
// Reuse  : containerVariantsNoDelay + fadeInVariants (variants.js),
//          TRANSITION_SHIMMER (transitions.js: linear + repeat Infinity),
//          MOTION.duration.slow / MOTION.ease.cinematic (motionConfig.js),
//          useIsMobile (hooks/common).
// Extend : TRANSITION_SHIMMER with a longer duration for the ambient loop.
// Create : nothing new in the motion configs.
//
// Why posters no longer overlap / jump:
//  • every tile is a flex item with flexShrink: 0 and a fixed 2:3 ratio, so a
//    tile can never be squeezed or pushed over its neighbour;
//  • columns are independent flex columns with a fixed gap — no auto grid rows;
//  • the loop only animates transform (GPU), no layout work per frame;
//  • each list is rendered twice and moved by exactly -50%, so the loop is
//    seamless (the gap is padding at the end of each half, not between halves).
import React, { memo, useEffect, useMemo } from "react";
import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { useIsMobile } from "../../hooks/common/useIsMobile";
import { MOTION } from "../../motion-configs/motionConfig";
import {
  containerVariantsNoDelay,
  fadeInVariants,
} from "../../motion-configs/variants";
import { TRANSITION_SHIMMER } from "../../motion-configs/transitions";

const TILE_HUES = [352, 215, 280, 18, 190, 340, 250, 30];

// A list must be taller than the wall so the second half always fills the view.
const POSTERS_PER_COLUMN = 6;
const COMPACT_POSTERS_PER_COLUMN = 5;
const LOOP_BASE_SECONDS = 80; // slow, ambient (≈ 20–35 px/s)
const T_ENTER = { duration: MOTION.duration.slow, ease: MOTION.ease.cinematic };
const EMPTY_POSTERS = [];

// Each column starts at a different poster so neighbours never show the same
// one; when the pool wraps around, shift by 2 so far-apart columns differ too.
function buildColumn(posters, col, postersPerColumn) {
  const n = posters.length;
  const base = n ? col * postersPerColumn + Math.floor((col * postersPerColumn) / n) * 2 : 0;
  return Array.from({ length: postersPerColumn }, (_, k) => ({
    src: n ? posters[(base + k) % n] : null,
    hue: TILE_HUES[(col * 3 + k * 5) % TILE_HUES.length],
  }));
}

const PosterTile = memo(function PosterTile({ src, hue, loading }) {
  return (
    <div
      style={{
        width: "100%",
        aspectRatio: "2 / 3",
        flexShrink: 0, // never let flex squeeze a tile onto its neighbour
        borderRadius: 10,
        overflow: "hidden",
        background: `linear-gradient(160deg, hsl(${hue} 50% 24%), hsl(${(hue + 40) % 360} 45% 7%))`,
        border: "1px solid rgba(255,255,255,0.05)",
      }}
    >
      {src && (
        <img
          src={src}
          alt=""
          loading={loading}
          decoding="async"
          draggable={false}
          onError={(e) => { e.currentTarget.style.display = "none"; }}
          onLoad={(e) => { e.currentTarget.style.opacity = "1"; }}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
            opacity: 0,
            transition: "opacity 500ms ease",
          }}
        />
      )}
    </div>
  );
});

function Half({ tiles, gap, loading }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap,
        paddingBottom: gap, // keeps spacing identical across the loop seam
        flexShrink: 0,
      }}
    >
      {tiles.map((t, i) => (
        <PosterTile key={i} src={t.src} hue={t.hue} loading={loading} />
      ))}
    </div>
  );
}

function Column({ tiles, index, gap, reduced, loading }) {
  const goesUp = index % 2 === 0;
  const y = useMotionValue(goesUp ? "0%" : "-50%");

  useEffect(() => {
    if (reduced) return undefined;

    const controls = animate(
      y,
      goesUp ? ["0%", "-50%"] : ["-50%", "0%"],
      {
        ...TRANSITION_SHIMMER,
        duration: LOOP_BASE_SECONDS + (index % 3) * 10,
      },
    );
    const syncPlayback = () => {
      if (document.visibilityState === "visible") controls.play();
      else controls.pause();
    };
    document.addEventListener("visibilitychange", syncPlayback);
    syncPlayback();

    return () => {
      document.removeEventListener("visibilitychange", syncPlayback);
      controls.stop();
    };
  }, [goesUp, index, reduced, y]);

  // Reduced motion: static columns, odd ones nudged so the wall still looks staggered.
  if (reduced) {
    return (
      <motion.div
        variants={fadeInVariants}
        transition={T_ENTER}
        style={{ flex: 1, minWidth: 0, height: "100%", overflow: "hidden" }}
      >
        <div style={{ transform: goesUp ? "none" : "translateY(-12%)" }}>
          <Half tiles={tiles} gap={gap} loading={loading} />
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      variants={fadeInVariants}
      transition={T_ENTER}
      style={{ flex: 1, minWidth: 0, height: "100%", overflow: "hidden" }}
    >
      <motion.div aria-hidden="true" style={{ y, willChange: "transform" }}>
        <Half tiles={tiles} gap={gap} loading={loading} />
        <Half tiles={tiles} gap={gap} loading={loading} />
      </motion.div>
    </motion.div>
  );
}

/**
 * @param {string[]} posters  portrait image URLs (empty → gradient tiles)
 */
const PosterWall = memo(function PosterWall({ posters = EMPTY_POSTERS, compact = false, loading = "eager" }) {
  const reduced = useReducedMotion();
  const isMobile = useIsMobile();

  const columnCount = compact ? (isMobile ? 2 : 6) : (isMobile ? 3 : 8);
  const postersPerColumn = compact ? COMPACT_POSTERS_PER_COLUMN : POSTERS_PER_COLUMN;
  const gap = isMobile ? 10 : 14;

  const columns = useMemo(
    () => Array.from({ length: columnCount }, (_, c) => buildColumn(posters, c, postersPerColumn)),
    [posters, columnCount, postersPerColumn]
  );

  return (
    <motion.div
      variants={containerVariantsNoDelay} // stagger 0.08 = MOTION.stagger.blinds
      initial="hidden"
      animate="visible"
      style={{
        position: "absolute",
        inset: "-25% -20%", // oversized so the rotated wall always covers the screen
      }}
    >
      <div
        style={{
          display: "flex",
          gap,
          height: "100%",
          opacity: 0.4, // not on the motion node: the container variant animates its opacity to 1
          transform: "rotate(-8deg) scale(1.1)",
        }}
      >
        {columns.map((tiles, i) => (
          <Column key={i} tiles={tiles} index={i} gap={gap} reduced={reduced} loading={loading} />
        ))}
      </div>
    </motion.div>
  );
});

export default PosterWall;
