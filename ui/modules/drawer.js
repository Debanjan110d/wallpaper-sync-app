// Details drawer panel component and actions binding
import { store } from "../store.js";
import { resolveWallpaperSrc, showToast } from "./utils.js";
import { renderCatalog, applyDynamicAccentColor, resetDynamicAccentColor } from "./gallery.js";
import { checkReviewEligibility } from "./modal.js";

const ENHANCE_PRESETS = {
    off: { preset: "off", upscaleToDisplay: false, sharpness: 0, contrast: 0, vibrance: 0, brightness: 0, shadowLift: 0 },
    crisp: { preset: "crisp", upscaleToDisplay: true, sharpness: 0.42, contrast: 0.08, vibrance: 0.06, brightness: 0, shadowLift: 0 },
    vivid: { preset: "vivid", upscaleToDisplay: true, sharpness: 0.30, contrast: 0.12, vibrance: 0.20, brightness: 0.01, shadowLift: 0 },
    amoled: { preset: "amoled", upscaleToDisplay: true, sharpness: 0.32, contrast: 0.18, vibrance: 0.10, brightness: -0.04, shadowLift: -0.06 },
    cinema: { preset: "cinema", upscaleToDisplay: false, sharpness: 0.18, contrast: 0.06, vibrance: -0.06, brightness: 0.02, shadowLift: 0.06 },
    soft: { preset: "soft", upscaleToDisplay: false, sharpness: 0.12, contrast: -0.04, vibrance: -0.08, brightness: -0.02, shadowLift: 0.03 },
};

let currentEnhance = { ...ENHANCE_PRESETS.off };

function applyDrawerEnhancePreview(compareOriginal = false) {
    const imgEl = document.getElementById("drawerImage");
    if (!imgEl) return;
    if (compareOriginal || currentEnhance.preset === "off") {
        imgEl.style.filter = "";
        return;
    }
    const c = (1 + Number(currentEnhance.contrast || 0) * 0.85).toFixed(3);
    const s = (1 + Number(currentEnhance.vibrance || 0) * 0.95).toFixed(3);
    const b = (1 + Number(currentEnhance.brightness || 0) * 0.85).toFixed(3);
    imgEl.style.filter = `contrast(${c}) saturate(${s}) brightness(${b})`;
}

function syncEnhanceUI() {
    const presetRow = document.getElementById("drawerEnhancePresets");
    if (presetRow) {
        presetRow.querySelectorAll(".enhance-chip").forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.preset === currentEnhance.preset);
        });
    }
    const sharpIn = document.getElementById("enhSharpInput");
    const conIn = document.getElementById("enhContrastInput");
    const vibIn = document.getElementById("enhVibranceInput");
    const brIn = document.getElementById("enhBrightInput");
    const upIn = document.getElementById("enhUpscaleCheck");

    if (sharpIn) sharpIn.value = String(currentEnhance.sharpness ?? 0);
    if (conIn) conIn.value = String(currentEnhance.contrast ?? 0);
    if (vibIn) vibIn.value = String(currentEnhance.vibrance ?? 0);
    if (brIn) brIn.value = String(currentEnhance.brightness ?? 0);
    if (upIn) upIn.checked = !!currentEnhance.upscaleToDisplay;

    const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = Number(v || 0).toFixed(2);
    };
    setVal("enhSharpVal", currentEnhance.sharpness);
    setVal("enhContrastVal", currentEnhance.contrast);
    setVal("enhVibranceVal", currentEnhance.vibrance);
    setVal("enhBrightVal", currentEnhance.brightness);

    applyDrawerEnhancePreview(false);
}

function populateDrawerMonitorControls() {
    const monitorSelect = document.getElementById("drawerMonitorSelect");
    const fitSelect = document.getElementById("drawerFitSelect");
    if (!monitorSelect) return;

    const currentVal = monitorSelect.value || store.state.selectedMonitorId || "all";
    monitorSelect.innerHTML = '<option value="all">All Monitors</option>';
    (store.state.monitors || []).forEach((m, idx) => {
        const opt = document.createElement("option");
        opt.value = m.id;
        const displayName = m.deviceName || m.label || m.name || `Display ${m.index || idx + 1}`;
        opt.textContent = `${displayName} (${m.width}x${m.height})`;
        monitorSelect.appendChild(opt);
    });
    monitorSelect.value = Array.from(monitorSelect.options).some(o => o.value === currentVal) ? currentVal : "all";

    const selectedMon = (store.state.monitors || []).find(m => m.id === monitorSelect.value);
    if (fitSelect) {
        fitSelect.value = selectedMon?.fitMode || "fill";
    }
    const rotationGroup = document.getElementById("drawerRotationGroup");
    if (rotationGroup) {
        const targetDeg = Number(selectedMon?.rotationDeg || 0);
        rotationGroup.querySelectorAll(".rot-chip").forEach((chip) => {
            chip.classList.toggle("active", Number(chip.dataset.deg || 0) === targetDeg);
        });
    }
}

function isOfflineItem(imgData) {
    return !!imgData && (imgData.downloadState === "available_offline" || !!imgData.path);
}

function updateDrawerDownloadButton(imgData) {
    const btn = document.getElementById("drawerDownloadBtn");
    if (!btn) return;
    const state = imgData.downloadState || (imgData.path ? "available_offline" : "cloud_only");
    if (state === "available_offline") {
        btn.disabled = true;
        btn.querySelector("span").textContent = "Available Offline";
    } else if (state === "downloading") {
        btn.disabled = true;
        btn.querySelector("span").textContent = "Downloading...";
    } else if (state === "download_failed") {
        btn.disabled = false;
        btn.querySelector("span").textContent = "Retry 4K Download";
    } else {
        btn.disabled = false;
        btn.querySelector("span").textContent = "Download 4K Original";
    }
}

// Open details panel
export function openDetailDrawer(imgData) {
    const detailDrawer = document.getElementById("detailDrawer");
    const drawerImage = document.getElementById("drawerImage");
    const drawerFileName = document.getElementById("drawerFileName");
    const drawerResolution = document.getElementById("drawerResolution");
    const drawerSize = document.getElementById("drawerSize");
    const drawerCollectionText = document.getElementById("drawerCollectionText");

    if (!detailDrawer) return;
    store.state.currentSelectedImage = imgData;
    detailDrawer.classList.remove("hidden");

    populateDrawerMonitorControls();
    updateDrawerDownloadButton(imgData);

    const savedEnh = store.state.settings?.enhance;
    if (savedEnh && savedEnh.preset) {
        currentEnhance = { ...ENHANCE_PRESETS.off, ...savedEnh };
    } else {
        currentEnhance = { ...ENHANCE_PRESETS.off };
    }
    syncEnhanceUI();

    const previewSrc = resolveWallpaperSrc(imgData, false);
    const isVideoItem = imgData.mediaType === "video";
    const isLiveItem = isVideoItem || imgData.mediaType === "animated";
    const drawerVideo = document.getElementById("drawerVideo");
    if (drawerImage) {
        if (isVideoItem) {
            drawerImage.classList.add("hidden");
            drawerImage.src = "";
        } else {
            drawerImage.classList.remove("hidden");
            drawerImage.src = previewSrc;
        }
    }
    if (drawerVideo) {
        if (isVideoItem) {
            drawerVideo.src = previewSrc;
            drawerVideo.classList.remove("hidden");
            drawerVideo.play().catch(() => {});
        } else {
            drawerVideo.pause();
            drawerVideo.removeAttribute("src");
            drawerVideo.classList.add("hidden");
        }
    }

    const drawerApplySpan = document.querySelector("#drawerApplyBtn span");
    if (drawerApplySpan) {
        drawerApplySpan.textContent = isLiveItem ? "Run as Live Wallpaper" : "Apply to Display";
    }
    if (drawerFileName) drawerFileName.textContent = imgData.filename;
    if (drawerResolution) drawerResolution.textContent = imgData.resolution || "Loading...";

    const offlineReady = isOfflineItem(imgData);
    const bytes = imgData.sizeBytes || imgData.fileSize || 0;
    if (drawerSize) {
        if (bytes > 0) {
            drawerSize.textContent = formatBytes(bytes) + (offlineReady ? " (Offline)" : " (Cloud)");
        } else {
            drawerSize.textContent = offlineReady ? "Offline Ready" : "Cloud Only (Thumbnail Preview)";
        }
    }

    if (!imgData.resolution) {
        const tempImg = new Image();
        tempImg.src = previewSrc;
        tempImg.onload = () => {
            if (drawerResolution && store.state.currentSelectedImage?.filename === imgData.filename) {
                drawerResolution.textContent = offlineReady
                    ? `${tempImg.naturalWidth} x ${tempImg.naturalHeight}`
                    : `${tempImg.naturalWidth} x ${tempImg.naturalHeight} (Preview)`;
            }
        };
    }

    const hash = imgData.hash || imgData.filename.split(".")[0];
    const meta = store.state.localMetadata.wallpaper_metadata[hash] || { collection_id: null, collection_ids: [], tags: [], file_name: null };

    if (drawerFileName && meta.file_name) {
        drawerFileName.textContent = meta.file_name;
    }

    const collectionIds = Array.isArray(meta.collection_ids) ? meta.collection_ids : (meta.collection_id ? [meta.collection_id] : []);
    const matchedCols = (store.state.localMetadata.collections || []).filter(c => collectionIds.includes(Number(c.id)));
    const collectionNames = matchedCols.map(c => c.name).join(", ");
    const catLabel = imgData.primaryCategory || meta.primary_category || "";

    if (drawerCollectionText) {
        const parts = [];
        if (catLabel) parts.push(catLabel);
        if (collectionNames) parts.push(collectionNames);
        drawerCollectionText.textContent = parts.join(" · ") || "Uncategorized";
    }


    // Dynamic color accent sync
    if (meta.primary_color) {
        applyDynamicAccentColor(meta.primary_color);
    } else {
        resetDynamicAccentColor();
    }

    renderDrawerTags(meta.tags || []);

    const isFav = store.state.selectedSet.has(String(imgData.path));
    updateFavButton(isFav);
}

export function closeDetailDrawer() {
    const detailDrawer = document.getElementById("detailDrawer");
    if (detailDrawer) {
        detailDrawer.classList.add("hidden");
    }
    const drawerVideo = document.getElementById("drawerVideo");
    if (drawerVideo) {
        drawerVideo.pause();
        drawerVideo.removeAttribute("src");
        drawerVideo.classList.add("hidden");
    }
    store.state.currentSelectedImage = null;
    resetDynamicAccentColor();
}

export function updateFavButton(isFav) {
    const drawerFavBtn = document.getElementById("drawerFavBtn");
    if (!drawerFavBtn) return;
    if (isFav) {
        drawerFavBtn.innerHTML = `
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
            </svg>
            <span>Remove Favorite</span>
        `;
    } else {
        drawerFavBtn.innerHTML = `
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
            </svg>
            <span>Add to Favorites</span>
        `;
    }
}

export function renderDrawerTags(selectedTagIds) {
    const drawerTagsContainer = document.getElementById("drawerTagsContainer");
    if (!drawerTagsContainer) return;
    drawerTagsContainer.innerHTML = "";

    const activeTags = store.state.localMetadata.tags.filter(tag => selectedTagIds.includes(Number(tag.id)));

    if (activeTags.length === 0) {
        drawerTagsContainer.innerHTML = '<span style="color:var(--text-muted); font-size:12px;">No tags</span>';
        return;
    }

    activeTags.forEach(tag => {
        const badge = document.createElement("span");
        badge.className = "tag-badge";
        badge.textContent = tag.name;
        drawerTagsContainer.appendChild(badge);
    });
}

function formatBytes(bytes, decimals = 2) {
    if (!bytes) return "0 Bytes";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["Bytes", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}

// Bind action events
export function initDrawer() {
    const drawerApplyBtn = document.getElementById("drawerApplyBtn");
    const drawerDownloadBtn = document.getElementById("drawerDownloadBtn");
    const drawerFavBtn = document.getElementById("drawerFavBtn");
    const drawerDeleteBtn = document.getElementById("drawerDeleteBtn");
    const closeDrawerBtn = document.getElementById("closeDrawerBtn");
    const monitorSelect = document.getElementById("drawerMonitorSelect");
    const rotationGroup = document.getElementById("drawerRotationGroup");
    const enhancePresets = document.getElementById("drawerEnhancePresets");
    const enhanceSliders = document.getElementById("drawerEnhanceSliders");
    const toggleTuneBtn = document.getElementById("drawerToggleFineTuneBtn");
    const compareBtn = document.getElementById("drawerCompareOrigBtn");
    const upscaleCheck = document.getElementById("enhUpscaleCheck");
    const clearCacheBtn = document.getElementById("drawerClearEnhanceCacheBtn");

    let selectedRotationDeg = 0;

    if (enhancePresets) {
        enhancePresets.querySelectorAll(".enhance-chip").forEach((chip) => {
            chip.addEventListener("click", () => {
                const name = chip.dataset.preset || "off";
                const base = ENHANCE_PRESETS[name] || ENHANCE_PRESETS.off;
                currentEnhance = { ...base };
                syncEnhanceUI();
            });
        });
    }

    if (toggleTuneBtn && enhanceSliders) {
        toggleTuneBtn.addEventListener("click", () => {
            enhanceSliders.classList.toggle("hidden");
        });
    }

    const bindSlider = (id, key) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener("input", () => {
            currentEnhance = {
                ...currentEnhance,
                preset: "custom",
                [key]: Number(el.value),
            };
            syncEnhanceUI();
        });
    };
    bindSlider("enhSharpInput", "sharpness");
    bindSlider("enhContrastInput", "contrast");
    bindSlider("enhVibranceInput", "vibrance");
    bindSlider("enhBrightInput", "brightness");

    if (upscaleCheck) {
        upscaleCheck.addEventListener("change", () => {
            currentEnhance = {
                ...currentEnhance,
                upscaleToDisplay: !!upscaleCheck.checked,
            };
            if (currentEnhance.preset === "off" && upscaleCheck.checked) {
                currentEnhance.preset = "custom";
            }
            syncEnhanceUI();
        });
    }

    if (compareBtn) {
        const showOrig = () => applyDrawerEnhancePreview(true);
        const showEnh = () => applyDrawerEnhancePreview(false);
        compareBtn.addEventListener("mousedown", showOrig);
        compareBtn.addEventListener("mouseup", showEnh);
        compareBtn.addEventListener("mouseleave", showEnh);
        compareBtn.addEventListener("touchstart", showOrig, { passive: true });
        compareBtn.addEventListener("touchend", showEnh);
    }

    if (clearCacheBtn && window.api.clearEnhanceCache) {
        clearCacheBtn.addEventListener("click", async () => {
            const res = await window.api.clearEnhanceCache();
            showToast(`Cleared ${res?.removedCount || 0} cached render(s).`, "info");
        });
    }

    if (monitorSelect) {
        monitorSelect.addEventListener("change", () => {
            store.state.selectedMonitorId = monitorSelect.value;
        });
    }

    if (rotationGroup) {
        rotationGroup.querySelectorAll(".rot-chip").forEach((chip) => {
            chip.addEventListener("click", () => {
                rotationGroup.querySelectorAll(".rot-chip").forEach(c => c.classList.remove("active"));
                chip.classList.add("active");
                selectedRotationDeg = Number(chip.dataset.deg || 0);
            });
        });
    }

    if (drawerDownloadBtn) {
        drawerDownloadBtn.addEventListener("click", async () => {
            const currentImg = store.state.currentSelectedImage;
            if (!currentImg) return;
            const hash = currentImg.hash || currentImg.filename.split(".")[0];
            drawerDownloadBtn.disabled = true;
            drawerDownloadBtn.querySelector("span").textContent = "Downloading...";
            try {
                await window.api.enqueueWallpapers([hash]);
                showToast("Queued 4K original for offline download", "info");
            } catch (err) {
                showToast("Failed to queue download: " + err.message, "error");
                drawerDownloadBtn.disabled = false;
                drawerDownloadBtn.querySelector("span").textContent = "Download 4K Original";
            }
        });
    }

    if (drawerApplyBtn) {
        drawerApplyBtn.addEventListener("click", async () => {
            const currentImg = store.state.currentSelectedImage;
            if (!currentImg) return;
            const hash = currentImg.hash || currentImg.filename.split(".")[0];
            const monitorId = document.getElementById("drawerMonitorSelect")?.value || "all";
            const fitMode = document.getElementById("drawerFitSelect")?.value || "fill";

            const activeRotChip = rotationGroup?.querySelector(".rot-chip.active");
            const activeRotDeg = activeRotChip ? Number(activeRotChip.dataset.deg || 0) : selectedRotationDeg;
            drawerApplyBtn.disabled = true;
            drawerApplyBtn.querySelector("span").textContent = isOfflineItem(currentImg) ? "Applying..." : "Downloading & Applying...";
            try {
                const saveDefault = !!document.getElementById("enhSaveDefaultCheck")?.checked;
                if (saveDefault && window.api.updateEnhanceSettings) {
                    await window.api.updateEnhanceSettings(currentEnhance);
                }
                if (window.api.applyWallpaperToMonitor) {
                    const res = await window.api.applyWallpaperToMonitor({
                        monitorId,
                        path: currentImg.path || "",
                        hash,
                        rotationDeg: activeRotDeg,
                        fitMode,
                        enhance: currentEnhance,
                    });
                    if (res && res.error) {
                        throw new Error(res.error);
                    }
                    const monObj = (store.state.monitors || []).find(m => m.id === monitorId);
                    const monLabel = monitorId === "all"
                        ? "all displays"
                        : (monObj?.deviceName || monObj?.label || `Display ${monObj?.index || ""}`.trim());
                    showToast(`Applied wallpaper to ${monLabel}!`, "success");
                    if (res?.path) {
                        currentImg.path = res.path;
                        currentImg.downloadState = "available_offline";
                        updateDrawerDownloadButton(currentImg);
                    }
                } else {
                    await window.api.setWallpaper(currentImg.path);
                    showToast("Desktop wallpaper applied!", "success");
                }
                store.state.settings = await window.api.getSettings();
                await store.refreshMonitors();
                import("./controlPanel.js").then(m => m.updateNowPlayingCard(currentImg));
                checkReviewEligibility();
            } catch (err) {
                showToast("Failed to apply wallpaper: " + err.message, "error");
            }
            drawerApplyBtn.disabled = false;
            const applySpan = drawerApplyBtn.querySelector("span");
            if (applySpan) {
                const isLive = currentImg.mediaType === "video" || currentImg.mediaType === "animated";
                applySpan.textContent = isLive ? "Run as Live Wallpaper" : "Apply to Display";
            }
        });
    }

    if (drawerFavBtn) {
        drawerFavBtn.addEventListener("click", async () => {
            if (!store.state.currentSelectedImage) return;
            const key = String(store.state.currentSelectedImage.path);
            const isFav = store.state.selectedSet.has(key);

            await window.api.toggleSelection(key, !isFav);
            if (!isFav) {
                store.state.selectedSet.add(key);
                showToast("Added to favorites", "success");
                updateFavButton(true);
            } else {
                store.state.selectedSet.delete(key);
                showToast("Removed from favorites", "success");
                updateFavButton(false);
            }

            const slideshowSelectedCount = document.getElementById("slideshowSelectedCount");
            if (slideshowSelectedCount) {
                slideshowSelectedCount.textContent = String(store.state.selectedSet.size);
            }
            await store.loadWallpapers();
        });
    }

    if (drawerDeleteBtn) {
        drawerDeleteBtn.addEventListener("click", async () => {
            if (!store.state.currentSelectedImage) return;
            if (confirm("Delete this local wallpaper?")) {
                await window.api.deleteWallpaper(store.state.currentSelectedImage.path);
                closeDetailDrawer();
                await store.loadWallpapers();
                showToast("Wallpaper deleted", "success");
            }
        });
    }

    if (closeDrawerBtn) {
        closeDrawerBtn.addEventListener("click", closeDetailDrawer);
    }


}
