// Gallery lists, grids, filter UI and lightbox viewer components
import { store } from "../store.js";
import { resolveWallpaperSrc, fuzzyMatch, showToast, updateNavButtonsVisibility } from "./utils.js";
import { openDetailDrawer } from "./drawer.js";
import { getActiveThemePalette } from "./controlPanel.js";

// Standard dominant color neon matching map
const COLOR_NEON_MAP = {
    "red": { primary: "#ff2d55", glow: "rgba(255, 45, 85, 0.4)" },
    "orange": { primary: "#ff9500", glow: "rgba(255, 149, 0, 0.4)" },
    "yellow": { primary: "#ffcc00", glow: "rgba(255, 204, 0, 0.4)" },
    "green": { primary: "#34c759", glow: "rgba(52, 199, 89, 0.4)" },
    "teal": { primary: "#30b0c7", glow: "rgba(48, 176, 199, 0.4)" },
    "blue": { primary: "#007aff", glow: "rgba(0, 122, 255, 0.4)" },
    "indigo": { primary: "#5856d6", glow: "rgba(88, 86, 214, 0.4)" },
    "purple": { primary: "#af52de", glow: "rgba(175, 82, 222, 0.4)" },
    "pink": { primary: "#ff2d55", glow: "rgba(255, 45, 85, 0.4)" },
    "brown": { primary: "#a2845e", glow: "rgba(162, 132, 94, 0.4)" },
    "gray": { primary: "#8e8e93", glow: "rgba(142, 142, 147, 0.4)" },
    "black": { primary: "#ffffff", glow: "rgba(255, 255, 255, 0.15)" },
    "white": { primary: "#ffffff", glow: "rgba(255, 255, 255, 0.4)" }
};

export function applyDynamicAccentColor(colorName) {
    if (!colorName) return;
    const lower = colorName.toLowerCase();
    const mapped = COLOR_NEON_MAP[lower] || { primary: colorName, glow: colorName + "44" };
    document.documentElement.style.setProperty("--primary", mapped.primary);
    document.documentElement.style.setProperty("--primary-glow", mapped.glow);
    
    // Update taskbar start button color if mockup is visible
    const startBtn = document.querySelector(".mockup-taskbar-start");
    if (startBtn) {
        startBtn.style.backgroundColor = mapped.primary;
    }
}

export function resetDynamicAccentColor() {
    const palette = getActiveThemePalette();
    const isDark = (document.documentElement.getAttribute("data-theme") || "dark") !== "light";
    const defaultColor = isDark ? "#853953" : "#D46743";
    const defaultGlow = isDark ? "rgba(133, 57, 83, 0.45)" : "rgba(212, 103, 67, 0.35)";

    const primaryColor = (palette && palette.primary) ? palette.primary.hex : defaultColor;
    const glowColor = (palette && palette.primary) ? `rgba(${palette.primary.r}, ${palette.primary.g}, ${palette.primary.b}, 0.45)` : defaultGlow;

    document.documentElement.style.setProperty("--primary", primaryColor);
    document.documentElement.style.setProperty("--primary-glow", glowColor);
    
    const startBtn = document.querySelector(".mockup-taskbar-start");
    if (startBtn) {
        startBtn.style.backgroundColor = primaryColor;
    }
}

export function isWallpaperFavorite(img) {
    if (!img) return false;
    const pathStr = String(img.path || "");
    const filename = String(img.filename || "");
    const hash = filename.split(".")[0];
    if (store.state.selectedSet.has(pathStr)) return true;
    if (hash && store.state.selectedSet.has(hash)) return true;
    if (filename && store.state.selectedSet.has(filename)) return true;
    const normImg = pathStr.toLowerCase().replace(/\\/g, "/");
    for (const fav of store.state.selectedSet) {
        const normFav = String(fav).toLowerCase().replace(/\\/g, "/");
        if (normFav === normImg || (filename && normFav.endsWith(filename.toLowerCase()))) {
            return true;
        }
    }
    return false;
}

export function resetFiltersUI() {
    store.state.selectedColorFilter = "";
    store.state.selectedTagFilters = [];
    store.state.showFavoritesOnly = false;
    store.state.showLibraryOnly = false;
    store.state.downloadStatusFilter = "";
    store.state.isMultiDownloadMode = false;
    if (store.state.selectedDownloadHashes) store.state.selectedDownloadHashes.clear();

    // Reset quick tag pills active state
    document.querySelectorAll("#quickTagsList .quick-tag-pill").forEach(p => p.classList.remove("active"));

    // Reset native dropdowns
    const categoryFilter = document.getElementById("categoryFilter");
    const colFilter = document.getElementById("colFilter");
    const tagFilter = document.getElementById("tagFilter");
    const downloadStateFilter = document.getElementById("downloadStateFilter");
    const toggleBulkBtn = document.getElementById("toggleBulkSelectBtn");
    const globalSearchInput = document.getElementById("globalSearchInput");
    if (categoryFilter) categoryFilter.value = "";
    if (colFilter) colFilter.value = "";
    if (tagFilter) tagFilter.value = "";
    if (downloadStateFilter) downloadStateFilter.value = "";
    if (toggleBulkBtn) toggleBulkBtn.textContent = "Select Multiple";
    if (globalSearchInput) globalSearchInput.value = "";

    // Reset active selected collection cards
    document.querySelectorAll(".category-card").forEach(c => c.classList.remove("active-selected"));
}

export function updateDownloadRemainingButton() {
    const images = store.state.currentImages || [];
    const total = images.length;
    const offline = images.filter(
        (i) => i.downloadState === "available_offline" || !!i.path
    ).length;
    const remaining = images.filter(
        (i) => i.downloadState === "cloud_only" || i.downloadState === "download_failed"
    ).length;
    const downloading = images.filter((i) => i.downloadState === "downloading").length;
    const allDownloaded = total > 0 && remaining === 0 && downloading === 0;
    const pct = total > 0 ? Math.round((offline / total) * 100) : 100;

    // 1. Catalog Filter Bar button
    const btn = document.getElementById("downloadAllRemainingBtn");
    if (btn) {
        if (remaining > 0) {
            btn.style.display = "";
            btn.textContent = `Download All Remaining (${remaining})`;
            btn.classList.add("olb-btn-highlight");
        } else {
            btn.style.display = "none";
        }
    }

    // 2. Prominent Dashboard Offline Library Banner
    const banner = document.getElementById("offlineLibraryBanner");
    const olbTitle = document.getElementById("olbTitleText");
    const olbSub = document.getElementById("olbSubText");
    const olbPct = document.getElementById("olbPercentBadge");
    const olbFill = document.getElementById("olbProgressFill");
    const olbDlBtn = document.getElementById("bannerDownloadRemainingBtn");
    const olbStarterBtn = document.getElementById("bannerOpenStarterBtn");
    if (banner) {
        const shouldShow = total > 0 && remaining > 0;
        banner.classList.toggle("hidden", !shouldShow);
        if (shouldShow) {
            if (olbTitle) {
                olbTitle.textContent = offline < 5
                    ? `Start with a 20–40 wallpaper pack or download all (${total})`
                    : `${offline} of ${total} wallpapers downloaded offline`;
            }
            if (olbSub) {
                olbSub.textContent = `${remaining} cloud-only wallpaper(s) can be browsed instantly via thumbnails. Download a curated 20–40 pack or grab everything for offline use.`;
            }
            if (olbPct) olbPct.textContent = `${pct}% offline`;
            if (olbFill) olbFill.style.width = `${pct}%`;
            if (olbDlBtn) olbDlBtn.textContent = `Download All Remaining (${remaining})`;
            if (olbStarterBtn) olbStarterBtn.style.display = "";
        } else if (olbStarterBtn) {
            olbStarterBtn.style.display = "none";
        }
    }

    // 3. Right Control Panel status & CTA
    const rightStatus = document.getElementById("rightSyncStatusText");
    const rightDlBtn = document.getElementById("rightDownloadAllRemainingBtn");
    const rightStarterBtn = document.getElementById("rightStarterPackBtn");
    if (rightStatus && total > 0) {
        rightStatus.textContent = remaining > 0
            ? `${offline} / ${total} offline`
            : `All ${total} offline`;
        rightStatus.style.color = remaining > 0 ? "#fbbf24" : "var(--success)";
    }
    if (rightDlBtn) {
        if (remaining > 0) {
            rightDlBtn.style.display = "";
            const sp = rightDlBtn.querySelector("span");
            if (sp) sp.textContent = `Download All Remaining (${remaining})`;
            else rightDlBtn.textContent = `Download All Remaining (${remaining})`;
        } else {
            rightDlBtn.style.display = "none";
        }
    }
    if (rightStarterBtn) {
        rightStarterBtn.style.display = allDownloaded ? "none" : "";
    }

    // 4. Settings Modal offline downloads card & starter pack entry points
    const setOfflineLbl = document.getElementById("settingOfflineCountLabel");
    const setDlBtn = document.getElementById("settingDownloadRemainingBtn");
    const setStarterBtn = document.getElementById("settingOpenStarterPackBtn");
    const setEditInterestsBtn = document.getElementById("settingEditInterestsBtn");
    if (setOfflineLbl && total > 0) {
        setOfflineLbl.textContent = remaining > 0
            ? `${offline} offline · ${remaining} in cloud`
            : `All ${total} wallpapers offline`;
    }
    if (setDlBtn) {
        setDlBtn.disabled = remaining === 0;
        const sp = setDlBtn.querySelector("span");
        const label = remaining > 0
            ? `Download All Remaining (${remaining})`
            : "All Wallpapers Downloaded";
        if (sp) sp.textContent = label;
        else setDlBtn.textContent = label;
    }
    if (setStarterBtn) {
        setStarterBtn.style.display = allDownloaded ? "none" : "";
    }
    if (setEditInterestsBtn) {
        setEditInterestsBtn.style.display = allDownloaded ? "none" : "";
    }
}

function wireCatalogActionControls() {
    const categoryFilter = document.getElementById("categoryFilter");
    const downloadStateFilter = document.getElementById("downloadStateFilter");
    const downloadFilteredBtn = document.getElementById("downloadFilteredBtn");
    const downloadAllRemainingBtn = document.getElementById("downloadAllRemainingBtn");
    const toggleBulkBtn = document.getElementById("toggleBulkSelectBtn");

    updateDownloadRemainingButton();

    if (categoryFilter && !categoryFilter.dataset.wired) {
        categoryFilter.dataset.wired = "true";
        categoryFilter.addEventListener("change", () => renderCatalog());
    }
    if (downloadStateFilter && !downloadStateFilter.dataset.wired) {
        downloadStateFilter.dataset.wired = "true";
        downloadStateFilter.addEventListener("change", () => {
            store.state.downloadStatusFilter = downloadStateFilter.value;
            renderCatalog();
        });
    }
    if (toggleBulkBtn && !toggleBulkBtn.dataset.wired) {
        toggleBulkBtn.dataset.wired = "true";
        toggleBulkBtn.addEventListener("click", () => {
            store.state.isMultiDownloadMode = !store.state.isMultiDownloadMode;
            if (!store.state.isMultiDownloadMode && store.state.selectedDownloadHashes) {
                store.state.selectedDownloadHashes.clear();
            }
            toggleBulkBtn.textContent = store.state.isMultiDownloadMode ? "Done Selecting" : "Select Multiple";
            renderCatalog();
        });
    }
    if (downloadAllRemainingBtn && !downloadAllRemainingBtn.dataset.wired) {
        downloadAllRemainingBtn.dataset.wired = "true";
        downloadAllRemainingBtn.addEventListener("click", async () => {
            if (!window.api.enqueueRemainingWallpapers) return;
            downloadAllRemainingBtn.disabled = true;
            try {
                const res = await window.api.enqueueRemainingWallpapers(false);
                if (res?.enqueuedCount > 0) {
                    showToast(`Queued ${res.enqueuedCount} remaining wallpaper(s) for offline download!`, "success");
                } else {
                    showToast("All available wallpapers are already offline.", "info");
                }
            } catch (err) {
                showToast("Could not queue remaining wallpapers: " + err.message, "error");
            } finally {
                downloadAllRemainingBtn.disabled = false;
                updateDownloadRemainingButton();
            }
        });
    }
    if (downloadFilteredBtn && !downloadFilteredBtn.dataset.wired) {
        downloadFilteredBtn.dataset.wired = "true";
        downloadFilteredBtn.addEventListener("click", async () => {
            const colId = document.getElementById("colFilter")?.value || "";
            const catVal = document.getElementById("categoryFilter")?.value || "";
            if (colId && window.api.enqueueCollection) {
                const count = await window.api.enqueueCollection(Number(colId));
                showToast(count > 0 ? `Queued ${count} collection wallpaper(s) for download` : "All wallpapers in this collection are already offline.", "info");
                return;
            }
            if (catVal && window.api.enqueueCategory) {
                const count = await window.api.enqueueCategory(catVal);
                showToast(count > 0 ? `Queued ${count} ${catVal} wallpaper(s) for download` : `All ${catVal} wallpapers are already offline.`, "info");
                return;
            }
            if (window.api.enqueueRemainingWallpapers) {
                const res = await window.api.enqueueRemainingWallpapers(false);
                showToast(res?.enqueuedCount > 0 ? `Queued ${res.enqueuedCount} remaining wallpaper(s) for download!` : "All wallpapers are already offline.", "info");
                return;
            }
            showToast("Select a Category or Collection filter first to batch download it.", "info");
        });
    }
}

// 1. Populate Category, Collection and Tag filters + Search Quick Tags
export function populateFiltersAndDropdowns() {
    const categoryFilter = document.getElementById("categoryFilter");
    const colFilter = document.getElementById("colFilter");
    const tagFilter = document.getElementById("tagFilter");
    if (!colFilter || !tagFilter) return;

    const activeCatFilter = categoryFilter ? categoryFilter.value : "";
    const activeColFilter = colFilter.value;
    const activeTagFilter = tagFilter.value;

    if (categoryFilter) {
        categoryFilter.innerHTML = '<option value="">All Categories</option>';
        const categories = Array.from(new Set(
            (store.state.currentImages || [])
                .map(i => i.primaryCategory)
                .filter(Boolean)
        )).sort();
        categories.forEach(cat => {
            categoryFilter.innerHTML += `<option value="${cat}">${cat}</option>`;
        });
        categoryFilter.value = activeCatFilter;
    }

    // Clear dropdown filters
    colFilter.innerHTML = '<option value="">All Collections</option>';
    tagFilter.innerHTML = '<option value="">All Tags</option>';

    const localMetadata = store.state.localMetadata;

    // Populate tags dropdown
    (localMetadata.tags || []).forEach(tag => {
        tagFilter.innerHTML += `<option value="${tag.id}">${tag.name}</option>`;
    });

    // Populate search quick-tags pills bar
    renderSearchQuickTags();

    // Restore selections
    tagFilter.value = activeTagFilter;

    // Populate collections dropdown
    updateCollectionsDropdowns(activeColFilter);

    wireCatalogActionControls();

    // Initialize All Collections Explorer modal & Search Auto-Suggest
    initAllCollectionsModal();
    initSearchAutoSuggest();
}

export function renderSearchQuickTags() {
    const container = document.getElementById("quickTagsList");
    if (!container) return;
    container.innerHTML = "";

    const localMetadata = store.state.localMetadata;
    if (!localMetadata.tags || localMetadata.tags.length === 0) return;

    // Pick 10 randomized tags for dynamic suggestion
    const shuffled = [...localMetadata.tags].sort(() => 0.5 - Math.random()).slice(0, 10);

    shuffled.forEach(tag => {
        const pill = document.createElement("div");
        pill.className = "quick-tag-pill";
        const globalSearchInput = document.getElementById("globalSearchInput");
        if (globalSearchInput && (globalSearchInput.value || "").toLowerCase().includes((tag.name || "").toLowerCase())) {
            pill.classList.add("active");
        }
        pill.textContent = `#${tag.name}`;
        pill.addEventListener("click", () => {
            if (!globalSearchInput) return;
            if ((globalSearchInput.value || "").toLowerCase() === (tag.name || "").toLowerCase()) {
                globalSearchInput.value = "";
                pill.classList.remove("active");
            } else {
                globalSearchInput.value = tag.name;
                document.querySelectorAll("#quickTagsList .quick-tag-pill").forEach(p => p.classList.remove("active"));
                pill.classList.add("active");
            }
            renderCatalog();
        });
        container.appendChild(pill);
    });

    const shuffleBtn = document.getElementById("shuffleTagsBtn");
    if (shuffleBtn && !shuffleBtn.dataset.wired) {
        shuffleBtn.dataset.wired = "true";
        shuffleBtn.addEventListener("click", () => {
            renderSearchQuickTags();
        });
    }
}

export function updateCollectionsDropdowns(selectedColFilterId = "") {
    const colFilter = document.getElementById("colFilter");
    if (!colFilter) return;

    colFilter.innerHTML = '<option value="">All Collections</option>';
    colFilter.disabled = false;

    store.state.localMetadata.collections.forEach(col => {
        colFilter.innerHTML += `<option value="${col.id}">${col.name}</option>`;
    });

    colFilter.value = selectedColFilterId;
}

// Helper: Calculate statistics map for collections
function getCollectionStatsMap() {
    const localMetadata = store.state.localMetadata;
    const currentImages = store.state.currentImages || [];

    const colMap = {};
    localMetadata.collections.forEach(col => {
        colMap[col.id] = { id: col.id, name: col.name, count: 0, cover: "" };
    });

    currentImages.forEach(img => {
        const hash = img.filename.split(".")[0];
        const meta = localMetadata.wallpaper_metadata[hash] || {};
        const collectionIds = Array.isArray(meta.collection_ids)
            ? meta.collection_ids
            : (meta.collection_id ? [meta.collection_id] : []);

        collectionIds.forEach(colId => {
            if (colMap[colId]) {
                colMap[colId].count++;
                if (!colMap[colId].cover) {
                    colMap[colId].cover = resolveWallpaperSrc(img, false);
                }
            }
        });
    });

    return colMap;
}

// Auto-scrolling horizontal rows engine (Recently Added, Collections, Random Discoveries)
const activeScrollers = new WeakMap();

export function attachHorizontalAutoScroll(container) {
    if (!container) return;
    if (activeScrollers.has(container)) {
        cancelAnimationFrame(activeScrollers.get(container));
        activeScrollers.delete(container);
    }

    let isPaused = false;
    let resumeTimeout = null;
    let accumulatedScroll = container.scrollLeft || 0;

    const pause = () => {
        isPaused = true;
        if (resumeTimeout) clearTimeout(resumeTimeout);
    };

    const resume = (delay = 600) => {
        if (resumeTimeout) clearTimeout(resumeTimeout);
        resumeTimeout = setTimeout(() => {
            isPaused = false;
            accumulatedScroll = container.scrollLeft;
        }, delay);
    };

    container.onmouseenter = pause;
    container.onmouseleave = () => resume(400);
    container.ontouchstart = pause;
    container.ontouchend = () => resume(800);

    // Listen to wheel events on container to pause gently when user manually scrolls
    if (!container.dataset.autoscrollWheelBound) {
        container.dataset.autoscrollWheelBound = "true";
        container.addEventListener("wheel", () => {
            pause();
            accumulatedScroll = container.scrollLeft;
            resume(1000);
        }, { passive: true });
    }

    let lastTime = performance.now();
    const speed = 0.55; // Silky smooth ~33px/sec at 60fps

    function loop(now) {
        const delta = Math.min(now - lastTime, 50);
        lastTime = now;

        if (!isPaused && container.scrollWidth > container.clientWidth) {
            accumulatedScroll += speed * (delta / 16.67);
            const maxScroll = container.scrollWidth - container.clientWidth;
            if (accumulatedScroll >= maxScroll - 1) {
                accumulatedScroll = 0;
            }
            container.scrollLeft = Math.round(accumulatedScroll);
        } else if (!isPaused) {
            // Keep accumulator in sync if container was scrolled externally
            accumulatedScroll = container.scrollLeft;
        }

        const id = requestAnimationFrame(loop);
        activeScrollers.set(container, id);
    }

    const id = requestAnimationFrame(loop);
    activeScrollers.set(container, id);
}

// 2. Render Overhauled Collections Horizontal Section
export function renderCategorySection() {
    const grid = document.getElementById("categoriesGrid");
    const countBadge = document.getElementById("collectionsCountBadge");
    if (!grid) return;
    grid.innerHTML = "";

    const localMetadata = store.state.localMetadata;
    if (countBadge) {
        countBadge.textContent = String(localMetadata.collections.length);
    }

    // Always wire up View All Collections modal handlers
    initAllCollectionsModal();

    if (localMetadata.collections.length === 0) {
        grid.innerHTML = '<span style="color:var(--text-muted); font-size:12px; padding:10px;">No collections created yet</span>';
        return;
    }

    const colMap = getCollectionStatsMap();
    const colFilter = document.getElementById("colFilter");

    localMetadata.collections.forEach(col => {
        const stats = colMap[col.id] || { id: col.id, name: col.name, count: 0, cover: "" };
        const card = createCollectionCardElement(col, stats, colFilter);
        grid.appendChild(card);
    });

    // Enable smooth horizontal wheel scroll on categories grid
    if (!grid.dataset.wheelWired) {
        grid.dataset.wheelWired = "true";
        grid.addEventListener("wheel", (e) => {
            if (e.ctrlKey || Math.abs(e.deltaY) < 0.01) return;
            if (grid.scrollWidth <= grid.clientWidth) return;
            e.preventDefault();
            grid.scrollLeft += e.deltaY * 1.5;
        }, { passive: false });
    }

    attachHorizontalAutoScroll(grid);
}

// Helper: Create a standard overhauled collection card DOM element
function createCollectionCardElement(col, stats, colFilter) {
    const card = document.createElement("div");
    card.className = "category-card";
    if (colFilter && colFilter.value && String(colFilter.value) === String(col.id)) {
        card.classList.add("active-selected");
    }

    const colors = ["#2b5c8f", "#126e51", "#8f3b2b", "#772b8f", "#8f7c2b", "#1a73e8", "#38bdf8", "#a855f7"];
    const color = colors[Math.abs(col.name.split("").reduce((a, b) => a + b.charCodeAt(0), 0)) % colors.length];

    if (stats.cover) {
        card.innerHTML = `<img class="category-card-img" src="${stats.cover}" alt="${col.name}" loading="lazy" />`;
    } else {
        card.style.backgroundColor = color;
    }

    const overlay = document.createElement("div");
    overlay.className = "category-card-overlay";
    overlay.innerHTML = `
        <span class="category-card-badge">⚡ ${stats.count}</span>
        <div class="category-card-info">
            <span class="category-card-title">${col.name}</span>
            <span class="category-card-subtitle">${stats.count} ${stats.count === 1 ? 'wallpaper' : 'wallpapers'}</span>
        </div>
    `;

    card.appendChild(overlay);

    card.addEventListener("click", () => {
        document.getElementById("allCollectionsModal")?.classList.add("hidden");
        if (colFilter) {
            if (colFilter.value && String(colFilter.value) === String(col.id)) {
                colFilter.value = "";
            } else {
                colFilter.value = col.id;
            }
            colFilter.dispatchEvent(new Event("change"));
            
            // Highlight active cards across grids
            document.querySelectorAll(".category-card").forEach(c => c.classList.remove("active-selected"));
            if (colFilter.value) {
                card.classList.add("active-selected");
            }
            document.getElementById("catalogFilterSection")?.scrollIntoView({ behavior: "smooth" });
        }
    });

    return card;
}

// 2b. All Collections Explorer Modal Logic
export function initAllCollectionsModal() {
    const modal = document.getElementById("allCollectionsModal");
    if (!modal) return;

    const viewAllBtn = document.getElementById("viewAllCollectionsBtn");
    const closeBtn = document.getElementById("closeAllCollectionsModal");
    const backdrop = document.getElementById("allCollectionsModalBackdrop");
    const modalSearch = document.getElementById("modalCollectionSearch");

    if (viewAllBtn && !viewAllBtn.dataset.wired) {
        viewAllBtn.dataset.wired = "true";
        viewAllBtn.addEventListener("click", () => openAllCollectionsModal());
    }

    if (closeBtn && !closeBtn.dataset.wired) {
        closeBtn.dataset.wired = "true";
        closeBtn.addEventListener("click", () => modal.classList.add("hidden"));
    }

    if (backdrop && !backdrop.dataset.wired) {
        backdrop.dataset.wired = "true";
        backdrop.addEventListener("click", () => modal.classList.add("hidden"));
    }

    if (modalSearch && !modalSearch.dataset.wired) {
        modalSearch.dataset.wired = "true";
        modalSearch.addEventListener("input", () => {
            renderAllCollectionsModalGrid(modalSearch.value);
        });
    }
}

export function openAllCollectionsModal() {
    const modal = document.getElementById("allCollectionsModal");
    if (!modal) return;
    initAllCollectionsModal();
    renderAllCollectionsModalGrid();
    modal.classList.remove("hidden");
    const modalSearch = document.getElementById("modalCollectionSearch");
    if (modalSearch) {
        modalSearch.value = "";
        setTimeout(() => modalSearch.focus(), 50);
    }
}

export function renderAllCollectionsModalGrid(filterQuery = "") {
    const modalGrid = document.getElementById("allCollectionsModalGrid");
    const modalBadge = document.getElementById("allColsModalBadge");
    if (!modalGrid) return;
    modalGrid.innerHTML = "";

    const localMetadata = store.state.localMetadata;
    const colMap = getCollectionStatsMap();
    const colFilter = document.getElementById("colFilter");

    let collections = localMetadata.collections;
    if (filterQuery) {
        const q = filterQuery.toLowerCase().trim();
        collections = collections.filter(c => c.name.toLowerCase().includes(q));
    }

    if (modalBadge) {
        modalBadge.textContent = `${collections.length} ${collections.length === 1 ? 'Collection' : 'Collections'}`;
    }

    if (collections.length === 0) {
        modalGrid.innerHTML = '<span style="color:var(--text-muted); font-size:12px; grid-column:1/-1; text-align:center; padding:30px;">No matching collections found</span>';
        return;
    }

    collections.forEach(col => {
        const stats = colMap[col.id] || { id: col.id, name: col.name, count: 0, cover: "" };
        const card = createCollectionCardElement(col, stats, colFilter);
        card.addEventListener("click", () => {
            document.getElementById("allCollectionsModal")?.classList.add("hidden");
        });
        modalGrid.appendChild(card);
    });
}

// 3. Render Recently Added horizontal row
export function renderRecentlyAdded() {
    const container = document.getElementById("recentlyAddedRow");
    if (!container) return;
    container.innerHTML = "";

    const currentImages = store.state.currentImages || [];
    const localMetadata = store.state.localMetadata;

    if (currentImages.length === 0) {
        container.innerHTML = '<span style="color:var(--text-muted); font-size:12px; padding:10px;">No wallpapers loaded</span>';
        return;
    }

    const list = currentImages.slice(-6).reverse();
    list.forEach(img => {
        const hash = img.filename.split(".")[0];
        const meta = localMetadata.wallpaper_metadata[hash] || {};
        const collectionIds = Array.isArray(meta.collection_ids) ? meta.collection_ids : (meta.collection_id ? [meta.collection_id] : []);
        const matchedCols = localMetadata.collections.filter(c => collectionIds.includes(Number(c.id)));
        const colNames = matchedCols.map(c => c.name).join(", ") || "";

        let friendlyName = meta.title || "";
        if (!friendlyName) {
            const wtags = meta.tags ? localMetadata.tags.filter(t => meta.tags.includes(t.id)) : [];
            if (wtags.length > 0) {
                friendlyName = wtags.slice(0, 2).map(t => `#${t.name}`).join(" ");
            } else if (colNames) {
                friendlyName = colNames;
            } else {
                const base = img.filename.replace(/\.[^/.]+$/, "");
                friendlyName = base.length <= 16 ? base : `Wallpaper #${base.slice(0, 6)}`;
            }
        }

        const isFav = store.state.selectedSet.has(String(img.path));
        const cacheBuster = img.mtimeMs ? `?v=${img.mtimeMs}` : "";

        const card = document.createElement("div");
        card.className = "horizontal-card";
        card.title = img.filename;
        const previewSrc = resolveWallpaperSrc(img, false);
        const isOffline = img.downloadState === "available_offline" || !!img.path;
        const finalSrc = isOffline ? `${previewSrc}${cacheBuster}` : previewSrc;
        card.innerHTML = `
            <img src="${finalSrc}" class="horizontal-card-img" alt="${img.filename}" draggable="false" loading="lazy" decoding="async" />
            <button class="card-fav-btn ${isFav ? 'active' : ''}" type="button" title="${isFav ? 'Remove from favorites' : 'Add to favorites'}">
                ${isFav ? '❤️' : '♡'}
            </button>
            <div class="horizontal-card-overlay">
                <div class="horizontal-card-title">${friendlyName}</div>
                <div class="horizontal-card-meta">${colNames || img.primaryCategory || "Featured"}</div>
            </div>
        `;

        const favBtn = card.querySelector(".card-fav-btn");
        if (favBtn) {
            favBtn.addEventListener("click", async (e) => {
                e.stopPropagation();
                const key = String(img.path);
                const isSelected = !store.state.selectedSet.has(key);
                if (isSelected) store.state.selectedSet.add(key);
                else store.state.selectedSet.delete(key);
                favBtn.classList.toggle("active", isSelected);
                favBtn.textContent = isSelected ? "❤️" : "♡";
                await window.api.toggleSelection(key, isSelected);
                const navFav = document.getElementById("navFavoritesBadge");
                if (navFav) navFav.textContent = String(store.state.selectedSet.size);
                showToast(isSelected ? "Added to favorites" : "Removed from favorites", "success");
            });
        }

        card.addEventListener("click", () => openDetailDrawer(img));
        container.appendChild(card);
    });

    setTimeout(() => {
        updateNavButtonsVisibility(
            document.getElementById("recentlyAddedRow"),
            document.getElementById("recentlyAddedPrevBtn"),
            document.getElementById("recentlyAddedNextBtn")
        );
        attachHorizontalAutoScroll(container);
    }, 100);
}

// 4. Render Random Discoveries horizontal row
export function renderRandomDiscoveries() {
    const container = document.getElementById("randomRow");
    if (!container) return;
    container.innerHTML = "";

    const currentImages = store.state.currentImages || [];
    const localMetadata = store.state.localMetadata;

    if (currentImages.length === 0) {
        container.innerHTML = '<span style="color:var(--text-muted); font-size:12px; padding:10px;">No wallpapers loaded</span>';
        return;
    }

    const shuffled = [...currentImages].sort(() => 0.5 - Math.random());
    const list = shuffled.slice(0, 6);

    list.forEach(img => {
        const hash = img.filename.split(".")[0];
        const meta = localMetadata.wallpaper_metadata[hash] || {};
        const collectionIds = Array.isArray(meta.collection_ids) ? meta.collection_ids : (meta.collection_id ? [meta.collection_id] : []);
        const matchedCols = localMetadata.collections.filter(c => collectionIds.includes(Number(c.id)));
        const colNames = matchedCols.map(c => c.name).join(", ") || "";

        let friendlyName = meta.title || "";
        if (!friendlyName) {
            const wtags = meta.tags ? localMetadata.tags.filter(t => meta.tags.includes(t.id)) : [];
            if (wtags.length > 0) {
                friendlyName = wtags.slice(0, 2).map(t => `#${t.name}`).join(" ");
            } else if (colNames) {
                friendlyName = colNames;
            } else {
                const base = img.filename.replace(/\.[^/.]+$/, "");
                friendlyName = base.length <= 16 ? base : `Wallpaper #${base.slice(0, 6)}`;
            }
        }

        const isFav = store.state.selectedSet.has(String(img.path));
        const cacheBuster = img.mtimeMs ? `?v=${img.mtimeMs}` : "";

        const card = document.createElement("div");
        card.className = "horizontal-card";
        card.title = img.filename;
        const previewSrc = resolveWallpaperSrc(img, false);
        const isOffline = img.downloadState === "available_offline" || !!img.path;
        const finalSrc = isOffline ? `${previewSrc}${cacheBuster}` : previewSrc;
        card.innerHTML = `
            <img src="${finalSrc}" class="horizontal-card-img" alt="${img.filename}" draggable="false" loading="lazy" decoding="async" />
            <button class="card-fav-btn ${isFav ? 'active' : ''}" type="button" title="${isFav ? 'Remove from favorites' : 'Add to favorites'}">
                ${isFav ? '❤️' : '♡'}
            </button>
            <div class="horizontal-card-overlay">
                <div class="horizontal-card-title">${friendlyName}</div>
                <div class="horizontal-card-meta">${colNames || img.primaryCategory || "Featured"}</div>
            </div>
        `;

        const favBtn = card.querySelector(".card-fav-btn");
        if (favBtn) {
            favBtn.addEventListener("click", async (e) => {
                e.stopPropagation();
                const key = String(img.path);
                const isSelected = !store.state.selectedSet.has(key);
                if (isSelected) store.state.selectedSet.add(key);
                else store.state.selectedSet.delete(key);
                favBtn.classList.toggle("active", isSelected);
                favBtn.textContent = isSelected ? "❤️" : "♡";
                await window.api.toggleSelection(key, isSelected);
                const navFav = document.getElementById("navFavoritesBadge");
                if (navFav) navFav.textContent = String(store.state.selectedSet.size);
                showToast(isSelected ? "Added to favorites" : "Removed from favorites", "success");
            });
        }

        card.addEventListener("click", () => openDetailDrawer(img));
        container.appendChild(card);
    });

    setTimeout(() => {
        updateNavButtonsVisibility(
            document.getElementById("randomRow"),
            document.getElementById("randomPrevBtn"),
            document.getElementById("randomNextBtn")
        );
        attachHorizontalAutoScroll(container);
    }, 100);
}

// 5. Explore Catalog Grid (with search filter logic)
export function renderCatalog() {
    const gallery = document.getElementById("gallery");
    if (!gallery) return;
    gallery.innerHTML = "";
    updateDownloadRemainingButton();

    const globalSearchInput = document.getElementById("globalSearchInput");
    const categoryFilter = document.getElementById("categoryFilter");
    const colFilter = document.getElementById("colFilter");
    const tagFilter = document.getElementById("tagFilter");
    const downloadStateFilter = document.getElementById("downloadStateFilter");
    const headerBackBtn = document.getElementById("headerBackBtn");

    const query = (globalSearchInput?.value || "").toLowerCase().trim();
    const catFilterVal = categoryFilter?.value || "";
    const colFilterId = colFilter?.value || "";
    const tagFilterId = tagFilter?.value || "";
    const statusFilterVal = downloadStateFilter?.value || store.state.downloadStatusFilter || "";

    const isSearching = !!query || !!catFilterVal || !!colFilterId || !!tagFilterId || !!statusFilterVal || !!store.state.selectedColorFilter || (store.state.selectedTagFilters && store.state.selectedTagFilters.length > 0) || store.state.showFavoritesOnly || store.state.showLibraryOnly;
    const sliderSect = document.getElementById("heroSliderSection");
    const addedSect = document.getElementById("recentlyAddedSection");
    const catSect = document.getElementById("categoriesSection");
    const randSect = document.getElementById("randomSection");

    if (sliderSect) sliderSect.style.display = isSearching ? "none" : "";
    if (addedSect) addedSect.style.display = isSearching ? "none" : "";
    if (catSect) catSect.style.display = isSearching ? "none" : "";
    if (randSect) randSect.style.display = isSearching ? "none" : "";

    if (headerBackBtn) {
        headerBackBtn.style.display = isSearching ? "inline-flex" : "none";
    }

    const catalogTitle = document.getElementById("catalogTitle");
    if (catalogTitle) {
        if (query) {
            catalogTitle.innerText = `Search Results for "${(globalSearchInput?.value || "").trim()}"`;
        } else if (store.state.showFavoritesOnly) {
            catalogTitle.innerText = `Favorite Wallpapers (${store.state.selectedSet.size})`;
        } else if (store.state.showLibraryOnly) {
            const offlineCount = (store.state.currentImages || []).filter(i => i.downloadState === "available_offline" || !!i.path).length;
            catalogTitle.innerText = `Offline Library (${offlineCount})`;
        } else if (catFilterVal) {
            catalogTitle.innerText = `Category: ${catFilterVal}`;
        } else if (colFilterId) {
            const col = store.state.collectionsById.get(Number(colFilterId))
                || (store.state.localMetadata.collections || []).find(c => String(c.id) === String(colFilterId));
            catalogTitle.innerText = col ? `Collection: ${col.name}` : "Explore Wallpapers";
        } else if (tagFilterId) {
            const tag = store.state.tagsById.get(Number(tagFilterId))
                || (store.state.localMetadata.tags || []).find(t => String(t.id) === String(tagFilterId));
            catalogTitle.innerText = tag ? `Tag: ${tag.name}` : "Explore Wallpapers";
        } else if (statusFilterVal) {
            const statusLabels = {
                available_offline: "Offline Ready",
                cloud_only: "Cloud Only",
                downloading: "Downloading",
                download_failed: "Download Failed",
            };
            catalogTitle.innerText = `Filter: ${statusLabels[statusFilterVal] || statusFilterVal}`;
        } else if (store.state.selectedColorFilter) {
            catalogTitle.innerText = `Color: ${store.state.selectedColorFilter}`;
        } else if (store.state.selectedTagFilters && store.state.selectedTagFilters.length > 0) {
            const tagNames = store.state.selectedTagFilters.map(id => store.state.tagsById.get(Number(id))?.name || "").filter(Boolean);
            catalogTitle.innerText = `Tags: ${tagNames.join(", ")}`;
        } else {
            catalogTitle.innerText = "Explore All Wallpapers";
        }
    }

    // Scored & Ranked Search Matching Engine (O(1) Map lookups)
    const scoredItems = (store.state.currentImages || []).map(img => {
        const hash = img.hash || img.filename.split(".")[0];
        const meta = store.state.localMetadata.wallpaper_metadata[hash] || {};
        const collectionIds = Array.isArray(meta.collection_ids) ? meta.collection_ids : (meta.collection_id ? [meta.collection_id] : []);
        const wtags = Array.isArray(meta.tags)
            ? meta.tags.map(id => store.state.tagsById.get(Number(id))).filter(Boolean)
            : [];
        const matchedCols = collectionIds.map(id => store.state.collectionsById.get(Number(id))).filter(Boolean);
        const dlState = img.downloadState || (img.path ? "available_offline" : "cloud_only");
        const isOffline = dlState === "available_offline";
        const primaryCat = img.primaryCategory || meta.primary_category || "";

        // Mandatory dropdown & tab filters
        if (store.state.showFavoritesOnly && !isWallpaperFavorite(img)) return null;
        if (store.state.showLibraryOnly && !isOffline) return null;
        if (catFilterVal && primaryCat.toLowerCase() !== catFilterVal.toLowerCase()) return null;
        if (statusFilterVal && dlState !== statusFilterVal) return null;
        if (colFilterId && !collectionIds.some(id => String(id) === String(colFilterId))) return null;
        if (tagFilterId && (!meta.tags || !meta.tags.includes(Number(tagFilterId)))) return null;
        if (store.state.selectedTagFilters && store.state.selectedTagFilters.length > 0) {
            const hasAllPills = store.state.selectedTagFilters.every(id => meta.tags && meta.tags.includes(Number(id)));
            if (!hasAllPills) return null;
        }

        let score = 1;

        if (query) {
            score = 0;
            const q = query.toLowerCase();

            // Tag matches (highest priority)
            wtags.forEach(t => {
                const tagName = t.name.toLowerCase();
                if (tagName === q) score += 100;
                else if (tagName.startsWith(q)) score += 65;
                else if (tagName.includes(q)) score += 40;
            });

            // Collection matches (high priority)
            matchedCols.forEach(c => {
                const colName = c.name.toLowerCase();
                if (colName === q) score += 90;
                else if (colName.startsWith(q)) score += 55;
                else if (colName.includes(q)) score += 35;
            });

            // Title / Description / Filename matches
            const title = (meta.title || meta.file_name || img.filename).toLowerCase();
            if (title === q) score += 80;
            else if (title.startsWith(q)) score += 45;
            else if (title.includes(q)) score += 25;

            const desc = (meta.description || "").toLowerCase();
            if (desc.includes(q)) score += 15;

            if (score === 0) return null;
        }

        return { img, score };
    }).filter(Boolean);

    // Sort by relevance score descending
    scoredItems.sort((a, b) => b.score - a.score);
    const filtered = scoredItems.map(item => item.img);

    if (filtered.length === 0) {
        gallery.innerHTML = '<span style="color:var(--text-muted); font-size:12px; grid-column: 1/-1; text-align:center; padding:40px;">No wallpapers match filters</span>';
        return;
    }

    if (window._catalogObserver) {
        window._catalogObserver.disconnect();
        window._catalogObserver = null;
    }

    const BATCH_SIZE = 24;
    let currentRenderIndex = 0;
    let sentinelEl = null;

    function renderBatch() {
        const nextBatch = filtered.slice(currentRenderIndex, currentRenderIndex + BATCH_SIZE);
        if (nextBatch.length === 0) {
            if (sentinelEl) {
                sentinelEl.remove();
                sentinelEl = null;
            }
            return;
        }

        const fragment = document.createDocumentFragment();
        nextBatch.forEach((imgData, batchIdx) => {
            const index = currentRenderIndex + batchIdx;
            const card = document.createElement("div");
            card.className = "card wallpaper-card";
            if (store.state.isManageSlideshowMode && isWallpaperFavorite(imgData)) {
                card.classList.add("selected");
            }

            const isVideo = imgData.mediaType === "video";
            const isAnimated = imgData.mediaType === "animated";
            const cacheBuster = imgData.mtimeMs ? `?v=${imgData.mtimeMs}` : "";
            const previewSrc = resolveWallpaperSrc(imgData, false);
            const isCardOffline = imgData.downloadState === "available_offline" || !!imgData.path;

            const mediaEl = isVideo ? document.createElement("video") : document.createElement("img");
            mediaEl.className = "card-img";
            if (isVideo) {
                mediaEl.src = previewSrc;
                mediaEl.muted = true;
                mediaEl.loop = true;
                mediaEl.playsInline = true;
                mediaEl.preload = "metadata";
                card.addEventListener("mouseenter", () => {
                    mediaEl.play().catch(() => {});
                });
                card.addEventListener("mouseleave", () => {
                    if (!mediaEl.paused) mediaEl.pause();
                });
            } else {
                mediaEl.src = isCardOffline ? (previewSrc + cacheBuster) : previewSrc;
                mediaEl.alt = imgData.filename;
                mediaEl.loading = "lazy";
                mediaEl.decoding = "async";
            }

            if (store.state.isManageSlideshowMode) {
                const overlay = document.createElement("div");
                overlay.className = "overlay";
                const overlayText = document.createElement("div");
                overlayText.className = "overlay-text";
                overlayText.innerText = isWallpaperFavorite(imgData) ? "Selected" : "Select";
                overlay.appendChild(overlayText);
                card.appendChild(mediaEl);
                card.appendChild(overlay);
            } else {
                card.appendChild(mediaEl);
                if (isVideo || isAnimated) {
                    const livePill = document.createElement("span");
                    livePill.style.cssText =
                        "position:absolute;bottom:8px;left:8px;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:800;letter-spacing:0.4px;background:rgba(232,155,91,0.94);color:#090a0d;z-index:3;pointer-events:none;";
                    livePill.textContent = isVideo ? "LIVE VIDEO" : "LIVE GIF";
                    card.appendChild(livePill);
                }

                const isFav = isWallpaperFavorite(imgData);
                const favBtn = document.createElement("button");
                favBtn.className = `card-fav-btn ${isFav ? 'active' : ''}`;
                favBtn.type = "button";
                favBtn.title = isFav ? "Remove from favorites" : "Add to favorites";
                favBtn.innerHTML = isFav ? "❤️" : "♡";
                favBtn.addEventListener("click", async (e) => {
                    e.stopPropagation();
                    const key = String(imgData.path);
                    const isSelected = !isWallpaperFavorite(imgData);
                    if (isSelected) store.state.selectedSet.add(key);
                    else {
                        store.state.selectedSet.delete(key);
                        const hash = imgData.filename.split(".")[0];
                        store.state.selectedSet.delete(hash);
                        store.state.selectedSet.delete(imgData.filename);
                    }
                    favBtn.classList.toggle("active", isSelected);
                    favBtn.innerHTML = isSelected ? "❤️" : "♡";
                    await window.api.toggleSelection(key, isSelected);
                    const navFav = document.getElementById("navFavoritesBadge");
                    if (navFav) navFav.textContent = String(store.state.selectedSet.size);
                    showToast(isSelected ? "Added to favorites" : "Removed from favorites", "success");
                });
                card.appendChild(favBtn);

                const itemHash = imgData.hash || imgData.filename.split(".")[0];
                const dlState = imgData.downloadState || (imgData.path ? "available_offline" : "cloud_only");

                if (store.state.isMultiDownloadMode) {
                    const cb = document.createElement("input");
                    cb.type = "checkbox";
                    cb.className = "card-bulk-checkbox";
                    cb.checked = store.state.selectedDownloadHashes.has(itemHash);
                    cb.title = "Select for batch download";
                    cb.addEventListener("click", (e) => e.stopPropagation());
                    cb.addEventListener("change", () => {
                        if (cb.checked) store.state.selectedDownloadHashes.add(itemHash);
                        else store.state.selectedDownloadHashes.delete(itemHash);
                        updateBulkDownloadBar();
                    });
                    card.appendChild(cb);
                } else if (dlState !== "available_offline") {
                    const statusBadge = document.createElement("span");
                    statusBadge.className = `card-status-badge ${dlState}`;
                    statusBadge.textContent = dlState === "downloading" ? "Downloading" : (dlState === "download_failed" ? "Retry" : "Cloud");
                    card.appendChild(statusBadge);

                    const dlBtn = document.createElement("button");
                    dlBtn.className = "card-download-btn";
                    dlBtn.type = "button";
                    dlBtn.title = dlState === "download_failed" ? "Retry 4K download" : "Download 4K original";
                    dlBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`;
                    dlBtn.addEventListener("click", async (e) => {
                        e.stopPropagation();
                        dlBtn.disabled = true;
                        statusBadge.className = "card-status-badge downloading";
                        statusBadge.textContent = "Queued";
                        if (window.api.enqueueWallpapers) {
                            await window.api.enqueueWallpapers([itemHash]);
                        }
                    });
                    card.appendChild(dlBtn);
                }
            }

            const hash = imgData.filename.split(".")[0];
            const meta = store.state.localMetadata.wallpaper_metadata[hash] || {};
            if (meta.quality) {
                const qBadge = document.createElement("span");
                qBadge.className = "card-badge quality-badge";
                qBadge.innerText = meta.quality;
                card.appendChild(qBadge);
            }
            if (meta.style) {
                const sBadge = document.createElement("span");
                sBadge.className = "card-badge style-badge";
                sBadge.innerText = meta.style;
                card.appendChild(sBadge);
            }

            // Dynamic Accent color syncing on hover
            card.addEventListener("mouseenter", () => {
                if (meta.primary_color) {
                    applyDynamicAccentColor(meta.primary_color);
                }
            });
            card.addEventListener("mouseleave", () => {
                // Restore default unless drawer is open
                if (store.state.currentSelectedImage) {
                    const activeHash = store.state.currentSelectedImage.filename.split(".")[0];
                    const activeMeta = store.state.localMetadata.wallpaper_metadata[activeHash] || {};
                    if (activeMeta.primary_color) {
                        applyDynamicAccentColor(activeMeta.primary_color);
                        return;
                    }
                }
                resetDynamicAccentColor();
            });

            card.addEventListener("dblclick", (e) => {
                if (store.state.isManageSlideshowMode) return;
                e.stopPropagation();
                openLightboxAt(index);
            });

            card.addEventListener("click", async () => {
                if (store.state.isManageSlideshowMode) {
                    const isSelected = !card.classList.contains("selected");
                    if (isSelected) card.classList.add("selected");
                    else card.classList.remove("selected");
                    const key = String(imgData.path);
                    if (isSelected) store.state.selectedSet.add(key);
                    else store.state.selectedSet.delete(key);
                    await window.api.toggleSelection(key, isSelected);
                    const countEl = document.getElementById("slideshowSelectedCount");
                    if (countEl) countEl.textContent = String(store.state.selectedSet.size);
                    showToast(isSelected ? "Added to favorites" : "Removed from favorites", "success");
                    return;
                }

                openDetailDrawer(imgData);
            });

            fragment.appendChild(card);
        });

        if (sentinelEl) {
            gallery.insertBefore(fragment, sentinelEl);
        } else {
            gallery.appendChild(fragment);
        }

        currentRenderIndex += nextBatch.length;

        if (currentRenderIndex < filtered.length) {
            if (!sentinelEl) {
                sentinelEl = document.createElement("div");
                sentinelEl.className = "gallery-sentinel";
                sentinelEl.style.cssText = "grid-column: 1/-1; height: 50px; display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 11px; padding: 10px;";
                sentinelEl.textContent = `Showing ${currentRenderIndex} of ${filtered.length} wallpapers...`;
                gallery.appendChild(sentinelEl);

                if (typeof IntersectionObserver !== "undefined") {
                    window._catalogObserver = new IntersectionObserver((entries) => {
                        if (entries[0] && entries[0].isIntersecting) {
                            renderBatch();
                        }
                    }, { root: document.getElementById("dashboardBody"), rootMargin: "300px" });
                    window._catalogObserver.observe(sentinelEl);
                }
            } else {
                sentinelEl.textContent = `Showing ${currentRenderIndex} of ${filtered.length} wallpapers...`;
            }
        } else {
            if (sentinelEl) {
                sentinelEl.remove();
                sentinelEl = null;
            }
        }
    }

    renderBatch();
}

// 6. Fullscreen Lightbox Image Viewer Logic
export function setLightboxOpen(open) {
    const lightbox = document.getElementById("lightbox");
    store.state.lightboxOpen = !!open;
    if (!lightbox) return;
    if (store.state.lightboxOpen) {
        lightbox.classList.remove("hidden");
        document.body.style.overflow = "hidden";
    } else {
        lightbox.classList.add("hidden");
        document.body.style.overflow = "";
        store.state.lightboxIndex = -1;
    }
    updateLightboxNavState();
}

export function updateLightboxNavState() {
    const lightboxPrev = document.getElementById("lightboxPrev");
    const lightboxNext = document.getElementById("lightboxNext");
    const currentImages = store.state.currentImages || [];
    const hasMany = currentImages.length > 1;
    const isOpen = !!store.state.lightboxOpen;
    if (lightboxPrev) lightboxPrev.style.display = (isOpen && hasMany) ? "" : "none";
    if (lightboxNext) lightboxNext.style.display = (isOpen && hasMany) ? "" : "none";
}

export function showLightboxAt(index) {
    const lightboxImage = document.getElementById("lightboxImage");
    const currentImages = store.state.currentImages || [];
    if (!lightboxImage || currentImages.length === 0) return;
    const safeIndex = Math.max(0, Math.min(currentImages.length - 1, Number(index) || 0));
    store.state.lightboxIndex = safeIndex;
    lightboxImage.src = resolveWallpaperSrc(currentImages[safeIndex], false);
    updateLightboxNavState();
}

export function openLightboxAt(index) {
    setLightboxOpen(true);
    showLightboxAt(index);
}

export function closeLightbox() {
    const lightboxImage = document.getElementById("lightboxImage");
    setLightboxOpen(false);
    if (lightboxImage) lightboxImage.src = "";
}

// 7. Real-time YouTube-style Auto-complete Suggestions Controller
export function initSearchAutoSuggest() {
    const searchInput = document.getElementById("globalSearchInput");
    const dropdown = document.getElementById("searchSuggestionsDropdown");
    const clearBtn = document.getElementById("clearSearchBtn");
    if (!searchInput || !dropdown) return;

    let activeIndex = -1;

    const renderSuggestions = (query) => {
        const q = query.toLowerCase().trim();
        dropdown.innerHTML = "";

        if (clearBtn) {
            if (q.length > 0) clearBtn.classList.remove("hidden");
            else clearBtn.classList.add("hidden");
        }

        if (q.length < 1) {
            dropdown.classList.add("hidden");
            activeIndex = -1;
            return;
        }

        const localMetadata = store.state.localMetadata;
        const currentImages = store.state.currentImages || [];

        // 1. Matching Collections
        const matchingCols = (localMetadata.collections || [])
            .filter(c => c.name.toLowerCase().includes(q))
            .slice(0, 3);

        // 2. Matching Tags
        const matchingTags = (localMetadata.tags || [])
            .filter(t => t.name.toLowerCase().includes(q))
            .slice(0, 4);

        // 3. Matching Wallpaper Titles
        const matchingWps = [];
        const seenTitles = new Set();
        currentImages.forEach(img => {
            const hash = img.filename.split(".")[0];
            const meta = localMetadata.wallpaper_metadata[hash] || {};
            const title = meta.title || img.filename.split(".")[0];
            if (title.toLowerCase().includes(q) && !seenTitles.has(title.toLowerCase())) {
                seenTitles.add(title.toLowerCase());
                matchingWps.push({ title, hash });
            }
        });
        const topWps = matchingWps.slice(0, 3);

        if (matchingCols.length === 0 && matchingTags.length === 0 && topWps.length === 0) {
            dropdown.classList.add("hidden");
            return;
        }

        // Render Collection Suggestions
        if (matchingCols.length > 0) {
            const titleEl = document.createElement("div");
            titleEl.className = "suggestion-group-title";
            titleEl.textContent = "📁 Collections";
            dropdown.appendChild(titleEl);

            matchingCols.forEach(col => {
                const item = createSuggestionItem("📁", col.name, "Collection", q, () => {
                    selectSearchSuggestion(col.name);
                });
                dropdown.appendChild(item);
            });
        }

        // Render Tag Suggestions
        if (matchingTags.length > 0) {
            const titleEl = document.createElement("div");
            titleEl.className = "suggestion-group-title";
            titleEl.textContent = "🏷️ Tags";
            dropdown.appendChild(titleEl);

            matchingTags.forEach(tag => {
                const item = createSuggestionItem("🏷️", `#${tag.name}`, "Tag", q, () => {
                    selectSearchSuggestion(tag.name);
                });
                dropdown.appendChild(item);
            });
        }

        // Render Wallpaper Title Suggestions
        if (topWps.length > 0) {
            const titleEl = document.createElement("div");
            titleEl.className = "suggestion-group-title";
            titleEl.textContent = "🖼️ Wallpapers";
            dropdown.appendChild(titleEl);

            topWps.forEach(wp => {
                const item = createSuggestionItem("🖼️", wp.title, "Wallpaper", q, () => {
                    selectSearchSuggestion(wp.title);
                });
                dropdown.appendChild(item);
            });
        }

        dropdown.classList.remove("hidden");
        activeIndex = -1;
    };

    const createSuggestionItem = (icon, text, type, query, onClick) => {
        const item = document.createElement("div");
        item.className = "suggestion-item";

        const iconEl = document.createElement("span");
        iconEl.className = "suggestion-icon";
        iconEl.textContent = icon;

        const textEl = document.createElement("span");
        textEl.className = "suggestion-text";
        
        // Highlight query match in text
        const lowerText = text.toLowerCase();
        const matchIdx = lowerText.indexOf(query.toLowerCase());
        if (matchIdx !== -1) {
            const before = text.substring(0, matchIdx);
            const match = text.substring(matchIdx, matchIdx + query.length);
            const after = text.substring(matchIdx + query.length);
            textEl.innerHTML = `${escapeHtml(before)}<span class="suggestion-highlight">${escapeHtml(match)}</span>${escapeHtml(after)}`;
        } else {
            textEl.textContent = text;
        }

        const badgeEl = document.createElement("span");
        badgeEl.className = "suggestion-badge";
        badgeEl.textContent = type;

        item.appendChild(iconEl);
        item.appendChild(textEl);
        item.appendChild(badgeEl);

        item.addEventListener("click", (e) => {
            e.stopPropagation();
            onClick();
        });

        return item;
    };

    const selectSearchSuggestion = (text) => {
        const cleanText = text.replace(/^#/, "");
        searchInput.value = cleanText;
        dropdown.classList.add("hidden");
        renderCatalog();
    };

    const escapeHtml = (str) => {
        return str.replace(/[&<>"']/g, (m) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        })[m]);
    };

    if (!searchInput.dataset.wired) {
        searchInput.dataset.wired = "true";

        let searchDebounceTimer = null;
        searchInput.addEventListener("input", (e) => {
            const val = e.target.value;
            if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => {
                renderSuggestions(val);
                renderCatalog();
            }, 130);
        });

        searchInput.addEventListener("focus", (e) => {
            if (e.target.value.trim().length > 0) {
                renderSuggestions(e.target.value);
            }
        });

        searchInput.addEventListener("keydown", (e) => {
            const items = dropdown.querySelectorAll(".suggestion-item");
            if (items.length === 0 || dropdown.classList.contains("hidden")) {
                if (e.key === "Enter") {
                    dropdown.classList.add("hidden");
                    renderCatalog();
                }
                return;
            }

            if (e.key === "ArrowDown") {
                e.preventDefault();
                activeIndex = (activeIndex + 1) % items.length;
                items.forEach((it, i) => it.classList.toggle("active-item", i === activeIndex));
                items[activeIndex]?.scrollIntoView({ block: "nearest" });
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                activeIndex = (activeIndex - 1 + items.length) % items.length;
                items.forEach((it, i) => it.classList.toggle("active-item", i === activeIndex));
                items[activeIndex]?.scrollIntoView({ block: "nearest" });
            } else if (e.key === "Enter") {
                e.preventDefault();
                if (activeIndex >= 0 && items[activeIndex]) {
                    items[activeIndex].click();
                } else {
                    dropdown.classList.add("hidden");
                    renderCatalog();
                }
            } else if (e.key === "Escape") {
                dropdown.classList.add("hidden");
            }
        });
    }

    if (clearBtn && !clearBtn.dataset.wired) {
        clearBtn.dataset.wired = "true";
        clearBtn.addEventListener("click", () => {
            searchInput.value = "";
            clearBtn.classList.add("hidden");
            dropdown.classList.add("hidden");
            renderCatalog();
        });
    }

    // Hide dropdown when clicking outside search box
    document.addEventListener("click", (e) => {
        const wrap = document.querySelector(".search-box-wrapper");
        if (wrap && !wrap.contains(e.target)) {
            dropdown.classList.add("hidden");
        }
    });
}

function updateBulkDownloadBar() {
    let bar = document.getElementById("bulkDownloadBar");
    const gallery = document.getElementById("gallery");
    if (!gallery) return;
    const count = store.state.selectedDownloadHashes ? store.state.selectedDownloadHashes.size : 0;

    if (!store.state.isMultiDownloadMode || count === 0) {
        if (bar) bar.remove();
        return;
    }

    if (!bar) {
        bar = document.createElement("div");
        bar.id = "bulkDownloadBar";
        bar.className = "bulk-download-bar";
        gallery.parentElement?.appendChild(bar);
    }

    bar.innerHTML = `
        <span>${count} wallpaper(s) selected</span>
        <div style="display:flex; gap:8px;">
            <button id="bulkClearBtn" class="dq-btn dq-btn-muted" type="button">Clear</button>
            <button id="bulkDownloadStartBtn" class="primary-btn" type="button" style="padding:7px 14px; font-size:12.5px;">Download Selected (${count})</button>
        </div>
    `;
    bar.querySelector("#bulkClearBtn")?.addEventListener("click", () => {
        store.state.selectedDownloadHashes.clear();
        renderCatalog();
    });
    bar.querySelector("#bulkDownloadStartBtn")?.addEventListener("click", async () => {
        const hashes = Array.from(store.state.selectedDownloadHashes);
        if (hashes.length > 0 && window.api.enqueueWallpapers) {
            await window.api.enqueueWallpapers(hashes);
            showToast(`Queued ${hashes.length} selected wallpaper(s) for download`, "info");
        }
        store.state.selectedDownloadHashes.clear();
        store.state.isMultiDownloadMode = false;
        const toggleBulkBtn = document.getElementById("toggleBulkSelectBtn");
        if (toggleBulkBtn) toggleBulkBtn.textContent = "Select Multiple";
        renderCatalog();
    });
}
