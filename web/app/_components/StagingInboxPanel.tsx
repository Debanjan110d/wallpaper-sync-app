"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { CURATED_CATEGORIES } from "@/utils/collectionHelpers";
import { EnhancePreset, normalizeRotation, renderRotatedImageFile, RotationDegrees } from "@/utils/imageRotate";

interface StagedInboxItem {
  id: string;
  originalName: string;
  stagingPath: string;
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  needsRotation: boolean;
  isDuplicate?: boolean;
  existingWallpaperId?: string;
  source: string;
  note?: string;
  createdAt: string;
}

interface StagingInboxPanelProps {
  collections: any[];
  tags: any[];
  onPublished: () => void;
  onCreateCollection: (name: string) => Promise<number | null>;
}

function formatSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function StagingInboxPanel({
  collections,
  tags,
  onPublished,
  onCreateCollection,
}: StagingInboxPanelProps) {
  const [items, setItems] = useState<StagedInboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [rotations, setRotations] = useState<Record<string, RotationDegrees>>({});
  const [crops16x9, setCrops16x9] = useState<Record<string, boolean>>({});
  const [titleEdits, setTitleEdits] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Batch metadata controls
  const [primaryCategory, setPrimaryCategory] = useState("");
  const [selectedCols, setSelectedCols] = useState<number[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [colSearch, setColSearch] = useState("");
  const [tagSearch, setTagSearch] = useState("");
  const [quickTagsText, setQuickTagsText] = useState("");
  const [keepMetadata, setKeepMetadata] = useState(true);
  const [enhancePreset, setEnhancePreset] = useState<EnhancePreset>("off");
  const [newColName, setNewColName] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState("");
  const [statusTone, setStatusTone] = useState<"info" | "success" | "error">("info");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = useCallback((msg: string, tone: "info" | "success" | "error" = "info") => {
    setStatusMsg(msg);
    setStatusTone(tone);
  }, []);

  const fetchInbox = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/inbox");
      if (res.ok) {
        const data = await res.json();
        const list: StagedInboxItem[] = Array.isArray(data.items) ? data.items : [];
        setItems(list);
      }
    } catch {
      showNotice("Could not reach Staging Inbox API.", "error");
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    fetchInbox();
  }, [fetchInbox]);

  const handleClipboardOrDrop = useCallback(
    async (fileList: File[], source: "clipboard" | "desktop") => {
      const images = fileList.filter((f) => f.type.startsWith("image/"));
      if (images.length === 0) return;

      showNotice(`Staging ${images.length} image(s) to Inbox...`, "info");
      let ok = 0;
      let dupes = 0;
      let failed = 0;
      let lastErr = "";

      for (let i = 0; i < images.length; i++) {
        const file = images[i];
        const fd = new FormData();
        fd.append("file", file);
        fd.append("source", source);
        try {
          const res = await fetch("/api/inbox", { method: "POST", body: fd });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            ok++;
            if (data?.item?.isDuplicate) dupes++;
          } else {
            failed++;
            lastErr = data?.error || `HTTP ${res.status}`;
          }
        } catch (err: any) {
          failed++;
          lastErr = err?.message || "Network error";
        }
      }

      if (failed > 0) {
        showNotice(
          `Staged ${ok}, failed ${failed}${lastErr ? ` (${lastErr})` : ""}.`,
          ok > 0 ? "info" : "error"
        );
      } else if (dupes > 0) {
        showNotice(`Staged ${ok} image(s) (${dupes} already exist in library).`, "info");
      } else {
        showNotice(`Staged ${ok} image(s) from ${source}. Ready to rotate & publish!`, "success");
      }
      await fetchInbox();
    },
    [fetchInbox, showNotice]
  );

  // Global Ctrl+V clipboard image paste right inside PC Studio
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
        return;
      }
      const pasted = Array.from(e.clipboardData?.files || []).filter((f) =>
        f.type.startsWith("image/")
      );
      if (pasted.length > 0) {
        e.preventDefault();
        handleClipboardOrDrop(pasted, "clipboard");
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleClipboardOrDrop]);

  const rotateCard = (id: string, delta: number) => {
    setRotations((prev) => ({
      ...prev,
      [id]: normalizeRotation((prev[id] || 0) + delta),
    }));
  };

  const resetCardTransform = (id: string) => {
    setRotations((prev) => ({ ...prev, [id]: 0 }));
    setCrops16x9((prev) => ({ ...prev, [id]: false }));
  };

  const autoRotateAllSideways = (deg: RotationDegrees) => {
    let count = 0;
    setRotations((prev) => {
      const next = { ...prev };
      for (const item of items) {
        if (item.height > item.width) {
          next[item.id] = deg;
          count++;
        }
      }
      return next;
    });
    showNotice(
      count > 0
        ? `Applied ${deg === 270 ? "-90°" : "+90°"} rotation preview to ${count} vertical image(s).`
        : "No vertical images waiting in Inbox.",
      "info"
    );
  };

  const autoCropAllPortrait = () => {
    let count = 0;
    setCrops16x9((prev) => {
      const next = { ...prev };
      for (const item of items) {
        const deg = rotations[item.id] || 0;
        const swapped = deg === 90 || deg === 270;
        const effW = swapped ? item.height : item.width;
        const effH = swapped ? item.width : item.height;
        if (effW / Math.max(1, effH) < 1.55) {
          next[item.id] = true;
          count++;
        }
      }
      return next;
    });
    showNotice(
      count > 0
        ? `Enabled 16:9 center-crop on ${count} non-widescreen image(s).`
        : "All queued items are already widescreen.",
      "info"
    );
  };

  const copyMobileInboxUrl = async () => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/inbox`;
    try {
      await navigator.clipboard.writeText(url);
      showNotice(`Copied ${url} — open it on your phone and Add to Home Screen!`, "success");
    } catch {
      showNotice(`Mobile link: ${url}`, "info");
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDiscard = async (idsToDiscard: string[]) => {
    if (idsToDiscard.length === 0) return;
    const res = await fetch("/api/inbox", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: idsToDiscard }),
    });
    if (res.ok) {
      setSelectedIds((prev) => prev.filter((x) => !idsToDiscard.includes(x)));
      showNotice(`Discarded ${idsToDiscard.length} staged item(s).`, "info");
      await fetchInbox();
    } else {
      showNotice("Failed discarding staged item(s).", "error");
    }
  };

  const handlePublishSelected = async () => {
    const targets = selectedIds.length > 0 ? selectedIds : items.map((i) => i.id);
    if (targets.length === 0) return;

    setPublishing(true);
    setPublishProgress(0);
    showNotice(`Publishing ${targets.length} item(s)...`, "info");

    const tagNames = quickTagsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    let okCount = 0;
    let dupCount = 0;
    let failCount = 0;
    let lastError = "";

    for (let i = 0; i < targets.length; i++) {
      const id = targets[i];
      const item = items.find((x) => x.id === id);
      if (!item) continue;

      const deg = rotations[id] || 0;
      const shouldCrop = !!crops16x9[id];
      const titleOverride = (titleEdits[id] ?? item.note ?? "").trim();
      showNotice(`Publishing ${i + 1}/${targets.length}: ${item.originalName}...`, "info");

      try {
        let res: Response;
        if (deg !== 0 || shouldCrop || enhancePreset !== "off") {
          const imgUrl = `/api/inbox?file=${encodeURIComponent(item.stagingPath)}`;
          const transformedFile = await renderRotatedImageFile(
            imgUrl,
            item.originalName,
            deg,
            item.mimeType || "image/jpeg",
            shouldCrop,
            enhancePreset
          );
          const fd = new FormData();
          fd.append("id", id);
          fd.append("file", transformedFile);
          fd.append("collection_ids", JSON.stringify(selectedCols));
          fd.append("tag_ids", JSON.stringify(selectedTagIds));
          fd.append("tag_names", JSON.stringify(tagNames));
          if (primaryCategory) fd.append("primary_category", primaryCategory);
          if (titleOverride) fd.append("title", titleOverride);

          res = await fetch("/api/inbox", { method: "PATCH", body: fd });
        } else {
          res = await fetch("/api/inbox", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ids: [id],
              collection_ids: selectedCols,
              tag_ids: selectedTagIds,
              tag_names: tagNames,
              primary_category: primaryCategory,
              title: titleOverride,
            }),
          });
        }

        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          okCount += Number(data.publishedCount || 0);
          dupCount += Number(data.duplicateCount || 0);
          if (Number(data.failedCount || 0) > 0) {
            failCount += Number(data.failedCount);
            const firstErr = (data.results || []).find((r: any) => r.status === "failed");
            if (firstErr?.error) lastError = firstErr.error;
          }
        } else {
          failCount++;
          lastError = data?.error || `HTTP ${res.status}`;
        }
      } catch (err: any) {
        failCount++;
        lastError = err?.message || "Transform/upload failed";
      }
      setPublishProgress(Math.round(((i + 1) / targets.length) * 100));
    }

    setPublishing(false);
    setSelectedIds([]);
    if (!keepMetadata) {
      setPrimaryCategory("");
      setSelectedCols([]);
      setSelectedTagIds([]);
      setQuickTagsText("");
    }
    const parts = [];
    if (okCount > 0) parts.push(`${okCount} published`);
    if (dupCount > 0) parts.push(`${dupCount} duplicate(s) cleaned`);
    if (failCount > 0) parts.push(`${failCount} failed${lastError ? ` (${lastError})` : ""}`);
    showNotice(parts.join(" · ") || "Done.", failCount > 0 ? "error" : "success");

    await fetchInbox();
    onPublished();
  };

  const filteredCols = collections.filter((c) =>
    !colSearch.trim() || String(c.name || "").toLowerCase().includes(colSearch.trim().toLowerCase())
  );
  const filteredTags = tags.filter((t) =>
    !tagSearch.trim() || String(t.name || "").toLowerCase().includes(tagSearch.trim().toLowerCase())
  );

  const toneStyle =
    statusTone === "error"
      ? { background: "rgba(239, 68, 68, 0.14)", border: "1px solid rgba(239, 68, 68, 0.4)", color: "#fca5a5" }
      : statusTone === "success"
        ? { background: "rgba(16, 185, 129, 0.14)", border: "1px solid rgba(16, 185, 129, 0.35)", color: "#6ee7b7" }
        : { background: "rgba(232, 155, 91, 0.12)", border: "1px solid rgba(232, 155, 91, 0.3)", color: "#fde68a" };

  return (
    <section
      className="card"
      style={{
        marginBottom: "2rem",
        padding: "1.5rem",
        border: isDragging ? "2px dashed #E89B5B" : "1px solid rgba(232, 155, 91, 0.35)",
        transition: "border-color 0.15s ease",
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          handleClipboardOrDrop(Array.from(e.dataTransfer.files), "desktop");
        }
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          marginBottom: "1rem",
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: "1.15rem" }}>
            Instagram &amp; Quick-Drop Staging Inbox ({items.length})
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--text-muted)" }}>
            Drop files, press <strong>Ctrl+V</strong> to paste images directly from Instagram/browser, or share via phone at <code>/inbox</code>. Rotate sideways shots or crop to 16:9, then batch-publish once.
          </p>
        </div>

        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: "0.78rem" }}
            onClick={() => fileInputRef.current?.click()}
          >
            + Add Files
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: "none" }}
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = "";
              if (files.length) handleClipboardOrDrop(files, "desktop");
            }}
          />
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: "0.78rem" }}
            onClick={copyMobileInboxUrl}
          >
            Copy Phone Link
          </button>
          <Link
            href="/inbox"
            className="btn-secondary"
            style={{
              padding: "6px 10px",
              fontSize: "0.78rem",
              borderRadius: "6px",
              textDecoration: "none",
            }}
          >
            Open /inbox
          </Link>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: "0.78rem" }}
            onClick={() => autoRotateAllSideways(270)}
            disabled={items.length === 0}
            title="Rotate all vertical images counter-clockwise (-90°)"
          >
            Rotate Vertical ↺90°
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: "0.78rem" }}
            onClick={() => autoRotateAllSideways(90)}
            disabled={items.length === 0}
            title="Rotate all vertical images clockwise (+90°)"
          >
            Rotate Vertical ↻90°
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: "0.78rem" }}
            onClick={autoCropAllPortrait}
            disabled={items.length === 0}
            title="Center-crop non-widescreen shots to 16:9"
          >
            Crop All 16:9
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: "0.78rem" }}
            onClick={() =>
              setSelectedIds((prev) =>
                prev.length === items.length ? [] : items.map((i) => i.id)
              )
            }
            disabled={items.length === 0}
          >
            {selectedIds.length === items.length && items.length > 0
              ? "Clear Selection"
              : "Select All"}
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "6px 10px", fontSize: "0.78rem" }}
            onClick={fetchInbox}
          >
            Refresh
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          style={{
            marginBottom: "12px",
            padding: "8px 12px",
            borderRadius: "6px",
            fontSize: "0.84rem",
            ...toneStyle,
          }}
        >
          {statusMsg}
          {publishing && (
            <div
              style={{
                marginTop: "6px",
                height: "4px",
                borderRadius: "999px",
                background: "rgba(255,255,255,0.12)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${publishProgress}%`,
                  height: "100%",
                  background: "#E89B5B",
                  transition: "width 0.2s ease",
                }}
              />
            </div>
          )}
        </div>
      )}

      {loading ? (
        <p style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>
          Checking staging inbox...
        </p>
      ) : items.length === 0 ? (
        <div
          style={{
            padding: "24px",
            borderRadius: "8px",
            border: "1px dashed var(--border)",
            textAlign: "center",
            color: "var(--text-muted)",
            fontSize: "0.88rem",
            lineHeight: 1.6,
          }}
        >
          Staging Inbox is empty. Press <strong>Ctrl+V</strong> with a copied Instagram image, drag files here, or open{" "}
          <Link href="/inbox" style={{ color: "var(--primary)" }}>/inbox</Link> on your phone.
        </div>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
              gap: "12px",
              marginBottom: "16px",
            }}
          >
            {items.map((item) => {
              const deg = rotations[item.id] || 0;
              const isCropped = !!crops16x9[item.id];
              const isSelected = selectedIds.includes(item.id);
              const swapped = deg === 90 || deg === 270;
              const effW = swapped ? item.height : item.width;
              const effH = swapped ? item.width : item.height;
              const isReadyLandscape = effW >= effH || isCropped;

              return (
                <div
                  key={item.id}
                  style={{
                    borderRadius: "10px",
                    border: item.isDuplicate
                      ? "1px solid rgba(248, 113, 113, 0.7)"
                      : isSelected
                        ? "2px solid #E89B5B"
                        : "1px solid var(--border)",
                    background: "rgba(0,0,0,0.22)",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div
                    onClick={() => toggleSelect(item.id)}
                    style={{
                      position: "relative",
                      aspectRatio: "16 / 9",
                      background: "#0b0d12",
                      overflow: "hidden",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/inbox?file=${encodeURIComponent(item.stagingPath)}`}
                      alt={item.originalName}
                      style={{
                        width: isCropped ? "100%" : undefined,
                        height: isCropped ? "100%" : undefined,
                        maxWidth: "100%",
                        maxHeight: "100%",
                        objectFit: isCropped ? "cover" : "contain",
                        transform: `rotate(${deg}deg)`,
                        filter:
                          enhancePreset === "crisp"
                            ? "contrast(1.06) saturate(1.06)"
                            : enhancePreset === "vivid"
                              ? "contrast(1.1) saturate(1.18)"
                              : undefined,
                        transition: "transform 0.15s ease, filter 0.15s ease",
                      }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        top: "6px",
                        left: "6px",
                        fontSize: "0.66rem",
                        fontWeight: 700,
                        padding: "2px 6px",
                        borderRadius: "4px",
                        background: isReadyLandscape
                          ? "rgba(16, 185, 129, 0.9)"
                          : "rgba(245, 158, 11, 0.92)",
                        color: "#090a0d",
                      }}
                    >
                      {effW}x{effH} {isCropped ? "16:9 Crop" : isReadyLandscape ? "Landscape" : "Sideways"}
                    </span>
                    {item.isDuplicate && (
                      <span
                        style={{
                          position: "absolute",
                          bottom: "6px",
                          left: "6px",
                          fontSize: "0.65rem",
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: "4px",
                          background: "rgba(239, 68, 68, 0.92)",
                          color: "#fff",
                        }}
                      >
                        Already in Library
                      </span>
                    )}
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(item.id)}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: "absolute",
                        top: "6px",
                        right: "6px",
                        width: "16px",
                        height: "16px",
                      }}
                    />
                  </div>

                  <div style={{ padding: "8px 10px", fontSize: "0.76rem", display: "flex", flexDirection: "column", gap: "6px" }}>
                    <input
                      type="text"
                      placeholder={item.originalName}
                      value={titleEdits[item.id] ?? item.note ?? ""}
                      onChange={(e) =>
                        setTitleEdits((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      style={{
                        width: "100%",
                        padding: "4px 6px",
                        fontSize: "0.75rem",
                        borderRadius: "4px",
                        border: "1px solid var(--border)",
                        background: "rgba(255,255,255,0.04)",
                        color: "var(--foreground)",
                      }}
                      title="Optional clean wallpaper title"
                    />
                    <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-muted)", fontSize: "0.68rem" }}>
                      <span>{item.source}</span>
                      <span>{formatSize(item.fileSize)}</span>
                    </div>
                    <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "3px 6px", fontSize: "0.7rem" }}
                        onClick={() => rotateCard(item.id, -90)}
                      >
                        ↺90°
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "3px 6px", fontSize: "0.7rem" }}
                        onClick={() => rotateCard(item.id, 90)}
                      >
                        ↻90°
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "3px 6px", fontSize: "0.7rem" }}
                        onClick={() => rotateCard(item.id, 180)}
                      >
                        180°
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{
                          padding: "3px 6px",
                          fontSize: "0.7rem",
                          borderColor: isCropped ? "#E89B5B" : undefined,
                          color: isCropped ? "#E89B5B" : undefined,
                        }}
                        onClick={() =>
                          setCrops16x9((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                      >
                        16:9
                      </button>
                      {(deg !== 0 || isCropped) && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "3px 6px", fontSize: "0.7rem" }}
                          onClick={() => resetCardTransform(item.id)}
                        >
                          Reset
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{
                          marginLeft: "auto",
                          padding: "3px 6px",
                          fontSize: "0.7rem",
                          color: "#fca5a5",
                        }}
                        onClick={() => handleDiscard([item.id])}
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Batch Tagging & Publish Bar */}
          <div
            style={{
              padding: "14px",
              borderRadius: "8px",
              border: "1px solid var(--border)",
              background: "rgba(255,255,255,0.02)",
              display: "grid",
              gap: "12px",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "10px",
              }}
            >
              <div>
                <label style={{ display: "block", fontSize: "0.76rem", color: "var(--text-muted)", marginBottom: "4px" }}>
                  Primary Category
                </label>
                <select
                  value={primaryCategory}
                  onChange={(e) => setPrimaryCategory(e.target.value)}
                  style={{ width: "100%", padding: "7px 10px" }}
                >
                  <option value="">Auto-infer / Unset</option>
                  {CURATED_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.76rem", color: "var(--text-muted)", marginBottom: "4px" }}>
                  Pre-Publish Enhance (IG / Soft Shots)
                </label>
                <select
                  value={enhancePreset}
                  onChange={(e) => setEnhancePreset(e.target.value as EnhancePreset)}
                  style={{ width: "100%", padding: "7px 10px" }}
                >
                  <option value="off">Off (Original Pixels)</option>
                  <option value="crisp">Crisp IG (Luma Sharpen + Micro-Contrast)</option>
                  <option value="vivid">Vivid (Vibrance + Punchy Contrast)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.76rem", color: "var(--text-muted)", marginBottom: "4px" }}>
                  Quick Comma Tags (auto-creates missing)
                </label>
                <input
                  type="text"
                  placeholder="e.g. solo leveling, dark, 4k"
                  value={quickTagsText}
                  onChange={(e) => setQuickTagsText(e.target.value)}
                  style={{ width: "100%", padding: "7px 10px" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.76rem", color: "var(--text-muted)", marginBottom: "4px" }}>
                  New Collection (optional)
                </label>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    type="text"
                    placeholder="Collection name"
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    style={{ flex: 1, padding: "7px 10px" }}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "6px 10px", fontSize: "0.78rem" }}
                    onClick={async () => {
                      if (!newColName.trim()) return;
                      const createdId = await onCreateCollection(newColName.trim());
                      if (createdId) {
                        setSelectedCols((prev) => [...prev, createdId]);
                        setNewColName("");
                      }
                    }}
                  >
                    + Add
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                  Collections ({filteredCols.length}/{collections.length}):
                </span>
                <input
                  type="text"
                  placeholder="Filter collections..."
                  value={colSearch}
                  onChange={(e) => setColSearch(e.target.value)}
                  style={{ padding: "3px 8px", fontSize: "0.74rem", width: "160px" }}
                />
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", maxHeight: "88px", overflowY: "auto" }}>
                {filteredCols.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() =>
                      setSelectedCols((prev) =>
                        prev.includes(col.id) ? prev.filter((x) => x !== col.id) : [...prev, col.id]
                      )
                    }
                    className={`tag-chip ${selectedCols.includes(col.id) ? "active" : ""}`}
                    style={{ fontSize: "0.74rem" }}
                  >
                    {col.name}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                  Tags ({filteredTags.length}/{tags.length}):
                </span>
                <input
                  type="text"
                  placeholder="Filter tags..."
                  value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)}
                  style={{ padding: "3px 8px", fontSize: "0.74rem", width: "160px" }}
                />
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", maxHeight: "88px", overflowY: "auto" }}>
                {filteredTags.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setSelectedTagIds((prev) =>
                        prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                      )
                    }
                    className={`tag-chip ${selectedTagIds.includes(t.id) ? "active" : ""}`}
                    style={{ fontSize: "0.74rem" }}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.82rem", color: "var(--text-muted)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={keepMetadata}
                  onChange={(e) => setKeepMetadata(e.target.checked)}
                />
                <span>Keep category/collections/tags for next batch</span>
              </label>

              <div style={{ display: "flex", gap: "8px" }}>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ color: "#fca5a5" }}
                    onClick={() => handleDiscard(selectedIds)}
                    disabled={publishing}
                  >
                    Discard ({selectedIds.length})
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  onClick={handlePublishSelected}
                  disabled={publishing || items.length === 0}
                >
                  {publishing
                    ? `Publishing (${publishProgress}%)...`
                    : selectedIds.length > 0
                      ? `Approve & Publish (${selectedIds.length})`
                      : `Approve & Publish All (${items.length})`}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
