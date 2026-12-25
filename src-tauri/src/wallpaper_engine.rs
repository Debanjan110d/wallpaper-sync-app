use crate::image_proc;
use crate::monitors::enumerate_monitors;
use std::fs;
use std::path::Path;

pub fn set_wallpaper_for_monitor(
    monitor_id: Option<&str>,
    source_path: &str,
    rotation_deg: u16,
    fit_mode: &str,
) -> Result<String, String> {
    let settings = crate::settings::load_settings();
    set_wallpaper_for_monitor_enhanced(monitor_id, source_path, rotation_deg, fit_mode, &settings.enhance)
}

pub fn set_wallpaper_for_monitor_enhanced(
    monitor_id: Option<&str>,
    source_path: &str,
    rotation_deg: u16,
    fit_mode: &str,
    enhance: &image_proc::EnhanceSettings,
) -> Result<String, String> {
    if source_path.trim().is_empty() {
        return Err("Empty wallpaper path".to_string());
    }

    let abs = fs::canonicalize(Path::new(source_path))
        .map_err(|e| format!("Wallpaper file inaccessible ({}): {}", source_path, e))?;

    let meta = fs::metadata(&abs)
        .map_err(|e| format!("Cannot read wallpaper metadata ({}): {}", source_path, e))?;
    if meta.len() < 512 {
        return Err(format!("Wallpaper file appears empty or corrupt ({} bytes)", meta.len()));
    }

    // Remove Windows UNC \\?\ prefix for clean compatibility with IDesktopWallpaper
    let clean_abs = strip_unc_prefix(&abs.to_string_lossy());

    let compat_path = image_proc::ensure_windows_compatible_wallpaper(Path::new(&clean_abs))?;
    let clean_compat = strip_unc_prefix(&compat_path.to_string_lossy());

    // Resolve target monitor dimensions for smart Lanczos3 upscaling
    let target_dims: Option<(u32, u32)> = {
        let monitors = enumerate_monitors();
        let chosen = if let Some(mid) = monitor_id.filter(|s| !s.trim().is_empty() && *s != "all") {
            monitors.into_iter().find(|m| m.id == mid)
        } else {
            monitors.into_iter().max_by_key(|m| (m.width.max(1) as i64) * (m.height.max(1) as i64))
        };
        chosen.map(|m| (m.width.max(320) as u32, m.height.max(200) as u32))
    };

    let final_path = if rotation_deg % 360 != 0 || !enhance.is_noop() {
        let mon_key = monitor_id.unwrap_or("all");
        let rendered = image_proc::render_enhanced_monitor_image(
            Path::new(&clean_compat),
            mon_key,
            rotation_deg,
            enhance,
            target_dims,
        )?;
        strip_unc_prefix(&rendered.to_string_lossy())
    } else {
        clean_compat.clone()
    };

    #[cfg(windows)]
    {
        use crate::monitors::platform::{map_fit_mode, to_wide_null, with_desktop_wallpaper};
        use windows::core::PCWSTR;

        let com_res = with_desktop_wallpaper(|desktop| unsafe {
            let pos = map_fit_mode(fit_mode);
            let _ = desktop.SetPosition(pos);

            let wide_path = to_wide_null(&final_path);
            if let Some(mid) = monitor_id.filter(|s| !s.trim().is_empty() && *s != "all") {
                let wide_id = to_wide_null(mid);
                desktop
                    .SetWallpaper(PCWSTR(wide_id.as_ptr()), PCWSTR(wide_path.as_ptr()))
                    .map_err(|e| format!("SetWallpaper (monitor) failed: {}", e))?;
            } else {
                // Set across all connected displays resiliently (skip stale/disconnected IDs)
                let monitors = enumerate_monitors();
                if monitors.is_empty() {
                    desktop
                        .SetWallpaper(PCWSTR::null(), PCWSTR(wide_path.as_ptr()))
                        .map_err(|e| format!("SetWallpaper (all) failed: {}", e))?;
                } else {
                    let mut applied_any = false;
                    let mut last_err = None;
                    for mon in monitors {
                        let wide_id = to_wide_null(&mon.id);
                        match desktop.SetWallpaper(PCWSTR(wide_id.as_ptr()), PCWSTR(wide_path.as_ptr())) {
                            Ok(()) => applied_any = true,
                            Err(e) => last_err = Some(format!("monitor {}: {}", mon.id, e)),
                        }
                    }
                    if !applied_any {
                        desktop
                            .SetWallpaper(PCWSTR::null(), PCWSTR(wide_path.as_ptr()))
                            .map_err(|e| {
                                format!(
                                    "SetWallpaper (all) failed: {} ({})",
                                    e,
                                    last_err.unwrap_or_default()
                                )
                            })?;
                    }
                }
            }
            Ok(())
        });

        // Fallback to classic Win32 SystemParametersInfoW if COM IDesktopWallpaper fails
        if let Err(com_err) = com_res {
            set_wallpaper_win32_fallback(&final_path, fit_mode)
                .map_err(|fb_err| format!("{} | fallback failed: {}", com_err, fb_err))?;
        }
    }

    Ok(final_path)
}

#[cfg(windows)]
fn set_wallpaper_win32_fallback(path: &str, fit_mode: &str) -> Result<(), String> {
    use crate::monitors::platform::to_wide_null;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegSetValueExW, HKEY_CURRENT_USER, KEY_SET_VALUE, REG_SZ,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SPI_SETDESKWALLPAPER,
    };

    let (style, tile) = match fit_mode.to_ascii_lowercase().as_str() {
        "fit" => ("6", "0"),
        "stretch" => ("2", "0"),
        "center" => ("0", "0"),
        "tile" => ("0", "1"),
        "span" => ("22", "0"),
        _ => ("10", "0"), // fill
    };

    unsafe {
        let subkey = to_wide_null(r"Control Panel\Desktop");
        let mut hkey = Default::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            windows::core::PCWSTR(subkey.as_ptr()),
            0,
            KEY_SET_VALUE,
            &mut hkey,
        )
        .is_ok()
        {
            let ws_name = to_wide_null("WallpaperStyle");
            let ws_val = to_wide_null(style);
            let ws_bytes = std::slice::from_raw_parts(
                ws_val.as_ptr() as *const u8,
                ws_val.len() * 2,
            );
            let _ = RegSetValueExW(
                hkey,
                windows::core::PCWSTR(ws_name.as_ptr()),
                0,
                REG_SZ,
                Some(ws_bytes),
            );

            let tw_name = to_wide_null("TileWallpaper");
            let tw_val = to_wide_null(tile);
            let tw_bytes = std::slice::from_raw_parts(
                tw_val.as_ptr() as *const u8,
                tw_val.len() * 2,
            );
            let _ = RegSetValueExW(
                hkey,
                windows::core::PCWSTR(tw_name.as_ptr()),
                0,
                REG_SZ,
                Some(tw_bytes),
            );
            let _ = RegCloseKey(hkey);
        }

        let wide_path = to_wide_null(path);
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            Some(wide_path.as_ptr() as *mut core::ffi::c_void),
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        )
        .map_err(|e| format!("SystemParametersInfoW failed: {}", e))?;
    }
    Ok(())
}

pub fn get_current_system_wallpaper(monitor_id: Option<&str>) -> String {
    #[cfg(windows)]
    {
        use crate::monitors::platform::{
            pwstr_to_string_and_free, to_wide_null, with_desktop_wallpaper,
        };
        use windows::core::PCWSTR;

        if let Ok(path) = with_desktop_wallpaper(|desktop| unsafe {
            if let Some(mid) = monitor_id.filter(|s| !s.trim().is_empty() && *s != "all") {
                let wide_id = to_wide_null(mid);
                let pw = desktop
                    .GetWallpaper(PCWSTR(wide_id.as_ptr()))
                    .map_err(|e| e.to_string())?;
                Ok(pwstr_to_string_and_free(pw))
            } else {
                let count = desktop.GetMonitorDevicePathCount().unwrap_or(0);
                if count > 0 {
                    if let Ok(id_pw) = desktop.GetMonitorDevicePathAt(0) {
                        let id = pwstr_to_string_and_free(id_pw);
                        let wide_id = to_wide_null(&id);
                        if let Ok(wp) = desktop.GetWallpaper(PCWSTR(wide_id.as_ptr())) {
                            return Ok(pwstr_to_string_and_free(wp));
                        }
                    }
                }
                let pw = desktop
                    .GetWallpaper(PCWSTR::null())
                    .map_err(|e| e.to_string())?;
                Ok(pwstr_to_string_and_free(pw))
            }
        }) {
            return path;
        }
    }

    String::new()
}

pub fn strip_unc_prefix(s: &str) -> String {
    s.strip_prefix(r"\\?\").unwrap_or(s).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_strip_unc_prefix() {
        assert_eq!(strip_unc_prefix(r"\\?\C:\Users\demo\wp.jpg"), r"C:\Users\demo\wp.jpg");
        assert_eq!(strip_unc_prefix(r"D:\walls\a.jpg"), r"D:\walls\a.jpg");
        assert_eq!(strip_unc_prefix(""), "");
    }

    #[test]
    fn test_set_wallpaper_rejects_invalid_inputs() {
        assert!(set_wallpaper_for_monitor(None, "", 0, "fill").is_err());
        assert!(set_wallpaper_for_monitor(None, r"D:\__does_not_exist_ws_test__.jpg", 0, "fill").is_err());

        let tiny = std::env::temp_dir().join("ws_test_tiny_wp.jpg");
        fs::write(&tiny, b"corrupt").unwrap();
        let res = set_wallpaper_for_monitor(None, &tiny.to_string_lossy(), 0, "fill");
        assert!(res.is_err());
        let _ = fs::remove_file(&tiny);
    }
}
