"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { imageKitLoader } from "@/utils/imageKitLoader";
import StagingInboxPanel from "./_components/StagingInboxPanel";
import { CURATED_CATEGORIES } from "@/utils/collectionHelpers";
import {
  getImageDimensions,
  normalizeRotation,
  renderRotatedImageFile,
  RotationDegrees,
} from "@/utils/imageRotate";

const getColorHex = (colorName: string | null) => {
  if (!colorName) return "rgba(255,255,255,0.03)";
  const colors: Record<string, string> = {
    black: "#121212",
    white: "#ffffff",
    grey: "#8e8e93",
    gray: "#8e8e93",
    red: "#ff3b30",
    green: "#34c759",
    blue: "#007aff",
    yellow: "#ffcc00",
    orange: "#ff9500",
    purple: "#af52de",
    pink: "#ff2d55",
    brown: "#a2845e",
    cyan: "#32ade6",
    teal: "#30b0c7",
    indigo: "#5856d6",
    violet: "#785ef0",
  };
  const name = colorName.toLowerCase().trim();
  return colors[name] ? `${colors[name]}15` : "rgba(255,255,255,0.03)";
};

function OptimizedImage({
  src,
  alt,
  className,
  style,
  sizes,
  fill = false,
  priority = false,
  primaryColor = null,
  objectFit = "cover",
  showPreviews = true,
  onClick,
}: {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  sizes?: string;
  fill?: boolean;
  priority?: boolean;
  primaryColor?: string | null;
  objectFit?: "cover" | "contain" | "fill";
  showPreviews?: boolean;
  onClick?: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const placeholderUrl = src && src.includes("imagekit.io")
    ? `${src.split("?")[0]}?tr=w-20,bl-10,q-40,f-auto`
    : null;

  return (
    <div
      className={className}
      style={{
        position: className && className.includes("slide") ? "absolute" : "relative",
        width: "100%",
        height: fill ? "100%" : "auto",
        backgroundColor: getColorHex(primaryColor),
        overflow: "hidden",
        display: "block",
        ...style,
      }}
      onClick={onClick}
    >
      {/* Blurred Low-Res Placeholder */}
      {showPreviews && !loaded && placeholderUrl && (
        <img
          src={placeholderUrl}
          alt=""
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            objectFit,
            filter: "blur(10px)",
            transform: "scale(1.1)",
            zIndex: 0,
          }}
        />
      )}

      {/* Main Image */}
      {showPreviews ? (
        <Image
          loader={imageKitLoader}
          src={src}
          alt={alt}
          fill={fill}
          width={!fill ? 400 : undefined}
          height={!fill ? 250 : undefined}
          sizes={sizes}
          priority={priority}
          loading={priority ? undefined : "lazy"}
          onLoad={() => setLoaded(true)}
          style={{
            objectFit,
            transition: "opacity 0.4s ease-in-out",
            opacity: loaded ? 1 : 0,
            zIndex: 1,
          }}
        />
      ) : (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", opacity: 0.15 }}>
          🖼️
        </div>
      )}
    </div>
  );
}

export default function Page() {
  const [username, setUsername] = useState("Admin");
  const [files, setFiles] = useState<File[]>([]);
  const [galleryImages, setGalleryImages] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [favTrigger, setFavTrigger] = useState(0);
  const [showPreviews, setShowPreviews] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("show_previews");
      if (saved === "false") {
        setShowPreviews(false);
      }
    }
  }, []);

  const togglePreviews = () => {
    setShowPreviews((prev) => {
      const newVal = !prev;
      localStorage.setItem("show_previews", String(newVal));
      return newVal;
    });
  };

  const [messages, setMessages] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [showMindmap, setShowMindmap] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Metadata Lists
  const [categories, setCategories] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [tags, setTags] = useState<any[]>([]);

  // Filtering State
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("");
  const [selectedCollectionFilter, setSelectedCollectionFilter] = useState<string>("");
  const [selectedTagFilters, setSelectedTagFilters] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStyleFilter, setSelectedStyleFilter] = useState("");
  const [selectedMoodFilter, setSelectedMoodFilter] = useState("");
  const [selectedColorFilter, setSelectedColorFilter] = useState("");

  // Upload Form Metadata
  const [selectedCollectionsForUpload, setSelectedCollectionsForUpload] = useState<number[]>([]);
  const [selectedTagsForUpload, setSelectedTagsForUpload] = useState<number[]>([]);
  const [uploadPrimaryCategory, setUploadPrimaryCategory] = useState<string>("");
  const [uploadQuickTags, setUploadQuickTags] = useState<string>("");
  const [autoRotateVerticalUpload, setAutoRotateVerticalUpload] = useState<boolean>(true);
  const [keepUploadMetadata, setKeepUploadMetadata] = useState<boolean>(true);
  const [uploadRotations, setUploadRotations] = useState<Record<number, RotationDegrees>>({});

  // Inline Creation Fields
  const [showNewColInput, setShowNewColInput] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [newTagName, setNewTagName] = useState("");

  // Tag Search states for different forms
  const [tagSearchUpload, setTagSearchUpload] = useState("");
  const [tagSearchFilter, setTagSearchFilter] = useState("");
  const [tagSearchBulk, setTagSearchBulk] = useState("");
  const [tagSearchEdit, setTagSearchEdit] = useState("");

  // Collection Search states for different forms
  const [colSearchUpload, setColSearchUpload] = useState("");
  const [colSearchBulk, setColSearchBulk] = useState("");
  const [colSearchEdit, setColSearchEdit] = useState("");

  // Upload Progress State
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number; currentFileName: string } | null>(null);

  // Auto-Slider Banner State
  const [sliderIndex, setSliderIndex] = useState(0);
  const [sliderPaused, setSliderPaused] = useState(false);
  const sliderIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Bulk Edit Selection
  const [selectedImageIds, setSelectedImageIds] = useState<string[]>([]);
  const [bulkCollectionIds, setBulkCollectionIds] = useState<number[]>([]);
  const [bulkTags, setBulkTags] = useState<number[]>([]);
  const [bulkMode, setBulkMode] = useState<"add" | "replace">("add");
  const [bulkPrimaryCategory, setBulkPrimaryCategory] = useState<string>("");
  const [bulkQuality, setBulkQuality] = useState<string>("");

  // Individual Wallpaper Edit Modal State
  const [editingWallpaper, setEditingWallpaper] = useState<any | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCharacters, setEditCharacters] = useState("");
  const [editFranchises, setEditFranchises] = useState("");
  const [editStyles, setEditStyles] = useState("");
  const [editMoods, setEditMoods] = useState("");
  const [editPrimaryColor, setEditPrimaryColor] = useState("");
  const [editCollectionIds, setEditCollectionIds] = useState<number[]>([]);
  const [editCategoryId, setEditCategoryId] = useState<string>("");
  const [editTags, setEditTags] = useState<number[]>([]);

  // Wallpaper Preview Modal State
  const [previewWallpaper, setPreviewWallpaper] = useState<any | null>(null);

  // Recommendation Engine State
  const [recommendations, setRecommendations] = useState<any[]>([]);

  // Remote Broadcasts & Live OTA Directives State
  const [broadcastTab, setBroadcastTab] = useState<"broadcasts" | "remote_config" | "v6_operations">("broadcasts");
  const [auditData, setAuditData] = useState<any>(null);
  const [starterPackCfg, setStarterPackCfg] = useState<{
    universal_limit: number;
    per_category_limit: number;
    max_total: number;
    universal_hashes: string[];
  }>({ universal_limit: 20, per_category_limit: 12, max_total: 80, universal_hashes: [] });
  const [spSaving, setSpSaving] = useState(false);
  const [spStatusMsg, setSpStatusMsg] = useState<string>("");
  const [broadcastsList, setBroadcastsList] = useState<any[]>([]);
  const [bcTitle, setBcTitle] = useState("");
  const [bcMessage, setBcMessage] = useState("");
  const [bcType, setBcType] = useState<"announcement" | "update" | "alert" | "tip">("announcement");
  const [bcPriority, setBcPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [bcActionType, setBcActionType] = useState<"sync" | "link" | "dismiss">("sync");
  const [bcActionLabel, setBcActionLabel] = useState("Sync 4K Library");
  const [bcActionUrl, setBcActionUrl] = useState("");
  const [bcLoading, setBcLoading] = useState(false);
  const [bcStatusMsg, setBcStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);

  // Live Dynamic Remote Config states
  const [remoteConfig, setRemoteConfig] = useState<any>(null);
  const [bannerEnabled, setBannerEnabled] = useState(true);
  const [bannerText, setBannerText] = useState("");
  const [bannerType, setBannerType] = useState<"info" | "warning" | "success" | "purple">("info");
  const [bannerActionLabel, setBannerActionLabel] = useState("View Details");
  const [bannerActionUrl, setBannerActionUrl] = useState("");
  const [spotlightCol, setSpotlightCol] = useState("Anime Art");
  const [seasonalEnabled, setSeasonalEnabled] = useState(false);
  const [seasonalName, setSeasonalName] = useState("Holiday Neon");
  const [seasonalPrimary, setSeasonalPrimary] = useState("#ff2d55");
  const [seasonalGlow, setSeasonalGlow] = useState("rgba(255, 45, 85, 0.4)");
  const [cfgSaving, setCfgSaving] = useState(false);
  const [cfgStatusMsg, setCfgStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);

  const fetchBroadcasts = async () => {
    try {
      const res = await fetch("/api/broadcasts?includeInactive=true");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.broadcasts)) setBroadcastsList(data.broadcasts);
      }
    } catch (e) {
      console.error("Failed to fetch broadcasts:", e);
    }
  };

  const fetchRemoteConfig = async () => {
    try {
      const res = await fetch("/api/remote-config");
      if (res.ok) {
        const data = await res.json();
        if (data.config) {
          setRemoteConfig(data.config);
          if (data.config.banner) {
            setBannerEnabled(!!data.config.banner.enabled);
            setBannerText(data.config.banner.text || "");
            setBannerType(data.config.banner.type || "info");
            setBannerActionLabel(data.config.banner.actionLabel || "");
            setBannerActionUrl(data.config.banner.actionUrl || "");
          }
          if (data.config.spotlightCollection) {
            setSpotlightCol(data.config.spotlightCollection);
          }
          if (data.config.seasonalTheme) {
            setSeasonalEnabled(!!data.config.seasonalTheme.enabled);
            setSeasonalName(data.config.seasonalTheme.name || "");
            setSeasonalPrimary(data.config.seasonalTheme.primary || "#ff2d55");
            setSeasonalGlow(data.config.seasonalTheme.glow || "rgba(255, 45, 85, 0.4)");
          }
        }
      }
    } catch (e) {
      console.error("Failed to fetch remote config:", e);
    }
  };

  const fetchV6OperationsData = async () => {
    try {
      const [auditRes, spRes] = await Promise.all([
        fetch("/api/metadata-audit"),
        fetch("/api/starter-pack"),
      ]);
      if (auditRes.ok) {
        const aData = await auditRes.json();
        setAuditData(aData);
      }
      if (spRes.ok) {
        const sData = await spRes.json();
        if (sData.manifest) {
          setStarterPackCfg({
            universal_limit: Number(sData.manifest.universal_limit ?? 20),
            per_category_limit: Number(sData.manifest.per_category_limit ?? 12),
            max_total: Number(sData.manifest.max_total ?? 80),
            universal_hashes: Array.isArray(sData.manifest.universal_hashes) ? sData.manifest.universal_hashes : [],
          });
        }
      }
    } catch (e) {
      console.error("Failed to fetch v6 operations data:", e);
    }
  };

  const handleSaveStarterPack = async () => {
    setSpSaving(true);
    setSpStatusMsg("");
    try {
      const res = await fetch("/api/starter-pack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(starterPackCfg),
      });
      const data = await res.json();
      if (res.ok) {
        setSpStatusMsg("Starter Pack manifest updated! New desktop installs will apply it automatically.");
      } else {
        setSpStatusMsg("Failed: " + (data.error || "Unknown error"));
      }
    } catch (e: any) {
      setSpStatusMsg("Error: " + (e.message || String(e)));
    } finally {
      setSpSaving(false);
    }
  };

  const handleCreateBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bcTitle.trim() || !bcMessage.trim()) {
      setBcStatusMsg({ text: "Title and message are required", isError: true });
      return;
    }
    setBcLoading(true);
    setBcStatusMsg(null);
    try {
      const res = await fetch("/api/broadcasts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: bcTitle.trim(),
          message: bcMessage.trim(),
          type: bcType,
          priority: bcPriority,
          actionType: bcActionType,
          actionLabel: bcActionLabel.trim() || (bcActionType === "sync" ? "Sync Library Now" : "View Details"),
          actionUrl: bcActionUrl.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBcStatusMsg({ text: "Broadcast notification dispatched to all desktop apps!", isError: false });
        setBcTitle("");
        setBcMessage("");
        setBcActionUrl("");
        fetchBroadcasts();
      } else {
        setBcStatusMsg({ text: data.error || "Failed to dispatch broadcast", isError: true });
      }
    } catch (err: any) {
      setBcStatusMsg({ text: err.message || "Failed to dispatch broadcast", isError: true });
    } finally {
      setBcLoading(false);
    }
  };

  const handleDeleteBroadcast = async (id: string) => {
    if (!confirm("Are you sure you want to recall and delete this broadcast notification?")) return;
    try {
      const res = await fetch(`/api/broadcasts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (res.ok) {
        setBroadcastsList((prev) => prev.filter((b) => b.id !== id));
      }
    } catch (e) {
      console.error("Failed to delete broadcast:", e);
    }
  };

  const handleSaveRemoteConfig = async () => {
    setCfgSaving(true);
    setCfgStatusMsg(null);
    try {
      const res = await fetch("/api/remote-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          banner: {
            enabled: bannerEnabled,
            id: `banner-${Date.now()}`,
            text: bannerText.trim(),
            type: bannerType,
            actionLabel: bannerActionLabel.trim(),
            actionUrl: bannerActionUrl.trim(),
            dismissible: true,
          },
          spotlightCollection: spotlightCol,
          seasonalTheme: {
            enabled: seasonalEnabled,
            name: seasonalName.trim(),
            primary: seasonalPrimary.trim(),
            glow: seasonalGlow.trim(),
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCfgStatusMsg({ text: "Remote configuration saved! Connected desktop apps will update dynamically.", isError: false });
        setRemoteConfig(data.config);
      } else {
        setCfgStatusMsg({ text: data.error || "Failed to save remote config", isError: true });
      }
    } catch (err: any) {
      setCfgStatusMsg({ text: err.message || "Failed to save remote config", isError: true });
    } finally {
      setCfgSaving(false);
    }
  };

  const handleDispatchCommand = async (actionCmd: string, label: string) => {
    if (!confirm(`Dispatch command "${label}" to all connected desktop apps?`)) return;
    try {
      const res = await fetch("/api/remote-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newCommand: actionCmd }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        alert(`Command "${label}" issued successfully! Desktop apps will execute it on their next check.`);
        fetchRemoteConfig();
      }
    } catch (e) {
      alert("Failed to issue remote command");
    }
  };



  const fetchMetadata = async () => {
    try {
      const [resCats, resCols, resTags] = await Promise.all([
        fetch("/api/categories"),
        fetch("/api/collections"),
        fetch("/api/tags"),
      ]);
      const dataCats = await resCats.json();
      const dataCols = await resCols.json();
      const dataTags = await resTags.json();

      setCategories(dataCats.categories || []);
      setCollections(dataCols.collections || []);
      setTags(dataTags.tags || []);
    } catch (e) {
      console.error("Failed to fetch metadata:", e);
    }
  };

  const LIMIT = 30;

  const fetchGallery = async (loadMore = false) => {
    setLoading(true);
    try {
      const currentCursor = loadMore ? nextCursor : null;
      let queryStr = `?limit=${LIMIT}&`;
      if (currentCursor) queryStr += `cursor=${encodeURIComponent(currentCursor)}&`;
      if (selectedCategoryFilter) queryStr += `category=${selectedCategoryFilter}&`;
      if (selectedCollectionFilter) queryStr += `collection=${selectedCollectionFilter}&`;
      if (selectedTagFilters.length > 0) queryStr += `tags=${selectedTagFilters.join(",")}&`;
      if (searchQuery) queryStr += `q=${encodeURIComponent(searchQuery)}&`;
      if (selectedStyleFilter) queryStr += `style=${encodeURIComponent(selectedStyleFilter)}&`;
      if (selectedMoodFilter) queryStr += `mood=${encodeURIComponent(selectedMoodFilter)}&`;
      if (selectedColorFilter) queryStr += `color=${encodeURIComponent(selectedColorFilter)}&`;

      const res = await fetch(`/api/wallpapers${queryStr}`);
      const data = await res.json();
      if (data.wallpapers) {
        if (loadMore) {
          setGalleryImages((prev) => {
            const existingIds = new Set(prev.map(img => img.id));
            const newImages = data.wallpapers.filter((img: any) => !existingIds.has(img.id));
            return [...prev, ...newImages];
          });
        } else {
          setGalleryImages(data.wallpapers);
        }
        setTotalCount(data.count || 0);
        setNextCursor(data.nextCursor || null);
        setHasMore(!!data.hasMore);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const [reviews, setReviews] = useState<any[]>([]);
  const [releases, setReleases] = useState<any[]>([]);

  const fetchReviews = async () => {
    try {
      const res = await fetch("/api/reviews");
      const data = await res.json();
      setReviews(data.reviews || []);
    } catch (e) {
      console.error("Failed to fetch reviews:", e);
    }
  };

  const fetchReleases = async () => {
    try {
      const res = await fetch("https://api.github.com/repos/Debanjan110d/wallpaper-sync-app/releases");
      if (res.ok) {
        const data = await res.json();
        setReleases(data || []);
      }
    } catch (e) {
      console.error("Failed to fetch releases:", e);
    }
  };

  // RECOMMENDATION ENGINE (Local-Storage & Metadata overlaps)
  const trackInteraction = (wallpaper: any, type: "view" | "download" | "favorite") => {
    if (typeof window === "undefined" || !wallpaper) return;
    
    const historyRaw = localStorage.getItem("interaction_history");
    const history = historyRaw
      ? JSON.parse(historyRaw)
      : { downloads: [], favorites: [], views: [] };

    const listKey = type === "view" ? "views" : type === "download" ? "downloads" : "favorites";
    
    if (!history[listKey].includes(wallpaper.id)) {
      history[listKey].push(wallpaper.id);
      localStorage.setItem("interaction_history", JSON.stringify(history));
    }

    const descriptorsRaw = localStorage.getItem("interaction_descriptors");
    const descriptors = descriptorsRaw
      ? JSON.parse(descriptorsRaw)
      : { tags: {}, franchises: {}, characters: {} };

    const addValues = (arr: string[], map: Record<string, number>, multiplier: number) => {
      arr.forEach((v) => {
        const val = v.toLowerCase().trim();
        map[val] = (map[val] || 0) + multiplier;
      });
    };

    const multiplier = type === "favorite" ? 3 : type === "download" ? 2 : 1;
    if (Array.isArray(wallpaper.characters)) addValues(wallpaper.characters, descriptors.characters, multiplier);
    if (Array.isArray(wallpaper.franchises)) addValues(wallpaper.franchises, descriptors.franchises, multiplier);
    if (Array.isArray(wallpaper.tags)) {
      addValues(wallpaper.tags.map((t: any) => t.name || t), descriptors.tags, multiplier);
    }

    localStorage.setItem("interaction_descriptors", JSON.stringify(descriptors));
    computeRecommendations(galleryImages);
  };

  const computeRecommendations = (wps: any[]) => {
    if (typeof window === "undefined" || !wps || wps.length === 0) return;
    
    const historyRaw = localStorage.getItem("interaction_history");
    if (!historyRaw) return;
    const history = JSON.parse(historyRaw);
    const interactedIds = new Set([
      ...history.downloads,
      ...history.favorites,
      ...history.views
    ]);

    const descriptorsRaw = localStorage.getItem("interaction_descriptors");
    if (!descriptorsRaw) return;
    const descriptors = JSON.parse(descriptorsRaw);

    const scored = wps
      .filter((wp) => !interactedIds.has(wp.id))
      .map((wp) => {
        let score = 0;
        
        if (Array.isArray(wp.franchises)) {
          wp.franchises.forEach((f: string) => {
            score += (descriptors.franchises[f.toLowerCase().trim()] || 0) * 3;
          });
        }
        if (Array.isArray(wp.characters)) {
          wp.characters.forEach((c: string) => {
            score += (descriptors.characters[c.toLowerCase().trim()] || 0) * 2;
          });
        }
        if (Array.isArray(wp.tags)) {
          wp.tags.forEach((t: any) => {
            const name = (t.name || t).toLowerCase().trim();
            score += (descriptors.tags[name] || 0) * 1;
          });
        }

        return { ...wp, recommendation_score: score };
      })
      .filter((wp) => wp.recommendation_score > 0)
      .sort((a, b) => b.recommendation_score - a.recommendation_score)
      .slice(0, 5);

    setRecommendations(scored);
  };

  const toggleFavoriteLocal = (wallpaper: any) => {
    if (typeof window === "undefined" || !wallpaper) return;
    const historyRaw = localStorage.getItem("interaction_history");
    const history = historyRaw
      ? JSON.parse(historyRaw)
      : { downloads: [], favorites: [], views: [] };

    const index = history.favorites.indexOf(wallpaper.id);
    if (index > -1) {
      history.favorites.splice(index, 1);
      localStorage.setItem("interaction_history", JSON.stringify(history));
    } else {
      trackInteraction(wallpaper, "favorite");
    }
    setFavTrigger(prev => prev + 1);
    computeRecommendations(galleryImages);
  };

  const isFavorited = (id: string) => {
    if (typeof window === "undefined") return false;
    const historyRaw = localStorage.getItem("interaction_history");
    if (!historyRaw) return false;
    const history = JSON.parse(historyRaw);
    return history.favorites?.includes(id);
  };

  useEffect(() => {
    fetchMetadata();
    fetchReviews();
    fetchReleases();
    fetchBroadcasts();
    fetchRemoteConfig();
    fetchV6OperationsData();
  }, []);

  useEffect(() => {
    fetchGallery(false);
    setSelectedImageIds([]);
  }, [
    selectedCategoryFilter,
    selectedCollectionFilter,
    selectedTagFilters,
    searchQuery,
    selectedStyleFilter,
    selectedMoodFilter,
    selectedColorFilter
  ]);

  useEffect(() => {
    if (galleryImages.length > 0) {
      computeRecommendations(galleryImages);
    }
  }, [galleryImages]);

  // Setup auto-slide timer
  useEffect(() => {
    const isReduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced || sliderPaused || galleryImages.length === 0) {
      if (sliderIntervalRef.current) clearInterval(sliderIntervalRef.current);
      return;
    }

    const sliderCount = Math.min(5, galleryImages.length);
    sliderIntervalRef.current = setInterval(() => {
      setSliderIndex((prev) => (prev + 1) % sliderCount);
    }, 6000);

    return () => {
      if (sliderIntervalRef.current) clearInterval(sliderIntervalRef.current);
    };
  }, [galleryImages, sliderPaused]);

  const validateAspectRatio = (file: File): Promise<boolean> => {
    return new Promise((resolve) => {
      const img = new window.Image();
      img.onload = () => {
        const ratio = img.width / img.height;
        if (ratio >= 0.5 && ratio <= 3.0) {
          resolve(true);
        } else {
          resolve(false);
        }
        URL.revokeObjectURL(img.src);
      };
      img.onerror = () => resolve(false);
      img.src = URL.createObjectURL(file);
    });
  };

  const processFiles = async (newFiles: File[]) => {
    const validFiles: File[] = [];
    const autoRots: Record<number, RotationDegrees> = {};
    const newMessages: string[] = [];
    let offset = files.length;

    for (const file of newFiles) {
      if (!file.type.startsWith("image/")) continue;
      const isValid = await validateAspectRatio(file);
      if (isValid) {
        if (autoRotateVerticalUpload) {
          const dims = await getImageDimensions(file);
          if (dims.height > dims.width) {
            autoRots[offset] = 270;
          }
        }
        validFiles.push(file);
        offset++;
      } else {
        newMessages.push(`❌ ${file.name} ignored: Extreme aspect ratio. Please upload a desktop wallpaper styled image.`);
      }
    }
    setFiles((prev) => [...prev, ...validFiles]);
    if (Object.keys(autoRots).length > 0) {
      setUploadRotations((prev) => ({ ...prev, ...autoRots }));
    }
    if (newMessages.length > 0) {
      setMessages((prev) => [...prev, ...newMessages]);
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const pasted = Array.from(e.clipboardData?.files || []).filter((f) =>
        f.type.startsWith("image/")
      );
      if (pasted.length > 0) {
        e.preventDefault();
        processFiles(pasted);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processFiles(Array.from(e.target.files));
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0 || !username) return;

    setLoading(true);
    setMessages([]);
    setUploadProgress({ current: 0, total: files.length, currentFileName: files[0].name });

    const newMessages: string[] = [];
    const successfulUploads: number[] = [];

    for (let i = 0; i < files.length; i++) {
      let file = files[i];
      setUploadProgress({ current: i + 1, total: files.length, currentFileName: file.name });

      const rotDeg = uploadRotations[i] || 0;
      if (rotDeg !== 0) {
        try {
          file = await renderRotatedImageFile(file, file.name, rotDeg, file.type || "image/jpeg");
        } catch (rotErr) {
          console.warn("Canvas rotate skipped for", file.name, rotErr);
        }
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("username", username);

      if (uploadPrimaryCategory) {
        formData.append("primary_category", uploadPrimaryCategory);
      }
      if (selectedCollectionsForUpload.length > 0) {
        formData.append("collection_ids", JSON.stringify(selectedCollectionsForUpload));
      }
      if (selectedTagsForUpload.length > 0) {
        formData.append("tags", JSON.stringify(selectedTagsForUpload));
      }
      if (uploadQuickTags.trim()) {
        formData.append("tag_names", JSON.stringify(uploadQuickTags.split(",").map((s) => s.trim()).filter(Boolean)));
      }

      try {
        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (res.ok) {
          newMessages.push(`✅ ${file.name} uploaded successfully!`);
          successfulUploads.push(i);
        } else {
          newMessages.push(`❌ ${file.name} failed: ${data.error || "Unknown error"}`);
        }
      } catch (err) {
        newMessages.push(`❌ ${file.name} encountered an error.`);
      }
    }

    setUploadProgress(null);
    setMessages(newMessages);
    setFiles((prev) => prev.filter((_, index) => !successfulUploads.includes(index)));
    setUploadRotations({});
    setLoading(false);

    if (!keepUploadMetadata) {
      setSelectedCollectionsForUpload([]);
      setSelectedTagsForUpload([]);
      setUploadPrimaryCategory("");
      setUploadQuickTags("");
    }

    fetchMetadata();
    fetchGallery(false);
  };

  const deleteImage = async (filename: string) => {
    if (!confirm("Are you sure you want to permanently delete this wallpaper?")) return;

    try {
      const res = await fetch("/api/wallpapers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename }),
      });
      if (res.ok) {
        setGalleryImages((prev) => prev.filter((img) => img.name !== filename));
      } else {
        const data = await res.json();
        alert("Delete failed: " + data.error);
      }
    } catch (e) {
      alert("Delete failed: " + e);
    }
  };

  const createNamedCollection = async (name: string): Promise<number | null> => {
    const clean = name.trim();
    if (!clean) return null;
    const res = await fetch("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: clean }),
    });
    const data = await res.json();
    if (res.ok && data.collection?.id) {
      await fetchMetadata();
      return Number(data.collection.id);
    }
    alert("Failed to create collection: " + (data.error || "Unknown error"));
    return null;
  };

  const handleCreateCollection = async () => {
    if (!newColName.trim()) {
      alert("Please enter a collection name.");
      return;
    }
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newColName.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setNewColName("");
        setShowNewColInput(false);
        await fetchMetadata();
        setSelectedCollectionsForUpload((prev) => [...prev, data.collection.id]);
      } else {
        alert("Failed to create collection: " + data.error);
      }
    } catch (e) {
      alert("Error: " + e);
    }
  };

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    try {
      const res = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newTagName.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setNewTagName("");
        await fetchMetadata();
        setSelectedTagsForUpload((prev) => [...prev, data.tag.id]);
      } else {
        alert("Failed to create tag: " + data.error);
      }
    } catch (e) {
      alert("Error: " + e);
    }
  };

  const handleToggleTagFilter = (tagId: number) => {
    setSelectedTagFilters((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleToggleTagUpload = (tagId: number) => {
    setSelectedTagsForUpload((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleSelectImage = (id: string) => {
    setSelectedImageIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSelectAllImages = () => {
    if (selectedImageIds.length === galleryImages.length) {
      setSelectedImageIds([]);
    } else {
      setSelectedImageIds(galleryImages.map((img) => img.id));
    }
  };

  const handleStartEdit = (img: any) => {
    trackInteraction(img, "view");
    setEditingWallpaper(img);
    setEditTitle(img.title || "");
    setEditDescription(img.description || "");
    setEditCategoryId(img.primary_category || "");
    setEditTags(img.tags ? img.tags.map((t: any) => t.id) : []);

    const colIds = Array.isArray(img.collections)
      ? img.collections.map((c: any) => c.id)
      : Array.isArray(img.wallpaper_collections)
        ? img.wallpaper_collections.map((wc: any) => wc.collection_id || wc.collections?.id)
        : (img.collection_id ? [Number(img.collection_id)] : []);
    setEditCollectionIds(colIds.filter(Boolean));
  };

  const handleSaveEdit = async () => {
    if (!editingWallpaper) return;
    setLoading(true);
    try {
      const itemUpdate: any = {
        id: editingWallpaper.id,
        title: editTitle.trim(),
        description: editDescription.trim(),
        primary_category: editCategoryId || null,
        collection_ids: editCollectionIds,
        tags: editTags
      };

      const res = await fetch("/api/wallpapers/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [itemUpdate] }),
      });
      if (res.ok) {
        setEditingWallpaper(null);
        fetchGallery(false);
      } else {
        const data = await res.json();
        alert("Failed to update: " + data.error);
      }
    } catch (e) {
      alert("Failed to update: " + e);
    } finally {
      setLoading(false);
    }
  };

  const handleApplyBulkUpdate = async () => {
    if (selectedImageIds.length === 0) return;
    if (bulkCollectionIds.length === 0 && bulkTags.length === 0 && !bulkPrimaryCategory && !bulkQuality) {
      alert("Please select at least one category, quality, collection, or tag to assign.");
      return;
    }

    setLoading(true);
    try {
      const items = selectedImageIds.map((id) => {
        const itemUpdate: any = { id };
        if (bulkCollectionIds.length > 0) {
          itemUpdate.collection_ids = bulkCollectionIds;
        }
        if (bulkTags.length > 0) {
          itemUpdate.tags = bulkTags;
        }
        if (bulkPrimaryCategory) {
          itemUpdate.primary_category = bulkPrimaryCategory;
        }
        if (bulkQuality) {
          itemUpdate.quality = bulkQuality;
        }
        return itemUpdate;
      });

      const res = await fetch("/api/wallpapers/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, mode: bulkMode }),
      });
      const data = await res.json();

      if (res.ok) {
        alert(`Successfully updated metadata for ${data.summary?.successful || selectedImageIds.length} wallpapers!`);
        setSelectedImageIds([]);
        setBulkCollectionIds([]);
        setBulkTags([]);
        setBulkPrimaryCategory("");
        setBulkQuality("");
        setBulkMode("add");
        fetchGallery(false);
        fetchV6OperationsData();
      } else {
        alert("Bulk update failed: " + data.error);
      }
    } catch (e) {
      alert("Bulk update failed: " + e);
    } finally {
      setLoading(false);
    }
  };

  const toggleCollectionEditCheckbox = (colId: number) => {
    setEditCollectionIds((prev) =>
      prev.includes(colId) ? prev.filter((id) => id !== colId) : [...prev, colId]
    );
  };

  const filteredUploadCollections = collections;
  const filteredFilterCollections = collections;
  const filteredBulkCollections = collections;

  const sliderImages = galleryImages.slice(0, 5);

  return (
    <div className="container" style={{ paddingBottom: "100px" }}>
      {/* Brand Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: "50%",
              background: "linear-gradient(135deg, var(--primary) 0%, var(--accent) 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
              fontWeight: "bold",
              boxShadow: "0 0 15px rgba(26,115,232,0.4)"
            }}
          >
            {(username?.trim()?.[0] ?? "A").toUpperCase()}
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.8rem", letterSpacing: "-0.5px" }}>{username}'s Dashboard</h1>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-muted)" }}>
              Wallpaper Sync Administration Portal • v5.0.0 • 📊 <strong>{totalCount}</strong> Wallpapers
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <button
            type="button"
            onClick={togglePreviews}
            className="btn-secondary"
            style={{
              padding: "8px 18px",
              background: showPreviews ? "rgba(26,115,232,0.15)" : "rgba(255,255,255,0.05)",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              color: showPreviews ? "var(--primary)" : "var(--foreground)",
              fontSize: "0.9rem",
              fontWeight: 500,
              cursor: "pointer",
              transition: "all 0.2s"
            }}
            title={showPreviews ? "Turn off to save bandwidth by hiding images" : "Turn on to show image previews"}
          >
            {showPreviews ? "🟢 Show Previews" : "🔴 Hide Previews"}
          </button>
          
          <Link href="/inbox" style={{
            padding: "8px 18px",
            background: "rgba(232,155,91,0.14)",
            border: "1px solid rgba(232,155,91,0.35)",
            borderRadius: "8px",
            color: "#E89B5B",
            textDecoration: "none",
            fontSize: "0.9rem",
            fontWeight: 600,
          }}>
            Staging Inbox (/inbox)
          </Link>

          <Link href="/docs" style={{
            padding: "8px 18px",
            background: "rgba(255,255,255,0.05)",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            color: "var(--foreground)",
            textDecoration: "none",
            fontSize: "0.9rem",
            fontWeight: 500,
            backdropFilter: "blur(10px)",
            transition: "background 0.2s"
          }}>
            Documentation
          </Link>
        </div>
      </div>

      {/* Visual System Architecture Map (Collapsible) */}
      <div className="card" style={{ marginBottom: "2rem", padding: "1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }} onClick={() => setShowMindmap(!showMindmap)}>
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
            🧠 <span>System Hierarchy & Architecture Map</span>
          </h3>
          <button className="btn-secondary" style={{ padding: "4px 10px", fontSize: "0.8rem", borderRadius: "4px" }}>
            {showMindmap ? "Hide Map" : "Show Map"}
          </button>
        </div>

        {showMindmap && (
          <div className="mindmap-container" style={{ marginTop: "1.5rem" }}>
            <p style={{ fontSize: "0.9rem", color: "var(--text-muted)", marginBottom: "1.5rem" }}>
              How the application structures data for synchronization. Under v4, wallpapers map to collections dynamically inside a junction table rather than hardcoded attributes.
            </p>
            
            <div className="mindmap-flex" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-around", gap: "2rem", position: "relative" }}>
              <div className="mindmap-branch" style={{ flex: "1 1 300px", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border)", background: "rgba(255,255,255,0.02)" }}>
                <h4 style={{ margin: "0 0 1rem 0", color: "var(--primary)", borderBottom: "1px dashed var(--border)", paddingBottom: "4px" }}>1. Core Data Hierarchy</h4>
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", alignItems: "center" }}>
                  <div style={{ background: "rgba(26, 115, 232, 0.15)", border: "1px solid var(--primary)", borderRadius: "8px", padding: "10px 14px", width: "80%", textAlign: "center" }}>
                    <div style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "var(--primary)", fontWeight: "bold" }}>Level 1: Category</div>
                    <strong style={{ fontSize: "0.95rem" }}>Anime / Game Art</strong>
                  </div>
                  <div style={{ color: "var(--text-muted)", fontSize: "1.2rem" }}>⬇</div>
                  <div style={{ background: "rgba(255, 159, 10, 0.12)", border: "1px solid var(--accent)", borderRadius: "8px", padding: "10px 14px", width: "80%", textAlign: "center" }}>
                    <div style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "var(--accent)", fontWeight: "bold" }}>Level 2: Collection</div>
                    <strong style={{ fontSize: "0.95rem" }}>Naruto / Cyberpunk</strong>
                  </div>
                  <div style={{ color: "var(--text-muted)", fontSize: "1.2rem" }}>⬇</div>
                  <div style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", borderRadius: "8px", padding: "10px 14px", width: "80%", textAlign: "center" }}>
                    <div style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "var(--foreground)", opacity: 0.6, fontWeight: "bold" }}>Level 3: Wallpaper</div>
                    <strong style={{ fontSize: "0.95rem" }}>naruto_rain.jpg</strong>
                  </div>
                </div>
              </div>
              <div className="mindmap-branch" style={{ flex: "1 1 300px", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border)", background: "rgba(255,255,255,0.02)" }}>
                <h4 style={{ margin: "0 0 1rem 0", color: "#e8eaed", borderBottom: "1px dashed var(--border)", paddingBottom: "4px" }}>2. Tag Labeling (Many-to-Many)</h4>
                <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", height: "100%", justifyContent: "center" }}>
                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center" }}>
                    <span style={{ padding: "6px 12px", background: "rgba(255,255,255,0.08)", border: "1px solid var(--border)", borderRadius: "20px", fontSize: "0.85rem", fontWeight: "bold" }}>#Anime</span>
                    <span style={{ padding: "6px 12px", background: "rgba(255,255,255,0.08)", border: "1px solid var(--border)", borderRadius: "20px", fontSize: "0.85rem", fontWeight: "bold" }}>#Rain</span>
                    <span style={{ padding: "6px 12px", background: "rgba(255,255,255,0.08)", border: "1px solid var(--border)", borderRadius: "20px", fontSize: "0.85rem", fontWeight: "bold" }}>#Blue</span>
                  </div>
                  <div style={{ textAlign: "center" }}>
                    <div style={{ color: "var(--text-muted)", fontSize: "0.85rem", margin: "10px 0" }}>🔗 Associated directly to</div>
                    <strong style={{ fontSize: "0.95rem", padding: "8px 12px", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", borderRadius: "6px", display: "inline-block" }}>
                      Any Wallpaper
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Smart Recommendations Section */}
      {recommendations.length > 0 && (
        <section className="card" style={{ borderColor: "rgba(26,115,232,0.2)", background: "rgba(26,115,232,0.01)" }}>
          <h3 style={{ margin: "0 0 1rem 0", display: "flex", alignItems: "center", gap: "8px" }}>
            ✨ <span>Recommended For You</span>
            <span style={{ fontSize: "0.75rem", fontWeight: "normal", color: "var(--primary)", background: "rgba(26,115,232,0.1)", padding: "2px 8px", borderRadius: 10 }}>Personalized</span>
          </h3>
          <div className="recommendations-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "1rem" }}>
            {recommendations.map((img) => (
              <div
                key={img.id}
                className="gallery-item"
                style={{ cursor: "pointer", border: "1px solid rgba(255,255,255,0.05)" }}
                onClick={() => {
                  setPreviewWallpaper(img);
                  trackInteraction(img, "view");
                }}
              >
                <OptimizedImage
                  src={img.url}
                  alt={img.title || img.name}
                  className="img-preview"
                  style={{ height: "110px" }}
                  fill
                  sizes="(max-width: 768px) 50vw, 25vw"
                  primaryColor={img.primary_color}
                  showPreviews={showPreviews}
                />
                <div className="item-info" style={{ padding: "8px" }}>
                  <div className="item-name" style={{ fontSize: "0.8rem", fontWeight: 600 }}>{img.title || img.name}</div>
                  <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: "4px" }}>
                    Match Confidence: {Math.round(img.confidence * 100)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* App Broadcast Notifications & Dynamic Remote Control (OTA) */}
      <div className="card" style={{ marginBottom: "2rem", padding: "1.5rem", border: "1px solid rgba(138, 92, 246, 0.3)", background: "linear-gradient(180deg, rgba(20, 22, 35, 0.8) 0%, rgba(15, 17, 28, 0.95) 100%)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
          <div>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: "8px", color: "#c084fc", fontSize: "1.2rem" }}>
              📡 <span>Desktop App Remote Broadcasts & Live OTA Directives</span>
            </h3>
            <p style={{ margin: "4px 0 0 0", fontSize: "0.85rem", color: "var(--text-muted)" }}>
              Send broadcast notifications and change live dynamic configurations across connected desktop apps without releasing an update.
            </p>
          </div>
          <div style={{ display: "flex", gap: "8px", background: "rgba(0,0,0,0.3)", padding: "4px", borderRadius: "8px" }}>
            <button
              type="button"
              onClick={() => setBroadcastTab("broadcasts")}
              style={{
                padding: "6px 14px",
                fontSize: "0.85rem",
                fontWeight: 600,
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                background: broadcastTab === "broadcasts" ? "linear-gradient(135deg, #7c3aed, #4f46e5)" : "transparent",
                color: broadcastTab === "broadcasts" ? "#ffffff" : "var(--text-muted)",
                transition: "all 0.2s ease"
              }}
            >
              📢 Broadcasts ({broadcastsList.length})
            </button>
            <button
              type="button"
              onClick={() => setBroadcastTab("remote_config")}
              style={{
                padding: "6px 14px",
                fontSize: "0.85rem",
                fontWeight: 600,
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                background: broadcastTab === "remote_config" ? "linear-gradient(135deg, #7c3aed, #4f46e5)" : "transparent",
                color: broadcastTab === "remote_config" ? "#ffffff" : "var(--text-muted)",
                transition: "all 0.2s ease"
              }}
            >
              ⚙️ Live OTA Config
            </button>
            <button
              type="button"
              onClick={() => { setBroadcastTab("v6_operations"); fetchV6OperationsData(); }}
              style={{
                padding: "6px 14px",
                fontSize: "0.85rem",
                fontWeight: 600,
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                background: broadcastTab === "v6_operations" ? "linear-gradient(135deg, #7c3aed, #4f46e5)" : "transparent",
                color: broadcastTab === "v6_operations" ? "#ffffff" : "var(--text-muted)",
                transition: "all 0.2s ease"
              }}
            >
              Starter Pack &amp; Audit
            </button>
          </div>
        </div>

        {broadcastTab === "broadcasts" ? (
          <div>
            <form onSubmit={handleCreateBroadcast} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem", background: "rgba(255,255,255,0.02)", padding: "1.25rem", borderRadius: "8px", border: "1px solid var(--border)", marginBottom: "1.5rem" }}>
              <div style={{ gridColumn: "1 / -1" }}>
                <h4 style={{ margin: "0 0 0.5rem 0", fontSize: "0.95rem", color: "#e2e8f0" }}>Compose New Desktop Broadcast</h4>
                <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-muted)" }}>
                  Dispatched instantly to all desktop apps upon their next background sync, appearing in the notification feed and as a Windows notification toast.
                </p>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)", marginBottom: "4px" }}>Broadcast Title *</label>
                <input
                  type="text"
                  placeholder="e.g. New 4K Cyberpunk Batch Released!"
                  value={bcTitle}
                  onChange={(e) => setBcTitle(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.9rem" }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)", marginBottom: "4px" }}>Notification Category</label>
                <select
                  value={bcType}
                  onChange={(e: any) => setBcType(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.9rem" }}
                >
                  <option value="announcement">📢 Announcement</option>
                  <option value="update">🚀 App Update / Release</option>
                  <option value="alert">⚠️ Service Alert</option>
                  <option value="tip">💡 Feature Tip</option>
                </select>
              </div>

              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)", marginBottom: "4px" }}>Message Body *</label>
                <textarea
                  placeholder="Over 40 new Ultra-HD Anime and Cyberpunk wallpapers are now available for automatic sync."
                  value={bcMessage}
                  onChange={(e) => setBcMessage(e.target.value)}
                  rows={2}
                  style={{ width: "100%", padding: "8px 12px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.9rem", resize: "vertical" }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)", marginBottom: "4px" }}>Action Button Type</label>
                <select
                  value={bcActionType}
                  onChange={(e: any) => setBcActionType(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.9rem" }}
                >
                  <option value="sync">🔄 Trigger 4K Full Library Sync</option>
                  <option value="link">🔗 Open External URL / Web Page</option>
                  <option value="dismiss">ℹ️ Informational (Dismiss Only)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)", marginBottom: "4px" }}>Action Button Label</label>
                <input
                  type="text"
                  placeholder={bcActionType === "sync" ? "Sync Library Now" : "Open Link"}
                  value={bcActionLabel}
                  onChange={(e) => setBcActionLabel(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.9rem" }}
                />
              </div>

              {bcActionType === "link" && (
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)", marginBottom: "4px" }}>Target URL *</label>
                  <input
                    type="url"
                    placeholder="https://example.com/announcement"
                    value={bcActionUrl}
                    onChange={(e) => setBcActionUrl(e.target.value)}
                    style={{ width: "100%", padding: "8px 12px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.9rem" }}
                    required
                  />
                </div>
              )}

              <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "4px" }}>
                <div>
                  {bcStatusMsg && (
                    <span style={{ fontSize: "0.85rem", color: bcStatusMsg.isError ? "#ef4444" : "#10b981", fontWeight: 500 }}>
                      {bcStatusMsg.isError ? "❌ " : "✅ "}
                      {bcStatusMsg.text}
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={bcLoading}
                  style={{
                    padding: "9px 20px",
                    background: "linear-gradient(135deg, #7c3aed, #4f46e5)",
                    border: "none",
                    borderRadius: "6px",
                    color: "#fff",
                    fontWeight: 600,
                    cursor: bcLoading ? "not-allowed" : "pointer",
                    fontSize: "0.9rem",
                    boxShadow: "0 2px 10px rgba(124, 58, 237, 0.3)"
                  }}
                >
                  {bcLoading ? "Broadcasting..." : "🚀 Send Broadcast to Desktop Apps"}
                </button>
              </div>
            </form>

            <div>
              <h4 style={{ margin: "0 0 0.75rem 0", fontSize: "0.9rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Active & Recent Broadcasts ({broadcastsList.length})
              </h4>
              {broadcastsList.length === 0 ? (
                <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", fontStyle: "italic" }}>No active broadcasts dispatched yet.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                  {broadcastsList.map((bc) => (
                    <div
                      key={bc.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 14px",
                        background: "rgba(255,255,255,0.02)",
                        border: "1px solid var(--border)",
                        borderRadius: "8px",
                        gap: "1rem"
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                          <span style={{ fontSize: "0.8rem", padding: "2px 8px", borderRadius: "12px", background: "rgba(124, 58, 237, 0.2)", color: "#c084fc", fontWeight: 600 }}>
                            {bc.type || "announcement"}
                          </span>
                          <strong style={{ fontSize: "0.95rem", color: "#f8fafc" }}>{bc.title}</strong>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                            {new Date(bc.createdAt).toLocaleDateString()} {new Date(bc.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-muted)" }}>{bc.message}</p>
                        {bc.actionLabel && (
                          <span style={{ display: "inline-block", marginTop: "4px", fontSize: "0.75rem", color: "#60a5fa" }}>
                            Action: {bc.actionLabel} ({bc.actionType})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBroadcast(bc.id)}
                        style={{
                          padding: "5px 10px",
                          background: "rgba(239, 68, 68, 0.15)",
                          border: "1px solid rgba(239, 68, 68, 0.3)",
                          color: "#f87171",
                          borderRadius: "6px",
                          fontSize: "0.8rem",
                          cursor: "pointer"
                        }}
                      >
                        Delete / Recall
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : broadcastTab === "remote_config" ? (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.25rem", marginBottom: "1.5rem" }}>
              {/* In-App Announcement Banner Settings */}
              <div style={{ background: "rgba(255,255,255,0.02)", padding: "1.25rem", borderRadius: "8px", border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                  <h4 style={{ margin: 0, fontSize: "0.95rem", color: "#e2e8f0" }}>📣 In-App Announcement Banner</h4>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "0.85rem", color: bannerEnabled ? "#10b981" : "var(--text-muted)" }}>
                    <input
                      type="checkbox"
                      checked={bannerEnabled}
                      onChange={(e) => setBannerEnabled(e.target.checked)}
                    />
                    <span>{bannerEnabled ? "Active" : "Disabled"}</span>
                  </label>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "4px" }}>Banner Text</label>
                    <input
                      type="text"
                      value={bannerText}
                      onChange={(e) => setBannerText(e.target.value)}
                      placeholder="e.g. Winter collection now live! Check it out."
                      style={{ width: "100%", padding: "7px 10px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.85rem" }}
                    />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "4px" }}>Type / Color</label>
                      <select
                        value={bannerType}
                        onChange={(e: any) => setBannerType(e.target.value)}
                        style={{ width: "100%", padding: "7px 10px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.85rem" }}
                      >
                        <option value="info">Blue (Info)</option>
                        <option value="purple">Purple (Special)</option>
                        <option value="success">Green (Success)</option>
                        <option value="warning">Orange (Alert)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "4px" }}>Button Text</label>
                      <input
                        type="text"
                        value={bannerActionLabel}
                        onChange={(e) => setBannerActionLabel(e.target.value)}
                        placeholder="View Details"
                        style={{ width: "100%", padding: "7px 10px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.85rem" }}
                      />
                    </div>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "4px" }}>Action URL (Optional)</label>
                    <input
                      type="text"
                      value={bannerActionUrl}
                      onChange={(e) => setBannerActionUrl(e.target.value)}
                      placeholder="https://..."
                      style={{ width: "100%", padding: "7px 10px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.85rem" }}
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Seasonal Theme Tint & Spotlight */}
              <div style={{ background: "rgba(255,255,255,0.02)", padding: "1.25rem", borderRadius: "8px", border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                  <h4 style={{ margin: 0, fontSize: "0.95rem", color: "#e2e8f0" }}>🎨 Dynamic Seasonal Accent / Tint</h4>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "0.85rem", color: seasonalEnabled ? "#10b981" : "var(--text-muted)" }}>
                    <input
                      type="checkbox"
                      checked={seasonalEnabled}
                      onChange={(e) => setSeasonalEnabled(e.target.checked)}
                    />
                    <span>{seasonalEnabled ? "Applied" : "Default"}</span>
                  </label>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "4px" }}>Theme Name</label>
                    <input
                      type="text"
                      value={seasonalName}
                      onChange={(e) => setSeasonalName(e.target.value)}
                      placeholder="e.g. Cyberpunk Violet / Holiday Neon"
                      style={{ width: "100%", padding: "7px 10px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.85rem" }}
                    />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "4px" }}>Accent Hex</label>
                      <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                        <input
                          type="color"
                          value={seasonalPrimary}
                          onChange={(e) => setSeasonalPrimary(e.target.value)}
                          style={{ width: "36px", height: "34px", padding: 0, border: "none", borderRadius: "4px", cursor: "pointer", background: "none" }}
                        />
                        <input
                          type="text"
                          value={seasonalPrimary}
                          onChange={(e) => setSeasonalPrimary(e.target.value)}
                          style={{ flex: 1, padding: "7px 10px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.85rem" }}
                        />
                      </div>
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "4px" }}>Spotlight Collection</label>
                      <select
                        value={spotlightCol}
                        onChange={(e) => setSpotlightCol(e.target.value)}
                        style={{ width: "100%", padding: "7px 10px", background: "rgba(0,0,0,0.4)", border: "1px solid var(--border)", borderRadius: "6px", color: "#fff", fontSize: "0.85rem" }}
                      >
                        <option value="">None</option>
                        {collections.map((col) => (
                          <option key={col.id} value={col.name}>
                            {col.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
              <div>
                {cfgStatusMsg && (
                  <span style={{ fontSize: "0.85rem", color: cfgStatusMsg.isError ? "#ef4444" : "#10b981", fontWeight: 500 }}>
                    {cfgStatusMsg.isError ? "❌ " : "✅ "}
                    {cfgStatusMsg.text}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleSaveRemoteConfig}
                disabled={cfgSaving}
                style={{
                  padding: "9px 22px",
                  background: "linear-gradient(135deg, #10b981, #059669)",
                  border: "none",
                  borderRadius: "6px",
                  color: "#fff",
                  fontWeight: 600,
                  cursor: cfgSaving ? "not-allowed" : "pointer",
                  fontSize: "0.9rem"
                }}
              >
                {cfgSaving ? "Saving Configuration..." : "💾 Save Live Remote Config"}
              </button>
            </div>

            {/* Instant Remote Directives */}
            <div style={{ background: "rgba(239, 68, 68, 0.04)", border: "1px dashed rgba(239, 68, 68, 0.3)", borderRadius: "8px", padding: "1.25rem" }}>
              <h4 style={{ margin: "0 0 0.5rem 0", fontSize: "0.95rem", color: "#f87171" }}>⚡ Instant Remote Directives (OTA Remote Commands)</h4>
              <p style={{ margin: "0 0 1rem 0", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Commands dispatched here are executed silently by connected desktop instances without prompting users.
              </p>
              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => handleDispatchCommand("force_resync", "Force Full 4K Sync")}
                  style={{
                    padding: "8px 16px",
                    background: "rgba(99, 102, 241, 0.15)",
                    border: "1px solid rgba(99, 102, 241, 0.4)",
                    color: "#a5b4fc",
                    borderRadius: "6px",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  🔄 Force Instant Full 4K Sync
                </button>
                <button
                  type="button"
                  onClick={() => handleDispatchCommand("clear_thumbnail_cache", "Purge Thumbnail Cache")}
                  style={{
                    padding: "8px 16px",
                    background: "rgba(245, 158, 11, 0.15)",
                    border: "1px solid rgba(245, 158, 11, 0.4)",
                    color: "#fcd34d",
                    borderRadius: "6px",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  🧹 Clear Desktop Thumbnail Cache
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.25rem" }}>
            <div style={{ background: "rgba(255,255,255,0.02)", padding: "1.25rem", borderRadius: "8px", border: "1px solid var(--border)" }}>
              <h4 style={{ margin: "0 0 0.75rem 0", fontSize: "0.95rem", color: "#e2e8f0" }}>Metadata Health Audit</h4>
              {auditData?.summary ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", fontSize: "0.82rem" }}>
                  <div>Total Catalog: <strong>{auditData.summary.totalWallpapers}</strong></div>
                  <div>Avg Quality: <strong>{auditData.summary.averageQualityScore}</strong></div>
                  <div>Missing Collections: <strong>{auditData.summary.missingCollections}</strong></div>
                  <div>Missing Tags: <strong>{auditData.summary.missingTags}</strong></div>
                  <div>Missing Titles: <strong>{auditData.summary.missingTitle}</strong></div>
                  <div>Duplicate Hashes: <strong>{auditData.summary.duplicateContentHashes}</strong></div>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)" }}>Loading audit statistics...</p>
              )}
              {Array.isArray(auditData?.recentAuditLog) && auditData.recentAuditLog.length > 0 && (
                <div style={{ marginTop: "0.75rem", fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  Latest change: {auditData.recentAuditLog[0].updatedCount} wallpaper(s) at {new Date(auditData.recentAuditLog[0].timestamp).toLocaleString()}
                </div>
              )}
            </div>

            <div style={{ background: "rgba(255,255,255,0.02)", padding: "1.25rem", borderRadius: "8px", border: "1px solid var(--border)" }}>
              <h4 style={{ margin: "0 0 0.75rem 0", fontSize: "0.95rem", color: "#e2e8f0" }}>Starter Pack Manifest Config</h4>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px", marginBottom: "10px" }}>
                <label style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  Universal Picks
                  <input type="number" min={5} max={100} value={starterPackCfg.universal_limit} onChange={(e) => setStarterPackCfg({ ...starterPackCfg, universal_limit: Number(e.target.value) })} style={{ width: "100%", marginTop: "4px" }} />
                </label>
                <label style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  Per Category
                  <input type="number" min={2} max={50} value={starterPackCfg.per_category_limit} onChange={(e) => setStarterPackCfg({ ...starterPackCfg, per_category_limit: Number(e.target.value) })} style={{ width: "100%", marginTop: "4px" }} />
                </label>
                <label style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  Max Total
                  <input type="number" min={10} max={200} value={starterPackCfg.max_total} onChange={(e) => setStarterPackCfg({ ...starterPackCfg, max_total: Number(e.target.value) })} style={{ width: "100%", marginTop: "4px" }} />
                </label>
              </div>
              <button type="button" onClick={handleSaveStarterPack} disabled={spSaving} className="btn" style={{ width: "100%", padding: "8px 12px", fontSize: "0.85rem" }}>
                {spSaving ? "Saving Starter Pack..." : "Save Starter Pack Config"}
              </button>
              {spStatusMsg && <div style={{ marginTop: "6px", fontSize: "0.78rem", color: "#93c5fd" }}>{spStatusMsg}</div>}
            </div>
          </div>
        )}
      </div>

      {/* Accessible Auto-Slider */}
      {sliderImages.length > 0 && (
        <section
          id="tour-hero-carousel"
          className="slider-container"
          role="region"
          aria-roledescription="carousel"
          aria-label="Recently Uploaded Wallpapers Slider"
          onMouseEnter={() => setSliderPaused(true)}
          onMouseLeave={() => setSliderPaused(false)}
          onFocus={() => setSliderPaused(true)}
          onBlur={() => setSliderPaused(false)}
        >
          {sliderImages.map((img, idx) => (
            <div
              key={img.id}
              className={`slide ${idx === sliderIndex ? "active" : ""}`}
              aria-hidden={idx !== sliderIndex}
              role="group"
              aria-roledescription="slide"
              aria-label={`${idx + 1} of ${sliderImages.length}`}
            >
              <OptimizedImage
                src={img.url}
                alt={img.title || img.file_name || "Featured Wallpaper"}
                className="slide-img"
                fill
                sizes="100vw"
                priority={idx === 0}
                primaryColor={img.primary_color}
                showPreviews={showPreviews}
              />
              <div className="slide-overlay"></div>
              <div className="slide-content">
                <div className="badge badge-category" style={{ marginBottom: "0.5rem" }}>
                  {img.primary_category || "Featured"}
                </div>
                <h3 className="slide-title">{img.title || img.file_name}</h3>
                <p className="slide-desc" style={{ fontSize: "0.85rem" }}>
                  Collection: {img.collection_details?.name || "None"} {img.orientation ? `• ${img.orientation}` : ""}
                </p>
              </div>
            </div>
          ))}

          {/* Navigation Controls */}
          <button
            className="slider-nav slider-nav-prev"
            type="button"
            aria-label="Previous Slide"
            onClick={() =>
              setSliderIndex((prev) => (prev - 1 + sliderImages.length) % sliderImages.length)
            }
          >
            ◀
          </button>
          <button
            className="slider-nav slider-nav-next"
            type="button"
            aria-label="Next Slide"
            onClick={() => setSliderIndex((prev) => (prev + 1) % sliderImages.length)}
          >
            ▶
          </button>

          <div className="slider-controls">
            <div className="slider-dots" role="tablist" aria-label="Slides Selector">
              {sliderImages.map((_, idx) => (
                <button
                  key={idx}
                  role="tab"
                  aria-selected={idx === sliderIndex}
                  aria-label={`Go to slide ${idx + 1}`}
                  className={`slider-dot ${idx === sliderIndex ? "active" : ""}`}
                  type="button"
                  onClick={() => setSliderIndex(idx)}
                ></button>
              ))}
            </div>
            <button
              className="slider-pause-btn"
              type="button"
              onClick={() => setSliderPaused((prev) => !prev)}
            >
              {sliderPaused ? "▶ Autoplay" : "⏸ Pause"}
            </button>
          </div>
        </section>
      )}

      <StagingInboxPanel
        collections={collections}
        tags={tags}
        onPublished={() => {
          fetchMetadata();
          fetchGallery(false);
          fetchV6OperationsData();
        }}
        onCreateCollection={createNamedCollection}
      />

      {/* Main Top Grid Section */}
      <div className="grid-two-columns" style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
        gap: "2rem",
        marginBottom: "2rem"
      }}>
        {/* Upload Wallpaper Card */}
        <div id="tour-upload-card" className="card" style={{ margin: 0, display: "flex", flexDirection: "column" }}>
          <h2 style={{ marginTop: 0, marginBottom: "1rem" }}>Upload New Wallpapers</h2>
          <form onSubmit={handleUpload} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" }}>
              <div className="form-group" style={{ flex: "1 1 200px" }}>
                <label>Admin Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </div>



              <div className="form-group" style={{ flex: "1 1 250px" }}>
                <label style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Collections (Multi-Select)</span>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "0 6px", fontSize: "0.75rem", borderRadius: 4 }}
                    onClick={() => setShowNewColInput((prev) => !prev)}
                  >
                    {showNewColInput ? "Cancel" : "+ New"}
                  </button>
                </label>
                {showNewColInput ? (
                  <div style={{ display: "flex", gap: "4px" }}>
                    <input
                      type="text"
                      placeholder="New collection name"
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                    />
                    <button type="button" className="btn" onClick={handleCreateCollection}>
                      Create
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      placeholder="🔍 Search collections..."
                      value={colSearchUpload}
                      onChange={(e) => setColSearchUpload(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "6px 10px",
                        borderRadius: "6px",
                        border: "1px solid var(--border)",
                        background: "rgba(0,0,0,0.2)",
                        color: "white",
                        fontSize: "0.85rem",
                        marginBottom: "0.5rem",
                      }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", padding: "8px", border: "1px solid var(--border)", borderRadius: 6, background: "rgba(0,0,0,0.15)", maxHeight: "100px", overflowY: "auto" }}>
                      {collections.length === 0 && <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>No collections yet</span>}
                      {collections
                        .filter((col) =>
                          col.name.toLowerCase().includes(colSearchUpload.toLowerCase()) ||
                          selectedCollectionsForUpload.includes(col.id)
                        )
                        .map((col) => (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => setSelectedCollectionsForUpload((prev) => prev.includes(col.id) ? prev.filter((id) => id !== col.id) : [...prev, col.id])}
                            className={`tag-chip ${selectedCollectionsForUpload.includes(col.id) ? "active" : ""}`}
                            style={{ fontSize: "0.78rem" }}
                          >
                            📁 {col.name}
                          </button>
                        ))}
                    </div>
                  </>
                )}
                {selectedCollectionsForUpload.length > 0 && (
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "4px" }}>
                    {selectedCollectionsForUpload.length} collection(s) selected
                  </div>
                )}
              </div>
            </div>

            <div className="form-group">
              <label>Tags Selection</label>
              <input
                type="text"
                placeholder="🔍 Search tags..."
                value={tagSearchUpload}
                onChange={(e) => setTagSearchUpload(e.target.value)}
                style={{
                  width: "100%",
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: "1px solid var(--border)",
                  background: "rgba(0,0,0,0.2)",
                  color: "white",
                  fontSize: "0.85rem",
                  marginBottom: "0.5rem",
                }}
              />
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "8px",
                  padding: "8px",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  background: "rgba(0,0,0,0.15)",
                  marginBottom: "0.5rem",
                  maxHeight: "120px",
                  overflowY: "auto",
                }}
              >
                {tags
                  .filter((t) =>
                    t.name.toLowerCase().includes(tagSearchUpload.toLowerCase()) ||
                    selectedTagsForUpload.includes(t.id)
                  )
                  .map((tag) => (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => handleToggleTagUpload(tag.id)}
                      className={`tag-chip ${selectedTagsForUpload.includes(tag.id) ? "active" : ""}`}
                    >
                      {tag.name}
                    </button>
                  ))}
              </div>
              <div style={{ display: "flex", gap: "6px", maxWidth: 400 }}>
                <input
                  type="text"
                  placeholder="Add new tag"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  style={{ padding: "4px 8px", fontSize: "0.85rem" }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "4px 12px", fontSize: "0.85rem" }}
                  onClick={handleCreateTag}
                >
                  + Add Tag
                </button>
              </div>
            </div>

              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" }}>
                <div className="form-group" style={{ flex: "1 1 200px", marginBottom: 0 }}>
                  <label>Primary Category</label>
                  <select
                    value={uploadPrimaryCategory}
                    onChange={(e) => setUploadPrimaryCategory(e.target.value)}
                    style={{ width: "100%", padding: "7px 10px" }}
                  >
                    <option value="">Auto-infer from collections</option>
                    {CURATED_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ flex: "1 1 220px", marginBottom: 0 }}>
                  <label>Quick Comma Tags</label>
                  <input
                    type="text"
                    placeholder="e.g. #anime, #dark, #4k"
                    value={uploadQuickTags}
                    onChange={(e) => setUploadQuickTags(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", marginBottom: "1rem", fontSize: "0.84rem", color: "var(--text-muted)" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={autoRotateVerticalUpload}
                    onChange={(e) => setAutoRotateVerticalUpload(e.target.checked)}
                  />
                  <span>Auto-rotate sideways images (-90°)</span>
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={keepUploadMetadata}
                    onChange={(e) => setKeepUploadMetadata(e.target.checked)}
                  />
                  <span>Keep category, collections &amp; tags after upload</span>
                </label>
              </div>

              <div className="form-group">
              <label>Wallpaper Images</label>
              <div
                className={`dropzone ${isDragging ? "dragging" : ""}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <p>Drag &amp; Drop images, click to browse, or press Ctrl+V to paste</p>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  style={{ display: "none" }}
                />
              </div>
            </div>

            {files.length > 0 && (
              <div className="file-list">
                <h4 style={{ margin: 0 }}>Selected Files ({files.length}):</h4>
                <ul>
                  {files.map((f, i) => {
                    const deg = uploadRotations[i] || 0;
                    return (
                      <li key={i}>
                        <div className="file-list-header" style={{ gap: "8px", flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>
                            {f.name} {deg !== 0 ? `(Rotated ${deg}°)` : ""}
                          </span>
                          <div style={{ display: "flex", gap: "6px" }}>
                            <button
                              type="button"
                              onClick={() =>
                                setUploadRotations((prev) => ({
                                  ...prev,
                                  [i]: normalizeRotation((prev[i] || 0) - 90),
                                }))
                              }
                            >
                              ↺ 90°
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setUploadRotations((prev) => ({
                                  ...prev,
                                  [i]: normalizeRotation((prev[i] || 0) + 90),
                                }))
                              }
                            >
                              ↻ 90°
                            </button>
                            <button type="button" onClick={() => removeFile(i)}>
                              ✕ Remove
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {uploadProgress && (
              <div style={{
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                padding: "1rem",
                marginBottom: "1rem",
                marginTop: "1rem",
                width: "100%"
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                  <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>📤 Uploading Wallpapers...</span>
                  <span style={{ fontSize: "0.85rem", fontWeight: "bold", color: "var(--primary)" }}>
                    {Math.round((uploadProgress.current / uploadProgress.total) * 100)}% ({uploadProgress.current} / {uploadProgress.total})
                  </span>
                </div>
                <div style={{ width: "100%", height: "6px", background: "rgba(255,255,255,0.1)", borderRadius: 3, overflow: "hidden", marginBottom: "0.5rem" }}>
                  <div style={{
                    width: `${(uploadProgress.current / uploadProgress.total) * 100}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, var(--primary) 0%, var(--accent) 100%)",
                    transition: "width 0.3s ease"
                  }}></div>
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                  Processing: <i>{uploadProgress.currentFileName}</i>
                </div>
              </div>
            )}

            <button
              type="submit"
              className="btn"
              disabled={loading || files.length === 0}
              style={{ width: "100%", marginTop: "auto" }}
            >
              {loading ? `Processing Uploads...` : `Upload ${files.length} Wallpaper(s)`}
            </button>

            {messages.length > 0 && (
              <div
                className="messages"
                style={{
                  marginTop: "1rem",
                  padding: "1rem",
                  background: "rgba(0,0,0,0.2)",
                  borderRadius: 8,
                }}
              >
                {messages.map((msg, i) => (
                  <p key={i} style={{ margin: "0.5rem 0", fontSize: "0.9rem" }}>
                    {msg}
                  </p>
                ))}
              </div>
            )}
          </form>
        </div>

        {/* GitHub Releases Card */}
        <div id="tour-releases-card" className="card" style={{ margin: 0, display: "flex", flexDirection: "column", height: "100%" }}>
          <h2 style={{ marginTop: 0, marginBottom: "1rem" }}>Latest Application Releases</h2>
          <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
            Releases compiled and published dynamically from GitHub Actions build releases pipeline.
          </p>
          <div style={{ flex: 1, overflowY: "auto", maxHeight: "490px", paddingRight: "6px" }}>
            {releases.map((rel) => {
              const exeAsset = rel.assets?.find((a: any) => a.name.endsWith(".exe"));
              return (
                <div key={rel.id} className="release-item">
                  <div className="release-header">
                    <span className="release-tag">{rel.tag_name}</span>
                    <span className="release-date">{new Date(rel.published_at).toLocaleDateString()}</span>
                  </div>
                  <strong style={{ fontSize: "0.95rem", display: "block", marginBottom: "4px" }}>
                    {rel.name || `Release ${rel.tag_name}`}
                  </strong>
                  {exeAsset && (
                    <a href={exeAsset.browser_download_url} className="release-download-btn" target="_blank" rel="noopener noreferrer">
                      Download Windows Installer ({Math.round(exeAsset.size / (1024 * 1024) * 10) / 10} MB)
                    </a>
                  )}
                  {rel.body && (
                    <div className="release-notes-box">
                      {rel.body}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Gallery Filter & Grid Card */}
      <div id="tour-gallery-card" className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: "0.5rem" }}>
          <h2 style={{ margin: 0 }}>Manage Collection</h2>
          <div style={{ display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
            <span style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
              Showing {galleryImages.length} of {totalCount} wallpapers
            </span>
          </div>
        </div>

        {/* Live Search and Filter Bar */}
        <div style={{ marginBottom: "1.5rem", display: "flex", gap: "10px" }}>
          <input
            type="text"
            placeholder="🔍 Live Search: Search title, description, characters, franchise, tags, style, mood, colors, etc. (AND matched, normalized)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              flex: 1,
              padding: "10px 14px",
              borderRadius: "8px",
              border: "1px solid var(--border)",
              background: "var(--background)",
              color: "inherit",
              fontSize: "0.95rem",
              boxShadow: "inset 0 1px 4px rgba(0,0,0,0.15)",
              outline: "none"
            }}
          />
          {(searchQuery || selectedCategoryFilter || selectedCollectionFilter || selectedStyleFilter || selectedMoodFilter || selectedColorFilter || selectedTagFilters.length > 0) && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "0 18px", borderRadius: "8px", fontSize: "0.95rem", whiteSpace: "nowrap" }}
              onClick={() => {
                setSearchQuery("");
                setSelectedCategoryFilter("");
                setSelectedCollectionFilter("");
                setSelectedStyleFilter("");
                setSelectedMoodFilter("");
                setSelectedColorFilter("");
                setSelectedTagFilters([]);
              }}
            >
              Clear All Filters
            </button>
          )}
        </div>

        {/* Dynamic Filter Controls Panel */}
        <div className="filter-bar" style={{ display: "flex", gap: "1rem", background: "rgba(255,255,255,0.02)", border: "1px solid var(--border)", borderRadius: "8px", padding: "1.25rem", marginBottom: "1.5rem" }}>
          <div className="filter-group" style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "240px" }}>
            <label style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "var(--text-muted)" }}>Collection</label>
            <select value={selectedCollectionFilter} onChange={(e) => setSelectedCollectionFilter(e.target.value)}>
              <option value="">All Collections</option>
              {filteredFilterCollections.map((col) => (<option key={col.id} value={col.id}>{col.name}</option>))}
            </select>
          </div>
        </div>

        <div className="form-group" style={{ width: "100%", marginBottom: "1.5rem" }}>
          <label style={{ fontSize: "0.85rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: "bold" }}>Filter by Tag Labels</label>
          <input
            type="text"
            placeholder="🔍 Search tags to filter..."
            value={tagSearchFilter}
            onChange={(e) => setTagSearchFilter(e.target.value)}
            style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", border: "1px solid var(--border)", background: "var(--background)", color: "inherit", fontSize: "0.85rem", marginBottom: "0.5rem" }}
          />
          <div className="tags-filter-list" style={{ maxHeight: "100px", overflowY: "auto", padding: "8px", border: "1px solid var(--border)", borderRadius: "6px", background: "rgba(0,0,0,0.15)", width: "100%" }}>
            {tags
              .filter((t) => t.name.toLowerCase().includes(tagSearchFilter.toLowerCase()) || selectedTagFilters.includes(t.id))
              .map((tag) => (
                <button key={tag.id} type="button" onClick={() => handleToggleTagFilter(tag.id)} className={`tag-chip ${selectedTagFilters.includes(tag.id) ? "active" : ""}`}>
                  {tag.name}
                </button>
              ))}
          </div>
        </div>

        {galleryImages.length > 0 && (
          <div style={{ marginBottom: "1.5rem" }}>
            <button type="button" className="btn-secondary" onClick={handleSelectAllImages} style={{ padding: "6px 14px", borderRadius: 6, fontSize: "0.85rem" }}>
              {selectedImageIds.length === galleryImages.length ? "Deselect All" : `Select All for Bulk Edit (${selectedImageIds.length})`}
            </button>
          </div>
        )}

        {/* Wallpaper Image Grid */}
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: "1.5rem" }}>
          {galleryImages.map((img, idx) => {
            const isSelected = selectedImageIds.includes(img.id);
            const fav = favTrigger >= 0 && isFavorited(img.id);
            
            return (
              <div key={img.id} className={`gallery-item ${isSelected ? "selected" : ""}`} style={{ display: "flex", flexDirection: "column", height: "100%" }}>
                {/* Selection Checkbox */}
                <div className="select-overlay" style={{ display: "flex", justifyContent: "space-between", width: "calc(100% - 16px)", pointerEvents: "none" }}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleSelectImage(img.id)}
                    className="select-checkbox"
                    style={{ pointerEvents: "auto" }}
                  />
                  
                  {/* Favorite button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavoriteLocal(img);
                    }}
                    style={{
                      background: "rgba(0,0,0,0.65)",
                      border: "none",
                      color: fav ? "#ff3b30" : "#ffffff",
                      fontSize: "1rem",
                      cursor: "pointer",
                      width: "30px",
                      height: "30px",
                      borderRadius: "50%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      pointerEvents: "auto"
                    }}
                  >
                    {fav ? "❤️" : "♡"}
                  </button>
                </div>

                <OptimizedImage
                  src={img.url}
                  alt={img.title || img.name}
                  className="img-preview"
                  style={{ height: "160px", cursor: "zoom-in" }}
                  fill
                  sizes="(max-width: 768px) 50vw, 25vw"
                  priority={idx < 4}
                  primaryColor={img.primary_color}
                  showPreviews={showPreviews}
                  onClick={() => {
                    setPreviewWallpaper(img);
                    trackInteraction(img, "view");
                  }}
                />

                <div className="item-info" style={{ padding: "12px", display: "flex", flexDirection: "column", flex: 1 }}>
                  <div className="item-name" title={img.title || img.file_name || img.name} style={{ fontWeight: 600, fontSize: "0.95rem" }}>
                    {img.title || img.file_name || img.name}
                  </div>
                  
                  {img.description && (
                    <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", margin: "4px 0 8px 0", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                      {img.description}
                    </p>
                  )}

                  <div className="item-meta" style={{ marginTop: "auto", display: "flex", flexWrap: "wrap", gap: "4px" }}>
                    
                    {img.collections && img.collections.map((c: any) => (
                      <span key={c.id} className="badge" style={{ background: "rgba(255, 159, 10, 0.1)", color: "#ffb340", borderColor: "rgba(255, 159, 10, 0.2)", fontSize: "0.65rem" }}>
                        📁 {c.name}
                      </span>
                    ))}

                    {img.tags && img.tags.slice(0, 3).map((t: any) => (
                      <span key={t.id} className="badge" style={{ background: "rgba(163, 114, 253, 0.1)", color: "#b98cff", borderColor: "rgba(163, 114, 253, 0.2)", fontSize: "0.65rem" }}>
                        🏷️ {t.name}
                      </span>
                    ))}
                    {img.tags && img.tags.length > 3 && (
                      <span className="badge" style={{ background: "rgba(255, 255, 255, 0.05)", color: "var(--text-muted)", borderColor: "rgba(255, 255, 255, 0.1)", fontSize: "0.65rem" }} title={img.tags.slice(3).map((t: any) => t.name).join(", ")}>
                        +{img.tags.length - 3}
                      </span>
                    )}

                    {img.characters && img.characters.slice(0, 2).map((c: string, idx: number) => (
                      <span key={idx} className="badge" style={{ background: "rgba(52, 168, 83, 0.1)", color: "#5cd37e", borderColor: "rgba(52, 168, 83, 0.2)", fontSize: "0.65rem" }}>
                        👤 {c}
                      </span>
                    ))}

                    {img.franchises && img.franchises.slice(0, 1).map((f: string, idx: number) => (
                      <span key={idx} className="badge" style={{ background: "rgba(26, 115, 232, 0.1)", color: "#8ab4f8", borderColor: "rgba(26, 115, 232, 0.2)", fontSize: "0.65rem" }}>
                        🎬 {f}
                      </span>
                    ))}
                  </div>

                  {/* Individual actions */}
                  <div style={{ display: "flex", gap: "6px", marginTop: "12px" }}>
                    <button
                      onClick={() => handleStartEdit(img)}
                      className="btn-secondary"
                      style={{ flex: 1, padding: "5px 10px", fontSize: "0.8rem", cursor: "pointer", borderRadius: "6px" }}
                    >
                      Edit
                    </button>
                    
                    <a
                      href={img.url}
                      download={img.file_name}
                      onClick={() => trackInteraction(img, "download")}
                      className="btn-secondary"
                      style={{ padding: "5px 10px", fontSize: "0.8rem", display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none", borderRadius: "6px" }}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Download wallpaper"
                    >
                      📥
                    </a>

                    <button
                      onClick={() => deleteImage(img.name)}
                      className="btn-danger"
                      style={{ flex: 1, padding: "5px 10px", fontSize: "0.8rem", cursor: "pointer", borderRadius: "6px", color: "white", border: "none" }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {hasMore && (
          <div style={{ display: "flex", justifyContent: "center", margin: "2rem 0" }}>
            <button
              type="button"
              className="btn"
              onClick={() => fetchGallery(true)}
              disabled={loading}
            >
              {loading ? "Loading..." : "Load More Wallpapers"}
            </button>
          </div>
        )}

        {galleryImages.length === 0 && (
          <div style={{ textAlign: "center", padding: "3rem 0", color: "var(--text-muted)" }}>
            <h3>No wallpapers match your filters</h3>
            <p>Upload new files or clear filters to see your collection</p>
          </div>
        )}
      </div>

      {/* Analytics Section */}
      <div className="card" style={{ marginTop: "2rem" }}>
        <h2 style={{ margin: 0, marginBottom: "1rem" }}>User Reviews & Analytics</h2>
        <div style={{ display: "flex", gap: "2rem", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)", borderRadius: 8, padding: "1.5rem", marginBottom: "1.5rem" }}>
          <div>
            <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Average Rating</div>
            <div style={{ fontSize: "2.5rem", fontWeight: "bold", color: "var(--accent)", marginTop: "0.25rem" }}>
              {reviews.length > 0 ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1) : "0.0"}
              <span style={{ fontSize: "1.5rem", color: "var(--text-muted)" }}> / 5</span>
            </div>
          </div>
          <div>
            <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Total Reviews</div>
            <div style={{ fontSize: "2.5rem", fontWeight: "bold", marginTop: "0.25rem" }}>{reviews.length}</div>
          </div>
        </div>
        <div style={{ maxHeight: "350px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px", paddingRight: "6px" }}>
          {reviews.map((r) => (
            <div key={r.id} style={{ background: "rgba(255,255,255,0.02)", border: "1px solid var(--border)", borderRadius: 8, padding: "12px 16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <strong style={{ fontSize: "0.95rem" }}>{r.reviewer_name}</strong>
                <span style={{ color: "#ff9f0a", fontWeight: "bold", fontSize: "0.9rem" }}>{"★".repeat(r.rating) + "☆".repeat(5 - r.rating)}</span>
              </div>
              <p style={{ margin: 0, fontSize: "0.9rem" }}>{r.comment || <em>No comment</em>}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Floating Bulk Edit Action Bar */}
      {selectedImageIds.length > 0 && (
        <div 
          className="bulk-actions-bar"
          style={{
            position: "fixed",
            bottom: "24px",
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(18, 20, 29, 0.94)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            border: "1px solid rgba(99, 102, 241, 0.35)",
            borderRadius: "16px",
            padding: "16px 24px",
            boxShadow: "0 12px 40px rgba(0, 0, 0, 0.6), 0 0 25px rgba(99, 102, 241, 0.25)",
            zIndex: 1000,
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            width: "92%",
            maxWidth: "780px"
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span className="badge" style={{ background: "linear-gradient(135deg, #6366f1, #a855f7)", color: "white", padding: "4px 12px", borderRadius: "12px", fontSize: "0.85rem", fontWeight: 700 }}>
                {selectedImageIds.length} Selected
              </span>
              <span style={{ fontSize: "0.88rem", color: "var(--text-muted)" }}>
                Assign multiple collections &amp; tags to all selected wallpapers
              </span>
            </div>

            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              {/* Add / Replace mode toggle */}
              <div style={{ display: "flex", background: "rgba(0,0,0,0.3)", border: "1px solid var(--border)", borderRadius: "8px", overflow: "hidden" }}>
                <button
                  type="button"
                  onClick={() => setBulkMode("add")}
                  style={{
                    padding: "6px 14px",
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    border: "none",
                    cursor: "pointer",
                    background: bulkMode === "add" ? "rgba(99, 102, 241, 0.4)" : "transparent",
                    color: bulkMode === "add" ? "white" : "var(--text-muted)",
                    transition: "all 0.2s"
                  }}
                >
                  ➕ Add
                </button>
                <button
                  type="button"
                  onClick={() => setBulkMode("replace")}
                  style={{
                    padding: "6px 14px",
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    border: "none",
                    cursor: "pointer",
                    background: bulkMode === "replace" ? "rgba(239, 68, 68, 0.3)" : "transparent",
                    color: bulkMode === "replace" ? "#fca5a5" : "var(--text-muted)",
                    transition: "all 0.2s"
                  }}
                >
                  🔄 Replace
                </button>
              </div>
              <button 
                type="button" 
                className="btn" 
                onClick={handleApplyBulkUpdate} 
                disabled={loading}
                style={{
                  background: "linear-gradient(135deg, #6366f1 0%, #a855f7 100%)",
                  color: "white",
                  border: "none",
                  padding: "8px 18px",
                  borderRadius: "8px",
                  fontWeight: 600,
                  fontSize: "0.85rem",
                  cursor: "pointer"
                }}
              >
                {loading ? "Applying..." : "✨ Apply to All"}
              </button>
              <button 
                type="button" 
                className="btn-secondary" 
                onClick={() => { setSelectedImageIds([]); setBulkCollectionIds([]); setBulkTags([]); setBulkMode("add"); }}
                style={{
                  background: "rgba(255, 255, 255, 0.08)",
                  color: "var(--text-muted)",
                  border: "1px solid var(--border)",
                  padding: "8px 14px",
                  borderRadius: "8px",
                  fontSize: "0.85rem",
                  cursor: "pointer"
                }}
              >
                Cancel
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <select value={bulkPrimaryCategory} onChange={(e) => setBulkPrimaryCategory(e.target.value)} style={{ fontSize: "0.78rem", padding: "5px 8px", borderRadius: "6px", background: "rgba(0,0,0,0.35)", color: "white", border: "1px solid var(--border)" }}>
              <option value="">Set Primary Category (Optional)</option>
              {["Nature","Minimal","Elegant","Cyberpunk","Anime","Gaming","Space","Architecture","Abstract","Technology","Automotive","Photography"].map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <select value={bulkQuality} onChange={(e) => setBulkQuality(e.target.value)} style={{ fontSize: "0.78rem", padding: "5px 8px", borderRadius: "6px", background: "rgba(0,0,0,0.35)", color: "white", border: "1px solid var(--border)" }}>
              <option value="">Set Quality (Optional)</option>
              <option value="4K">4K</option>
              <option value="1440p">1440p</option>
              <option value="1080p">1080p</option>
            </select>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            {/* Multi-Collection Checkboxes */}
            <div style={{ background: "rgba(0,0,0,0.3)", border: "1px solid var(--border)", borderRadius: "8px", padding: "10px" }}>
              <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "#ffb340", marginBottom: "6px" }}>
                📁 Multi-Assign Collections ({bulkCollectionIds.length})
              </div>
              <input
                type="text"
                placeholder="🔍 Search collections..."
                value={colSearchBulk}
                onChange={(e) => setColSearchBulk(e.target.value)}
                style={{
                  width: "100%",
                  padding: "4px 8px",
                  borderRadius: "4px",
                  border: "1px solid var(--border)",
                  background: "rgba(0,0,0,0.2)",
                  color: "white",
                  fontSize: "0.78rem",
                  marginBottom: "0.5rem",
                }}
              />
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", maxHeight: "80px", overflowY: "auto" }}>
                {collections
                  .filter((col) =>
                    col.name.toLowerCase().includes(colSearchBulk.toLowerCase()) ||
                    bulkCollectionIds.includes(col.id)
                  )
                  .map((col) => (
                    <label key={col.id} style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.78rem", cursor: "pointer", background: bulkCollectionIds.includes(col.id) ? "rgba(255, 179, 64, 0.2)" : "rgba(255, 255, 255, 0.04)", padding: "3px 8px", borderRadius: "4px", border: bulkCollectionIds.includes(col.id) ? "1px solid #ffb340" : "1px solid transparent", color: bulkCollectionIds.includes(col.id) ? "#ffca75" : "var(--text-muted)" }}>
                      <input
                        type="checkbox"
                        checked={bulkCollectionIds.includes(col.id)}
                        onChange={() => {
                          setBulkCollectionIds((prev) =>
                            prev.includes(col.id) ? prev.filter((id) => id !== col.id) : [...prev, col.id]
                          );
                        }}
                        style={{ width: 12, height: 12, accentColor: "#ffb340" }}
                      />
                      <span>{col.name}</span>
                    </label>
                  ))}
              </div>
            </div>

            {/* Multi-Tag Selector */}
            <div style={{ background: "rgba(0,0,0,0.3)", border: "1px solid var(--border)", borderRadius: "8px", padding: "10px" }}>
              <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "#b98cff", marginBottom: "6px" }}>
                🏷️ Multi-Assign Tags ({bulkTags.length})
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", maxHeight: "80px", overflowY: "auto" }}>
                {tags.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`tag-chip ${bulkTags.includes(t.id) ? "active" : ""}`}
                    onClick={() => setBulkTags((prev) => prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id])}
                    style={{
                      padding: "2px 8px",
                      fontSize: "0.75rem",
                      borderRadius: "4px",
                      background: bulkTags.includes(t.id) ? "rgba(168, 85, 247, 0.25)" : "rgba(255, 255, 255, 0.04)",
                      border: bulkTags.includes(t.id) ? "1px solid #a855f7" : "1px solid transparent",
                      color: bulkTags.includes(t.id) ? "#d8b4fe" : "var(--text-muted)",
                      cursor: "pointer"
                    }}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Resolution Wallpaper Preview Modal */}
      {previewWallpaper && (
        <div
          style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}
          onClick={() => setPreviewWallpaper(null)}
        >
          <div
            style={{ width: "90%", maxWidth: "1000px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "12px", padding: "1.5rem", position: "relative" }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setPreviewWallpaper(null)}
              style={{ position: "absolute", top: "1rem", right: "1rem", background: "rgba(0,0,0,0.6)", color: "white", border: "none", fontSize: "1.2rem", width: "36px", height: "36px", borderRadius: "50%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
            >
              ✕
            </button>
            <OptimizedImage
              src={previewWallpaper.url}
              alt={previewWallpaper.title || previewWallpaper.name}
              style={{ width: "100%", height: "65vh", borderRadius: 8 }}
              fill
              sizes="(max-width: 1200px) 100vw, 1200px"
              objectFit="contain"
              primaryColor={previewWallpaper.primary_color}
              showPreviews={showPreviews}
            />
            <div style={{ marginTop: "1rem" }}>
              <h3 style={{ margin: "0 0 0.5rem 0" }}>{previewWallpaper.title || previewWallpaper.file_name}</h3>
              <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>{previewWallpaper.description || "No description available."}</p>
            </div>
          </div>
        </div>
      )}

      {/* Individual Wallpaper Edit Modal */}
      {editingWallpaper && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div className="card" style={{ width: "100%", maxWidth: "600px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "12px", padding: "1.5rem 2rem", position: "relative", margin: 0, maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ marginTop: 0, marginBottom: "1rem" }}>Edit Wallpaper Metadata</h3>
            
            <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "1rem", wordBreak: "break-all" }}>
              File: {editingWallpaper.file_name || editingWallpaper.name}
            </p>

            <div className="form-group">
              <label>Title</label>
              <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            </div>

            <div className="form-group">
              <label>Primary Category</label>
              <select value={editCategoryId} onChange={(e) => setEditCategoryId(e.target.value)}>
                <option value="">Auto-Infer From Collections &amp; Tags</option>
                {["Nature","Minimal","Elegant","Cyberpunk","Anime","Gaming","Space","Architecture","Abstract","Technology","Automotive","Photography"].map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Description</label>
              <textarea value={editDescription} onChange={(e) => setEditDescription(e.target.value)} rows={2} style={{ resize: "vertical" }} />
            </div>



            {/* Many-to-many Collection selection checkboxes */}
            <div className="form-group">
              <label style={{ fontWeight: "bold", display: "block", marginBottom: "8px" }}>Assigned Collections (Multi-Select)</label>
              <input
                type="text"
                placeholder="🔍 Search collections..."
                value={colSearchEdit}
                onChange={(e) => setColSearchEdit(e.target.value)}
                style={{
                  width: "100%",
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: "1px solid var(--border)",
                  background: "rgba(0,0,0,0.2)",
                  color: "white",
                  fontSize: "0.85rem",
                  marginBottom: "0.5rem",
                }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: "8px", maxHeight: "120px", overflowY: "auto", border: "1px solid var(--border)", padding: "10px", borderRadius: "6px", background: "rgba(0,0,0,0.1)" }}>
                {collections
                  .filter((col) =>
                    col.name.toLowerCase().includes(colSearchEdit.toLowerCase()) ||
                    editCollectionIds.includes(col.id)
                  )
                  .map((col) => (
                    <label key={col.id} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.85rem", cursor: "pointer" }}>
                      <input type="checkbox" checked={editCollectionIds.includes(col.id)} onChange={() => toggleCollectionEditCheckbox(col.id)} style={{ width: 14, height: 14 }} />
                      <span>{col.name}</span>
                    </label>
                  ))}
              </div>
            </div>

            {/* Tags checkboxes */}
            <div className="form-group">
              <label>Tags Selection</label>
              <input type="text" placeholder="🔍 Search tags..." value={tagSearchEdit} onChange={(e) => setTagSearchEdit(e.target.value)} style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", border: "1px solid var(--border)", background: "rgba(0,0,0,0.2)", color: "white", fontSize: "0.85rem", marginBottom: "0.5rem" }} />
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", padding: "8px", border: "1px solid var(--border)", borderRadius: 6, background: "rgba(0,0,0,0.15)", maxHeight: "100px", overflowY: "auto" }}>
                {tags
                  .filter((t) => t.name.toLowerCase().includes(tagSearchEdit.toLowerCase()) || editTags.includes(t.id))
                  .map((t) => (
                    <button key={t.id} type="button" className={`tag-chip ${editTags.includes(t.id) ? "active" : ""}`} onClick={() => setEditTags((prev) => prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id])} style={{ padding: "2px 8px", fontSize: "0.75rem" }}>
                      {t.name}
                    </button>
                  ))}
              </div>
            </div>

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "1.5rem" }}>
              <button type="button" className="btn-secondary" onClick={() => setEditingWallpaper(null)} disabled={loading}>Cancel</button>
              <button type="button" className="btn" onClick={handleSaveEdit} disabled={loading}>{loading ? "Saving..." : "Save Changes"}</button>
            </div>
          </div>
        </div>
      )}
      <style dangerouslySetInnerHTML={{__html: `
        .tags-filter-list::-webkit-scrollbar,
        .recommendations-grid::-webkit-scrollbar,
        .release-notes-box::-webkit-scrollbar {
          width: 5px;
          height: 5px;
        }
        .tags-filter-list::-webkit-scrollbar-thumb,
        .recommendations-grid::-webkit-scrollbar-thumb,
        .release-notes-box::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.15);
          border-radius: 4px;
        }
      `}} />
    </div>
  );
}
