const LANDING_POSTER_COUNT = 20;

export const LANDING_POSTERS = Object.freeze(
  Array.from(
    { length: LANDING_POSTER_COUNT },
    (_, index) => `/images/landing/posters/poster-${String(index + 1).padStart(2, "0")}.webp`,
  ),
);
