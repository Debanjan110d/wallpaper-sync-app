// Feedback review and library metadata sync progress modals
import { store } from "../store.js";
import { showToast } from "./utils.js";

let selectedRating = 0;

// 1. Review Prompt Modal Logic
export function checkReviewEligibility() {
    const settings = store.state.settings || {};
    
    // If user already reviewed, never prompt again
    if (settings.alreadyReviewed) {
        return;
    }

    const now = Date.now();
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

    // Must have used app for at least 3 days
    const firstUsedAt = settings.firstUsedAt || now;
    if (now - firstUsedAt < THREE_DAYS_MS) {
        return;
    }

    // If postponed/ignored, wait until 10 days cooldown has passed
    if (settings.reviewRemindAfter && now < settings.reviewRemindAfter) {
        return;
    }

    openReviewModal();
}

export function openReviewModal() {
    const reviewModal = document.getElementById("reviewModal");
    const reviewNameInput = document.getElementById("reviewNameInput");
    const reviewCommentInput = document.getElementById("reviewCommentInput");
    const reviewConfirmBtn = document.getElementById("reviewConfirmBtn");
    const ratingStarsRow = document.getElementById("ratingStarsRow");

    if (!reviewModal) return;
    selectedRating = 0;
    reviewModal.classList.remove("hidden");

    if (reviewNameInput) reviewNameInput.value = "";
    if (reviewCommentInput) reviewCommentInput.value = "";
    if (reviewConfirmBtn) reviewConfirmBtn.disabled = true;

    // Reset stars styling
    if (ratingStarsRow) {
        const stars = ratingStarsRow.querySelectorAll(".rating-star");
        stars.forEach(s => s.classList.remove("selected"));
    }
}

// Bind Review & Feedback actions
export function initReviewModal() {
    const ratingStarsRow = document.getElementById("ratingStarsRow");
    const reviewConfirmBtn = document.getElementById("reviewConfirmBtn");
    const reviewCancelBtn = document.getElementById("reviewCancelBtn");
    const reviewModalBackdrop = document.getElementById("reviewModalBackdrop");
    const reviewNameInput = document.getElementById("reviewNameInput");
    const reviewCommentInput = document.getElementById("reviewCommentInput");
    const reviewModal = document.getElementById("reviewModal");

    if (ratingStarsRow && reviewConfirmBtn) {
        const stars = ratingStarsRow.querySelectorAll(".rating-star");
        stars.forEach(star => {
            star.addEventListener("click", (e) => {
                const val = Number(e.target.getAttribute("data-value"));
                selectedRating = val;
                stars.forEach(s => {
                    const sVal = Number(s.getAttribute("data-value"));
                    if (sVal <= val) s.classList.add("selected");
                    else s.classList.remove("selected");
                });
                reviewConfirmBtn.disabled = false;
            });
        });
    }

    if (reviewConfirmBtn) {
        reviewConfirmBtn.addEventListener("click", async () => {
            reviewConfirmBtn.disabled = true;
            const name = reviewNameInput?.value.trim() || "Anonymous";
            const comment = reviewCommentInput?.value.trim() || "";

            try {
                const res = await window.api.submitReview(selectedRating, comment, name);
                if (res.success) {
                    showToast("Feedback submitted successfully", "success");
                    reviewModal?.classList.add("hidden");
                    store.state.settings.alreadyReviewed = true;
                } else {
                    showToast("Submission failed: " + (res.error || "Server issue"), "error");
                    reviewConfirmBtn.disabled = false;
                }
            } catch (err) {
                showToast("Submission failed", "error");
                reviewConfirmBtn.disabled = false;
            }
        });
    }

    const closeReviewModalBtn = document.getElementById("closeReviewModalBtn");
    if (closeReviewModalBtn) {
        closeReviewModalBtn.addEventListener("click", () => {
            reviewModal?.classList.add("hidden");
        });
    }

    if (reviewCancelBtn) {
        reviewCancelBtn.addEventListener("click", async () => {
            try {
                const res = await window.api.submitReview(0, "", ""); // rating = 0 snoozes
                if (res && res.remindAfter) {
                    store.state.settings.reviewRemindAfter = res.remindAfter;
                } else {
                    store.state.settings.reviewRemindAfter = Date.now() + 10 * 24 * 60 * 60 * 1000;
                }
            } catch {}
            store.state.settings.wallpaperChangesCount = 0;
            reviewModal?.classList.add("hidden");
        });
    }

    if (reviewModalBackdrop) {
        reviewModalBackdrop.addEventListener("click", () => {
            reviewModal?.classList.add("hidden");
        });
    }
}

// 2. Metadata Sync Modal Update
export function updateMetadataSyncUI(data) {
    if (!store.state.isManualSyncInProgress) return;

    const metadataSyncStatus = document.getElementById("metadataSyncStatus");
    const metadataSyncProgressBar = document.getElementById("metadataSyncProgressBar");
    const metadataSyncSpinner = document.getElementById("metadataSyncSpinner");
    const metadataSyncProgressFill = document.getElementById("metadataSyncProgressFill");
    const metadataSyncSuccessActions = document.getElementById("metadataSyncSuccessActions");
    const metadataSyncCloseBtn = document.getElementById("metadataSyncCloseBtn");

    if (!metadataSyncStatus || !metadataSyncProgressBar || !metadataSyncSpinner) return;

    const { status, percent } = data;

    metadataSyncStatus.textContent = status;
    metadataSyncProgressBar.style.width = `${percent}%`;

    if (percent === 100) {
        // Success state
        metadataSyncSpinner.innerHTML = `
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2ec946" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
        `;
        metadataSyncSpinner.style.animation = "none";
        metadataSyncSpinner.style.borderColor = "#2ec946";

        metadataSyncStatus.innerHTML = `<span style="color:#2ec946; font-weight:600;">${status}</span>`;
        if (metadataSyncSuccessActions) metadataSyncSuccessActions.style.display = "flex";
        if (metadataSyncCloseBtn) metadataSyncCloseBtn.disabled = false;
    } else if (status.toLowerCase().includes("failed") || status.toLowerCase().includes("unreachable")) {
        // Error state
        metadataSyncSpinner.innerHTML = `
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ff453a" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
        `;
        metadataSyncSpinner.style.animation = "none";
        metadataSyncSpinner.style.borderColor = "#ff453a";

        metadataSyncStatus.innerHTML = `<span style="color:#ff453a; font-weight:600;">${status}</span>`;
        if (metadataSyncSuccessActions) metadataSyncSuccessActions.style.display = "flex";
        if (metadataSyncCloseBtn) metadataSyncCloseBtn.disabled = false;
    } else {
        // Normal progress state
        metadataSyncSpinner.innerHTML = "";
        metadataSyncSpinner.style.animation = "spin 1.2s linear infinite";
        metadataSyncSpinner.style.borderColor = "rgba(255,255,255,0.05)";
        metadataSyncSpinner.style.borderTopColor = "var(--accent)";
    }
}

// 3. Settings & Cloud Sync Preferences Modal
export function openSettingsModal() {
    const modal = document.getElementById("settingsModal");
    if (!modal) return;
    syncSettingsModalValues();
    modal.classList.remove("hidden");
}

export function closeSettingsModal() {
    const modal = document.getElementById("settingsModal");
    if (modal) modal.classList.add("hidden");
}

export async function syncSettingsModalValues() {
    try {
        const settings = await window.api.getSettings();
        if (!settings) return;

        const openAtLoginToggle = document.getElementById("settingOpenAtLoginToggle");
        const startupStatusSub = document.getElementById("settingStartupStatusSub");
        const autoSyncToggle = document.getElementById("settingAutoSyncToggle");
        const syncStartupToggle = document.getElementById("settingSyncStartupToggle");
        const syncIntervalSelect = document.getElementById("settingSyncIntervalSelect");
        const notifyWallpapersToggle = document.getElementById("settingNotifyWallpapersToggle");
        const notifyUpdatesToggle = document.getElementById("settingNotifyUpdatesToggle");
        const dirPathEl = document.getElementById("settingWallpaperDirPath");
        const lastSyncLabel = document.getElementById("settingLastSyncLabel");

        if (openAtLoginToggle) {
            if (window.api.getStartupStatus) {
                const st = await window.api.getStartupStatus();
                openAtLoginToggle.checked = !!st?.enabled;
                if (startupStatusSub) {
                    startupStatusSub.textContent = st?.enabled
                        ? "Enabled — appears in Windows Startup Apps (--startup to tray)"
                        : st?.registered
                            ? "Registered in Windows Startup Apps (currently toggled Off)"
                            : "Disabled — toggle on to launch quietly in tray on Windows sign-in";
                }
            } else {
                openAtLoginToggle.checked = settings.startupRegistered !== false;
            }
        }
        if (autoSyncToggle) autoSyncToggle.checked = settings.autoSync !== false;
        if (syncStartupToggle) syncStartupToggle.checked = settings.syncOnStartup !== false;
        if (syncIntervalSelect) {
            syncIntervalSelect.value = String(settings.autoSyncInterval || "21600000");
        }
        if (notifyWallpapersToggle) notifyWallpapersToggle.checked = settings.notifyNewWallpapers !== false;
        if (notifyUpdatesToggle) notifyUpdatesToggle.checked = settings.notifyAppUpdates !== false;

        const telemetryToggle = document.getElementById("settingTelemetryToggle");
        if (telemetryToggle) telemetryToggle.checked = !!settings.telemetryEnabled;

        const diagStatus = document.getElementById("diagnosticsLogStatusLabel");
        if (diagStatus && window.api.getDiagnosticsSummary) {
            const summary = await window.api.getDiagnosticsSummary();
            diagStatus.textContent = `Local error log: ${summary.totalLines || 0} entries (${Math.round((summary.sizeBytes || 0) / 1024)} KB)`;
        }

        if (dirPathEl && window.api.getWallpaperDir) {
            const dir = await window.api.getWallpaperDir();
            dirPathEl.textContent = dir || "Local Wallpapers Folder";
        }

        if (lastSyncLabel && settings.lastSyncDate) {
            const dateStr = new Date(settings.lastSyncDate).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            lastSyncLabel.textContent = `Last sync: ${dateStr}`;
        }

        if (window.api.getUpdateState) {
            const st = await window.api.getUpdateState();
            syncSettingsUpdateState(st, settings);
        }
    } catch (err) {
        console.warn("[Settings] Error loading settings values:", err);
    }
}

export function syncSettingsUpdateState(st, settings = null) {
    const titleEl = document.getElementById("settingUpdateTitle");
    const statusEl = document.getElementById("settingUpdateStatusLabel");
    const checkBtn = document.getElementById("settingCheckUpdatesBtn");
    const dlBtn = document.getElementById("settingDownloadUpdateBtn");
    const installBtn = document.getElementById("settingInstallUpdateBtn");
    const resetIgnoredBtn = document.getElementById("settingResetIgnoredUpdateBtn");
    if (!titleEl || !statusEl || !st) return;

    titleEl.textContent = `Wallpaper Sync v${st.currentVersion || "6.0.0"}`;
    dlBtn?.classList.add("hidden");
    installBtn?.classList.add("hidden");
    resetIgnoredBtn?.classList.add("hidden");
    if (checkBtn) checkBtn.disabled = !!st.checking;

    if (st.checking) {
        statusEl.textContent = "Checking GitHub releases for updates...";
    } else if (st.downloading) {
        statusEl.textContent = `Downloading v${st.version || ""} installer (${st.progress || 0}%)...`;
    } else if (st.downloaded) {
        statusEl.textContent = `Update v${st.version} downloaded and ready to install.`;
        installBtn?.classList.remove("hidden");
    } else if (st.available) {
        if (st.ignored || (settings?.ignoredUpdateVersion && settings.ignoredUpdateVersion === st.version)) {
            statusEl.textContent = `Update v${st.version} available (currently ignored).`;
            resetIgnoredBtn?.classList.remove("hidden");
        } else {
            statusEl.textContent = `New release v${st.version} is available!`;
            dlBtn?.classList.remove("hidden");
        }
    } else if (st.error) {
        statusEl.textContent = `Update check error: ${st.error}`;
    } else {
        statusEl.textContent = "You are running the latest version.";
    }
}

export function initSettingsModal() {
    const closeBtn = document.getElementById("closeSettingsModalBtn");
    const backdrop = document.getElementById("settingsModalBackdrop");
    const openAtLoginToggle = document.getElementById("settingOpenAtLoginToggle");
    const startupStatusSub = document.getElementById("settingStartupStatusSub");
    const autoSyncToggle = document.getElementById("settingAutoSyncToggle");
    const syncStartupToggle = document.getElementById("settingSyncStartupToggle");
    const syncIntervalSelect = document.getElementById("settingSyncIntervalSelect");
    const notifyWallpapersToggle = document.getElementById("settingNotifyWallpapersToggle");
    const notifyUpdatesToggle = document.getElementById("settingNotifyUpdatesToggle");
    const syncNowBtn = document.getElementById("settingSyncNowActionBtn");
    const openFolderBtn = document.getElementById("settingOpenFolderBtn");
    const forceResyncBtn = document.getElementById("settingForceResyncBtn");

    if (closeBtn) closeBtn.addEventListener("click", closeSettingsModal);
    if (backdrop) backdrop.addEventListener("click", closeSettingsModal);

    if (openAtLoginToggle && window.api.toggleStartup) {
        openAtLoginToggle.addEventListener("change", async (e) => {
            const desired = !!e.target.checked;
            openAtLoginToggle.disabled = true;
            try {
                const res = await window.api.toggleStartup(desired);
                const enabled = !!res?.enabled;
                openAtLoginToggle.checked = enabled;
                if (startupStatusSub) {
                    startupStatusSub.textContent = enabled
                        ? "Enabled — appears in Windows Startup Apps (--startup to tray)"
                        : "Registered in Windows Startup Apps (currently toggled Off)";
                }
                showToast(
                    enabled
                        ? "Windows Startup enabled cleanly"
                        : "Windows Startup disabled cleanly",
                    "info"
                );
            } catch (err) {
                openAtLoginToggle.checked = !desired;
                showToast("Could not update Windows Startup setting: " + err.message, "error");
            } finally {
                openAtLoginToggle.disabled = false;
            }
        });
    }

    if (autoSyncToggle) {
        autoSyncToggle.addEventListener("change", async (e) => {
            await window.api.toggleAutoSync(e.target.checked);
            const rightSwitch = document.getElementById("rightAutoSyncToggle");
            if (rightSwitch) rightSwitch.checked = e.target.checked;
            showToast(e.target.checked ? "Cloud auto-sync enabled!" : "Cloud auto-sync disabled", "info");
        });
    }

    if (syncStartupToggle) {
        syncStartupToggle.addEventListener("change", async (e) => {
            if (window.api.toggleSyncOnStartup) {
                await window.api.toggleSyncOnStartup(e.target.checked);
            }
            showToast(e.target.checked ? "Sync on launch enabled" : "Sync on launch disabled", "info");
        });
    }

    if (syncIntervalSelect) {
        syncIntervalSelect.addEventListener("change", async (e) => {
            await window.api.updateSyncInterval(Number(e.target.value));
            showToast("Sync frequency updated", "info");
        });
    }

    if (notifyWallpapersToggle) {
        notifyWallpapersToggle.addEventListener("change", async (e) => {
            await window.api.toggleNotifyWallpapers(e.target.checked);
            showToast(e.target.checked ? "Wallpaper notifications enabled" : "Wallpaper notifications muted", "info");
        });
    }

    if (notifyUpdatesToggle) {
        notifyUpdatesToggle.addEventListener("change", async (e) => {
            await window.api.toggleNotifyUpdates(e.target.checked);
            showToast(e.target.checked ? "Update notifications enabled" : "Update notifications muted", "info");
        });
    }

    if (openFolderBtn) {
        openFolderBtn.addEventListener("click", async () => {
            await window.api.openWallpaperDir();
        });
    }

    if (syncNowBtn) {
        syncNowBtn.addEventListener("click", async () => {
            syncNowBtn.disabled = true;
            const originalText = syncNowBtn.textContent;
            syncNowBtn.textContent = "Refreshing...";
            try {
                if (window.api.syncMetadataNow) {
                    await window.api.syncMetadataNow();
                    await store.refreshMetadata();
                    await store.loadWallpapers();
                    showToast("Cloud catalog refreshed (collections, tags & thumbnails updated).", "success");
                } else {
                    await store.triggerBackgroundSync(true);
                }
                await syncSettingsModalValues();
            } finally {
                syncNowBtn.textContent = originalText;
                syncNowBtn.disabled = false;
            }
        });
    }

    const settingDownloadRemainingBtn = document.getElementById("settingDownloadRemainingBtn");
    const settingOpenStarterPackBtn = document.getElementById("settingOpenStarterPackBtn");
    if (settingDownloadRemainingBtn && window.api.enqueueRemainingWallpapers) {
        settingDownloadRemainingBtn.addEventListener("click", async () => {
            settingDownloadRemainingBtn.disabled = true;
            try {
                const res = await window.api.enqueueRemainingWallpapers(false);
                showToast(
                    res?.enqueuedCount > 0
                        ? `Queued ${res.enqueuedCount} remaining wallpaper(s) for offline download!`
                        : "All available wallpapers are already offline!",
                    "success"
                );
                closeSettingsModal();
            } catch (err) {
                showToast("Could not queue remaining wallpapers: " + err.message, "error");
            } finally {
                settingDownloadRemainingBtn.disabled = false;
            }
        });
    }
    if (settingOpenStarterPackBtn) {
        settingOpenStarterPackBtn.addEventListener("click", async () => {
            closeSettingsModal();
            const onboarding = await import("./onboarding.js");
            onboarding.openOnboardingModal(true);
        });
    }

    if (forceResyncBtn) {
        forceResyncBtn.addEventListener("click", async () => {
            forceResyncBtn.disabled = true;
            forceResyncBtn.textContent = "Queueing...";
            try {
                if (window.api.enqueueRemainingWallpapers) {
                    const res = await window.api.enqueueRemainingWallpapers(true);
                    showToast(
                        res?.enqueuedCount > 0
                            ? `Queued ${res.enqueuedCount} remaining/skipped wallpaper(s) for download!`
                            : "All cloud wallpapers are already offline.",
                        "success"
                    );
                    await store.loadWallpapers();
                    await syncSettingsModalValues();
                } else {
                    const res = await window.api.syncFullLibrary(true);
                    if (res && !res.error) {
                        showToast(`Full re-sync complete! (${res.downloadCount} queued)`, "success");
                        await store.refreshMetadata();
                        await store.updateWallpaperInfo();
                        await store.loadWallpapers();
                        await syncSettingsModalValues();
                    } else {
                        showToast("Re-sync failed: " + (res?.error || "Unknown error"), "error");
                    }
                }
            } catch (err) {
                showToast("Error: " + err.message, "error");
            } finally {
                forceResyncBtn.textContent = "Retry Skipped & Missing Files";
                forceResyncBtn.disabled = false;
            }
        });
    }

    const editInterestsBtn = document.getElementById("settingEditInterestsBtn");
    const repairOrientationsBtn = document.getElementById("settingRepairOrientationsBtn");

    if (editInterestsBtn) {
        editInterestsBtn.addEventListener("click", async () => {
            closeSettingsModal();
            const onboarding = await import("./onboarding.js");
            onboarding.openOnboardingModal(true);
        });
    }

    if (repairOrientationsBtn) {
        repairOrientationsBtn.addEventListener("click", async () => {
            repairOrientationsBtn.disabled = true;
            const origText = repairOrientationsBtn.innerHTML;
            repairOrientationsBtn.innerHTML = "<span>Repairing sideways local wallpapers...</span>";
            try {
                const res = await window.api.repairLibraryOrientations();
                if (res && res.success) {
                    const rebuilt = Number(res.rebuiltThumbs ?? 0);
                    const cleared = Number(res.clearedRenders ?? 0);
                    const redl = Number(res.redownloaded ?? res.requeuedCount ?? 0);
                    const parts = [];
                    if (rebuilt > 0) parts.push(`rebuilt ${rebuilt} upright thumbnail(s)`);
                    if (cleared > 0) parts.push(`cleared ${cleared} cached render(s)`);
                    if (redl > 0) parts.push(`re-queued ${redl} mismatched original(s)`);
                    showToast(
                        parts.length > 0
                            ? `Orientation repair complete: ${parts.join(", ")}.`
                            : `Checked ${res.checked ?? 0} wallpaper(s) — all thumbnails and renders are already upright.`,
                        "success"
                    );
                    await store.loadWallpapers();
                } else {
                    showToast("Orientation repair failed", "error");
                }
            } catch (err) {
                showToast("Error repairing orientations: " + err.message, "error");
            } finally {
                repairOrientationsBtn.innerHTML = origText;
                repairOrientationsBtn.disabled = false;
            }
        });
    }

    const telemetryToggle = document.getElementById("settingTelemetryToggle");
    const viewDiagBtn = document.getElementById("viewDiagnosticsLogsBtn");
    const clearDiagBtn = document.getElementById("clearDiagnosticsLogsBtn");
    const diagViewerModal = document.getElementById("diagnosticsViewerModal");
    const closeDiagViewerBtn = document.getElementById("closeDiagnosticsViewerBtn");
    const diagViewerBackdrop = document.getElementById("diagnosticsViewerBackdrop");
    const diagLogPre = document.getElementById("diagnosticsLogPre");

    if (telemetryToggle) {
        telemetryToggle.addEventListener("change", async (e) => {
            await window.api.toggleTelemetry(e.target.checked);
            showToast(e.target.checked ? "Anonymous diagnostics enabled. Thank you!" : "Anonymous diagnostics disabled.", "info");
        });
    }

    if (viewDiagBtn) {
        viewDiagBtn.addEventListener("click", async () => {
            if (window.api.getDiagnosticsSummary) {
                const summary = await window.api.getDiagnosticsSummary();
                if (diagLogPre) {
                    diagLogPre.textContent = summary.recentLogs && summary.recentLogs.length > 0
                        ? summary.recentLogs.join("\n")
                        : "No problems or errors logged. System is operating cleanly.";
                }
                diagViewerModal?.classList.remove("hidden");
            }
        });
    }

    if (closeDiagViewerBtn) closeDiagViewerBtn.addEventListener("click", () => diagViewerModal?.classList.add("hidden"));
    if (diagViewerBackdrop) diagViewerBackdrop.addEventListener("click", () => diagViewerModal?.classList.add("hidden"));

    if (clearDiagBtn) {
        clearDiagBtn.addEventListener("click", async () => {
            if (confirm("Clear local diagnostics log?")) {
                await window.api.clearDiagnostics();
                showToast("Local diagnostics log cleared", "info");
                await syncSettingsModalValues();
            }
        });
    }

    const checkUpBtn = document.getElementById("settingCheckUpdatesBtn");
    const dlUpBtn = document.getElementById("settingDownloadUpdateBtn");
    const instUpBtn = document.getElementById("settingInstallUpdateBtn");
    const resetIgnoredBtn = document.getElementById("settingResetIgnoredUpdateBtn");

    if (checkUpBtn && window.api.checkForUpdates) {
        checkUpBtn.addEventListener("click", async () => {
            checkUpBtn.disabled = true;
            const st = await window.api.checkForUpdates();
            syncSettingsUpdateState(st);
            if (!st?.available) {
                showToast("You are on the latest version.", "info");
            }
            checkUpBtn.disabled = false;
        });
    }
    if (dlUpBtn && window.api.downloadUpdate) {
        dlUpBtn.addEventListener("click", async () => {
            dlUpBtn.disabled = true;
            try {
                const downloadedState = await window.api.downloadUpdate();
                if (downloadedState?.downloaded && window.api.installUpdate) {
                    showToast("Update ready — launching installer & restarting...", "success");
                    await window.api.installUpdate();
                }
            } catch (e) {
                showToast("Update failed: " + e.message, "error");
            } finally {
                dlUpBtn.disabled = false;
            }
        });
    }
    if (instUpBtn && window.api.installUpdate) {
        instUpBtn.addEventListener("click", async () => {
            try {
                await window.api.installUpdate();
            } catch (e) {
                showToast("Install failed: " + e.message, "error");
            }
        });
    }
    if (resetIgnoredBtn && window.api.clearIgnoredUpdate) {
        resetIgnoredBtn.addEventListener("click", async () => {
            const st = await window.api.clearIgnoredUpdate();
            syncSettingsUpdateState(st);
            showToast("Cleared ignored update flag.", "info");
        });
    }
}
