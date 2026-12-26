// Main Application Entry Point and Coordinator (ES Module)
import { store } from "./store.js";
import {
    toFileUrl,
    showToast,
    enableSmoothWheelScroll,
    makeDragScrollable,
    updateNavButtonsVisibility
} from "./modules/utils.js";
import {
    populateFiltersAndDropdowns,
    updateCollectionsDropdowns,
    renderCategorySection,
    renderCatalog,
    showLightboxAt,
    closeLightbox,
    resetFiltersUI,
    openAllCollectionsModal
} from "./modules/gallery.js";
import { initOnboardingAndQueueUI, openOnboardingModal, renderOnboardingGrid } from "./modules/onboarding.js";
import { initDrawer, closeDetailDrawer } from "./modules/drawer.js";
import { initPlayer, setSlideshowPlaybackUI, updatePlayerStatusText } from "./modules/player.js";
import { initReviewModal, checkReviewEligibility, updateMetadataSyncUI, openReviewModal, initSettingsModal, openSettingsModal, syncSettingsUpdateState } from "./modules/modal.js";
import { initQuickActions } from "./modules/quickActions.js";
import { initControlPanel, syncRightControlPanelState, handleAppVisibilityChange, updateNowPlayingCard } from "./modules/controlPanel.js";
import { initShortcuts } from "./modules/shortcuts.js";

document.addEventListener("DOMContentLoaded", async () => {
    // Initial Setup and Lifecycles
    async function init() {
        store.state.settings = await window.api.getSettings();
        initSettingsModal();

        // 1. Initial setup of slideshow intervals & controls
        const currentInterval = store.state.settings.slideshowInterval || 1800000;
        const intervalDropdown = document.getElementById("intervalDropdown");
        if (intervalDropdown) {
            intervalDropdown.value = currentInterval;
        }
        syncRightControlPanelState();

        const slideshowSourceType = document.getElementById("slideshowSourceType");
        if (slideshowSourceType && store.state.settings.slideshowSource) {
            slideshowSourceType.value = store.state.settings.slideshowSource.type || "all";
        }

        const slideshowOrder = document.getElementById("slideshowOrder");
        if (slideshowOrder) {
            slideshowOrder.value = store.state.settings.slideshowOrder || "sequential";
        }



        // Fetch local cache, monitors, and sync connection status
        await store.refreshMonitors();
        await store.refreshMetadata();
        await store.loadWallpapers();
        await store.updateWallpaperInfo();

        // Apply Now Playing card and dynamic adaptive ambient hue on startup
        updateNowPlayingCard();

        // Initialize onboarding & centralized download queue bar
        initOnboardingAndQueueUI();

        // Launch Starter Pack picker automatically on first launch OR when library is nearly empty
        const totalCatalogNow = (store.state.currentImages || []).length;
        const offlineNow = (store.state.currentImages || []).filter(i => i.downloadState === "available_offline" || !!i.path).length;
        const cloudOnlyNow = (store.state.currentImages || []).filter(i => i.downloadState === "cloud_only" || i.downloadState === "download_failed").length;
        const dismissedThisSession = sessionStorage.getItem("ws_starter_dismissed") === "1";
        const allAlreadyOffline = totalCatalogNow > 0 && cloudOnlyNow === 0 && offlineNow >= totalCatalogNow;
        const needsStarterPrompt = !allAlreadyOffline && (
            (store.state.settings && !store.state.settings.onboardingCompleted)
            || (!dismissedThisSession && offlineNow <= 25 && cloudOnlyNow >= 100 && !store.state.settings?.starterPackCompleted)
        );

        if (needsStarterPrompt) {
            const hasMeta = Object.keys(store.state.localMetadata?.wallpaper_metadata || {}).length > 0;
            openOnboardingModal(false);
            if (!hasMeta && window.api.syncMetadataNow) {
                window.api.syncMetadataNow().then(async () => {
                    await store.refreshMetadata();
                    await store.loadWallpapers();
                    const obModal = document.getElementById("onboardingModal");
                    if (obModal && !obModal.classList.contains("hidden")) {
                        renderOnboardingGrid();
                    }
                }).catch(() => {});
            }
        }

        // Sync slides button state based on loaded settings
        setSlideshowPlaybackUI(!!store.state.settings.slideshow);

        // Only trigger background sync on initial startup if user explicitly enabled autoSync and syncOnStartup
        if (store.state.settings?.autoSync && store.state.settings?.syncOnStartup) {
            store.triggerBackgroundSync(false);
        }

        // Polite Opt-In Privacy Prompt: Ask user if they wish to share anonymous error logs
        if (store.state.settings && !store.state.settings.telemetryPrompted) {
            const telemetryModal = document.getElementById("telemetryConsentModal");
            const btnAccept = document.getElementById("btnAcceptTelemetry");
            const btnDecline = document.getElementById("btnDeclineTelemetry");

            if (telemetryModal) {
                setTimeout(() => {
                    telemetryModal.classList.remove("hidden");
                }, 2500);

                if (btnAccept) {
                    btnAccept.addEventListener("click", async () => {
                        await window.api.toggleTelemetry(true);
                        store.state.settings.telemetryEnabled = true;
                        store.state.settings.telemetryPrompted = true;
                        telemetryModal.classList.add("hidden");
                        showToast("Anonymous diagnostics enabled. Thank you!", "info");
                    });
                }

                if (btnDecline) {
                    btnDecline.addEventListener("click", async () => {
                        await window.api.toggleTelemetry(false);
                        store.state.settings.telemetryEnabled = false;
                        store.state.settings.telemetryPrompted = true;
                        telemetryModal.classList.add("hidden");
                        showToast("Diagnostics kept offline.", "info");
                    });
                }
            }
        }

        // Check rating prompt eligibility on startup
        checkReviewEligibility();

        // Attach scroll optimization
        enableSmoothWheelScroll(document.getElementById("dashboardBody"));

        // Attach navigation behaviors to scroll rows and slider
        initScrollRowsNavigation();

        // Load initial update checker state
        if (window.api.getUpdateState) {
            const state = await window.api.getUpdateState();
            renderUpdateUI(state);
        }

        // Dynamically sync ALL app version labels across sidebar, title, notifications, settings & footer
        if (window.api.getAppVersion) {
            try {
                const version = await window.api.getAppVersion();
                document.title = `Wallpaper Sync v${version} - Desktop Wallpaper Manager`;
                document.querySelectorAll(".version-badge").forEach((el) => {
                    el.textContent = `v${version}`;
                });
                const notifVer = document.getElementById("notifFooterVersion");
                if (notifVer) notifVer.textContent = `Wallpaper Sync v${version}`;
                const settingUpdTitle = document.getElementById("settingUpdateTitle");
                if (settingUpdTitle && !settingUpdTitle.dataset.hasUpdate) {
                    settingUpdTitle.textContent = `Wallpaper Sync v${version}`;
                }
                const sidebarCredit = document.getElementById("sidebarCredit");
                if (sidebarCredit) {
                    sidebarCredit.innerHTML = `v${version} · Made by <a href="https://github.com/Debanjan110d" target="_blank" class="credit-link">Debanjan Dutta</a>`;
                }
            } catch (err) {
                console.error("Failed to render app version:", err);
            }
        }
    }

    // Initialize module event listeners
    initDrawer();
    initPlayer();
    initReviewModal();
    initQuickActions();
    initControlPanel();
    initShortcuts();

    // Setup Sidebar Tab Navigation
    function setActiveNavTab(activeId) {
        document.querySelectorAll(".sidebar-nav-section .nav-item").forEach(item => {
            if (item.id === activeId) {
                item.classList.add("active");
            } else {
                item.classList.remove("active");
            }
        });
    }

    const navHome = document.getElementById("navHome");
    const navDiscover = document.getElementById("navDiscover");
    const navCollections = document.getElementById("navCollections");
    const navLibrary = document.getElementById("navLibrary");
    const navFavorites = document.getElementById("navFavorites");
    const navPlaylists = document.getElementById("navPlaylists");
    const navHistory = document.getElementById("navHistory");

    if (navHome) {
        navHome.addEventListener("click", () => {
            setActiveNavTab("navHome");
            resetFiltersUI();
            closeDetailDrawer();
            updateCollectionsDropdowns("", "");
            renderCatalog();
            document.getElementById("dashboardBody")?.scrollTo({ top: 0, behavior: "smooth" });
        });
    }

    if (navDiscover) {
        navDiscover.addEventListener("click", () => {
            setActiveNavTab("navDiscover");
            resetFiltersUI();
            updateCollectionsDropdowns("", "");
            renderCatalog();
            document.getElementById("catalogSection")?.scrollIntoView({ behavior: "smooth" });
            if (globalSearchInput) {
                globalSearchInput.focus();
                globalSearchInput.select();
            }
        });
    }

    if (navCollections) {
        navCollections.addEventListener("click", () => {
            setActiveNavTab("navCollections");
            openAllCollectionsModal();
        });
    }

    if (navLibrary) {
        navLibrary.addEventListener("click", () => {
            setActiveNavTab("navLibrary");
            resetFiltersUI();
            store.state.showLibraryOnly = true;
            renderCatalog();
            document.getElementById("dashboardBody")?.scrollTo({ top: 0, behavior: "smooth" });
        });
    }

    if (navFavorites) {
        navFavorites.addEventListener("click", () => {
            setActiveNavTab("navFavorites");
            resetFiltersUI();
            store.state.showFavoritesOnly = true;
            renderCatalog();
            document.getElementById("dashboardBody")?.scrollTo({ top: 0, behavior: "smooth" });
        });
    }

    // Sidebar Collapse Controls
    const collapseSidebarBtn = document.getElementById("collapseSidebarBtn");
    if (collapseSidebarBtn) {
        collapseSidebarBtn.addEventListener("click", () => {
            const layout = document.getElementById("appLayout");
            if (layout) {
                layout.classList.toggle("sidebar-collapsed");
                const isCollapsed = layout.classList.contains("sidebar-collapsed");
                localStorage.setItem("ws_sidebar_collapsed", isCollapsed ? "1" : "0");
            }
        });
    }
    if (localStorage.getItem("ws_sidebar_collapsed") === "1") {
        document.getElementById("appLayout")?.classList.add("sidebar-collapsed");
    }

    // Right Control Panel Toggle Controls
    const btnToggleControlPanel = document.getElementById("btnToggleControlPanel");
    const closeRightPanelBtn = document.getElementById("closeRightPanelBtn");

    function toggleRightControlPanel(forceOpen) {
        const layout = document.getElementById("appLayout");
        if (!layout) return;
        if (typeof forceOpen === "boolean") {
            layout.classList.toggle("right-panel-collapsed", !forceOpen);
        } else {
            layout.classList.toggle("right-panel-collapsed");
        }
        const isCollapsed = layout.classList.contains("right-panel-collapsed");
        localStorage.setItem("ws_right_panel_collapsed", isCollapsed ? "1" : "0");
        if (btnToggleControlPanel) {
            btnToggleControlPanel.classList.toggle("active", !isCollapsed);
        }
    }

    if (btnToggleControlPanel) {
        btnToggleControlPanel.addEventListener("click", () => toggleRightControlPanel());
    }
    if (closeRightPanelBtn) {
        closeRightPanelBtn.addEventListener("click", () => toggleRightControlPanel(false));
    }
    const savedRightPanelState = localStorage.getItem("ws_right_panel_collapsed");
    // Collapse by default so it does not obstruct the gallery viewport
    const shouldCollapseRight = savedRightPanelState !== null ? savedRightPanelState === "1" : true;
    if (shouldCollapseRight) {
        document.getElementById("appLayout")?.classList.add("right-panel-collapsed");
        if (btnToggleControlPanel) btnToggleControlPanel.classList.remove("active");
    } else {
        document.getElementById("appLayout")?.classList.remove("right-panel-collapsed");
        if (btnToggleControlPanel) btnToggleControlPanel.classList.add("active");
    }

    // Light / Dark Theme Management
    const btnThemeToggle = document.getElementById("btnThemeToggle");
    const savedTheme = localStorage.getItem("ws_theme") || "dark";
    document.documentElement.setAttribute("data-theme", savedTheme);
    updateThemeIcon(savedTheme);

    if (btnThemeToggle) {
        btnThemeToggle.addEventListener("click", () => {
            const current = document.documentElement.getAttribute("data-theme") || "dark";
            const next = current === "dark" ? "light" : "dark";
            document.documentElement.setAttribute("data-theme", next);
            localStorage.setItem("ws_theme", next);
            updateThemeIcon(next);
            updateNowPlayingCard();
            showToast(`Theme: ${next === "light" ? "Light Mode" : "Dark Mode"}`, "info");
        });
    }

    function updateThemeIcon(theme) {
        const darkIcon = document.querySelector(".theme-icon-dark");
        const lightIcon = document.querySelector(".theme-icon-light");
        if (darkIcon && lightIcon) {
            darkIcon.style.display = theme === "dark" ? "block" : "none";
            lightIcon.style.display = theme === "light" ? "block" : "none";
        }
    }

    // Common DOM Elements
    const globalSearchInput = document.getElementById("globalSearchInput");
    const clearSearchBtn = document.getElementById("clearSearchBtn");
    const toolSettings = document.getElementById("toolSettings");
    const colFilter = document.getElementById("colFilter");
    const tagFilter = document.getElementById("tagFilter");
    const clearFiltersBtn = document.getElementById("clearFiltersBtn");
    const headerBackBtn = document.getElementById("headerBackBtn");

    // Search Clear Button Trigger
    if (clearSearchBtn && globalSearchInput) {
        globalSearchInput.addEventListener("input", () => {
            if (globalSearchInput.value.trim().length > 0) {
                clearSearchBtn.classList.remove("hidden");
            } else {
                clearSearchBtn.classList.add("hidden");
            }
        });
        clearSearchBtn.addEventListener("click", () => {
            globalSearchInput.value = "";
            clearSearchBtn.classList.add("hidden");
            renderCatalog();
            globalSearchInput.focus();
        });
    }

    if (toolSettings) {
        toolSettings.addEventListener("click", () => {
            openSettingsModal();
        });
    }

    // Permanent Review Trigger from Left Sidebar
    const toolReview = document.getElementById("toolReview");
    if (toolReview) {
        toolReview.addEventListener("click", () => {
            openReviewModal();
        });
    }

    // Interactive Notification Center Flyout with Live Dynamic Data
    const btnNotifications = document.getElementById("btnNotifications");
    const notificationsFlyout = document.getElementById("notificationsFlyout");
    const notifDot = document.getElementById("notifDot");
    const notifMarkReadBtn = document.getElementById("notifMarkReadBtn");
    const notifOpenReviewBtn = document.getElementById("notifOpenReviewBtn");
    const notifOpenSettingsBtn = document.getElementById("notifOpenSettingsBtn");
    const btnHelp = document.getElementById("btnHelp");

    let cachedNotifications = [];
    let activeNotifFilter = "all";

    document.querySelectorAll("#notifFilterTabs .notif-filter-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
            document.querySelectorAll("#notifFilterTabs .notif-filter-pill").forEach(p => p.classList.remove("active"));
            pill.classList.add("active");
            activeNotifFilter = pill.dataset.filter || "all";
            renderNotificationsList(cachedNotifications);
        });
    });

    function renderNotificationsList(notifications = cachedNotifications) {
        cachedNotifications = Array.isArray(notifications) ? notifications : [];
        const notifList = document.getElementById("notifList");
        const notifCountBadge = document.getElementById("notifCountBadge");
        if (!notifList) return;

        const unreadCount = cachedNotifications.filter(n => n.unread !== false).length;
        if (notifCountBadge) {
            notifCountBadge.textContent = String(unreadCount || cachedNotifications.length);
            notifCountBadge.style.display = cachedNotifications.length > 0 ? "inline-block" : "none";
        }
        if (notifDot) {
            if (unreadCount > 0) notifDot.classList.remove("hidden");
            else notifDot.classList.add("hidden");
        }

        const filtered = cachedNotifications.filter((n) => {
            if (activeNotifFilter === "all") return true;
            if (activeNotifFilter === "updates") return n.type === "updates";
            if (activeNotifFilter === "wallpapers") return n.type === "wallpapers";
            if (activeNotifFilter === "alerts") return n.type !== "updates" && n.type !== "wallpapers";
            return true;
        });

        notifList.innerHTML = "";

        if (filtered.length === 0) {
            notifList.innerHTML = `
                <div style="padding: 24px 16px; text-align: center; color: var(--text-muted); font-size: 12px;">
                    <div style="font-size: 22px; margin-bottom: 8px;">✓</div>
                    <div>You're all caught up!</div>
                    <div style="font-size: 11px; color: var(--text-dim); margin-top: 4px;">No notifications in this category.</div>
                </div>
            `;
            return;
        }

        filtered.forEach((item) => {
            const card = document.createElement("div");
            card.className = `notif-item ${item.unread !== false ? "highlight" : ""}`;

            const iconMap = {
                updates: "🚀",
                wallpapers: "🖼️",
                watchdog: "🛡️",
                review: "⭐",
                announcement: "📢",
                alert: "⚠️",
                tip: "💡"
            };
            const icon = iconMap[item.type] || "🔔";

            let actionsHtml = "";
            if (item.type === "updates" || item.action === "download-update" || item.action === "install-update") {
                const isReady = item.action === "install-update";
                actionsHtml = `
                    <div class="notif-actions-row">
                        <button class="notif-action-btn primary-notif-action" type="button">${isReady ? "🚀 Install Update" : "⬇️ Download Update"}</button>
                        ${!isReady ? `<button class="notif-action-btn secondary ignore-update-notif" type="button">Ignore</button>` : ""}
                    </div>
                `;
            } else if (item.action === "browse-new-wallpapers" || item.type === "wallpapers") {
                actionsHtml = `
                    <div class="notif-actions-row">
                        <button class="notif-action-btn primary-notif-action" type="button">🖼️ Browse New</button>
                        <button class="notif-action-btn secondary sync-new-notif" type="button">🔄 Sync Now</button>
                    </div>
                `;
            } else if (item.action === "sync-library" || item.actionType === "sync") {
                actionsHtml = `<div class="notif-actions-row"><button class="notif-action-btn primary-notif-action" type="button">${item.actionLabel || "🔄 Sync Now"}</button></div>`;
            } else if (item.actionType === "link" && item.actionUrl) {
                actionsHtml = `<div class="notif-actions-row"><button class="notif-action-btn primary-notif-action" type="button">${item.actionLabel || "🔗 View Details"}</button></div>`;
            } else if (item.action === "review" || item.type === "review") {
                actionsHtml = `<div class="notif-actions-row"><button class="notif-action-btn primary-notif-action" type="button">★ Write Review</button></div>`;
            }

            card.innerHTML = `
                <div class="notif-icon-circle">${icon}</div>
                <div class="notif-body">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                        <div class="notif-item-title">${item.title}</div>
                        <button class="notif-card-dismiss" type="button" title="Dismiss" style="background:none; border:none; color:var(--text-muted); cursor:pointer; font-size:12px; padding:0 2px;">✕</button>
                    </div>
                    <div class="notif-item-text">${item.body || item.message || ""}</div>
                    ${actionsHtml}
                </div>
            `;

            const dismissBtn = card.querySelector(".notif-card-dismiss");
            if (dismissBtn) {
                dismissBtn.addEventListener("click", async (e) => {
                    e.stopPropagation();
                    if (window.api?.dismissNotification) {
                        await window.api.dismissNotification(item.id);
                    }
                    cachedNotifications = cachedNotifications.filter(n => n.id !== item.id);
                    renderNotificationsList(cachedNotifications);
                });
            }

            const ignoreUpBtn = card.querySelector(".ignore-update-notif");
            if (ignoreUpBtn) {
                ignoreUpBtn.addEventListener("click", async (e) => {
                    e.stopPropagation();
                    const st = await window.api.getUpdateState();
                    await window.api.ignoreUpdate(st?.version || "");
                    showToast("This update version will be ignored.", "info");
                });
            }

            const syncNewBtn = card.querySelector(".sync-new-notif");
            if (syncNewBtn) {
                syncNewBtn.addEventListener("click", async () => {
                    notificationsFlyout?.classList.add("hidden");
                    await store.triggerBackgroundSync(true);
                });
            }

            const actionBtn = card.querySelector(".primary-notif-action");
            if (actionBtn) {
                actionBtn.addEventListener("click", async () => {
                    notificationsFlyout?.classList.add("hidden");
                    if (item.action === "install-update") {
                        await window.api.installUpdate();
                    } else if (item.type === "updates" || item.action === "download-update") {
                        openUpdatePromptModal(await window.api.getUpdateState());
                    } else if (item.action === "browse-new-wallpapers" || item.type === "wallpapers") {
                        resetFiltersUI();
                        await store.loadWallpapers();
                        document.getElementById("recentlyAddedSection")?.scrollIntoView({ behavior: "smooth" });
                    } else if (item.action === "sync-library" || item.actionType === "sync") {
                        await store.triggerBackgroundSync(true);
                    } else if (item.actionType === "link" && item.actionUrl) {
                        if (window.api?.openExternalUrl) window.api.openExternalUrl(item.actionUrl);
                        else window.open(item.actionUrl, "_blank");
                    } else if (item.action === "review" || item.type === "review") {
                        openReviewModal();
                    }
                });
            }

            notifList.appendChild(card);
        });
    }

    if (window.api && window.api.getNotifications) {
        window.api.getNotifications().then(items => {
            if (Array.isArray(items)) renderNotificationsList(items);
        }).catch(() => {});
    }

    if (window.api && window.api.onNotificationsUpdate) {
        window.api.onNotificationsUpdate((items) => {
            if (Array.isArray(items)) renderNotificationsList(items);
        });
    }

    if (btnNotifications && notificationsFlyout) {
        btnNotifications.addEventListener("click", (e) => {
            e.stopPropagation();
            notificationsFlyout.classList.toggle("hidden");
            const isOpen = !notificationsFlyout.classList.contains("hidden");
            btnNotifications.setAttribute("aria-expanded", isOpen ? "true" : "false");
            if (isOpen && notifDot) {
                notifDot.classList.add("hidden");
            }
        });

        // Close on click outside
        document.addEventListener("click", (e) => {
            if (!notificationsFlyout.classList.contains("hidden") && !notificationsFlyout.contains(e.target) && e.target !== btnNotifications) {
                notificationsFlyout.classList.add("hidden");
                btnNotifications.setAttribute("aria-expanded", "false");
            }
        });

        // Close on Escape key
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !notificationsFlyout.classList.contains("hidden")) {
                notificationsFlyout.classList.add("hidden");
                btnNotifications.setAttribute("aria-expanded", "false");
            }
        });
    }

    if (notifMarkReadBtn) {
        notifMarkReadBtn.addEventListener("click", async () => {
            if (notifDot) notifDot.classList.add("hidden");
            if (window.api?.markAllNotificationsRead) {
                await window.api.markAllNotificationsRead();
            } else if (window.api?.clearNotifications) {
                await window.api.clearNotifications();
            }
            cachedNotifications = cachedNotifications.map(n => ({ ...n, unread: false }));
            renderNotificationsList(cachedNotifications);
            showToast("All notifications marked as read", "info");
        });
    }

    if (notifOpenReviewBtn) {
        notifOpenReviewBtn.addEventListener("click", () => {
            notificationsFlyout?.classList.add("hidden");
            openReviewModal();
        });
    }

    if (notifOpenSettingsBtn) {
        notifOpenSettingsBtn.addEventListener("click", () => {
            notificationsFlyout?.classList.add("hidden");
            openSettingsModal();
        });
    }

    if (btnHelp) {
        btnHelp.addEventListener("click", () => {
            import("./modules/quickActions.js").then(m => m.openHealthCheckModal());
        });
    }

    // Live OTA Dynamic Remote Configuration Handler (banner removed; keeps seasonal theme tint)
    function applyRemoteConfig(config) {
        if (!config || typeof config !== "object") return;

        // Apply seasonal theme tint if enabled
        if (config.seasonalTheme && config.seasonalTheme.enabled && config.seasonalTheme.primary) {
            document.documentElement.style.setProperty("--primary", config.seasonalTheme.primary);
            if (config.seasonalTheme.glow) {
                document.documentElement.style.setProperty("--primary-glow", config.seasonalTheme.glow);
            }
        }
    }

    if (window.api && window.api.getRemoteConfig) {
        window.api.getRemoteConfig().then(cfg => {
            if (cfg) applyRemoteConfig(cfg);
        }).catch(() => {});
    }

    if (window.api && window.api.onRemoteConfigUpdated) {
        window.api.onRemoteConfigUpdated(cfg => {
            if (cfg) applyRemoteConfig(cfg);
        });
    }

    // Shortcuts Modal Controls
    const shortcutsModal = document.getElementById("shortcutsModal");
    const closeShortcutsModalBtn = document.getElementById("closeShortcutsModalBtn");
    const shortcutsModalBackdrop = document.getElementById("shortcutsModalBackdrop");
    const toolShortcuts = document.getElementById("toolShortcuts");

    function openShortcutsModal() {
        if (shortcutsModal) shortcutsModal.classList.remove("hidden");
    }
    function closeShortcutsModal() {
        if (shortcutsModal) shortcutsModal.classList.add("hidden");
    }

    if (toolShortcuts) toolShortcuts.addEventListener("click", openShortcutsModal);
    if (closeShortcutsModalBtn) closeShortcutsModalBtn.addEventListener("click", closeShortcutsModal);
    if (shortcutsModalBackdrop) shortcutsModalBackdrop.addEventListener("click", closeShortcutsModal);

    // Global Power-User Keyboard Shortcuts
    document.addEventListener("keydown", (e) => {
        const activeTag = document.activeElement ? document.activeElement.tagName : "";
        const isTyping = activeTag === "INPUT" || activeTag === "TEXTAREA" || (document.activeElement && document.activeElement.isContentEditable);

        // Escape closes open modals
        if (e.key === "Escape") {
            if (shortcutsModal && !shortcutsModal.classList.contains("hidden")) {
                closeShortcutsModal();
                return;
            }
        }

        // Ctrl+K to focus search
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
            e.preventDefault();
            if (globalSearchInput) {
                globalSearchInput.focus();
                globalSearchInput.select();
            }
            return;
        }

        // Ctrl+B (Toggle Left Sidebar)
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "b") {
            e.preventDefault();
            const layout = document.getElementById("appLayout");
            if (layout) {
                layout.classList.toggle("sidebar-collapsed");
                const isCollapsed = layout.classList.contains("sidebar-collapsed");
                localStorage.setItem("ws_sidebar_collapsed", isCollapsed ? "1" : "0");
            }
            return;
        }

        // Ctrl+Shift+B (Toggle Right Control Studio)
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "b") {
            e.preventDefault();
            toggleRightControlPanel();
            return;
        }

        // Ctrl+, (Open Settings)
        if ((e.ctrlKey || e.metaKey) && e.key === ",") {
            e.preventDefault();
            const toolSettings = document.getElementById("toolSettings");
            if (toolSettings) toolSettings.click();
            return;
        }

        // ? or F1 (Open Shortcuts Cheatsheet)
        if (!isTyping && (e.key === "?" || e.key === "F1")) {
            e.preventDefault();
            openShortcutsModal();
            return;
        }

        // Slideshow controls when not typing
        if (!isTyping) {
            // Space or Alt+S: Play / Pause Slideshow
            if (e.code === "Space" || ((e.altKey || e.metaKey) && e.key.toLowerCase() === "s")) {
                e.preventDefault();
                const toggleBtn = document.getElementById("rightToggleSlideshow");
                if (toggleBtn) toggleBtn.click();
                return;
            }

            // Alt+N: Next Wallpaper
            if ((e.altKey || e.metaKey) && e.key.toLowerCase() === "n") {
                e.preventDefault();
                const nextBtn = document.getElementById("rightNextWallpaperBtn");
                if (nextBtn) nextBtn.click();
                return;
            }

            // Alt+R: Random Wallpaper
            if ((e.altKey || e.metaKey) && e.key.toLowerCase() === "r") {
                e.preventDefault();
                const randBtn = document.getElementById("rightApplyRandomBtn") || document.getElementById("btnApplyRandom");
                if (randBtn) randBtn.click();
                return;
            }

            // Alt+F: Favorite Current Wallpaper
            if ((e.altKey || e.metaKey) && e.key.toLowerCase() === "f") {
                e.preventDefault();
                const favBtn = document.getElementById("rightFavoriteBtn") || document.getElementById("btnFavoriteActive");
                if (favBtn) favBtn.click();
                return;
            }
        }
    });

    if (colFilter) {
        colFilter.addEventListener("change", renderCatalog);
    }
    if (tagFilter) {
        tagFilter.addEventListener("change", renderCatalog);
    }

    if (clearFiltersBtn) {
        clearFiltersBtn.addEventListener("click", () => {
            resetFiltersUI();
            updateCollectionsDropdowns("", "");
            renderCatalog();
        });
    }

    if (headerBackBtn) {
        headerBackBtn.addEventListener("click", () => {
            resetFiltersUI();
            updateCollectionsDropdowns("", "");
            renderCatalog();
            document.getElementById("dashboardBody")?.scrollTo({ top: 0, behavior: "smooth" });
        });
        headerBackBtn.addEventListener("mouseenter", () => {
            headerBackBtn.style.background = "rgba(255,255,255,0.15)";
        });
        headerBackBtn.addEventListener("mouseleave", () => {
            headerBackBtn.style.background = "rgba(255,255,255,0.08)";
        });
    }

    if (globalSearchInput) {
        globalSearchInput.addEventListener("input", renderCatalog);
    }

    // Toggler panels
    const toggleSlideshowSettingsBtn = document.getElementById("toggleSlideshowSettingsBtn");
    const slideshowSettingsPanel = document.getElementById("slideshowSettingsPanel");
    const toggleMaintenanceBtn = document.getElementById("toggleMaintenanceBtn");
    const maintenancePanel = document.getElementById("maintenancePanel");
    const toggleSidebarBtn = document.getElementById("toggleSidebarBtn");
    const appLayout = document.getElementById("appLayout");

    if (toggleSlideshowSettingsBtn && slideshowSettingsPanel) {
        toggleSlideshowSettingsBtn.addEventListener("click", () => {
            slideshowSettingsPanel.classList.toggle("hidden");
            toggleSlideshowSettingsBtn.querySelector(".chevron-icon")?.classList.toggle("rotated");
        });
    }

    if (toggleMaintenanceBtn && maintenancePanel) {
        toggleMaintenanceBtn.addEventListener("click", () => {
            maintenancePanel.classList.toggle("hidden");
            toggleMaintenanceBtn.querySelector(".chevron-icon")?.classList.toggle("rotated");
        });
    }

    if (toggleSidebarBtn && appLayout) {
        toggleSidebarBtn.addEventListener("click", () => {
            appLayout.classList.toggle("sidebar-collapsed");
        });
    }

    // Maintenance click triggers
    const syncMetadataBtn = document.getElementById("syncMetadataBtn");
    const metadataSyncModal = document.getElementById("metadataSyncModal");
    const metadataSyncSuccessActions = document.getElementById("metadataSyncSuccessActions");
    const metadataSyncSpinner = document.getElementById("metadataSyncSpinner");
    const metadataSyncProgressFill = document.getElementById("metadataSyncProgressFill");
    const metadataSyncProgressBar = document.getElementById("metadataSyncProgressBar");
    const metadataSyncStatus = document.getElementById("metadataSyncStatus");
    const metadataSyncCloseBtn = document.getElementById("metadataSyncCloseBtn");
    const clearLocalBtn = document.getElementById("clearLocalBtn");
    const fetchWallpapersBtn = document.getElementById("fetchWallpapersBtn");

    if (syncMetadataBtn) {
        syncMetadataBtn.addEventListener("click", async () => {
            store.state.isManualSyncInProgress = true;

            // Show sync status modal
            metadataSyncModal?.classList.remove("hidden");
            if (metadataSyncSuccessActions) metadataSyncSuccessActions.style.display = "none";
            if (metadataSyncSpinner) {
                metadataSyncSpinner.style.display = "flex";
                metadataSyncSpinner.style.animation = "spin 1.2s linear infinite";
                metadataSyncSpinner.style.borderColor = "rgba(255,255,255,0.05)";
                metadataSyncSpinner.style.borderTopColor = "var(--accent)";
                metadataSyncSpinner.innerHTML = "";
            }
            if (metadataSyncProgressFill) metadataSyncProgressFill.style.display = "block";
            if (metadataSyncProgressBar) metadataSyncProgressBar.style.width = "0%";
            if (metadataSyncStatus) metadataSyncStatus.textContent = "Initializing sync...";
            if (metadataSyncCloseBtn) metadataSyncCloseBtn.disabled = true;

            syncMetadataBtn.disabled = true;
            syncMetadataBtn.textContent = "Syncing...";

            try {
                await store.triggerBackgroundSync();
            } catch (err) {
                console.error("Manual sync failed:", err);
            }

            syncMetadataBtn.textContent = "Sync Metadata";
            syncMetadataBtn.disabled = false;
        });
    }

    if (metadataSyncCloseBtn) {
        metadataSyncCloseBtn.addEventListener("click", () => {
            metadataSyncModal?.classList.add("hidden");
            store.state.isManualSyncInProgress = false;
        });
    }

    if (clearLocalBtn) {
        clearLocalBtn.addEventListener("click", async () => {
            const ok = confirm("This will delete all locally cached wallpapers. Continue?");
            if (!ok) return;
            await window.api.clearLocalWallpapers();
            await store.loadWallpapers();
            await store.updateWallpaperInfo();
            showToast("Local wallpapers cleared", "success");
        });
    }

    if (fetchWallpapersBtn) {
        fetchWallpapersBtn.addEventListener("click", async () => {
            fetchWallpapersBtn.disabled = true;
            fetchWallpapersBtn.textContent = "Fetching...";
            store.setSyncProgress(0);
            try {
                const res = await window.api.fetchFromServer();
                store.setSyncProgress(100);
                await store.loadWallpapers();
                await store.updateWallpaperInfo();
                showToast(res.downloadCount > 0 ? `Downloaded ${res.downloadCount} wallpaper(s).` : "Already up to date.", "success");
            } catch (e) {
                showToast("Fetch failed: " + e.message, "error");
            }
            fetchWallpapersBtn.textContent = "Fetch server wallpapers";
            fetchWallpapersBtn.disabled = false;
        });
    }



    // Lightbox Modal Controls
    const lightboxBackdrop = document.getElementById("lightboxBackdrop");
    const lightboxClose = document.getElementById("lightboxClose");
    const lightboxPrev = document.getElementById("lightboxPrev");
    const lightboxNext = document.getElementById("lightboxNext");

    if (lightboxBackdrop) lightboxBackdrop.addEventListener("click", closeLightbox);
    if (lightboxClose) lightboxClose.addEventListener("click", closeLightbox);
    if (lightboxPrev) {
        lightboxPrev.addEventListener("click", () => {
            const currentImages = store.state.currentImages || [];
            showLightboxAt((store.state.lightboxIndex - 1 + currentImages.length) % currentImages.length);
        });
    }
    if (lightboxNext) {
        lightboxNext.addEventListener("click", () => {
            const currentImages = store.state.currentImages || [];
            showLightboxAt((store.state.lightboxIndex + 1) % currentImages.length);
        });
    }

    document.addEventListener("keydown", (e) => {
        const currentImages = store.state.currentImages || [];
        if (!store.state.lightboxOpen) return;
        if (e.key === "Escape") closeLightbox();
        if (e.key === "ArrowRight") showLightboxAt((store.state.lightboxIndex + 1) % currentImages.length);
        if (e.key === "ArrowLeft") showLightboxAt((store.state.lightboxIndex - 1) % currentImages.length);
    });

    // Horizontal Row Scroll & Keys navigators
    function initScrollRowsNavigation() {
        const recentlyAddedRow = document.getElementById("recentlyAddedRow");
        const randomRow = document.getElementById("randomRow");
        const heroSliderSection = document.getElementById("heroSliderSection");

        // Drag scroll logic
        const categoriesGrid = document.getElementById("categoriesGrid");
        if (recentlyAddedRow) makeDragScrollable(recentlyAddedRow);
        if (randomRow) makeDragScrollable(randomRow);
        if (categoriesGrid) makeDragScrollable(categoriesGrid);

        // Hover tracking
        const trackHover = (el) => {
            if (!el) return;
            el.addEventListener("mouseenter", () => { store.state.activeHoveredElement = el; });
            el.addEventListener("mouseleave", () => { if (store.state.activeHoveredElement === el) store.state.activeHoveredElement = null; });
        };
        trackHover(recentlyAddedRow);
        trackHover(randomRow);
        trackHover(categoriesGrid);
        trackHover(heroSliderSection);

        // Navigation button mappings
        const wireRowButtons = (row, prevBtn, nextBtn) => {
            if (!row || !prevBtn || !nextBtn) return;
            prevBtn.addEventListener("click", () => {
                row.scrollBy({ left: -300, behavior: "smooth" });
            });
            nextBtn.addEventListener("click", () => {
                row.scrollBy({ left: 300, behavior: "smooth" });
            });
        };
        wireRowButtons(recentlyAddedRow, document.getElementById("recentlyAddedPrevBtn"), document.getElementById("recentlyAddedNextBtn"));
        wireRowButtons(randomRow, document.getElementById("randomPrevBtn"), document.getElementById("randomNextBtn"));
        wireRowButtons(categoriesGrid, document.getElementById("categoriesPrevBtn"), document.getElementById("categoriesNextBtn"));
    }

    // Global Keydown arrow keys listener for scrolling rows or active slides
    document.addEventListener("keydown", (e) => {
        const activeEl = document.activeElement;
        if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.isContentEditable)) {
            return;
        }

        if (!store.state.activeHoveredElement) return;

        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();

            const heroSliderSection = document.getElementById("heroSliderSection");
            if (store.state.activeHoveredElement === heroSliderSection) {
                const slides = heroSliderSection?.querySelectorAll(".hero-slide");
                if (slides && slides.length > 1) {
                    let nextIdx;
                    if (e.key === "ArrowLeft") {
                        nextIdx = (store.state.sliderActiveIndex - 1 + slides.length) % slides.length;
                    } else {
                        nextIdx = (store.state.sliderActiveIndex + 1) % slides.length;
                    }
                    import("./modules/slider.js").then(m => m.setActiveSlide(nextIdx));
                }
            } else {
                const scrollAmount = 300;
                if (e.key === "ArrowLeft") {
                    store.state.activeHoveredElement.scrollBy({ left: -scrollAmount, behavior: "smooth" });
                } else {
                    store.state.activeHoveredElement.scrollBy({ left: scrollAmount, behavior: "smooth" });
                }
            }
        }
    });

    // Resize handlers
    window.addEventListener("resize", () => {
        updateNavButtonsVisibility(
            document.getElementById("recentlyAddedRow"),
            document.getElementById("recentlyAddedPrevBtn"),
            document.getElementById("recentlyAddedNextBtn")
        );
        updateNavButtonsVisibility(
            document.getElementById("randomRow"),
            document.getElementById("randomPrevBtn"),
            document.getElementById("randomNextBtn")
        );
        updateNavButtonsVisibility(
            document.getElementById("categoriesGrid"),
            document.getElementById("categoriesPrevBtn"),
            document.getElementById("categoriesNextBtn")
        );
    });

    // Top Header updater widgets & In-App Update Pop-up Modal
    const updateStatusText = document.getElementById("updateStatusText");
    const checkUpdatesBtn = document.getElementById("checkUpdatesBtn");
    const downloadUpdateBtn = document.getElementById("downloadUpdateBtn");
    const installUpdateBtn = document.getElementById("installUpdateBtn");
    const updatePromptModal = document.getElementById("updatePromptModal");
    let updatePromptDismissedSession = false;

    function openUpdatePromptModal(state) {
        if (!updatePromptModal || !state || !state.available) return;
        const titleEl = document.getElementById("updatePromptTitle");
        const metaEl = document.getElementById("updatePromptMeta");
        const notesEl = document.getElementById("updatePromptNotes");
        const actionBtn = document.getElementById("updatePromptActionBtn");
        const progWrap = document.getElementById("updatePromptProgressWrap");
        const progFill = document.getElementById("updatePromptProgressFill");
        const progLabel = document.getElementById("updatePromptProgressLabel");

        if (titleEl) titleEl.textContent = `Wallpaper Sync v${state.version} Available`;
        if (metaEl) metaEl.textContent = `Installed: v${state.currentVersion || "6.0.1"} → Latest: v${state.version}`;
        if (notesEl) notesEl.textContent = state.notes || "Includes performance improvements, bug fixes, and stability enhancements.";

        if (progWrap) {
            if (state.downloading || state.downloaded) progWrap.classList.remove("hidden");
            else progWrap.classList.add("hidden");
        }
        if (progFill) progFill.style.width = `${state.progress || (state.downloaded ? 100 : 0)}%`;
        if (progLabel) {
            progLabel.textContent = state.downloaded
                ? "Installer ready! Click below to launch setup and upgrade."
                : `Downloading installer... ${state.progress || 0}%`;
        }
        if (actionBtn) {
            actionBtn.disabled = !!state.downloading;
            actionBtn.textContent = state.downloaded
                ? "Install & Restart Now"
                : state.downloading
                    ? `Downloading (${state.progress || 0}%)...`
                    : "Download & Install";
        }

        updatePromptModal.classList.remove("hidden");
    }

    function wireUpdatePromptModal() {
        const backdrop = document.getElementById("updatePromptBackdrop");
        const closeBtn = document.getElementById("closeUpdatePromptBtn");
        const laterBtn = document.getElementById("updatePromptLaterBtn");
        const ignoreBtn = document.getElementById("updatePromptIgnoreBtn");
        const actionBtn = document.getElementById("updatePromptActionBtn");

        const dismissPopup = () => {
            updatePromptDismissedSession = true;
            updatePromptModal?.classList.add("hidden");
        };

        backdrop?.addEventListener("click", dismissPopup);
        closeBtn?.addEventListener("click", dismissPopup);
        laterBtn?.addEventListener("click", dismissPopup);

        ignoreBtn?.addEventListener("click", async () => {
            const st = await window.api.getUpdateState();
            await window.api.ignoreUpdate(st?.version || "");
            updatePromptDismissedSession = true;
            updatePromptModal?.classList.add("hidden");
            showToast(`Ignored update v${st?.version || ""}. You can re-enable it in Settings.`, "info");
        });

        actionBtn?.addEventListener("click", async () => {
            const st = await window.api.getUpdateState();
            if (st?.downloaded) {
                try {
                    actionBtn.disabled = true;
                    actionBtn.textContent = "Installing & Restarting...";
                    await window.api.installUpdate();
                } catch (e) {
                    actionBtn.disabled = false;
                    actionBtn.textContent = "Install & Restart Now";
                    showToast("Install failed: " + e.message, "error");
                }
            } else {
                try {
                    actionBtn.disabled = true;
                    const downloadedState = await window.api.downloadUpdate();
                    if (downloadedState?.downloaded && window.api.installUpdate) {
                        actionBtn.textContent = "Installing & Restarting...";
                        showToast("Update downloaded — launching installer...", "success");
                        await window.api.installUpdate();
                    }
                } catch (e) {
                    actionBtn.disabled = false;
                    showToast("Update download failed: " + e.message, "error");
                }
            }
        });
    }
    wireUpdatePromptModal();

    function renderUpdateUI(state) {
        if (!state) return;
        syncSettingsUpdateState(state, store.state.settings);

        if (updatePromptModal && !updatePromptModal.classList.contains("hidden")) {
            openUpdatePromptModal(state);
        } else if (state.available && !state.ignored && !state.downloaded && !updatePromptDismissedSession) {
            updatePromptDismissedSession = true;
            openUpdatePromptModal(state);
        }

        if (!updateStatusText) return;
        if (state.checking) {
            updateStatusText.textContent = "Checking...";
            if (checkUpdatesBtn) checkUpdatesBtn.style.display = "none";
            if (downloadUpdateBtn) downloadUpdateBtn.style.display = "none";
            if (installUpdateBtn) installUpdateBtn.style.display = "none";
        } else if (state.downloading) {
            updateStatusText.textContent = `Downloading v${state.version} (${state.progress || 0}%)`;
            if (checkUpdatesBtn) checkUpdatesBtn.style.display = "none";
            if (downloadUpdateBtn) downloadUpdateBtn.style.display = "none";
            if (installUpdateBtn) installUpdateBtn.style.display = "none";
        } else if (state.downloaded) {
            updateStatusText.textContent = "Ready to install";
            if (checkUpdatesBtn) checkUpdatesBtn.style.display = "none";
            if (downloadUpdateBtn) downloadUpdateBtn.style.display = "none";
            if (installUpdateBtn) installUpdateBtn.style.display = "";
        } else if (state.available && !state.ignored) {
            updateStatusText.textContent = `Update v${state.version} available`;
            if (checkUpdatesBtn) checkUpdatesBtn.style.display = "none";
            if (downloadUpdateBtn) downloadUpdateBtn.style.display = "";
            if (installUpdateBtn) installUpdateBtn.style.display = "none";
        } else {
            updateStatusText.textContent = state.currentVersion ? `Up to date (v${state.currentVersion})` : "Up to date";
            if (checkUpdatesBtn) checkUpdatesBtn.style.display = "";
            if (downloadUpdateBtn) downloadUpdateBtn.style.display = "none";
            if (installUpdateBtn) installUpdateBtn.style.display = "none";
        }
    }

    if (checkUpdatesBtn && window.api.checkForUpdates) {
        checkUpdatesBtn.addEventListener("click", async () => {
            await window.api.checkForUpdates();
        });
    }
    if (downloadUpdateBtn && window.api.downloadUpdate) {
        downloadUpdateBtn.addEventListener("click", async () => {
            downloadUpdateBtn.disabled = true;
            downloadUpdateBtn.textContent = "Downloading...";
            await window.api.downloadUpdate();
        });
    }
    if (installUpdateBtn && window.api.installUpdate) {
        installUpdateBtn.addEventListener("click", async () => {
            await window.api.installUpdate();
        });
    }

    // Register electron IPC global listeners
    if (window.api.onDownloadProgress) {
        window.api.onDownloadProgress((percent) => store.setSyncProgress(percent));
    }
    if (window.api.onWallpaperChanged) {
        window.api.onWallpaperChanged((data) => {
            store.state.settings.activeWallpaper = data.path;
            import("./modules/controlPanel.js").then((m) => {
                m.updateNowPlayingCard({ path: data.path, filename: data.filename });
            });
            // Update active ring on matching card in DOM in-place
            document.querySelectorAll(".wallpaper-card").forEach((card) => {
                if (card.dataset.path === data.path) {
                    card.classList.add("active-applied");
                } else {
                    card.classList.remove("active-applied");
                }
            });
        });
    }
    if (window.api.onSyncComplete) {
        window.api.onSyncComplete(async () => {
            await store.refreshMetadata();
            await store.loadWallpapers();
            await store.updateWallpaperInfo();
            const obModal = document.getElementById("onboardingModal");
            if (obModal && !obModal.classList.contains("hidden")) {
                renderOnboardingGrid();
            }
        });
    }
    if (window.api.onAppError) {
        window.api.onAppError((msg) => showToast(msg, "error"));
    }
    if (window.api.onMetadataSyncProgress) {
        window.api.onMetadataSyncProgress((data) => updateMetadataSyncUI(data));
    }
    if (window.api.onUpdateState) {
        window.api.onUpdateState((state) => renderUpdateUI(state));
    }
    // App Hibernation & Ambient Hue Lifecycle Listeners
    document.addEventListener("visibilitychange", () => {
        handleAppVisibilityChange(document.visibilityState === "visible");
    });
    if (window.api.onWindowShown) {
        window.api.onWindowShown(async () => {
            handleAppVisibilityChange(true);
            console.log("App window shown from tray. Executing server connection reachability check...");
            await store.triggerBackgroundSync();
        });
    }
    if (window.api.onWindowHidden) {
        window.api.onWindowHidden(() => {
            handleAppVisibilityChange(false);
        });
    }

    // Drag and Drop Logic
    const dropZone = document.getElementById("dropZoneOverlay");
    let dragCounter = 0;

    if (dropZone) {
        document.addEventListener("dragenter", (e) => {
            e.preventDefault();
            dragCounter++;
            const appLayout = document.getElementById("appLayout");
            if (appLayout) appLayout.classList.add("drag-active");
            dropZone.classList.remove("hidden");
            dropZone.classList.add("drag-over-active");
        });

        document.addEventListener("dragover", (e) => {
            e.preventDefault();
        });

        document.addEventListener("dragleave", (e) => {
            e.preventDefault();
            dragCounter--;
            if (dragCounter === 0) {
                const appLayout = document.getElementById("appLayout");
                if (appLayout) appLayout.classList.remove("drag-active");
                dropZone.classList.remove("drag-over-active");
                setTimeout(() => {
                    if (dragCounter === 0) dropZone.classList.add("hidden");
                }, 400);
            }
        });

        document.addEventListener("drop", async (e) => {
            e.preventDefault();
            dragCounter = 0;
            const appLayout = document.getElementById("appLayout");
            if (appLayout) appLayout.classList.remove("drag-active");
            dropZone.classList.remove("drag-over-active");
            dropZone.classList.add("hidden");

            const files = Array.from(e.dataTransfer.files).filter((file) => {
                const name = (file.name || "").toLowerCase();
                return (
                    file.type.startsWith("image/") ||
                    file.type === "video/mp4" ||
                    file.type === "video/webm" ||
                    name.endsWith(".mp4") ||
                    name.endsWith(".webm") ||
                    name.endsWith(".gif") ||
                    name.endsWith(".webp")
                );
            });
            if (files.length > 0) {
                const fileDataArray = [];
                for (const file of files) {
                    try {
                        const buffer = await file.arrayBuffer();
                        fileDataArray.push({ name: file.name, data: buffer });
                    } catch (err) {
                        console.error("Error reading dragged file:", file.name, err);
                    }
                }
                if (fileDataArray.length > 0 && window.api.uploadWallpapers) {
                    try {
                        await window.api.uploadWallpapers(fileDataArray);
                        await store.loadWallpapers();
                        await store.updateWallpaperInfo();
                        showToast(`Uploaded ${fileDataArray.length} wallpaper(s)`, "success");
                    } catch (err) {
                        showToast("Upload failed: " + err.message, "error");
                    }
                }
            }
        });
    }

    // Initialize application execution
    await init();
});
