// src/pages/user/Searchpage.jsx
// Làm theo đúng cách của FavoritesPage:
//  • Yêu thích: KHÔNG tự gọi API / giữ state riêng nữa → MovieCard (cả desktop lẫn mobile) tự dùng useFavoriteToggle (cache React Query)
//  • Normalize / bóc response: dùng utils/normalizeMedia + utils/queryHelpers (không viết lại trong trang)
//  • queryKey: queryKeys.search.list(filter) — filter là MỘT object gồm cả page
//  • Loading: LUÔN hiện LoadingScreen khi vào trang (useMinimumLoading) + AnimatePresence để trượt lên
//  • Lỗi: PageError dùng chung
import React, { useEffect, useCallback, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { motion as Motion, AnimatePresence } from "framer-motion";
import { useSearchParams } from "react-router-dom";
import { SlidersHorizontal, Tv, Film, Search, X } from "lucide-react";

import movieService from "../../services/movieService";
import tvShowService from "../../services/tvShowService";
import BackButton from "../../components/common/BackButton";
import Pagination from "../../components/common/Pagination";
import SeoMeta from "../../components/common/SeoMeta";
import PageError from "../../components/common/PageError";
import LoadingScreen from "../../components/ui/LoadingScreen";
import MovieCard from "../../components/movie/MovieCard";
import { SkeletonCard, NoResults, GRID_STYLE } from "../../components/search/SearchUI";

import { C, FONT_DISPLAY, FONT_BODY, GOOGLE_FONTS } from "../../context/homeTokens";
import { useIsMobile } from "../../hooks/common/useIsMobile";
import useDebounce from "../../hooks/common/useDebounce";
import { useMinimumLoading } from "../../hooks/common/useMinimumLoading";
import { queryKeys, STALE } from "../../config/queryKeys";
import { normalizeMovie, normalizeTvShow, mediaKey } from "../../utils/normalizeMedia";
import { parsePaged } from "../../utils/queryHelpers";
import Footer from "../../components/layout/Footer";
import PromoBanner from "../../components/common/PromoBanner";
import NavbarFilterModal from "../../components/ui/NavbarFilterModal";

const PAGE_SIZE = 24; // 24 chia hết cho 2/3/4/6 cột → hàng cuối luôn đầy

const movieGrid = (isMobile) =>
  isMobile ? { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 } : GRID_STYLE;

const COUNTRY_LABEL = {
  US: "Âu Mỹ", PL: "Ba Lan", TW: "Đài Loan", KR: "Hàn Quốc",
  HK: "Hồng Kông", JP: "Nhật Bản", PH: "Philippines", TH: "Thái Lan",
  CN: "Trung Quốc", VN: "Việt Nam",
};

const TV_STATUS_LABEL = {
  "Returning Series": "Đang chiếu",
  "Ended": "Đã kết thúc",
  "Canceled": "Đã hủy",
  "In Production": "Đang sản xuất",
};

// ── Gọi API (ngoài component → tham chiếu ổn định) ───────────────────────────
// filter: { type, q, genreIds("1,2"), minRating, originCountry, fromDate, toDate, sortBy, sortDesc, status? }
const commonParams = (f, page) => ({
  page,
  pageSize: PAGE_SIZE,
  search: f.q || undefined,
  genreIds: f.genreIds ? f.genreIds.split(",") : undefined,
  minRating: f.minRating > 0 ? f.minRating : undefined,
  originCountry: f.originCountry || undefined,
  sortDesc: f.sortDesc,
});

const fetchMovies = async (f, page) => {
  const res = await movieService.getMovies({
    ...commonParams(f, page),
    fromReleaseDate: f.fromDate || undefined,
    toReleaseDate: f.toDate || undefined,
    sortBy: f.sortBy,
  });
  const { items, total } = parsePaged(res, ["movies"]);
  return { items: items.map(normalizeMovie), total };
};

const fetchTvShows = async (f, page) => {
  const res = await tvShowService.getTvShows({
    ...commonParams(f, page),
    fromFirstAirDate: f.fromDate || undefined,
    toFirstAirDate: f.toDate || undefined,
    sortBy: f.sortBy === "releaseDate" ? "firstairdate" : f.sortBy,
    status: f.status || undefined,
  });
  const { items, total } = parsePaged(res, ["tvShows"]);
  return { items: items.map(normalizeTvShow), total };
};

// Dùng chung cho useQuery và prefetch → hai bên luôn cùng một key
const searchQueryOptions = (filter, page) => ({
  queryKey: queryKeys.search.list({ ...filter, page }),
  queryFn: () => (filter.type === "movie" ? fetchMovies : fetchTvShows)(filter, page),
  staleTime: STALE.list,
  placeholderData: keepPreviousData, // đổi trang / đổi bộ lọc: giữ kết quả cũ (mờ đi) thay vì nháy trống
});

const preloadPosters = (items) =>
  items.forEach((m) => {
    if (m.posterUrl) new Image().src = m.posterUrl;
  });

// ── UI ───────────────────────────────────────────────────────────────────────
const ContentTypeTabs = ({ activeTab, onTabChange, movieCount, tvCount, loading, isMobile }) => (
  <div style={{
    display: "flex", alignItems: "center", gap: 4,
    marginBottom: isMobile ? 18 : 24,
    background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 3,
    width: "fit-content", border: "1px solid rgba(255,255,255,0.07)",
  }}>
    {[
      { key: "movie", label: "Phim", icon: Film, count: movieCount },
      { key: "tvshow", label: "TV Show", icon: Tv, count: tvCount },
    ].map(({ key, label, icon: ContentIcon, count }) => {
      const active = activeTab === key;
      return (
        <Motion.button
          key={key}
          onClick={() => onTabChange(key)}
          whileTap={{ scale: 0.97 }}
          style={{
            display: "flex", alignItems: "center", gap: 6,
            padding: isMobile ? "6px 14px" : "8px 18px",
            borderRadius: 7, border: "none", cursor: "pointer",
            background: active ? C.accent : "transparent",
            color: active ? "white" : "rgba(255,255,255,0.5)",
            fontFamily: FONT_BODY, fontSize: isMobile ? 12 : 13,
            fontWeight: active ? 700 : 500, transition: "all 0.18s",
          }}
        >
          {React.createElement(ContentIcon, { size: isMobile ? 13 : 14, strokeWidth: active ? 2.5 : 2 })}
          {label}
          {!loading && count != null && (
            <span style={{
              padding: "1px 6px", borderRadius: 99, fontSize: 10, fontWeight: 700,
              background: active ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.08)",
              color: active ? "white" : "rgba(255,255,255,0.4)",
            }}>
              {count}
            </span>
          )}
        </Motion.button>
      );
    })}
  </div>
);

const FilterBadge = ({ label }) => (
  <Motion.span
    layout
    initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
    style={{
      padding: "3px 9px", borderRadius: 999,
      background: "rgba(229,24,30,0.12)", border: "1px solid rgba(229,24,30,0.3)",
      color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: 600,
      fontFamily: FONT_BODY, whiteSpace: "nowrap",
    }}
  >
    {label}
  </Motion.span>
);

const SearchControls = ({
  query,
  activeTab,
  isMobile,
  initialFilter,
  activeFilterCount,
  searchParams,
  setSearchParams,
}) => {
  const searchDebounceMs = 300;
  const [draft, setDraft] = useState(query);
  const [showFilters, setShowFilters] = useState(false);
  const debouncedDraft = useDebounce(draft, searchDebounceMs);

  const updateQuery = useCallback((value) => {
    const next = new URLSearchParams(searchParams);
    const normalized = value.trim();
    if (normalized) next.set("q", normalized);
    else next.delete("q");
    next.set("page", "1");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleSearch = (event) => {
    event.preventDefault();
    updateQuery(draft);
  };

  useEffect(() => {
    if (debouncedDraft.trim() !== query) updateQuery(debouncedDraft);
  }, [debouncedDraft, query, updateQuery]);

  const handleFilterApply = (filters) => {
    const next = new URLSearchParams(searchParams);
    const filterKeys = [
      "genreIds", "minRating", "originCountry", "fromYear", "toYear", "status",
      "sortBy", "sortDesc", "page", "tab", "pageSize", "fromReleaseDate",
      "toReleaseDate", "fromFirstAirDate", "toFirstAirDate",
    ];
    filterKeys.forEach((key) => next.delete(key));

    const normalized = draft.trim();
    if (normalized) next.set("q", normalized);
    else next.delete("q");

    const selectedTab = filters.tab === "tvshow" || filters.tab === "movie"
      ? filters.tab
      : activeTab;
    const dateTab = filters.tab === "tvshow" ? "tvshow" : "movie";
    next.set("tab", selectedTab);
    next.set("page", "1");
    if (filters.genreIds?.length) filters.genreIds.forEach((id) => next.append("genreIds", id));
    if (filters.minRating != null) next.set("minRating", String(filters.minRating));
    if (filters.originCountry) next.set("originCountry", filters.originCountry);
    if (filters.status) next.set("status", filters.status);
    if (filters.sortBy) next.set("sortBy", filters.sortBy);
    if (filters.sortDesc != null) next.set("sortDesc", String(filters.sortDesc));

    const yearRange = dateTab === "tvshow"
      ? [filters.fromFirstAirDate, filters.toFirstAirDate]
      : [filters.fromReleaseDate, filters.toReleaseDate];
    const fromYear = yearRange[0]?.slice(0, 4);
    const toYear = yearRange[1]?.slice(0, 4);
    if (fromYear) next.set("fromYear", fromYear);
    if (toYear) next.set("toYear", toYear);

    setSearchParams(next, { replace: true });
  };

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 10, marginBottom: 20 }}>
        <form
          onSubmit={handleSearch}
          role="search"
          style={{
            minWidth: 0,
            height: 48,
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "0 12px 0 14px",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 12,
            background: "rgba(255,255,255,0.045)",
          }}
        >
          <Search size={18} color="rgba(255,255,255,0.5)" style={{ flexShrink: 0 }} />
          <input
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="Tìm phim hoặc TV show"
            placeholder="Tìm phim, TV show..."
            style={{
              flex: 1,
              width: 0,
              minWidth: 0,
              height: "100%",
              border: 0,
              outline: 0,
              background: "transparent",
              color: C.text,
              font: `500 14px ${FONT_BODY}`,
            }}
          />
          {draft && (
            <button
              type="button"
              onClick={() => {
                setDraft("");
                updateQuery("");
              }}
              aria-label="Xóa từ khóa"
              style={{ display: "grid", placeItems: "center", width: 32, height: 32, border: 0, borderRadius: 8, background: "transparent", color: "rgba(255,255,255,0.55)", cursor: "pointer" }}
            >
              <X size={16} />
            </button>
          )}
        </form>

        <button
          type="button"
          onClick={() => setShowFilters(true)}
          aria-label={activeFilterCount ? `Bộ lọc, ${activeFilterCount} tiêu chí đang áp dụng` : "Mở bộ lọc"}
          style={{
            minWidth: 48,
            height: 48,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "0 14px",
            border: `1px solid ${activeFilterCount ? "rgba(229,24,30,0.42)" : "rgba(255,255,255,0.12)"}`,
            borderRadius: 12,
            background: activeFilterCount ? "rgba(229,24,30,0.12)" : "rgba(255,255,255,0.045)",
            color: activeFilterCount ? "#fff" : "rgba(255,255,255,0.75)",
            font: `600 13px ${FONT_BODY}`,
            cursor: "pointer",
          }}
        >
          <SlidersHorizontal size={17} />
          {!isMobile && <span>Lọc</span>}
          {activeFilterCount > 0 && (
            <span style={{ minWidth: 18, height: 18, display: "grid", placeItems: "center", borderRadius: 99, background: C.accent, color: "#fff", fontSize: 10, fontWeight: 700 }}>
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      <NavbarFilterModal
        key={activeTab}
        isOpen={showFilters}
        onClose={() => setShowFilters(false)}
        onApply={handleFilterApply}
        currentTab={activeTab}
        initialFilter={initialFilter}
      />
    </>
  );
};

// ══════════════════════════════════════════════════════════════════════════════
export default function SearchPage() {
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // ── Mọi trạng thái nằm trên URL (tab cũng vậy → không còn state activeTab lệch với URL) ──
  const query = searchParams.get("q") || "";
  const genreKey = searchParams.getAll("genreIds").join(",");
  const genreCount = genreKey ? genreKey.split(",").length : 0;
  const minRating = parseFloat(searchParams.get("minRating")) || 0;
  const originCountry = searchParams.get("originCountry") || "";
  const fromYear = parseInt(searchParams.get("fromYear")) || 0;
  const toYear = parseInt(searchParams.get("toYear")) || 0;
  const status = searchParams.get("status") || "";
  const sortBy = searchParams.get("sortBy") || "rating";
  const sortDesc = searchParams.get("sortDesc") !== "false";
  const page = parseInt(searchParams.get("page")) || 1;
  const activeTab = searchParams.get("tab") === "tvshow" ? "tvshow" : "movie";

  const searchText = query.trim();
  const fromDate = fromYear ? `${fromYear}-01-01` : "";
  const toDate = toYear ? `${toYear}-12-31` : "";

  // Hai filter object (key ổn định theo giá trị). Phim không có `status` nên đổi status không refetch phim.
  const movieFilter = useMemo(
    () => ({ type: "movie", q: searchText, genreIds: genreKey, minRating, originCountry, fromDate, toDate, sortBy, sortDesc }),
    [searchText, genreKey, minRating, originCountry, fromDate, toDate, sortBy, sortDesc],
  );
  const tvFilter = useMemo(() => ({ ...movieFilter, type: "tvshow", status }), [movieFilter, status]);

  // Tab đang ẩn luôn dùng trang 1 → đổi trang không gọi API thừa cho tab kia (vẫn cần tổng số cho badge)
  const movieQ = useQuery(searchQueryOptions(movieFilter, activeTab === "movie" ? page : 1));
  const tvQ = useQuery(searchQueryOptions(tvFilter, activeTab === "tvshow" ? page : 1));

  const activeQ = activeTab === "movie" ? movieQ : tvQ;
  const activeFilter = activeTab === "movie" ? movieFilter : tvFilter;
  const allItems = activeQ.data?.items ?? [];
  const totalCount = activeQ.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const movieTotal = movieQ.data?.total ?? 0;
  const tvTotal = tvQ.data?.total ?? 0;
  const loading = activeQ.isFetching;
  const dimmed = activeQ.isPlaceholderData;

  // LUÔN hiện LoadingScreen khi vào trang (giống FavoritesPage). Đổi từ khoá / trang / bộ lọc SAU ĐÓ
  // không full-screen nữa: giữ kết quả cũ (mờ) nhờ keepPreviousData.
  const showLoading = useMinimumLoading(activeQ.isPending);
  const loadFailed = activeQ.isError && !activeQ.data;

  // ── Điều hướng trong URL ────────────────────────────────────────────────────
  const updateParams = useCallback(
    (mutate) => {
      const next = new URLSearchParams(searchParams);
      mutate(next);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const goToPage = useCallback(
    (p) => {
      updateParams((n) => n.set("page", p));
      window.scrollTo({ top: 100, behavior: "smooth" });
    },
    [updateParams],
  );

  const handleTabChange = (tab) =>
    updateParams((n) => {
      n.set("tab", tab);
      n.set("page", 1);
      if (tab === "movie") n.delete("status");
    });

  // Trang vượt quá tổng số trang (vd. lọc thêm làm ít kết quả đi) → lùi về trang cuối
  useEffect(() => {
    if (!activeQ.isFetching && totalCount > 0 && page > totalPages) goToPage(totalPages);
  }, [activeQ.isFetching, totalCount, page, totalPages, goToPage]);

  // Đổi bộ lọc / từ khoá → về trang 1
  const filterKey = [query, genreKey, minRating, originCountry, fromYear, toYear, status, sortBy, sortDesc].join("|");
  const prevFilterKey = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKey.current !== filterKey && page !== 1) updateParams((n) => n.set("page", 1));
    prevFilterKey.current = filterKey;
  }, [filterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prefetch trang kế tiếp (cùng key với useQuery) + preload poster
  useEffect(() => {
    if (!activeQ.data || activeQ.isPlaceholderData || page >= totalPages) return;
    const opts = searchQueryOptions(activeFilter, page + 1);
    queryClient.prefetchQuery({
      ...opts,
      queryFn: async () => {
        const r = await opts.queryFn();
        preloadPosters(r.items);
        return r;
      },
    });
  }, [activeQ.data, activeQ.isPlaceholderData, page, totalPages, activeFilter, queryClient]);

  // ── Hiển thị ────────────────────────────────────────────────────────────────
  const activeFilters = [
    ...(genreCount ? [`${genreCount} thể loại`] : []),
    ...(minRating > 0 ? [`IMDb ${minRating}+`] : []),
    ...(originCountry ? [COUNTRY_LABEL[originCountry] ?? originCountry] : []),
    ...(fromYear || toYear ? [fromYear && toYear && fromYear !== toYear ? `${fromYear} – ${toYear}` : `${fromYear || toYear}`] : []),
    ...(status ? [TV_STATUS_LABEL[status] ?? status] : []),
    ...(sortBy !== "rating" ? [sortBy === "releaseDate" || sortBy === "firstairdate" ? "Mới nhất" : "Tên A-Z"] : []),
  ];
  const hasFilter = activeFilters.length > 0;
  const activeFilterCount =
    genreCount +
    [minRating > 0 ? minRating : null, originCountry, fromYear || toYear ? true : null].filter((value) => value != null).length +
    (activeTab === "tvshow" && status ? 1 : 0);
  const modalInitialFilter = {
    contentType: activeTab,
    genreIds: genreKey ? genreKey.split(",") : [],
    minRating: minRating || null,
    originCountry: originCountry || null,
    year: fromYear && fromYear === toYear ? fromYear : null,
    sortBy,
    sortDesc,
    tvStatus: status,
  };
  const subtitle = !loading && (query || hasFilter)
    ? `${totalCount || allItems.length} ${activeTab === "tvshow" ? "TV show" : "phim"}${query ? ` cho "${query}"` : ""}${hasFilter ? ` · ${activeFilters.length} bộ lọc` : ""}`
    : null;

  return (
    <>
      <AnimatePresence>{showLoading && <LoadingScreen key="loading" />}</AnimatePresence>

      {!showLoading && loadFailed && (
        <PageError
          message="Không thể tải kết quả tìm kiếm."
          onRetry={() => activeQ.refetch()}
          retrying={activeQ.isFetching}
        />
      )}

      {!showLoading && !loadFailed && (
        <div style={{ minHeight: "100vh", background: C.bg, color: C.text, paddingTop: 68 }}>
          <SeoMeta title={query ? `Kết quả cho "${query}" - UIAMovie` : "Tìm kiếm - UIAMovie"} noindex />

          <div style={{ maxWidth: 1400, margin: "0 auto", padding: isMobile ? "16px 14px 60px" : "32px 48px 80px" }}>
            {/* Header */}
            <Motion.div
              initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
              style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 20 }}
            >
              <BackButton />
              <div>
                <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: isMobile ? 22 : 32, fontWeight: 700, color: C.text, letterSpacing: "0.01em", lineHeight: 1.1 }}>
                  {query ? `Kết quả cho "${query}"` : hasFilter ? "Kết quả lọc" : "Tìm kiếm"}
                </h1>
                {subtitle && (
                  <p style={{ fontFamily: FONT_BODY, fontSize: 11.5, color: C.textDim, marginTop: 4 }}>{subtitle}</p>
                )}
              </div>
            </Motion.div>

            <SearchControls
              key={`${filterKey}|${activeTab}`}
              query={query}
              activeTab={activeTab}
              isMobile={isMobile}
              initialFilter={modalInitialFilter}
              activeFilterCount={activeFilterCount}
              searchParams={searchParams}
              setSearchParams={setSearchParams}
            />

            <ContentTypeTabs
              activeTab={activeTab}
              onTabChange={handleTabChange}
              movieCount={movieTotal}
              tvCount={tvTotal}
              loading={movieQ.isFetching || tvQ.isFetching}
              isMobile={isMobile}
            />

            {hasFilter && (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 18 }}>
                <SlidersHorizontal size={13} style={{ color: "rgba(229,24,30,0.7)", flexShrink: 0 }} />
                <AnimatePresence>
                  {activeFilters.map((label) => <FilterBadge key={label} label={label} />)}
                </AnimatePresence>
              </div>
            )}

            {/* Banner "Tìm kiếm / duyệt" (placement Browse) */}
            <PromoBanner
              placement="Browse"
              wrapperStyle={{ margin: isMobile ? "0 0 16px" : "0 0 24px" }}
            />

            {/* Content — giống FavoritesPage: mode="wait" để khối cũ mờ đi rồi khối mới mới vào */}
            <AnimatePresence mode="wait">
              {!query && !hasFilter && !loading && allItems.length === 0 && (
                <Motion.div
                  key="hint"
                  initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  style={{ textAlign: "center", padding: "80px 0" }}
                >
                  <p style={{ fontFamily: FONT_DISPLAY, fontSize: 16, fontWeight: 700, color: C.textSub, marginBottom: 6 }}>
                    Tìm phim theo từ khóa hoặc kết hợp nhiều bộ lọc
                  </p>
                  <p style={{ fontFamily: FONT_BODY, fontSize: 12.5, color: C.textDim }}>
                    Nhập tên phim, TV show rồi chọn thể loại, quốc gia, năm hoặc điểm IMDb
                  </p>
                </Motion.div>
              )}

              {loading && allItems.length === 0 && (
                <Motion.div
                  key="skeleton"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  style={movieGrid(isMobile)}
                >
                  {Array.from({ length: isMobile ? 6 : PAGE_SIZE }).map((_, i) => (
                    <div key={i}><SkeletonCard /></div>
                  ))}
                </Motion.div>
              )}

              {!loading && allItems.length === 0 && (query || hasFilter) && (
                <Motion.div
                  key={`noresults-${activeTab}`}
                  initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                >
                  <NoResults query={query} />
                </Motion.div>
              )}

              {allItems.length > 0 && (
                <Motion.div
                  key={`grid-${activeTab}`}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                >
                  <div style={{ ...movieGrid(isMobile), position: "relative", opacity: dimmed ? 0.45 : 1, pointerEvents: dimmed ? "none" : "auto", transition: "opacity 0.2s ease" }}>
                    <AnimatePresence mode="popLayout">
                      {allItems.map((item, i) => (
                        <Motion.div
                          key={mediaKey(item)}
                          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
                          transition={{ delay: Math.min(i * 0.02, 0.25), duration: 0.25 }}
                        >
                          {/* MovieCard tự lo Yêu thích (useFavoriteToggle), cổng Premium, điều hướng và bản mobile.
                              KHÔNG truyền isFavorited / onFavoriteToggle / onClick. */}
                          <MovieCard movie={item} />
                        </Motion.div>
                      ))}
                    </AnimatePresence>
                  </div>

                  <Pagination
                    page={page}
                    totalPages={totalPages}
                    total={totalCount}
                    pageSize={PAGE_SIZE}
                    onPageChange={goToPage}
                    itemLabel={activeTab === "tvshow" ? "TV show" : "phim"}
                  />
                </Motion.div>
              )}
            </AnimatePresence>
          </div>
          <Footer />
        </div>
      )}
    </>
  );
}
