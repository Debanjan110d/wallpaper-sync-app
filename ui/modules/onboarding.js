// Personalized First-Launch Onboarding & Centralized Download Queue UI
import { store } from "../store.js";
import { resolveWallpaperSrc, showToast } from "./utils.js";

const CURATED_CATEGORIES = [
    { name: "Anime", keywords: ["anime", "naruto", "demon slayer", "one piece", "dragon ball", "solo leveling", "attack on titan", "toji", "gojo", "sukuna", "nezuko", "zenitsu", "hashira", "akaza"], gradient: "linear-gradient(135deg, #be123c, #4f46e5)" },
    { name: "Superheroes", keywords: ["marvel", "spider", "doctor strange", "loki", "venom", "wanda", "joker", "avenger", "iron man", "stranger things", "walter", "dc universe"], gradient: "linear-gradient(135deg, #b91c1c, #1d4ed8)" },
    { name: "Sports", keywords: ["cricket", "football", "kohli", "dhoni", "rohit", "messi", "neymar", "captain cool"], gradient: "linear-gradient(135deg, #0369a1, #0f172a)" },
    { name: "Automotive", keywords: ["f1", "ferrari", "hamilton", "verstappen", "vesttappen", "sainz", "leclerc", "automobile", "car", "racing", "asphalt"], gradient: "linear-gradient(135deg, #dc2626, #18181b)" },
    { name: "Space", keywords: ["interstellar", "space", "galaxy", "nebula", "cosmos", "planet", "stars", "moon"], gradient: "linear-gradient(135deg, #312e81, #020617)" },
    { name: "Devotional", keywords: ["krishna", "hanuman", "shiva", "mahadev", "ram", "temple"], gradient: "linear-gradient(135deg, #c2410c, #451a03)" },
    { name: "Abstract", keywords: ["paradox", "abstract", "3d", "fractal", "geometric", "waves"], gradient: "linear-gradient(135deg, #0369a1, #6d28d9)" },
    { name: "Minimal", keywords: ["calm", "minimal", "simple", "amoled", "monochrome"], gradient: "linear-gradient(135deg, #334155, #0f172a)" },
    { name: "Elegant", keywords: ["nari", "blooming", "grace", "beauty", "elegant", "charm", "eyes"], gradient: "linear-gradient(135deg, #831843, #4c0519)" },
    { name: "Cyberpunk", keywords: ["cyberpunk", "neon", "synthwave", "futuristic", "sci-fi"], gradient: "linear-gradient(135deg, #7e22ce, #db2777)" },
    { name: "Gaming", keywords: ["gaming", "game", "gta", "valorant", "elden", "witcher", "hitman"], gradient: "linear-gradient(135deg, #1d4ed8, #0f172a)" },
    { name: "Nature", keywords: ["nature", "forest", "mountain", "ocean", "sunset", "rain", "bloom"], gradient: "linear-gradient(135deg, #0f766e, #064e3b)" },
];

let selectedCategories = new Set();

function inspectCategoryInDb(cat) {
    const images = store.state.currentImages || [];
    const metaMap = store.state.localMetadata?.wallpaper_metadata || {};
    const collections = store.state.localMetadata?.collections || [];
    const tags = store.state.localMetadata?.tags || [];
    const colMap = new Map(collections.map((c) => [Number(c.id), (c.name || "").toLowerCase()]));
    const tagMap = new Map(tags.map((t) => [Number(t.id), (t.name || "").toLowerCase()]));

    let count = 0;
    let previewUrl = "";

    for (const img of images) {
        const hash = img.hash || img.filename?.split(".")[0];
        const meta = metaMap[hash] || {};
        const colNames = (meta.collection_ids || (meta.collection_id ? [meta.collection_id] : []))
            .map((id) => colMap.get(Number(id)) || "")
            .join(" ");
        const tagNames = (meta.tags || []).map((id) => tagMap.get(Number(id)) || "").join(" ");
        const hay = `${img.primaryCategory || ""} ${meta.primary_category || ""} ${colNames} ${tagNames} ${meta.title || ""} ${img.filename || ""}`.toLowerCase();

        const matchesPrimary = (img.primaryCategory || "").toLowerCase() === cat.name.toLowerCase();
        if (matchesPrimary || cat.keywords.some((kw) => hay.includes(kw))) {
            count++;
            if (!previewUrl) {
                previewUrl = resolveWallpaperSrc(img, false);
            }
        }
    }
    return { count, previewUrl };
}

export function renderOnboardingGrid() {
    const grid = document.getElementById("onboardingCategoryGrid");
    const countEl = document.getElementById("onboardingSelectedCount");
    if (!grid) return;

    grid.innerHTML = "";
    const enriched = CURATED_CATEGORIES.map((cat) => ({
        ...cat,
        ...inspectCategoryInDb(cat),
    })).sort((a, b) => b.count - a.count);

    enriched.forEach((cat) => {
        const isSelected = selectedCategories.has(cat.name);
        const card = document.createElement("button");
        card.type = "button";
        card.className = `onboarding-cat-card ${isSelected ? "selected" : ""}`;
        card.style.background = cat.previewUrl ? "#111" : cat.gradient;

        card.innerHTML = `
            ${cat.previewUrl ? `<img src="${cat.previewUrl}" alt="${cat.name}" class="onboarding-cat-img" loading="lazy" />` : ""}
            <div class="onboarding-cat-overlay">
                <span class="onboarding-cat-check">${isSelected ? "✓" : "+"}</span>
                <div>
                    <div class="onboarding-cat-name">${cat.name}</div>
                    <div class="onboarding-cat-count">${cat.count > 0 ? `${cat.count} wallpapers` : "Starter Mix"}</div>
                </div>
            </div>
        `;

        card.addEventListener("click", () => {
            if (selectedCategories.has(cat.name)) {
                selectedCategories.delete(cat.name);
            } else {
                selectedCategories.add(cat.name);
            }
            renderOnboardingGrid();
        });

        grid.appendChild(card);
    });

    if (countEl) {
        countEl.textContent = selectedCategories.size > 0
            ? `${selectedCategories.size} selected`
            : "Select styles you love (optional)";
    }
}

export function openOnboardingModal(isReEdit = false) {
    const modal = document.getElementById("onboardingModal");
    const backdrop = document.getElementById("onboardingModalBackdrop");
    const closeBtn = document.getElementById("onboardingCloseBtn");
    const confirmBtn = document.getElementById("onboardingConfirmBtn");
    const skipBtn = document.getElementById("onboardingSkipBtn");

    if (closeBtn && !closeBtn.dataset.wired) {
        closeBtn.dataset.wired = "true";
        closeBtn.addEventListener("click", () => modal?.classList.add("hidden"));
    }
    if (backdrop && !backdrop.dataset.wired) {
        backdrop.dataset.wired = "true";
        backdrop.addEventListener("click", () => {
            if (store.state.settings?.onboardingCompleted) {
                modal?.classList.add("hidden");
            }
        });
    }
    if (!modal) return;

    const existing = store.state.settings?.preferredCategories || [];
    selectedCategories = new Set(existing);

    if (confirmBtn) {
        confirmBtn.textContent = isReEdit
            ? "Save Preferences & Sync Starter Picks"
            : "Personalize & Download Starter Pack";
    }
    if (skipBtn) {
        skipBtn.textContent = isReEdit ? "Cancel" : "Skip (Use Universal Starter Pack)";
    }

    renderOnboardingGrid();
    modal.classList.remove("hidden");
}

export function initOnboardingAndQueueUI() {
    const modal = document.getElementById("onboardingModal");
    const backdrop = document.getElementById("onboardingModalBackdrop");
    const closeBtn = document.getElementById("onboardingCloseBtn");
    const confirmBtn = document.getElementById("onboardingConfirmBtn");
    const skipBtn = document.getElementById("onboardingSkipBtn");

    if (closeBtn && !closeBtn.dataset.wired) {
        closeBtn.dataset.wired = "true";
        closeBtn.addEventListener("click", () => modal?.classList.add("hidden"));
    }
    if (backdrop && !backdrop.dataset.wired) {
        backdrop.dataset.wired = "true";
        backdrop.addEventListener("click", () => {
            if (store.state.settings?.onboardingCompleted) {
                modal?.classList.add("hidden");
            }
        });
    }

    if (confirmBtn && !confirmBtn.dataset.wired) {
        confirmBtn.dataset.wired = "true";
        confirmBtn.addEventListener("click", async () => {
            confirmBtn.disabled = true;
            confirmBtn.textContent = "Preparing curated starter pack...";
            try {
                const chosen = Array.from(selectedCategories);
                const res = await window.api.completeOnboarding(chosen, false);
                store.state.settings = await window.api.getSettings();
                modal?.classList.add("hidden");
                showToast(
                    res?.enqueuedCount > 0
                        ? `Downloading ${res.enqueuedCount} curated starter wallpapers in background.`
                        : "Preferences saved! Library is ready to browse.",
                    "success"
                );
                await store.loadWallpapers();
            } catch (err) {
                showToast("Failed saving preferences: " + err.message, "error");
            } finally {
                confirmBtn.disabled = false;
                confirmBtn.textContent = "Personalize & Download Starter Pack";
            }
        });
    }

    if (skipBtn && !skipBtn.dataset.wired) {
        skipBtn.dataset.wired = "true";
        skipBtn.addEventListener("click", async () => {
            const wasDone = !!store.state.settings?.onboardingCompleted;
            if (wasDone) {
                modal?.classList.add("hidden");
                return;
            }
            skipBtn.disabled = true;
            try {
                const res = await window.api.completeOnboarding([], true);
                store.state.settings = await window.api.getSettings();
                modal?.classList.add("hidden");
                showToast(
                    res?.enqueuedCount > 0
                        ? `Downloading ${res.enqueuedCount} universal starter wallpapers.`
                        : "Skipped onboarding. You can browse all cloud thumbnails anytime.",
                    "info"
                );
                await store.loadWallpapers();
            } catch (err) {
                modal?.classList.add("hidden");
            } finally {
                skipBtn.disabled = false;
            }
        });
    }

    // Wire centralized download queue controls
    const pauseBtn = document.getElementById("dqPauseBtn");
    const resumeBtn = document.getElementById("dqResumeBtn");
    const cancelBtn = document.getElementById("dqCancelBtn");
    const retryBtn = document.getElementById("dqRetryBtn");

    if (pauseBtn) pauseBtn.addEventListener("click", () => window.api.pauseDownloads());
    if (resumeBtn) resumeBtn.addEventListener("click", () => window.api.resumeDownloads());
    if (cancelBtn) cancelBtn.addEventListener("click", () => window.api.cancelDownloads());
    if (retryBtn) {
        retryBtn.addEventListener("click", async () => {
            const count = await window.api.retryFailedDownloads();
            if (count > 0) showToast(`Retrying ${count} failed download(s)...`, "info");
        });
    }

    let lastReloadCompleted = 0;
    let reloadTimer = null;
    if (window.api.onDownloadQueueUpdated) {
        window.api.onDownloadQueueUpdated((status) => {
            store.state.downloadQueueStatus = status;
            renderDownloadQueueBar(status);
            const completedNow = Number(status?.completed || 0);
            const isFinished = (status?.remaining === 0 && completedNow > lastReloadCompleted);
            if (isFinished || completedNow >= lastReloadCompleted + 5) {
                lastReloadCompleted = completedNow;
                if (reloadTimer) clearTimeout(reloadTimer);
                reloadTimer = setTimeout(() => store.loadWallpapers().catch(() => {}), isFinished ? 150 : 900);
            }
        });
    }

    if (window.api.getDownloadQueueStatus) {
        window.api.getDownloadQueueStatus().then((status) => {
            if (status) {
                store.state.downloadQueueStatus = status;
                renderDownloadQueueBar(status);
            }
        }).catch(() => {});
    }
}

export function renderDownloadQueueBar(status) {
    const bar = document.getElementById("downloadQueueBar");
    const summaryEl = document.getElementById("dqSummaryText");
    const fillEl = document.getElementById("dqProgressFill");
    const pauseBtn = document.getElementById("dqPauseBtn");
    const resumeBtn = document.getElementById("dqResumeBtn");
    const retryBtn = document.getElementById("dqRetryBtn");
    if (!bar || !status) return;

    const hasActivity = status.remaining > 0 || status.failed > 0;
    if (!hasActivity) {
        bar.classList.add("hidden");
        return;
    }

    bar.classList.remove("hidden");
    if (summaryEl) {
        const stateLabel = status.isPaused ? "Paused" : "Downloading";
        summaryEl.textContent = `${stateLabel}: ${status.completed} completed · ${status.remaining} remaining${status.failed > 0 ? ` · ${status.failed} failed` : ""}`;
    }
    if (fillEl) {
        fillEl.style.width = `${status.percent || 0}%`;
    }
    if (pauseBtn) pauseBtn.style.display = !status.isPaused && status.remaining > 0 ? "" : "none";
    if (resumeBtn) resumeBtn.style.display = status.isPaused && status.remaining > 0 ? "" : "none";
    if (retryBtn) retryBtn.style.display = status.failed > 0 ? "" : "none";
}
