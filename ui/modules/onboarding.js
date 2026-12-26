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

// Real DB-backed Ready-Made Starter Packs (20–40 wallpapers each, mapped to live Supabase collection IDs)
const READY_STARTER_PACKS = [
    { id: "minimal_calm", name: "Minimal & Calm", subtitle: "Clean aesthetic scenes", collectionIds: [426], maxTotal: 39, gradient: "linear-gradient(135deg, #334155, #0f172a)" },
    { id: "anime_essentials", name: "Anime Essentials", subtitle: "Demon Slayer, Naruto & Art", collectionIds: [421, 379, 461], maxTotal: 35, gradient: "linear-gradient(135deg, #be123c, #4f46e5)" },
    { id: "superheroes_mix", name: "Superheroes Mix", subtitle: "Marvel, Spider-Man & Loki", collectionIds: [457, 431, 437, 460], maxTotal: 35, gradient: "linear-gradient(135deg, #b91c1c, #1d4ed8)" },
    { id: "sports_legends", name: "Sports Legends", subtitle: "Cricket, Kohli & Messi", collectionIds: [440, 420], maxTotal: 40, gradient: "linear-gradient(135deg, #0369a1, #0f172a)" },
    { id: "f1_racing", name: "F1 & Racing", subtitle: "F1, Verstappen & Hamilton", collectionIds: [423, 441, 438], maxTotal: 35, gradient: "linear-gradient(135deg, #dc2626, #18181b)" },
    { id: "space_reimagined", name: "Space & Stylized", subtitle: "Interstellar & Reimagined", collectionIds: [447, 422], maxTotal: 27, gradient: "linear-gradient(135deg, #312e81, #020617)" },
    { id: "devotional_pack", name: "Devotional", subtitle: "Krishna & Shiva art", collectionIds: [443, 448], maxTotal: 25, gradient: "linear-gradient(135deg, #c2410c, #451a03)" },
    { id: "all_rounder", name: "Best All-Rounder", subtitle: "Balanced top picks", collectionIds: [], maxTotal: 30, gradient: "linear-gradient(135deg, #0f766e, #1d4ed8)" },
];

let selectedCategories = new Set();
let selectedPackSize = 30;
let completionHideTimer = null;
let hadActiveQueueSession = false;

function inspectPackInDb(pack) {
    const images = store.state.currentImages || [];
    const metaMap = store.state.localMetadata?.wallpaper_metadata || {};
    let count = 0;
    let previewUrl = "";

    if (!pack.collectionIds || pack.collectionIds.length === 0) {
        count = pack.maxTotal;
        const sample = images.find((i) => i.qualityScore >= 60) || images[0];
        if (sample) previewUrl = resolveWallpaperSrc(sample, false);
        return { count, previewUrl };
    }

    for (const img of images) {
        const hash = img.hash || img.filename?.split(".")[0];
        const meta = metaMap[hash] || {};
        const colIds = meta.collection_ids || (meta.collection_id ? [meta.collection_id] : []);
        if (pack.collectionIds.some((cid) => colIds.includes(Number(cid)))) {
            count++;
            if (!previewUrl) previewUrl = resolveWallpaperSrc(img, false);
        }
    }
    return { count: Math.min(count, pack.maxTotal) || pack.maxTotal, previewUrl };
}

export function renderStarterPacksGrid() {
    const grid = document.getElementById("starterCollectionsGrid");
    if (!grid) return;
    grid.innerHTML = "";

    READY_STARTER_PACKS.forEach((pack) => {
        const { count, previewUrl } = inspectPackInDb(pack);
        const card = document.createElement("button");
        card.type = "button";
        card.className = "starter-pack-card";
        card.style.background = previewUrl ? "#111827" : pack.gradient;
        card.innerHTML = `
            ${previewUrl ? `<img src="${previewUrl}" alt="${pack.name}" class="onboarding-cat-img" loading="lazy" />` : ""}
            <div class="onboarding-cat-overlay">
                <span class="starter-pack-pill">${count} wallpapers</span>
                <div>
                    <div class="onboarding-cat-name">${pack.name}</div>
                    <div class="onboarding-cat-count">${pack.subtitle}</div>
                </div>
            </div>
        `;

        card.addEventListener("click", async () => {
            card.disabled = true;
            const modal = document.getElementById("onboardingModal");
            try {
                let enqueued = 0;
                if (pack.collectionIds.length > 0 && window.api.enqueueStarterPackCollections) {
                    const res = await window.api.enqueueStarterPackCollections(pack.collectionIds, pack.maxTotal);
                    enqueued = Number(res?.enqueuedCount || 0);
                } else {
                    const res = await window.api.completeOnboarding([], true, pack.maxTotal);
                    enqueued = Number(res?.enqueuedCount || 0);
                }
                store.state.settings = await window.api.getSettings();
                sessionStorage.setItem("ws_starter_dismissed", "1");
                modal?.classList.add("hidden");
                showToast(
                    enqueued > 0
                        ? `Downloading "${pack.name}" starter pack (${enqueued} wallpapers)!`
                        : `"${pack.name}" wallpapers are already offline!`,
                    "success"
                );
                await store.loadWallpapers();
            } catch (err) {
                showToast("Could not start starter pack: " + err.message, "error");
            } finally {
                card.disabled = false;
            }
        });
        grid.appendChild(card);
    });
}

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

async function refreshStarterPreviewLabel() {
    const countEl = document.getElementById("onboardingSelectedCount");
    const confirmBtn = document.getElementById("onboardingConfirmBtn");
    if (!countEl) return;

    const chosen = Array.from(selectedCategories);
    if (window.api?.previewStarterPack) {
        try {
            const p = await window.api.previewStarterPack(chosen, selectedPackSize);
            if (p && p.totalSelected > 0) {
                if (chosen.length === 0) {
                    countEl.textContent = `No styles picked — Universal starter downloads ${p.toDownload} wallpaper(s)`;
                } else if (p.toDownload === 0) {
                    countEl.textContent = `${chosen.length} styles (${p.totalSelected} starter picks already offline)`;
                } else {
                    countEl.textContent = `Ready: ${p.totalSelected} picks (${p.universalCount} universal + ${p.preferenceMatchedCount} styled · ${p.toDownload} to download)`;
                }
                if (confirmBtn && !confirmBtn.disabled) {
                    confirmBtn.textContent = p.toDownload > 0
                        ? `Download ${p.toDownload} Starter Wallpapers`
                        : "Save Style Preferences";
                }
                return;
            }
        } catch {
            // fallback below
        }
    }

    countEl.textContent = chosen.length > 0
        ? `${chosen.length} style(s) selected · ~${selectedPackSize} starter pack`
        : "Pick styles or skip for balanced starter pack";
}

export function renderOnboardingGrid() {
    const grid = document.getElementById("onboardingCategoryGrid");
    const loadingBar = document.getElementById("onboardingLoadingBar");
    if (!grid) return;

    renderStarterPacksGrid();

    const hasMeta = Object.keys(store.state.localMetadata?.wallpaper_metadata || {}).length > 0;
    if (loadingBar) {
        loadingBar.classList.toggle("hidden", hasMeta);
    }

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

    document.querySelectorAll(".onboarding-size-pill").forEach((pill) => {
        pill.classList.toggle("active", Number(pill.dataset.packSize) === selectedPackSize);
    });

    void refreshStarterPreviewLabel();
}

export function openOnboardingModal(isReEdit = false) {
    const modal = document.getElementById("onboardingModal");
    const confirmBtn = document.getElementById("onboardingConfirmBtn");
    const skipBtn = document.getElementById("onboardingSkipBtn");
    if (!modal) return;

    const existing = store.state.settings?.preferredCategories || [];
    selectedCategories = new Set(existing);

    // If brand new user has no categories picked yet, pre-suggest 3 popular genres so one click works cleanly
    if (!isReEdit && selectedCategories.size === 0) {
        ["Anime", "Minimal", "Nature"].forEach((c) => selectedCategories.add(c));
    }

    if (confirmBtn) {
        confirmBtn.textContent = isReEdit
            ? `Download Mix (${selectedPackSize})`
            : `Download Starter Mix (${selectedPackSize})`;
    }
    if (skipBtn) {
        skipBtn.textContent = isReEdit ? "Cancel" : "Browse Only (Download Later)";
    }

    renderStarterPacksGrid();
    renderOnboardingGrid();
    modal.classList.remove("hidden");
}

export function initOnboardingAndQueueUI() {
    const modal = document.getElementById("onboardingModal");
    const backdrop = document.getElementById("onboardingModalBackdrop");
    const closeBtn = document.getElementById("onboardingCloseBtn");
    const confirmBtn = document.getElementById("onboardingConfirmBtn");
    const skipBtn = document.getElementById("onboardingSkipBtn");
    const presetMixBtn = document.getElementById("onboardingPresetMixBtn");
    const selectAllBtn = document.getElementById("onboardingSelectAllBtn");
    const clearBtn = document.getElementById("onboardingClearBtn");

    if (closeBtn && !closeBtn.dataset.wired) {
        closeBtn.dataset.wired = "true";
        closeBtn.addEventListener("click", () => {
            sessionStorage.setItem("ws_starter_dismissed", "1");
            modal?.classList.add("hidden");
        });
    }
    if (backdrop && !backdrop.dataset.wired) {
        backdrop.dataset.wired = "true";
        backdrop.addEventListener("click", () => {
            if (store.state.settings?.onboardingCompleted) {
                sessionStorage.setItem("ws_starter_dismissed", "1");
                modal?.classList.add("hidden");
            }
        });
    }

    if (presetMixBtn && !presetMixBtn.dataset.wired) {
        presetMixBtn.dataset.wired = "true";
        presetMixBtn.addEventListener("click", () => {
            selectedCategories = new Set(["Anime", "Minimal", "Space", "Nature"]);
            renderOnboardingGrid();
        });
    }
    if (selectAllBtn && !selectAllBtn.dataset.wired) {
        selectAllBtn.dataset.wired = "true";
        selectAllBtn.addEventListener("click", () => {
            selectedCategories = new Set(CURATED_CATEGORIES.map((c) => c.name));
            renderOnboardingGrid();
        });
    }
    if (clearBtn && !clearBtn.dataset.wired) {
        clearBtn.dataset.wired = "true";
        clearBtn.addEventListener("click", () => {
            selectedCategories.clear();
            renderOnboardingGrid();
        });
    }

    document.querySelectorAll(".onboarding-size-pill").forEach((pill) => {
        if (pill.dataset.wired) return;
        pill.dataset.wired = "true";
        pill.addEventListener("click", () => {
            selectedPackSize = Number(pill.dataset.packSize) || 30;
            renderOnboardingGrid();
        });
    });

    if (confirmBtn && !confirmBtn.dataset.wired) {
        confirmBtn.dataset.wired = "true";
        confirmBtn.addEventListener("click", async () => {
            confirmBtn.disabled = true;
            confirmBtn.textContent = "Starting starter queue...";
            try {
                const chosen = Array.from(selectedCategories);
                const res = await window.api.completeOnboarding(chosen, false, selectedPackSize);
                store.state.settings = await window.api.getSettings();
                modal?.classList.add("hidden");
                showToast(
                    res?.enqueuedCount > 0
                        ? `Queued ${res.enqueuedCount} curated starter wallpapers in background.`
                        : "Preferences saved! Library is ready to browse.",
                    "success"
                );
                await store.loadWallpapers();
            } catch (err) {
                showToast("Failed saving preferences: " + err.message, "error");
            } finally {
                confirmBtn.disabled = false;
                void refreshStarterPreviewLabel();
            }
        });
    }

    if (skipBtn && !skipBtn.dataset.wired) {
        skipBtn.dataset.wired = "true";
        skipBtn.addEventListener("click", async () => {
            sessionStorage.setItem("ws_starter_dismissed", "1");
            modal?.classList.add("hidden");
            if (!store.state.settings?.onboardingCompleted && window.api.updatePreferredCategories) {
                try {
                    await window.api.updatePreferredCategories([]);
                    showToast("Browse mode ready — click Pick Starter Pack or Download All anytime.", "info");
                } catch {}
            }
        });
    }

    // Prominent Dashboard Offline Library Banner buttons
    const bannerDlBtn = document.getElementById("bannerDownloadRemainingBtn");
    const bannerStarterBtn = document.getElementById("bannerOpenStarterBtn");
    if (bannerDlBtn && !bannerDlBtn.dataset.wired && window.api.enqueueRemainingWallpapers) {
        bannerDlBtn.dataset.wired = "true";
        bannerDlBtn.addEventListener("click", async () => {
            bannerDlBtn.disabled = true;
            try {
                const res = await window.api.enqueueRemainingWallpapers(false);
                showToast(
                    res?.enqueuedCount > 0
                        ? `Downloading ${res.enqueuedCount} remaining wallpaper(s) for offline use!`
                        : "All cloud wallpapers are already offline!",
                    "success"
                );
            } catch (err) {
                showToast("Could not start download: " + err.message, "error");
            } finally {
                setTimeout(() => { bannerDlBtn.disabled = false; }, 800);
            }
        });
    }
    if (bannerStarterBtn && !bannerStarterBtn.dataset.wired) {
        bannerStarterBtn.dataset.wired = "true";
        bannerStarterBtn.addEventListener("click", () => openOnboardingModal(true));
    }

    // Wire centralized download queue controls
    const pauseBtn = document.getElementById("dqPauseBtn");
    const resumeBtn = document.getElementById("dqResumeBtn");
    const cancelBtn = document.getElementById("dqCancelBtn");
    const retryBtn = document.getElementById("dqRetryBtn");
    const clearFailedBtn = document.getElementById("dqClearFailedBtn");
    const toggleFailedBtn = document.getElementById("dqToggleFailedBtn");
    const failedDetailsEl = document.getElementById("dqFailedDetails");
    const downloadRemainingBtn = document.getElementById("dqDownloadRemainingBtn");
    const editPicksBtn = document.getElementById("dqEditPicksBtn");
    const applyFirstBtn = document.getElementById("dqApplyFirstBtn");
    const dismissBtn = document.getElementById("dqDismissBtn");
    const bar = document.getElementById("downloadQueueBar");

    if (pauseBtn) pauseBtn.addEventListener("click", () => window.api.pauseDownloads());
    if (resumeBtn) resumeBtn.addEventListener("click", () => window.api.resumeDownloads());
    if (cancelBtn) cancelBtn.addEventListener("click", () => window.api.cancelDownloads());
    if (editPicksBtn) editPicksBtn.addEventListener("click", () => openOnboardingModal(true));
    if (dismissBtn) dismissBtn.addEventListener("click", () => {
        bar?.classList.add("hidden");
        failedDetailsEl?.classList.add("hidden");
    });
    if (toggleFailedBtn && failedDetailsEl) {
        toggleFailedBtn.addEventListener("click", () => {
            failedDetailsEl.classList.toggle("hidden");
        });
    }
    if (clearFailedBtn && window.api.clearFailedDownloads) {
        clearFailedBtn.addEventListener("click", async () => {
            await window.api.clearFailedDownloads();
            failedDetailsEl?.classList.add("hidden");
            showToast("Cleared failed download entries.", "info");
        });
    }
    if (downloadRemainingBtn && window.api.enqueueRemainingWallpapers) {
        downloadRemainingBtn.addEventListener("click", async () => {
            downloadRemainingBtn.disabled = true;
            try {
                const res = await window.api.enqueueRemainingWallpapers(false);
                if (res?.enqueuedCount > 0) {
                    showToast(`Queued ${res.enqueuedCount} remaining wallpaper(s) for offline download!`, "success");
                } else {
                    showToast("All available wallpapers are already offline!", "info");
                }
            } catch (err) {
                showToast("Could not queue remaining wallpapers: " + err.message, "error");
            } finally {
                downloadRemainingBtn.disabled = false;
            }
        });
    }
    if (applyFirstBtn) {
        applyFirstBtn.addEventListener("click", async () => {
            try {
                await window.api.nextWallpaper();
                showToast("Starter wallpaper applied!", "success");
            } catch (err) {
                showToast("Could not apply wallpaper yet: " + err.message, "error");
            }
        });
    }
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
            if (isFinished || completedNow >= lastReloadCompleted + 4) {
                lastReloadCompleted = completedNow;
                if (reloadTimer) clearTimeout(reloadTimer);
                reloadTimer = setTimeout(() => store.loadWallpapers().catch(() => {}), isFinished ? 120 : 800);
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

function getCloudRemainingCount() {
    return (store.state.currentImages || []).filter(
        (i) => i.downloadState === "cloud_only" || i.downloadState === "download_failed"
    ).length;
}

export function renderDownloadQueueBar(status) {
    const bar = document.getElementById("downloadQueueBar");
    const summaryEl = document.getElementById("dqSummaryText");
    const activeEl = document.getElementById("dqActiveFileText");
    const percentBadge = document.getElementById("dqPercentBadge");
    const fillEl = document.getElementById("dqProgressFill");
    const pauseBtn = document.getElementById("dqPauseBtn");
    const resumeBtn = document.getElementById("dqResumeBtn");
    const retryBtn = document.getElementById("dqRetryBtn");
    const clearFailedBtn = document.getElementById("dqClearFailedBtn");
    const toggleFailedBtn = document.getElementById("dqToggleFailedBtn");
    const failedDetailsEl = document.getElementById("dqFailedDetails");
    const downloadRemainingBtn = document.getElementById("dqDownloadRemainingBtn");
    const cancelBtn = document.getElementById("dqCancelBtn");
    const editPicksBtn = document.getElementById("dqEditPicksBtn");
    const applyFirstBtn = document.getElementById("dqApplyFirstBtn");
    const dismissBtn = document.getElementById("dqDismissBtn");
    if (!bar || !status) return;

    const remainingCloudCount = getCloudRemainingCount();
    const hasActivity = status.remaining > 0 || status.failed > 0;
    if (hasActivity) {
        hadActiveQueueSession = true;
        if (completionHideTimer) {
            clearTimeout(completionHideTimer);
            completionHideTimer = null;
        }
    }

    const justFinishedCleanly =
        !hasActivity && hadActiveQueueSession && status.completed > 0 && status.total > 0;

    if (!hasActivity && !justFinishedCleanly) {
        bar.classList.add("hidden");
        if (failedDetailsEl) failedDetailsEl.classList.add("hidden");
        return;
    }

    bar.classList.remove("hidden");

    // Populate failed item diagnostics dropdown safely
    const failedItems = Array.isArray(status.failedItems) ? status.failedItems : [];
    if (failedDetailsEl) {
        if (failedItems.length > 0) {
            failedDetailsEl.innerHTML = failedItems.slice(0, 30).map((it) => {
                const name = String(it.filename || it.hash || "file").replace(/[<>]/g, "");
                const err = String(it.error || "Unknown error").replace(/[<>]/g, "");
                return `<div class="dq-failed-row"><span class="dq-failed-name">${name}</span><span class="dq-failed-err">${err}</span></div>`;
            }).join("") + (failedItems.length > 30 ? `<div class="dq-failed-more">...and ${failedItems.length - 30} more failed item(s)</div>` : "");
        } else {
            failedDetailsEl.innerHTML = "";
            failedDetailsEl.classList.add("hidden");
        }
    }

    if (justFinishedCleanly) {
        hadActiveQueueSession = false;
        if (summaryEl) summaryEl.textContent = `Download complete · ${status.completed} wallpaper(s) ready offline`;
        if (activeEl) {
            activeEl.textContent = remainingCloudCount > 0
                ? `${remainingCloudCount} cloud-only wallpaper(s) still available. Download all anytime.`
                : "All queued downloads verified via SHA-256.";
        }
        if (percentBadge) percentBadge.textContent = "100%";
        if (fillEl) fillEl.style.width = "100%";
        if (pauseBtn) pauseBtn.style.display = "none";
        if (resumeBtn) resumeBtn.style.display = "none";
        if (retryBtn) retryBtn.style.display = "none";
        if (clearFailedBtn) clearFailedBtn.style.display = "none";
        if (toggleFailedBtn) toggleFailedBtn.style.display = "none";
        if (cancelBtn) cancelBtn.style.display = "none";
        if (editPicksBtn) editPicksBtn.style.display = "none";
        if (applyFirstBtn) applyFirstBtn.style.display = "";
        if (downloadRemainingBtn) {
            downloadRemainingBtn.style.display = remainingCloudCount > 0 ? "" : "none";
            downloadRemainingBtn.textContent = `Download Remaining (${remainingCloudCount})`;
        }
        if (dismissBtn) dismissBtn.style.display = "";

        completionHideTimer = setTimeout(() => {
            if (!hadActiveQueueSession && remainingCloudCount === 0) {
                bar.classList.add("hidden");
            }
        }, 12000);
        return;
    }

    const pct = Number(status.percent || 0);
    if (summaryEl) {
        const stateLabel = status.isPaused ? "Paused" : (status.remaining > 0 ? "Downloading" : "Completed with errors");
        summaryEl.textContent = `${stateLabel}: ${status.completed} / ${status.total} completed · ${status.remaining} remaining${status.failed > 0 ? ` · ${status.failed} failed` : ""}`;
    }
    if (activeEl) {
        const downloadingNow = (status.activeItems || []).find((i) => i.state === "downloading");
        activeEl.textContent = downloadingNow
            ? `Fetching ${downloadingNow.filename}${downloadingNow.progress ? ` (${downloadingNow.progress}%)` : ""}${downloadingNow.attempts > 1 ? ` · attempt ${downloadingNow.attempts}` : ""}...`
            : status.isPaused
                ? "Queue paused — click Resume to continue"
                : status.failed > 0
                    ? `${status.failed} item(s) failed. Click Errors to inspect or Retry Failed.`
                    : "Preparing next queued item...";
    }
    if (percentBadge) percentBadge.textContent = `${pct}%`;
    if (fillEl) fillEl.style.width = `${pct}%`;

    if (pauseBtn) pauseBtn.style.display = !status.isPaused && status.remaining > 0 ? "" : "none";
    if (resumeBtn) resumeBtn.style.display = status.isPaused && status.remaining > 0 ? "" : "none";
    if (retryBtn) retryBtn.style.display = status.failed > 0 ? "" : "none";
    if (clearFailedBtn) clearFailedBtn.style.display = status.failed > 0 && status.remaining === 0 ? "" : "none";
    if (toggleFailedBtn) {
        toggleFailedBtn.style.display = status.failed > 0 ? "" : "none";
        toggleFailedBtn.textContent = `Errors (${status.failed})`;
    }
    if (downloadRemainingBtn) {
        downloadRemainingBtn.style.display = remainingCloudCount > status.remaining && status.remaining === 0 ? "" : "none";
        downloadRemainingBtn.textContent = `Download Remaining (${remainingCloudCount})`;
    }
    if (cancelBtn) cancelBtn.style.display = status.remaining > 0 ? "" : "none";
    if (editPicksBtn) editPicksBtn.style.display = status.remaining > 0 ? "" : "none";
    if (applyFirstBtn) applyFirstBtn.style.display = "none";
    if (dismissBtn) dismissBtn.style.display = status.remaining === 0 ? "" : "none";
}
