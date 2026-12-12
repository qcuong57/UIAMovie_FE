import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, Check, Megaphone, Search, Share2, X } from "lucide-react";
import { C, FONT_BODY, FONT_DISPLAY } from "../../context/homeTokens";
import notificationService from "../../services/notificationService";
import { useMinimumLoading } from "../../hooks/common/useMinimumLoading";
import { queryKeys, STALE } from "../../config/queryKeys";
import PageError from "../../components/common/PageError";
import Footer from "../../components/layout/Footer";
import SeoMeta from "../../components/common/SeoMeta";
import { buildAnnouncementSeo } from "../../config/seo";
import { LoadingScreen } from "../../components/ui";

const EMPTY = [];
const ANNOUNCEMENT_TYPE = "admin_announcement";
const selectItems = (data) => data?.items ?? EMPTY;
const formatDate = (value, options = {}) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    ...options,
  }).format(new Date(value));
};

function AnnouncementBody({ content }) {
  if (!content) return <p style={{ color: C.textSub }}>Chưa có nội dung.</p>;

  const blocks = content.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  return (
    <div style={{ fontFamily: FONT_BODY, color: "#c7c7c7", fontSize: 16, lineHeight: 1.85 }}>
      {blocks.map((block, index) => {
        if (block.startsWith("## ")) return <h2 key={index} style={{ color: C.text, fontFamily: FONT_DISPLAY, fontSize: 22, margin: "32px 0 10px" }}>{block.slice(3)}</h2>;
        if (block.startsWith("### ")) return <h3 key={index} style={{ color: C.text, fontFamily: FONT_DISPLAY, fontSize: 18, margin: "24px 0 8px" }}>{block.slice(4)}</h3>;
        const lines = block.split("\n");
        const isList = lines.every((line) => /^\s*(?:[-*]|\d+\.)\s+/.test(line));
        if (isList) return <ul key={index} style={{ paddingLeft: 24, margin: "0 0 18px" }}>{lines.map((line, lineIndex) => <li key={lineIndex}>{line.replace(/^\s*(?:[-*]|\d+\.)\s+/, "")}</li>)}</ul>;
        return <p key={index} style={{ margin: "0 0 18px", whiteSpace: "pre-line" }}>{block.split(/(\*\*.*?\*\*)/g).map((part, partIndex) => part.startsWith("**") && part.endsWith("**") ? <strong key={partIndex} style={{ color: C.text }}>{part.slice(2, -2)}</strong> : part)}</p>;
      })}
    </div>
  );
}

const buttonStyle = {
  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
  minHeight: 40, padding: "0 14px", borderRadius: 8, border: `1px solid ${C.borderMid}`,
  background: C.surfaceMid, color: C.textSub, font: `600 13px ${FONT_BODY}`, cursor: "pointer",
};

export default function AnnouncementsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [copied, setCopied] = useState(false);
  const detailId = searchParams.get("id");
  const { data: announcements = EMPTY, isPending, isError, refetch, isRefetching } = useQuery({
    queryKey: queryKeys.announcements.list(ANNOUNCEMENT_TYPE),
    queryFn: () => notificationService.getPublicAnnouncements(1, 100, ANNOUNCEMENT_TYPE),
    select: selectItems,
    staleTime: STALE.medium,
  });
  const loading = useMinimumLoading(isPending);

  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [detailId]);

  const activeArticle = useMemo(
    () => announcements.find((item) => String(item.id) === String(detailId)) ?? null,
    [announcements, detailId],
  );
  const filteredAnnouncements = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("vi");
    return announcements.filter((item) => {
      const textMatch = !query || `${item.title} ${item.message}`.toLocaleLowerCase("vi").includes(query);
      const isMaintenance = /bảo trì|máy chủ|nâng cấp/i.test(item.title);
      return textMatch && (filterType === "all" || (filterType === "maintenance" ? isMaintenance : !isMaintenance));
    });
  }, [announcements, search, filterType]);
  const featuredAnnouncement = !search.trim() && filterType === "all" ? filteredAnnouncements[0] : null;
  const listAnnouncements = featuredAnnouncement
    ? filteredAnnouncements.filter((item) => item.id !== featuredAnnouncement.id)
    : filteredAnnouncements;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { /* Clipboard access can be unavailable outside secure contexts. */ }
  };
  const openArticle = (id) => setSearchParams({ id: String(id) });
  const backToList = () => setSearchParams({});

  if (!loading && isError && announcements.length === 0) {
    return <PageError message="Không thể tải bản tin. Vui lòng thử lại." onRetry={() => refetch()} retrying={isRefetching} />;
  }

  return (
    <>
      <SeoMeta {...buildAnnouncementSeo(activeArticle)} />
      <AnimatePresence>{loading && <LoadingScreen key="loading" />}</AnimatePresence>
      {!loading && (
        <div style={{ minHeight: "100vh", paddingTop: 72, background: C.bg, color: C.text, display: "flex", flexDirection: "column" }}>
          <main style={{ width: "min(100% - 40px, 920px)", margin: "0 auto", flex: 1, padding: "48px 0 72px" }}>
            {activeArticle ? (
              <article>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 36 }}>
                  <button className="announcement-action" type="button" onClick={backToList} style={buttonStyle}><ArrowLeft size={16} /> Bản tin</button>
                  <button className="announcement-action" type="button" onClick={handleCopy} style={{ ...buttonStyle, color: copied ? C.green : C.textSub }}>
                    {copied ? <Check size={15} /> : <Share2 size={15} />} {copied ? "Đã sao chép" : "Chia sẻ"}
                  </button>
                </div>
                <div style={{ maxWidth: 720, margin: "0 auto" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.accent, font: `700 12px ${FONT_BODY}`, marginBottom: 14 }}>
                    <Megaphone size={15} /> UIA MOVIE · THÔNG BÁO
                  </div>
                  <h1 style={{ font: `700 clamp(28px, 5vw, 42px)/1.2 ${FONT_DISPLAY}`, letterSpacing: "-0.03em", margin: "0 0 18px" }}>{activeArticle.title}</h1>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.textSub, font: `400 13px ${FONT_BODY}`, paddingBottom: 22, borderBottom: `1px solid ${C.border}`, marginBottom: 28 }}>
                    <CalendarDays size={15} /> {formatDate(activeArticle.createdAt, { weekday: "long" })}
                    <span aria-hidden="true">·</span> Ban quản trị UIA Movie
                  </div>
                  {activeArticle.thumbnailUrl && (
                    <img src={activeArticle.thumbnailUrl} alt={activeArticle.title} loading="lazy" decoding="async" style={{ width: "100%", maxHeight: 440, objectFit: "cover", borderRadius: 10, marginBottom: 28, background: C.surface }} />
                  )}
                  <AnnouncementBody content={activeArticle.message} />
                </div>
              </article>
            ) : (
              <>
                <header style={{ padding: "8px 0 28px", borderBottom: `1px solid ${C.border}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 9, color: C.textSub, font: `600 12px ${FONT_BODY}`, marginBottom: 14 }}>
                    <span style={{ width: 7, height: 7, borderRadius: "50%", background: C.accent }} /> UIA MOVIE <span style={{ color: C.textDim }}>/</span> BẢN TIN
                  </div>
                  <div style={{ display: "flex", alignItems: "end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                    <div>
                      <h1 style={{ font: `700 clamp(32px, 5vw, 46px)/1.1 ${FONT_DISPLAY}`, letterSpacing: "-0.04em", margin: "0 0 10px" }}>Thông báo & cập nhật</h1>
                      <p style={{ color: C.textSub, font: `400 15px/1.6 ${FONT_BODY}`, margin: 0 }}>Thông tin mới nhất từ đội ngũ UIA Movie.</p>
                    </div>
                    <div style={{ color: C.textDim, font: `500 12px ${FONT_BODY}`, paddingBottom: 3 }}>{announcements.length} bản tin</div>
                  </div>
                </header>
                <section aria-label="Danh sách thông báo" style={{ paddingTop: 22 }}>
                  <div style={{ display: "flex", gap: 12, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", marginBottom: 20 }}>
                    <div role="tablist" aria-label="Lọc thông báo" style={{ display: "flex", gap: 4, padding: 3, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 9 }}>
                      {[{ id: "all", label: "Tất cả" }, { id: "notice", label: "Thông báo" }, { id: "maintenance", label: "Bảo trì" }].map((tab) => {
                        const selected = filterType === tab.id;
                        return <button className="announcement-filter" key={tab.id} type="button" role="tab" aria-selected={selected} onClick={() => setFilterType(tab.id)} style={{ minHeight: 34, padding: "0 12px", border: 0, borderRadius: 6, background: selected ? C.surfaceHigh : "transparent", color: selected ? C.text : C.textSub, font: `600 13px ${FONT_BODY}`, cursor: "pointer" }}>{tab.label}</button>;
                      })}
                    </div>
                    <label className="announcement-search" style={{ display: "flex", alignItems: "center", gap: 9, width: "min(100%, 300px)", minHeight: 40, padding: "0 12px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.textSub }}>
                      <Search size={16} aria-hidden="true" />
                      <input aria-label="Tìm thông báo" type="search" placeholder="Tìm trong thông báo" value={search} onChange={(event) => setSearch(event.target.value)} style={{ minWidth: 0, flex: 1, border: 0, outline: 0, color: C.text, background: "transparent", font: `400 13px ${FONT_BODY}` }} />
                      {search && <button className="announcement-clear" type="button" aria-label="Xóa tìm kiếm" onClick={() => setSearch("")} style={{ border: 0, padding: 2, background: "transparent", color: C.textSub, cursor: "pointer" }}><X size={15} /></button>}
                    </label>
                  </div>
                  {filteredAnnouncements.length === 0 ? (
                    <div style={{ padding: "54px 20px", textAlign: "center", borderTop: `1px solid ${C.border}`, color: C.textSub, font: `400 14px ${FONT_BODY}` }}>
                      {announcements.length ? "Không tìm thấy thông báo phù hợp." : "Chưa có thông báo."}
                    </div>
                  ) : (
                    <>
                      {featuredAnnouncement && (
                        <button className="announcement-featured" type="button" onClick={() => openArticle(featuredAnnouncement.id)} style={{ position: "relative", display: "flex", alignItems: "end", width: "100%", minHeight: 300, overflow: "hidden", margin: "4px 0 32px", padding: 0, textAlign: "left", color: "white", background: C.surfaceMid, border: `1px solid ${C.borderMid}`, borderRadius: 12, cursor: "pointer" }}>
                          {featuredAnnouncement.thumbnailUrl && <img src={featuredAnnouncement.thumbnailUrl} alt="" loading="eager" decoding="async" fetchPriority="high" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />}
                          <span aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, rgba(0,0,0,.94) 0%, rgba(0,0,0,.76) 48%, rgba(0,0,0,.14) 100%), linear-gradient(0deg, rgba(0,0,0,.72), transparent 70%)" }} />
                          <span style={{ position: "relative", maxWidth: 650, padding: "clamp(22px, 5vw, 42px)" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "6px 9px", borderRadius: 5, background: "rgba(229,24,30,.18)", color: "#ff777b", font: `700 11px ${FONT_BODY}`, letterSpacing: ".06em", textTransform: "uppercase" }}><Megaphone size={13} /> Tin mới nhất</span>
                            <span style={{ display: "block", marginTop: 15, color: "rgba(255,255,255,.66)", font: `500 12px ${FONT_BODY}` }}>{formatDate(featuredAnnouncement.createdAt)}</span>
                            <span style={{ display: "block", marginTop: 8, font: `700 clamp(23px, 4vw, 34px)/1.25 ${FONT_DISPLAY}`, letterSpacing: "-.025em" }}>{featuredAnnouncement.title}</span>
                            <span style={{ display: "-webkit-box", maxWidth: 600, overflow: "hidden", marginTop: 10, color: "rgba(255,255,255,.74)", font: `400 14px/1.6 ${FONT_BODY}`, WebkitBoxOrient: "vertical", WebkitLineClamp: 2 }}>{featuredAnnouncement.message?.replace(/[#*]/g, "")}</span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, marginTop: 18, color: "white", font: `700 13px ${FONT_BODY}` }}>Đọc thông báo <ArrowLeft size={15} style={{ transform: "rotate(180deg)" }} /></span>
                          </span>
                        </button>
                      )}
                      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
                        <h2 style={{ margin: 0, color: C.text, font: `650 18px ${FONT_DISPLAY}` }}>{search || filterType !== "all" ? "Kết quả" : "Tất cả thông báo"}</h2>
                        <span style={{ color: C.textDim, font: `500 12px ${FONT_BODY}` }}>{listAnnouncements.length} mục</span>
                      </div>
                      <div style={{ borderTop: `1px solid ${C.border}` }}>
                        {listAnnouncements.map((item) => (
                          <button key={item.id} type="button" onClick={() => openArticle(item.id)} className="announcement-row" style={{ display: "flex", width: "100%", gap: 18, padding: "18px 4px", textAlign: "left", color: "inherit", background: "transparent", border: 0, borderBottom: `1px solid ${C.border}`, cursor: "pointer" }}>
                            {item.thumbnailUrl ? <img className="announcement-row-image" src={item.thumbnailUrl} alt="" loading="lazy" decoding="async" style={{ width: 144, height: 92, flex: "0 0 144px", objectFit: "cover", borderRadius: 7, background: C.surface }} /> : <span aria-hidden="true" className="announcement-row-image" style={{ width: 144, height: 92, flex: "0 0 144px", display: "grid", placeItems: "center", borderRadius: 7, color: C.textDim, background: C.surface }}><Megaphone size={20} /></span>}
                            <span style={{ minWidth: 0, alignSelf: "center" }}>
                              <span style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, color: C.textSub, font: `500 12px ${FONT_BODY}` }}><span style={{ color: C.accent, fontWeight: 700 }}>{/bảo trì|máy chủ|nâng cấp/i.test(item.title) ? "VẬN HÀNH" : "THÔNG BÁO"}</span><span aria-hidden="true">·</span>{formatDate(item.createdAt)}</span>
                              <span className="announcement-row-title" style={{ display: "block", overflow: "hidden", color: C.text, font: `650 17px/1.4 ${FONT_DISPLAY}`, textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.title}</span>
                              <span style={{ display: "-webkit-box", overflow: "hidden", marginTop: 6, color: C.textSub, font: `400 13px/1.5 ${FONT_BODY}`, WebkitBoxOrient: "vertical", WebkitLineClamp: 2 }}>{item.message?.replace(/[#*]/g, "")}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </section>
              </>
            )}
          </main>
          <Footer />
          <style>{`
            .announcement-row, .announcement-featured, .announcement-action, .announcement-filter, .announcement-clear, .announcement-search { transition: border-color .18s ease, background-color .18s ease, box-shadow .18s ease; }
            .announcement-row-image { transition: none; }
            .announcement-filter[aria-selected="true"] { box-shadow: inset 0 0 0 1px ${C.borderMid}; }
            .announcement-search:focus-within { border-color: ${C.borderBright} !important; box-shadow: 0 0 0 3px rgba(255,255,255,.04); }
            .announcement-row:focus-visible, .announcement-featured:focus-visible, .announcement-action:focus-visible, .announcement-filter:focus-visible, .announcement-clear:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 3px; }
            @media (max-width: 560px) { .announcement-row { gap: 12px !important; padding: 14px 2px !important; } .announcement-row-image { width: 88px !important; height: 72px !important; flex-basis: 88px !important; } .announcement-row-title { font-size: 14px !important; white-space: normal !important; } }
            @media (prefers-reduced-motion: reduce) { .announcement-row, .announcement-featured, .announcement-action, .announcement-filter, .announcement-clear, .announcement-search, .announcement-row-image { transition: none; } }
          `}</style>
        </div>
      )}
    </>
  );
}
