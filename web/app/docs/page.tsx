"use client";

import Link from "next/link";

export default function DocsPage() {
  return (
    <div className="container" style={{ maxWidth: "800px", padding: "3rem 1.5rem" }}>
      <header style={{ marginBottom: "2.5rem", borderBottom: "1px solid var(--border)", paddingBottom: "1.5rem" }}>
        <Link href="/" style={{
          color: "var(--primary)",
          textDecoration: "none",
          fontSize: "0.95rem",
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          marginBottom: "1rem"
        }}>
          &larr; Back to Dashboard
        </Link>
        <h1 style={{ fontSize: "2.2rem", fontWeight: 700, margin: 0 }}>
          Wallpaper Sync Documentation
        </h1>
        <p style={{ color: "var(--text-muted)", marginTop: "0.5rem", fontSize: "1.05rem" }}>
          What is new in the latest release cycle (v6.0.0 — Tauri v2 + Rust Architecture).
        </p>
      </header>

      <main style={{ display: "flex", flexDirection: "column", gap: "2.5rem" }}>
        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            Personalized Onboarding &amp; Curated Starter Pack
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            Instead of downloading all 750+ 4K files on first run, Wallpaper Sync v6.0.0 opens with a visual style selector (Nature, Minimal, Anime, Cyberpunk, Space, and more) and pulls a curated starter pack configured remotely via <code>/api/starter-pack</code>. You can skip onboarding or change preferences anytime from Settings without creating an account.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            Selective Cloud Browsing &amp; Centralized Download Manager
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            Browse every wallpaper in the cloud catalog via lightweight thumbnails (<code>thumb_url</code>) without downloading full 4K originals upfront. When you choose individual wallpapers, collections, categories, or bulk selections, a single shared Rust download manager queues transfers (concurrency 3, pause/resume/cancel/retry) with SHA-256 verification, atomic writes, and restart recovery.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            Non-Destructive Multi-Monitor &amp; Screen Rotation Engine
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            Powered by Windows COM <code>IDesktopWallpaper</code>, the details drawer lets you target specific displays or all monitors, choose scaling modes (Fill, Fit, Span, Center, Stretch), and apply non-destructive <code>0°/90°/180°/270°</code> monitor orientation renders without mutating your source image files.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            🎨 Hibernation-Aware Dynamic Ambient Hue System
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            Dominant colors are extracted from the active desktop wallpaper to dynamically theme application cards, borders, and ambient glows across both Dark and Light modes. When the application is minimized or sent to the system tray, it automatically hibernates background color routines.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            The Discovery Dashboard
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            The user interface has been completely redesigned. Instead of a simple static list of files, the home page now operates as a full discovery catalog. It features a hero banner highlighting recent uploads, horizontal scrolling strips for recently added files, and card grids allowing you to browse directly by categories.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            Categories, Collections, and Tags
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            This release introduces a proper data hierarchy for organizing your wallpapers:
          </p>
          <ul style={{ paddingLeft: "1.5rem", lineHeight: 1.8, marginBottom: "1rem" }}>
            <li>
              <strong>Categories:</strong> The top-level containers representing wide genres (such as Anime, Game Art, Landscapes, or Space).
            </li>
            <li>
              <strong>Collections:</strong> Mid-level albums grouped under specific categories (for example, a Naruto collection nested within the Anime category). Wallpapers are mapped to collections dynamically using a many-to-many junction structure based on matching weights and keywords.
            </li>
            <li>
              <strong>Tags:</strong> A free-form, normalized labeling system. Multi-select grids let administrators tag and map wallpapers globally in a single action, which then synchronizes down to the client.
            </li>
          </ul>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            Smart Slideshow System
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            The slideshow utility has been expanded to support smart filtering. You can now restrict slideshow loops to run specifically within a single chosen Category or Collection, or limit it to your Favorites playlist. The slideshow settings also include sort orders such as random selection, shuffle, sequential progression, or newest first.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            Offline-First Cache
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            To ensure the desktop client remains fully operational during network outages, all categories, collections, tags, and assignments are saved locally in a JSON cache. Client-side pulls retrieve publishing lists from the server and match queries locally against visual styles, dominant colors, and names in milliseconds.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            Technical Admin & Bulk Updates
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            The admin web dashboard incorporates robust scaling utilities:
          </p>
          <ul style={{ paddingLeft: "1.5rem", lineHeight: 1.8, marginBottom: "1rem" }}>
            <li>
              <strong>Bulk Update API:</strong> Batch assign categories/collections and push tag updates across groups of wallpapers instantly.
            </li>
            <li>
              <strong>Progress Bar Feedback:</strong> Real-time progress updates visible directly on the UI layout during file uploads.
            </li>
            <li>
              <strong>Metadata Overrides &amp; Audit Pipeline:</strong> Curated primary categories, quality scores, and bulk edits are stored alongside an append-only audit log (<code>/api/metadata-audit</code>) without destructive database migrations.
            </li>
          </ul>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            App Minimize & Credits
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            A toggle button next to the search bar collapses the left navigation pane completely out of view, maximizing screen space for browsing wallpapers.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
            Ratings & Feedback
          </h2>
          <p style={{ lineHeight: 1.6, color: "var(--foreground)", marginBottom: "1rem" }}>
            After changing your wallpaper 5 times, the client application offers an optional rating prompt. Reviews are submitted to the portal analytics dashboard to help track stability.
          </p>
        </section>
      </main>

      <footer style={{ marginTop: "4rem", borderTop: "1px solid var(--border)", paddingTop: "1.5rem", textAlign: "center", fontSize: "0.85rem", color: "var(--text-muted)" }}>
        Wallpaper Sync App - Core Version 6.0.0 - Designed by Debanjan Dutta
      </footer>
    </div>
  );
}
