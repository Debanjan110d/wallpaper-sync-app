"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";

interface StagedItem {
  id: string;
  originalName: string;
  stagingPath: string;
  fileSize?: number;
  width: number;
  height: number;
  needsRotation: boolean;
  isDuplicate?: boolean;
  note?: string;
  source: string;
  createdAt: string;
}

function formatSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MobileQuickInboxPage() {
  const [items, setItems] = useState<StagedItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [progressText, setProgressText] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [note, setNote] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadInbox = useCallback(async () => {
    try {
      const res = await fetch("/api/inbox");
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      // ignore offline transient
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  const queueFilesToInbox = useCallback(
    async (fileList: File[], source: "mobile" | "clipboard" | "desktop") => {
      const images = fileList.filter((f) => f.type.startsWith("image/"));
      if (images.length === 0) return;

      setUploading(true);
      setUploadPct(0);
      setStatusMsg(null);
      let okCount = 0;
      let dupCount = 0;
      let failCount = 0;
      let lastErr = "";

      for (let i = 0; i < images.length; i++) {
        const file = images[i];
        setProgressText(`Queuing ${i + 1} of ${images.length}: ${file.name}`);
        const fd = new FormData();
        fd.append("file", file);
        fd.append("source", source);
        if (note.trim()) fd.append("note", note.trim());

        try {
          const res = await fetch("/api/inbox", { method: "POST", body: fd });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            okCount++;
            if (data?.item?.isDuplicate) dupCount++;
          } else {
            failCount++;
            lastErr = data?.error || `HTTP ${res.status}`;
          }
        } catch (err: any) {
          failCount++;
          lastErr = err?.message || "Network error";
        }
        setUploadPct(Math.round(((i + 1) / images.length) * 100));
      }

      setUploading(false);
      setProgressText("");
      const parts = [`Queued ${okCount} image(s)`];
      if (dupCount > 0) parts.push(`${dupCount} already in library`);
      if (failCount > 0) parts.push(`${failCount} failed${lastErr ? ` (${lastErr})` : ""}`);
      setStatusMsg({
        text: parts.join(" · "),
        isError: failCount > 0 && okCount === 0,
      });
      await loadInbox();
    },
    [loadInbox, note]
  );

  // Allow Ctrl+V direct image paste on PC
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const pasted = Array.from(e.clipboardData?.files || []).filter((f) =>
        f.type.startsWith("image/")
      );
      if (pasted.length > 0) {
        e.preventDefault();
        queueFilesToInbox(pasted, "clipboard");
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [queueFilesToInbox]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (picked.length > 0) {
      const isTouch = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;
      await queueFilesToInbox(picked, isTouch ? "mobile" : "desktop");
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch("/api/inbox", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [id] }),
    });
    if (res.ok) {
      setItems((prev) => prev.filter((it) => it.id !== id));
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        maxWidth: "660px",
        margin: "0 auto",
        padding: "20px 16px 64px",
        color: "var(--foreground)",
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
          queueFilesToInbox(Array.from(e.dataTransfer.files), "desktop");
        }
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          marginBottom: "20px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "1.4rem", letterSpacing: "-0.02em" }}>
            Quick Capture Inbox
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "var(--text-muted)" }}>
            Send raw Instagram saves straight here — rotate, crop 16:9, tag &amp; publish later on PC.
          </p>
        </div>

        <Link
          href="/"
          style={{
            padding: "8px 14px",
            borderRadius: "8px",
            border: "1px solid var(--border)",
            background: "rgba(255,255,255,0.06)",
            color: "var(--foreground)",
            textDecoration: "none",
            fontSize: "0.85rem",
            fontWeight: 600,
          }}
        >
          Open PC Studio ({items.length})
        </Link>
      </header>

      <div
        className="card"
        style={{
          padding: "20px",
          marginBottom: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          border: isDragging ? "2px dashed #E89B5B" : undefined,
        }}
      >
        <input
          type="text"
          placeholder="Optional title / note (e.g. Solo Leveling, F1 Monza)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          style={{
            width: "100%",
            padding: "10px 12px",
            borderRadius: "8px",
            border: "1px solid var(--border)",
            background: "rgba(0,0,0,0.25)",
            color: "#fff",
            fontSize: "0.9rem",
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          style={{
            width: "100%",
            minHeight: "128px",
            borderRadius: "12px",
            border: "2px dashed rgba(232, 155, 91, 0.55)",
            background: "rgba(232, 155, 91, 0.08)",
            color: "#f4f4f5",
            fontSize: "1rem",
            fontWeight: 650,
            cursor: uploading ? "wait" : "pointer",
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
          }}
        >
          <span>
            {uploading
              ? progressText || "Uploading to Staging Inbox..."
              : "Tap to Pick Images (or Drop / Ctrl+V on PC)"}
          </span>
          {uploading && (
            <div style={{ width: "80%", height: "5px", borderRadius: "999px", background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
              <div style={{ width: `${uploadPct}%`, height: "100%", background: "#E89B5B", transition: "width 0.2s ease" }} />
            </div>
          )}
        </button>

        <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", lineHeight: 1.5 }}>
          Tip on phone: open this page in Chrome/Safari and tap <strong>Add to Home Screen</strong> for one-tap Instagram drop access.
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileChange}
          style={{ display: "none" }}
        />

        {statusMsg && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "8px",
              fontSize: "0.86rem",
              fontWeight: 500,
              background: statusMsg.isError
                ? "rgba(239, 68, 68, 0.14)"
                : "rgba(16, 185, 129, 0.14)",
              border: `1px solid ${
                statusMsg.isError ? "rgba(239,68,68,0.4)" : "rgba(16,185,129,0.4)"
              }`,
              color: statusMsg.isError ? "#fca5a5" : "#6ee7b7",
            }}
          >
            {statusMsg.text}
          </div>
        )}
      </div>

      <section>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "10px",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1rem" }}>
            Waiting in Staging Inbox ({items.length})
          </h2>
          <button
            type="button"
            onClick={loadInbox}
            style={{
              padding: "5px 10px",
              fontSize: "0.78rem",
              borderRadius: "6px",
              border: "1px solid var(--border)",
              background: "transparent",
              color: "var(--text-muted)",
              cursor: "pointer",
            }}
          >
            Refresh
          </button>
        </div>

        {loadingList ? (
          <p style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>
            Loading queued items...
          </p>
        ) : items.length === 0 ? (
          <div
            className="card"
            style={{ padding: "20px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.88rem" }}
          >
            Inbox is empty. Any images you queue here wait privately until you rotate &amp; publish them on PC.
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
              gap: "10px",
            }}
          >
            {items.map((item) => (
              <div
                key={item.id}
                style={{
                  borderRadius: "10px",
                  overflow: "hidden",
                  border: item.isDuplicate ? "1px solid rgba(239,68,68,0.65)" : "1px solid var(--border)",
                  background: "rgba(255,255,255,0.03)",
                }}
              >
                <div style={{ position: "relative", aspectRatio: "16 / 10", overflow: "hidden", background: "#111" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/inbox?file=${encodeURIComponent(item.stagingPath)}`}
                    alt={item.originalName}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                  {item.isDuplicate && (
                    <span
                      style={{
                        position: "absolute",
                        top: "5px",
                        left: "5px",
                        fontSize: "0.62rem",
                        fontWeight: 700,
                        padding: "2px 5px",
                        borderRadius: "4px",
                        background: "rgba(239, 68, 68, 0.9)",
                        color: "#fff",
                      }}
                    >
                      Duplicate
                    </span>
                  )}
                </div>
                <div style={{ padding: "8px", fontSize: "0.74rem", display: "flex", flexDirection: "column", gap: "4px" }}>
                  <div
                    style={{
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={item.note || item.originalName}
                  >
                    {item.note || item.originalName}
                  </div>
                  <div style={{ color: "var(--text-muted)", fontSize: "0.68rem" }}>
                    {item.width}x{item.height} · {item.needsRotation ? "Sideways" : "Landscape"}
                    {item.fileSize ? ` · ${formatSize(item.fileSize)}` : ""}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    style={{
                      alignSelf: "flex-end",
                      marginTop: "2px",
                      padding: "2px 7px",
                      fontSize: "0.68rem",
                      borderRadius: "4px",
                      border: "1px solid rgba(239,68,68,0.35)",
                      background: "transparent",
                      color: "#fca5a5",
                      cursor: "pointer",
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
