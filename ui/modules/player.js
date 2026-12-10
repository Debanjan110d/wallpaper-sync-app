// Slideshow Player and playback settings bindings
import { store } from "../store.js";
import { showToast } from "./utils.js";
import { renderCatalog } from "./gallery.js";

let slideshowTimerInterval = null;
let currentRemainingMs = 0;
let totalIntervalMs = 1800000;

export function startProgressRingCountdown() {
    stopProgressRingCountdown();
    
    const settings = store.state.settings;
    if (!settings.slideshow) return;
    
    totalIntervalMs = settings.slideshowInterval || 1800000;
    currentRemainingMs = totalIntervalMs;
    
    const progressCircle = document.getElementById("playerProgressCircle");
    if (!progressCircle) return;
    
    const circumference = 226.195;
    progressCircle.style.strokeDasharray = `${circumference} ${circumference}`;
    
    const updateRing = () => {
        if (currentRemainingMs <= 0) {
            progressCircle.style.strokeDashoffset = 0;
            return;
        }
        
        currentRemainingMs -= 100;
        const percentage = Math.max(0, currentRemainingMs / totalIntervalMs);
        const offset = circumference * (1 - percentage);
        progressCircle.style.strokeDashoffset = offset;
    };
    
    updateRing();
    slideshowTimerInterval = setInterval(updateRing, 100);
}

export function stopProgressRingCountdown() {
    if (slideshowTimerInterval) {
        clearInterval(slideshowTimerInterval);
        slideshowTimerInterval = null;
    }
    const progressCircle = document.getElementById("playerProgressCircle");
    if (progressCircle) {
        progressCircle.style.strokeDashoffset = 226.195;
    }
}

// Adjust player button visibility and status text
export function setSlideshowPlaybackUI(isPlaying) {
    const playerPlayBtn = document.getElementById("playerPlayBtn");
    const playerPauseBtn = document.getElementById("playerPauseBtn");

    if (isPlaying) {
        playerPlayBtn?.classList.add("hidden");
        playerPauseBtn?.classList.remove("hidden");
        startProgressRingCountdown();
    } else {
        playerPlayBtn?.classList.remove("hidden");
        playerPauseBtn?.classList.add("hidden");
        stopProgressRingCountdown();
    }
    updatePlayerStatusText();
}

// Format and update slideshow status indicator text
export function updatePlayerStatusText() {
    const playerStatus = document.getElementById("playerStatus");
    if (!playerStatus) return;

    const settings = store.state.settings;
    if (settings.slideshow) {
        let sourceLabel = "All";
        const src = settings.slideshowSource || { type: "all", id: null };

        if (src.type === "favorites") {
            sourceLabel = "Favorites";
        } else if (src.type === "category" && src.id) {
            sourceLabel = String(src.id);
        } else if (src.type === "collection" && src.id) {
            const col = store.state.collectionsById.get(Number(src.id))
                || (store.state.localMetadata.collections || []).find(c => String(c.id) === String(src.id));
            sourceLabel = col ? col.name : "Collection";
        }

        const intervalMs = settings.slideshowInterval || 1800000;
        const intervalSec = intervalMs >= 60000 ? `${intervalMs / 60000}m` : `${intervalMs / 1000}s`;

        playerStatus.textContent = `Slideshow Active: ${sourceLabel} (${intervalSec})`;
        playerStatus.className = "player-status playing";
    } else {
        playerStatus.textContent = "Slideshow Stopped";
        playerStatus.className = "player-status";
    }
}

// Populate smart slideshow source dropdown options
export function populateSlideshowSourceOptions() {
    const slideshowSourceType = document.getElementById("slideshowSourceType");
    const slideshowSourceIdRow = document.getElementById("slideshowSourceIdRow");
    const slideshowSourceId = document.getElementById("slideshowSourceId");
    if (!slideshowSourceType || !slideshowSourceIdRow || !slideshowSourceId) return;

    const activeType = slideshowSourceType.value;
    const currentSource = store.state.settings.slideshowSource || { type: "all", id: null };

    slideshowSourceId.innerHTML = "";

    if (activeType === "category") {
        slideshowSourceIdRow.classList.remove("hidden");
        const categories = Array.from(new Set(
            (store.state.currentImages || [])
                .map(i => i.primaryCategory)
                .filter(Boolean)
        )).sort();
        categories.forEach(catName => {
            const selectedAttr = (currentSource.type === "category" && String(currentSource.id) === String(catName)) ? "selected" : "";
            slideshowSourceId.innerHTML += `<option value="${catName}" ${selectedAttr}>${catName}</option>`;
        });
    } else if (activeType === "collection") {
        slideshowSourceIdRow.classList.remove("hidden");
        (store.state.localMetadata.collections || []).forEach(col => {
            const selectedAttr = (currentSource.type === "collection" && String(currentSource.id) === String(col.id)) ? "selected" : "";
            slideshowSourceId.innerHTML += `<option value="${col.id}" ${selectedAttr}>${col.name}</option>`;
        });
    } else {
        slideshowSourceIdRow.classList.add("hidden");
    }
}

// Save Slideshow Settings
export async function saveSlideshowSettings() {
    const slideshowSourceType = document.getElementById("slideshowSourceType");
    const slideshowSourceId = document.getElementById("slideshowSourceId");
    if (!slideshowSourceType || !slideshowSourceId) return;

    const type = slideshowSourceType.value;
    const id = slideshowSourceId.value;
    const source = { type, id: id ? Number(id) : null };
    await window.api.updateSlideshowSource(source);
    store.state.settings.slideshowSource = source;
    updatePlayerStatusText();
}

// Toggle Favorites Editing Mode
export function setManageMode(enabled) {
    const gallerySubheader = document.getElementById("gallerySubheader");
    const manageSlideshowBtn = document.getElementById("manageSlideshowBtn");
    if (!gallerySubheader || !manageSlideshowBtn) return;

    store.state.isManageSlideshowMode = !!enabled;
    gallerySubheader.style.display = store.state.isManageSlideshowMode ? "flex" : "none";
    manageSlideshowBtn.textContent = store.state.isManageSlideshowMode ? "Editing..." : "Manage Favorites";
    renderCatalog();
}

// Initialize event listeners
export function initPlayer() {
    const playerPlayBtn = document.getElementById("playerPlayBtn");
    const playerPauseBtn = document.getElementById("playerPauseBtn");
    const playerNextBtn = document.getElementById("playerNextBtn");
    const intervalDropdown = document.getElementById("intervalDropdown");
    const slideshowSourceType = document.getElementById("slideshowSourceType");
    const slideshowSourceId = document.getElementById("slideshowSourceId");
    const slideshowOrder = document.getElementById("slideshowOrder");
    const manageSlideshowBtn = document.getElementById("manageSlideshowBtn");
    const manageDoneBtn = document.getElementById("manageDoneBtn");

    if (playerPlayBtn) {
        playerPlayBtn.addEventListener("click", async () => {
            await window.api.toggleSlideshow(true);
            store.state.settings.slideshow = true;
            setSlideshowPlaybackUI(true);
            showToast("Slideshow started", "success");
        });
    }

    if (playerPauseBtn) {
        playerPauseBtn.addEventListener("click", async () => {
            await window.api.toggleSlideshow(false);
            store.state.settings.slideshow = false;
            setSlideshowPlaybackUI(false);
            showToast("Slideshow paused", "success");
        });
    }

    if (playerNextBtn) {
        playerNextBtn.addEventListener("click", async () => {
            playerNextBtn.disabled = true;
            try {
                const res = window.api.nextWallpaper
                    ? await window.api.nextWallpaper()
                    : await window.api.syncNow();
                if (res && res.error) {
                    showToast(res.error, "error");
                } else {
                    await store.updateWallpaperInfo();
                    store.state.settings = await window.api.getSettings();
                    import("./modal.js").then(m => m.checkReviewEligibility());
                    showToast("Switched to next local wallpaper", "success");
                }
            } catch (e) {
                showToast("Failed to switch wallpaper: " + e.message, "error");
            }
            playerNextBtn.disabled = false;
        });
    }

    if (intervalDropdown) {
        intervalDropdown.addEventListener("change", async (e) => {
            const interval = parseInt(e.target.value, 10);
            await window.api.updateInterval(interval);
            store.state.settings.slideshowInterval = interval;
            updatePlayerStatusText();
            if (store.state.settings.slideshow) {
                startProgressRingCountdown();
            }
        });
    }

    if (slideshowSourceType) {
        slideshowSourceType.addEventListener("change", async () => {
            populateSlideshowSourceOptions();
            await saveSlideshowSettings();
        });
    }

    if (slideshowSourceId) {
        slideshowSourceId.addEventListener("change", saveSlideshowSettings);
    }

    if (slideshowOrder) {
        slideshowOrder.addEventListener("change", async (e) => {
            const order = e.target.value;
            await window.api.updateSlideshowOrder(order);
            store.state.settings.slideshowOrder = order;
            updatePlayerStatusText();
        });
    }

    if (manageSlideshowBtn) {
        manageSlideshowBtn.addEventListener("click", () => {
            setManageMode(true);
        });
    }

    if (manageDoneBtn) {
        manageDoneBtn.addEventListener("click", () => {
            setManageMode(false);
        });
    }
}
