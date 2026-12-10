"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import {
  Play,
  Pause,
  Sun,
  Moon,
  Search,
  Check,
  ChevronRight,
  Monitor,
  ShieldCheck,
  Sparkles,
  Download,
  RefreshCw,
} from "lucide-react";

interface StudioWallpaper {
  id: string;
  name: string;
  collection: string;
  url: string;
  accent: string;
  state: "Offline" | "Cloud";
}

const STUDIO_WALLPAPERS: StudioWallpaper[] = [
  {
    id: "asta-liebe",
    name: "Asta & Liebe",
    collection: "Anime Art",
    url: "https://ik.imagekit.io/k4rfr0svd/d868a20a2c7c197d4b1d830b4b80c1a9d38072e103ec6929917ed4dfc60a9394.jpg",
    accent: "#853953",
    state: "Offline",
  },
  {
    id: "marvel-thor",
    name: "Thor: Stormbreaker",
    collection: "Marvel",
    url: "https://ik.imagekit.io/k4rfr0svd/14985a8a4371e4b45b63bf01695fc582b599689aa63de5e0212082a8e245094e.jpg",
    accent: "#2b7bff",
    state: "Offline",
  },
  {
    id: "calm-samurai",
    name: "Lone Samurai",
    collection: "Minimal & Calm",
    url: "https://ik.imagekit.io/k4rfr0svd/9bbab7239b8b46ea30a1c33142721ddec148d02c5cc3bc0256f0245de53026d9.jpg",
    accent: "#E89B5B",
    state: "Offline",
  },
  {
    id: "messi-goat",
    name: "Match Night",
    collection: "Sports",
    url: "https://ik.imagekit.io/k4rfr0svd/0955d641e61e4e2e7641ba541d444a781afa3b6216a7cf27a3af1db0e5bbc43b.jpg",
    accent: "#0ea5e9",
    state: "Cloud",
  },
  {
    id: "attack-titan",
    name: "Final Horizon",
    collection: "Attack on Titan",
    url: "https://ik.imagekit.io/k4rfr0svd/4d6d249369dbed0984542a22340bee58ef67527132ab07d8b0038d443b143ee8.jpg",
    accent: "#b91c1c",
    state: "Offline",
  },
  {
    id: "interstellar-abyss",
    name: "Gargantua Orbit",
    collection: "Space",
    url: "https://ik.imagekit.io/k4rfr0svd/7c009a59a056633356b69b43acd24f2dffdad9cf3f872eaeef7ad0c0bbb984c8.jpg",
    accent: "#612D53",
    state: "Cloud",
  },
];

const ONBOARDING_CATEGORIES = [
  { id: "Anime", label: "Anime & Art", count: 14 },
  { id: "Minimal", label: "Minimal & Calm", count: 10 },
  { id: "Space", label: "Space & Cosmos", count: 10 },
  { id: "Nature", label: "Nature & Landscapes", count: 10 },
  { id: "Cyberpunk", label: "Cyberpunk & Neon", count: 10 },
  { id: "Automotive", label: "Cars & Motorsport", count: 8 },
];

type PreviewTab = "studio" | "onboarding" | "monitors";

export default function AppStudioPreview() {
  const [activeTab, setActiveTab] = useState<PreviewTab>("studio");
  const [activeIdx, setActiveIdx] = useState(0);
  const [isSlideshowRunning, setIsSlideshowRunning] = useState(true);
  const [isLightMode, setIsLightMode] = useState(false);
  const [activeNavTab, setActiveNavTab] = useState("Discover");
  const [selectedGenres, setSelectedGenres] = useState<string[]>(["Anime", "Minimal", "Space"]);
  const [monitor2Rotation, setMonitor2Rotation] = useState<0 | 90 | 180 | 270>(90);

  useEffect(() => {
    if (!isSlideshowRunning || activeTab !== "studio") return;
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % STUDIO_WALLPAPERS.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [isSlideshowRunning, activeTab]);

  const currentWp = STUDIO_WALLPAPERS[activeIdx];

  const theme = isLightMode
    ? {
        bg: "#FFEAD3",
        titlebar: "#F5DEC4",
        sidebar: "#FFF6EB",
        card: "#FFFFFF",
        text: "#2C2C2C",
        muted: "rgba(44, 44, 44, 0.68)",
        border: "rgba(180, 95, 58, 0.18)",
        accent: "#D46743",
        accentText: "#FFFFFF",
        inputBg: "#FFF9F2",
      }
    : {
        bg: "#262328",
        titlebar: "#1b191e",
        sidebar: "#322230",
        card: "rgba(255, 255, 255, 0.045)",
        text: "#F3F4F4",
        muted: "rgba(243, 244, 244, 0.65)",
        border: "rgba(243, 244, 244, 0.11)",
        accent: "#E89B5B",
        accentText: "#151215",
        inputBg: "rgba(0, 0, 0, 0.25)",
      };

  const toggleGenre = (id: string) => {
    setSelectedGenres((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const starterCount =
    20 +
    ONBOARDING_CATEGORIES.filter((c) => selectedGenres.includes(c.id)).reduce(
      (sum, c) => sum + c.count,
      0
    );

  return (
    <div
      className="studioFrame"
      style={{
        background: theme.bg,
        borderColor: theme.border,
        color: theme.text,
        transition: "background 0.3s ease, color 0.3s ease",
      }}
    >
      {/* Window Chrome & Mode Switcher */}
      <div
        style={{
          background: theme.titlebar,
          padding: "10px 16px",
          borderBottom: `1px solid ${theme.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Image src="/logo.png" alt="Wallpaper Sync" width={18} height={18} />
          <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>
            Wallpaper Sync — Desktop Studio
          </span>
        </div>

        {/* Interactive View Tabs */}
        <div
          role="tablist"
          aria-label="Desktop preview views"
          style={{
            display: "inline-flex",
            gap: "4px",
            padding: "3px",
            borderRadius: "8px",
            background: isLightMode ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)",
          }}
        >
          {[
            { id: "studio", label: "Gallery & Controls" },
            { id: "onboarding", label: "First-Launch Pack" },
            { id: "monitors", label: "Multi-Monitor Fit" },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id as PreviewTab)}
                style={{
                  border: "none",
                  padding: "5px 11px",
                  borderRadius: "6px",
                  fontSize: "0.76rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  background: active ? theme.accent : "transparent",
                  color: active ? theme.accentText : theme.muted,
                  transition: "all 0.15s ease",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            type="button"
            onClick={() => setIsLightMode((v) => !v)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "5px 10px",
              borderRadius: "6px",
              border: `1px solid ${theme.border}`,
              background: isLightMode ? "#FFFFFF" : "rgba(255,255,255,0.06)",
              color: theme.text,
              fontSize: "0.75rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
            aria-label="Toggle app preview theme"
          >
            {isLightMode ? <Moon size={13} /> : <Sun size={13} />}
            <span>{isLightMode ? "Dark Mode" : "Warm Light"}</span>
          </button>
        </div>
      </div>

      {/* View 1: Full 3-Column Desktop Studio */}
      {activeTab === "studio" && (
        <div
          className="studioBody"
          style={{
            background: isLightMode
              ? `radial-gradient(640px 260px at 55% 0%, ${currentWp.accent}18, transparent 70%), ${theme.bg}`
              : `radial-gradient(640px 260px at 55% 0%, ${currentWp.accent}30, transparent 70%), ${theme.bg}`,
          }}
        >
          {/* Left Sidebar */}
          <aside
            className="studioSidebar"
            style={{
              background: theme.sidebar,
              borderRight: `1px solid ${theme.border}`,
              padding: "16px 12px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: theme.muted,
                  padding: "0 10px 8px",
                }}
              >
                Library
              </div>
              <div style={{ display: "grid", gap: "4px" }}>
                {[
                  { label: "Home", badge: null },
                  { label: "Discover", badge: "Cloud" },
                  { label: "Collections", badge: "39" },
                  { label: "Offline Library", badge: "64" },
                  { label: "Favorites", badge: "12" },
                ].map((nav) => {
                  const selected = activeNavTab === nav.label;
                  return (
                    <button
                      key={nav.label}
                      type="button"
                      onClick={() => setActiveNavTab(nav.label)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "7px 10px",
                        borderRadius: "7px",
                        border: "none",
                        background: selected ? theme.accent : "transparent",
                        color: selected ? theme.accentText : theme.muted,
                        fontSize: "0.8rem",
                        fontWeight: selected ? 650 : 500,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span>{nav.label}</span>
                      {nav.badge && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            opacity: selected ? 0.9 : 0.75,
                          }}
                        >
                          {nav.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                padding: "9px 10px",
                borderRadius: "8px",
                background: isLightMode ? "rgba(34, 197, 94, 0.12)" : "rgba(74, 222, 128, 0.1)",
                border: `1px solid ${isLightMode ? "rgba(22, 163, 74, 0.25)" : "rgba(74, 222, 128, 0.22)"}`,
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "0.74rem",
                fontWeight: 600,
                color: isLightMode ? "#15803d" : "#4ade80",
              }}
            >
              <ShieldCheck size={14} />
              <span>Metadata Cached</span>
            </div>
          </aside>

          {/* Center 16:9 Gallery */}
          <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: "14px" }}>
            {/* Single-line Search & Quick Bar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <div
                style={{
                  flex: "1 1 220px",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "7px 12px",
                  borderRadius: "8px",
                  background: theme.inputBg,
                  border: `1px solid ${theme.border}`,
                  fontSize: "0.8rem",
                  color: theme.muted,
                }}
              >
                <Search size={14} />
                <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  Search wallpapers, collections, tags...
                </span>
                <kbd
                  style={{
                    marginLeft: "auto",
                    fontSize: "0.68rem",
                    padding: "1px 6px",
                    borderRadius: "4px",
                    border: `1px solid ${theme.border}`,
                  }}
                >
                  Ctrl+K
                </kbd>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setActiveIdx((prev) => (prev + 1) % STUDIO_WALLPAPERS.length)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "7px 12px",
                    borderRadius: "8px",
                    border: "none",
                    background: theme.accent,
                    color: theme.accentText,
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <Sparkles size={13} />
                  <span>Apply Next</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsSlideshowRunning((v) => !v)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "7px 12px",
                    borderRadius: "8px",
                    border: `1px solid ${theme.border}`,
                    background: theme.card,
                    color: theme.text,
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {isSlideshowRunning ? <Pause size={13} /> : <Play size={13} />}
                  <span>{isSlideshowRunning ? "Pause" : "Slideshow"}</span>
                </button>
              </div>
            </div>

            {/* Section Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
              <div>
                <div style={{ fontSize: "0.88rem", fontWeight: 650 }}>
                  {activeNavTab} — 16:9 Desktop Wallpapers
                </div>
                <div style={{ fontSize: "0.75rem", color: theme.muted }}>
                  Select any card to preview active wallpaper &amp; COM target settings
                </div>
              </div>
              <span
                style={{
                  fontSize: "0.72rem",
                  color: theme.muted,
                  fontFamily: "var(--font-geist-mono), monospace",
                }}
              >
                Thumbnails only for Cloud items
              </span>
            </div>

            {/* Crisp 16:9 Thumbnail Grid */}
            <div className="studioGalleryGrid">
              {STUDIO_WALLPAPERS.map((wp, idx) => {
                const isSelected = idx === activeIdx;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    style={{
                      position: "relative",
                      aspectRatio: "16 / 9",
                      borderRadius: "10px",
                      overflow: "hidden",
                      padding: 0,
                      border: isSelected
                        ? `2px solid ${theme.accent}`
                        : `1px solid ${theme.border}`,
                      background: "#111",
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "transform 0.15s ease, border-color 0.15s ease",
                    }}
                  >
                    <Image
                      src={wp.url}
                      alt={wp.name}
                      fill
                      sizes="(max-width: 760px) 100vw, 240px"
                      style={{ objectFit: "cover" }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background:
                          "linear-gradient(180deg, rgba(0,0,0,0.05) 35%, rgba(0,0,0,0.82) 100%)",
                      }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        top: "8px",
                        right: "8px",
                        padding: "2px 7px",
                        borderRadius: "999px",
                        fontSize: "0.66rem",
                        fontWeight: 600,
                        background:
                          wp.state === "Offline"
                            ? "rgba(22, 163, 74, 0.85)"
                            : "rgba(15, 17, 23, 0.8)",
                        color: "#fff",
                        border: "1px solid rgba(255,255,255,0.16)",
                      }}
                    >
                      {wp.state}
                    </span>
                    <div
                      style={{
                        position: "absolute",
                        bottom: "8px",
                        left: "10px",
                        right: "10px",
                      }}
                    >
                      <div
                        style={{
                          fontSize: "0.76rem",
                          fontWeight: 650,
                          color: "#fff",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {wp.name}
                      </div>
                      <div style={{ fontSize: "0.66rem", color: "rgba(255,255,255,0.72)" }}>
                        {wp.collection}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Control Studio */}
          <aside
            className="studioRightPanel"
            style={{
              background: isLightMode ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.18)",
              borderLeft: `1px solid ${theme.border}`,
              padding: "18px 16px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: theme.muted,
                  marginBottom: "8px",
                }}
              >
                Active Wallpaper
              </div>
              <div
                style={{
                  position: "relative",
                  aspectRatio: "16 / 9",
                  borderRadius: "8px",
                  overflow: "hidden",
                  border: `1px solid ${theme.border}`,
                }}
              >
                <Image
                  src={currentWp.url}
                  alt={currentWp.name}
                  fill
                  sizes="220px"
                  style={{ objectFit: "cover" }}
                />
              </div>
              <div style={{ marginTop: "8px", fontSize: "0.84rem", fontWeight: 650 }}>
                {currentWp.name}
              </div>
              <div style={{ fontSize: "0.73rem", color: theme.muted }}>
                {currentWp.collection} · {currentWp.state}
              </div>
            </div>

            <div
              style={{
                padding: "10px 12px",
                borderRadius: "8px",
                background: theme.card,
                border: `1px solid ${theme.border}`,
                display: "grid",
                gap: "6px",
                fontSize: "0.75rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.muted }}>Target</span>
                <span style={{ fontWeight: 600 }}>All Displays</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.muted }}>Scaling</span>
                <span style={{ fontWeight: 600 }}>Fill · 0°</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.muted }}>Slideshow</span>
                <span style={{ fontWeight: 600 }}>Every 30m</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveIdx((prev) => (prev + 1) % STUDIO_WALLPAPERS.length)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                padding: "9px 12px",
                borderRadius: "8px",
                border: `1px solid ${theme.border}`,
                background: theme.card,
                color: theme.text,
                fontSize: "0.78rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <span>Skip to Next</span>
              <ChevronRight size={14} />
            </button>
          </aside>
        </div>
      )}

      {/* View 2: Personalized Starter Onboarding */}
      {activeTab === "onboarding" && (
        <div style={{ padding: "28px 24px", minHeight: "440px" }}>
          <div style={{ maxWidth: "760px" }}>
            <div style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: theme.accent, marginBottom: "6px" }}>
              First-Launch Personalization
            </div>
            <h3 style={{ margin: "0 0 8px", fontSize: "1.25rem", fontWeight: 650 }}>
              Choose styles for your curated starter pack
            </h3>
            <p style={{ margin: "0 0 20px", fontSize: "0.88rem", color: theme.muted }}>
              Instead of forcing all 750+ wallpapers upfront, Wallpaper Sync downloads 20 universal picks plus matches for the styles you select. You can pause, skip, or download others anytime later.
            </p>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                gap: "10px",
                marginBottom: "22px",
              }}
            >
              {ONBOARDING_CATEGORIES.map((cat) => {
                const selected = selectedGenres.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleGenre(cat.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "12px 14px",
                      borderRadius: "10px",
                      border: selected ? `1.5px solid ${theme.accent}` : `1px solid ${theme.border}`,
                      background: selected ? (isLightMode ? "rgba(212,103,67,0.12)" : "rgba(232,155,91,0.12)") : theme.card,
                      color: theme.text,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "0.84rem", fontWeight: 650 }}>{cat.label}</div>
                      <div style={{ fontSize: "0.72rem", color: theme.muted }}>+{cat.count} starter picks</div>
                    </div>
                    {selected && <Check size={15} color={theme.accent} />}
                  </button>
                );
              })}
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
                padding: "14px 16px",
                borderRadius: "10px",
                border: `1px solid ${theme.border}`,
                background: theme.card,
              }}
            >
              <div style={{ fontSize: "0.84rem" }}>
                <strong>Estimated Starter Queue:</strong> {starterCount} verified wallpapers (~20 universal + {starterCount - 20} personalized)
              </div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", fontWeight: 600, color: theme.accent }}>
                <Download size={14} /> Ready via Shared Rust Queue
              </div>
            </div>
          </div>
        </div>
      )}

      {/* View 3: Multi-Monitor & Non-Destructive Orientation */}
      {activeTab === "monitors" && (
        <div style={{ padding: "28px 24px", minHeight: "440px" }}>
          <div style={{ maxWidth: "820px" }}>
            <div style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: theme.accent, marginBottom: "6px" }}>
              Windows IDesktopWallpaper COM Engine
            </div>
            <h3 style={{ margin: "0 0 8px", fontSize: "1.25rem", fontWeight: 650 }}>
              Independent per-screen targeting and non-destructive rotation
            </h3>
            <p style={{ margin: "0 0 22px", fontSize: "0.88rem", color: theme.muted }}>
              Gallery thumbnails remain crisp 16:9. When you have a rotated vertical secondary display, Wallpaper Sync renders a rotated cached copy only for that monitor without altering source files.
            </p>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: "16px",
              }}
            >
              <div
                style={{
                  padding: "16px",
                  borderRadius: "10px",
                  border: `1px solid ${theme.border}`,
                  background: theme.card,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px", fontSize: "0.84rem", fontWeight: 650 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <Monitor size={15} /> Display 1 · Landscape
                  </span>
                  <span style={{ color: theme.muted }}>1920x1080 · 0°</span>
                </div>
                <div style={{ position: "relative", aspectRatio: "16 / 9", borderRadius: "6px", overflow: "hidden" }}>
                  <Image src={STUDIO_WALLPAPERS[2].url} alt="Landscape Display" fill sizes="320px" style={{ objectFit: "cover" }} />
                </div>
              </div>

              <div
                style={{
                  padding: "16px",
                  borderRadius: "10px",
                  border: `1px solid ${theme.border}`,
                  background: theme.card,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", fontSize: "0.84rem", fontWeight: 650 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <Monitor size={15} /> Display 2 · Side Monitor
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setMonitor2Rotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))
                    }
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "4px 9px",
                      borderRadius: "6px",
                      border: `1px solid ${theme.border}`,
                      background: theme.accent,
                      color: theme.accentText,
                      fontSize: "0.72rem",
                      fontWeight: 650,
                      cursor: "pointer",
                    }}
                  >
                    <RefreshCw size={11} /> Rotate ({monitor2Rotation}°)
                  </button>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    padding: "10px",
                    borderRadius: "8px",
                    background: isLightMode ? "rgba(0,0,0,0.04)" : "rgba(0,0,0,0.25)",
                  }}
                >
                  <div style={{ fontSize: "0.76rem", color: theme.muted, lineHeight: 1.55 }}>
                    <strong style={{ color: theme.text }}>Derived Cache Output</strong>
                    <div>Scaling Mode: Fill</div>
                    <div>Output Transform: {monitor2Rotation}° EXIF-free</div>
                    <div>Original File: Untouched</div>
                  </div>
                  <div
                    style={{
                      position: "relative",
                      width: monitor2Rotation % 180 === 90 ? "68px" : "112px",
                      height: monitor2Rotation % 180 === 90 ? "112px" : "68px",
                      borderRadius: "6px",
                      overflow: "hidden",
                      flexShrink: 0,
                      border: `1px solid ${theme.accent}`,
                      transition: "all 0.2s ease",
                    }}
                  >
                    <Image
                      src={STUDIO_WALLPAPERS[2].url}
                      alt="Monitor Adapted Output"
                      fill
                      sizes="140px"
                      style={{
                        objectFit: "cover",
                        transform: `rotate(${monitor2Rotation}deg)`,
                        transition: "transform 0.2s ease",
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
