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
    if source_path.trim().is_empty() {
        return Err("Empty wallpaper path".to_string());
    }

    let abs = fs::canonicalize(Path::new(source_path))
        .map_err(|e| format!("Wallpaper file inaccessible ({}): {}", source_path, e))?;

    // Remove Windows UNC \\?\ prefix for clean compatibility with IDesktopWallpaper
    let clean_abs = strip_unc_prefix(&abs.to_string_lossy());

    let final_path = if rotation_deg % 360 != 0 {
        let mon_key = monitor_id.unwrap_or("all");
        let rendered =
            image_proc::render_monitor_adapted_image(Path::new(&clean_abs), mon_key, rotation_deg)?;
        strip_unc_prefix(&rendered.to_string_lossy())
    } else {
        clean_abs.clone()
    };

    #[cfg(windows)]
    {
        use crate::monitors::platform::{map_fit_mode, to_wide_null, with_desktop_wallpaper};
        use windows::core::PCWSTR;

        with_desktop_wallpaper(|desktop| unsafe {
            let pos = map_fit_mode(fit_mode);
            let _ = desktop.SetPosition(pos);

            let wide_path = to_wide_null(&final_path);
            if let Some(mid) = monitor_id.filter(|s| !s.trim().is_empty() && *s != "all") {
                let wide_id = to_wide_null(mid);
                desktop
                    .SetWallpaper(PCWSTR(wide_id.as_ptr()), PCWSTR(wide_path.as_ptr()))
                    .map_err(|e| format!("SetWallpaper (monitor) failed: {}", e))?;
            } else {
                // Set across all connected displays cleanly
                let monitors = enumerate_monitors();
                if monitors.is_empty() {
                    desktop
                        .SetWallpaper(PCWSTR::null(), PCWSTR(wide_path.as_ptr()))
                        .map_err(|e| format!("SetWallpaper (all) failed: {}", e))?;
                } else {
                    for mon in monitors {
                        let wide_id = to_wide_null(&mon.id);
                        desktop
                            .SetWallpaper(PCWSTR(wide_id.as_ptr()), PCWSTR(wide_path.as_ptr()))
                            .map_err(|e| {
                                format!("SetWallpaper (monitor {}) failed: {}", mon.id, e)
                            })?;
                    }
                }
            }
            Ok(())
        })?;
    }

    Ok(final_path)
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
