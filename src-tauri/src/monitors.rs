use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub id: String,
    pub index: usize,
    pub device_name: String,
    pub width: i32,
    pub height: i32,
    pub x: i32,
    pub y: i32,
    pub orientation: String,
    pub current_wallpaper: String,
    pub fit_mode: String,
    pub rotation_deg: u16,
    pub media_type: String,
}

#[cfg(windows)]
pub mod platform {
    use super::MonitorInfo;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::Foundation::{RECT, RPC_E_CHANGED_MODE};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        DesktopWallpaper, IDesktopWallpaper, DESKTOP_WALLPAPER_POSITION, DWPOS_CENTER, DWPOS_FILL,
        DWPOS_FIT, DWPOS_SPAN, DWPOS_STRETCH, DWPOS_TILE,
    };

    pub fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    pub unsafe fn pwstr_to_string_and_free(ptr: PWSTR) -> String {
        if ptr.is_null() {
            return String::new();
        }
        let s = ptr.to_string().unwrap_or_default();
        CoTaskMemFree(Some(ptr.0 as *const core::ffi::c_void));
        s
    }

    pub fn with_desktop_wallpaper<F, R>(f: F) -> Result<R, String>
    where
        F: FnOnce(&IDesktopWallpaper) -> Result<R, String>,
    {
        unsafe {
            let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let should_uninit = if hr.is_ok() {
                true
            } else if hr == RPC_E_CHANGED_MODE {
                false
            } else {
                return Err(format!("COM initialization failed: {:?}", hr));
            };

            let result = (|| {
                let desktop: IDesktopWallpaper =
                    CoCreateInstance(&DesktopWallpaper, None, CLSCTX_ALL)
                        .map_err(|e| format!("Failed creating IDesktopWallpaper: {}", e))?;
                f(&desktop)
            })();

            if should_uninit {
                CoUninitialize();
            }
            result
        }
    }

    pub fn map_fit_mode(mode: &str) -> DESKTOP_WALLPAPER_POSITION {
        match mode.to_lowercase().as_str() {
            "fit" => DWPOS_FIT,
            "stretch" => DWPOS_STRETCH,
            "center" => DWPOS_CENTER,
            "tile" => DWPOS_TILE,
            "span" => DWPOS_SPAN,
            _ => DWPOS_FILL,
        }
    }

    pub fn enumerate_monitors_native() -> Result<Vec<MonitorInfo>, String> {
        with_desktop_wallpaper(|desktop| unsafe {
            let count = desktop
                .GetMonitorDevicePathCount()
                .map_err(|e| format!("GetMonitorDevicePathCount failed: {}", e))?;

            let mut out = Vec::with_capacity(count as usize);
            for i in 0..count {
                let id_pwstr = match desktop.GetMonitorDevicePathAt(i) {
                    Ok(p) => p,
                    Err(_) => continue,
                };
                let id = pwstr_to_string_and_free(id_pwstr);
                if id.is_empty() {
                    continue;
                }

                let wide_id = to_wide_null(&id);
                let rect: RECT = desktop
                    .GetMonitorRECT(PCWSTR(wide_id.as_ptr()))
                    .unwrap_or(RECT {
                        left: 0,
                        top: 0,
                        right: 1920,
                        bottom: 1080,
                    });

                let wp = desktop
                    .GetWallpaper(PCWSTR(wide_id.as_ptr()))
                    .map(|p| pwstr_to_string_and_free(p))
                    .unwrap_or_default();

                let width = rect.right - rect.left;
                let height = rect.bottom - rect.top;
                let orientation = if height > width {
                    "portrait".to_string()
                } else {
                    "landscape".to_string()
                };

                out.push(MonitorInfo {
                    id: id.clone(),
                    index: out.len() + 1,
                    device_name: format!("Display {}", out.len() + 1),
                    width,
                    height,
                    x: rect.left,
                    y: rect.top,
                    orientation,
                    current_wallpaper: wp,
                    fit_mode: "fill".to_string(),
                    rotation_deg: 0,
                    media_type: "static".to_string(),
                });
            }
            Ok(out)
        })
    }
}

pub fn enumerate_monitors() -> Vec<MonitorInfo> {
    #[cfg(windows)]
    {
        match platform::enumerate_monitors_native() {
            Ok(list) if !list.is_empty() => return list,
            _ => {}
        }
    }

    vec![MonitorInfo {
        id: "primary".to_string(),
        index: 1,
        device_name: "Primary Display".to_string(),
        width: 1920,
        height: 1080,
        x: 0,
        y: 0,
        orientation: "landscape".to_string(),
        current_wallpaper: String::new(),
        fit_mode: "fill".to_string(),
        rotation_deg: 0,
        media_type: "static".to_string(),
    }]
}
