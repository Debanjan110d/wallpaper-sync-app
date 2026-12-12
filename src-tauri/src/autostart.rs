use crate::settings::{load_settings, save_settings};
use serde::Serialize;
use std::path::Path;
use tauri::AppHandle;

#[cfg(target_os = "windows")]
use tauri_plugin_autostart::ManagerExt;

#[cfg(target_os = "windows")]
use windows::core::{PCWSTR, PWSTR};
#[cfg(target_os = "windows")]
use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
#[cfg(target_os = "windows")]
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW,
    RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_BINARY, REG_OPTION_NON_VOLATILE,
    REG_SZ, REG_VALUE_TYPE,
};

pub const RUN_KEY_PATH: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
pub const STARTUP_APPROVED_KEY_PATH: &str =
    "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run";
pub const APP_RUN_VALUE_NAME: &str = "Wallpaper Sync App";
pub const LEGACY_RUN_NAMES: &[&str] = &["electron.app.Wallpaper Sync App", "Wallpaper Sync"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupStatus {
    pub supported: bool,
    pub registered: bool,
    pub enabled: bool,
    pub approved_by_windows: bool,
    pub exec_path: String,
    pub registry_command: String,
}

pub fn format_startup_command(exe_path: &Path) -> String {
    format!("\"{}\" --startup", exe_path.to_string_lossy())
}

pub fn parse_startup_approved_enabled(bytes: Option<&[u8]>) -> bool {
    match bytes {
        // Missing value means Windows hasn't disabled the Run key entry
        None => true,
        Some(buf) if buf.is_empty() => true,
        // Windows marks enabled entries with 0x02 (or 0x00 / 0x01 / 0x06),
        // and disabled entries with 0x03 (or 0x01 on some policies - 0x03 is standard user disable)
        Some(buf) => buf[0] == 0x02 || buf[0] == 0x00 || buf[0] == 0x06,
    }
}

#[cfg(target_os = "windows")]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(target_os = "windows")]
fn reg_read_sz(subkey: &str, value_name: &str) -> Option<String> {
    unsafe {
        let subkey_w = to_wide_null(subkey);
        let name_w = to_wide_null(value_name);
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey_w.as_ptr()),
            0,
            KEY_READ,
            &mut hkey,
        ) != ERROR_SUCCESS
        {
            return None;
        }

        let mut val_type = REG_VALUE_TYPE::default();
        let mut size_bytes = 0u32;
        let status = RegQueryValueExW(
            hkey,
            PCWSTR(name_w.as_ptr()),
            None,
            Some(&mut val_type),
            None,
            Some(&mut size_bytes),
        );
        if status != ERROR_SUCCESS || size_bytes == 0 {
            let _ = RegCloseKey(hkey);
            return None;
        }

        let word_len = (size_bytes as usize + 1) / 2;
        let mut buf = vec![0u16; word_len];
        let status2 = RegQueryValueExW(
            hkey,
            PCWSTR(name_w.as_ptr()),
            None,
            Some(&mut val_type),
            Some(buf.as_mut_ptr() as *mut u8),
            Some(&mut size_bytes),
        );
        let _ = RegCloseKey(hkey);

        if status2 != ERROR_SUCCESS {
            return None;
        }

        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        Some(String::from_utf16_lossy(&buf[..end]))
    }
}

#[cfg(target_os = "windows")]
fn reg_read_binary(subkey: &str, value_name: &str) -> Option<Vec<u8>> {
    unsafe {
        let subkey_w = to_wide_null(subkey);
        let name_w = to_wide_null(value_name);
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey_w.as_ptr()),
            0,
            KEY_READ,
            &mut hkey,
        ) != ERROR_SUCCESS
        {
            return None;
        }

        let mut val_type = REG_VALUE_TYPE::default();
        let mut size_bytes = 0u32;
        let status = RegQueryValueExW(
            hkey,
            PCWSTR(name_w.as_ptr()),
            None,
            Some(&mut val_type),
            None,
            Some(&mut size_bytes),
        );
        if status != ERROR_SUCCESS || size_bytes == 0 {
            let _ = RegCloseKey(hkey);
            return None;
        }

        let mut buf = vec![0u8; size_bytes as usize];
        let status2 = RegQueryValueExW(
            hkey,
            PCWSTR(name_w.as_ptr()),
            None,
            Some(&mut val_type),
            Some(buf.as_mut_ptr()),
            Some(&mut size_bytes),
        );
        let _ = RegCloseKey(hkey);

        if status2 != ERROR_SUCCESS {
            return None;
        }
        Some(buf)
    }
}

#[cfg(target_os = "windows")]
fn reg_write_sz(subkey: &str, value_name: &str, data: &str) -> Result<(), String> {
    unsafe {
        let subkey_w = to_wide_null(subkey);
        let name_w = to_wide_null(value_name);
        let data_w = to_wide_null(data);
        let mut hkey = HKEY::default();
        let status = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey_w.as_ptr()),
            0,
            PWSTR::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        );
        if status != ERROR_SUCCESS {
            return Err(format!("Failed to open registry key {}: {:?}", subkey, status));
        }

        let bytes = std::slice::from_raw_parts(data_w.as_ptr() as *const u8, data_w.len() * 2);
        let set_status = RegSetValueExW(hkey, PCWSTR(name_w.as_ptr()), 0, REG_SZ, Some(bytes));
        let _ = RegCloseKey(hkey);
        if set_status != ERROR_SUCCESS {
            return Err(format!(
                "Failed to write registry value {}: {:?}",
                value_name, set_status
            ));
        }
        Ok(())
    }
}

#[cfg(target_os = "windows")]
fn reg_write_binary(subkey: &str, value_name: &str, bytes: &[u8]) -> Result<(), String> {
    unsafe {
        let subkey_w = to_wide_null(subkey);
        let name_w = to_wide_null(value_name);
        let mut hkey = HKEY::default();
        let status = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey_w.as_ptr()),
            0,
            PWSTR::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        );
        if status != ERROR_SUCCESS {
            return Err(format!("Failed to open registry key {}: {:?}", subkey, status));
        }

        let set_status =
            RegSetValueExW(hkey, PCWSTR(name_w.as_ptr()), 0, REG_BINARY, Some(bytes));
        let _ = RegCloseKey(hkey);
        if set_status != ERROR_SUCCESS {
            return Err(format!(
                "Failed to write binary registry value {}: {:?}",
                value_name, set_status
            ));
        }
        Ok(())
    }
}

#[cfg(target_os = "windows")]
fn reg_delete_value(subkey: &str, value_name: &str) {
    unsafe {
        let subkey_w = to_wide_null(subkey);
        let name_w = to_wide_null(value_name);
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey_w.as_ptr()),
            0,
            KEY_WRITE,
            &mut hkey,
        ) == ERROR_SUCCESS
        {
            let status = RegDeleteValueW(hkey, PCWSTR(name_w.as_ptr()));
            let _ = status == ERROR_SUCCESS || status == ERROR_FILE_NOT_FOUND;
            let _ = RegCloseKey(hkey);
        }
    }
}

#[cfg(target_os = "windows")]
pub fn cleanup_legacy_electron_entries() {
    for legacy in LEGACY_RUN_NAMES {
        reg_delete_value(RUN_KEY_PATH, legacy);
        reg_delete_value(STARTUP_APPROVED_KEY_PATH, legacy);
    }
}

pub fn get_live_startup_state() -> StartupStatus {
    let exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    #[cfg(target_os = "windows")]
    {
        let reg_cmd = reg_read_sz(RUN_KEY_PATH, APP_RUN_VALUE_NAME).unwrap_or_default();
        let registered = !reg_cmd.trim().is_empty();
        let approved_bytes = reg_read_binary(STARTUP_APPROVED_KEY_PATH, APP_RUN_VALUE_NAME);
        let approved_by_windows = parse_startup_approved_enabled(approved_bytes.as_deref());
        let enabled = registered && approved_by_windows;

        return StartupStatus {
            supported: true,
            registered,
            enabled,
            approved_by_windows,
            exec_path: exe,
            registry_command: reg_cmd,
        };
    }

    #[cfg(not(target_os = "windows"))]
    StartupStatus {
        supported: false,
        registered: false,
        enabled: false,
        approved_by_windows: false,
        exec_path: exe,
        registry_command: String::new(),
    }
}

pub fn set_startup_enabled(
    app: Option<&AppHandle>,
    enabled: bool,
) -> Result<StartupStatus, String> {
    let exe_path = std::env::current_exe().map_err(|e| format!("Executable lookup failed: {}", e))?;
    let exe_str = exe_path.to_string_lossy().to_string();
    let expected_cmd = format_startup_command(&exe_path);

    #[cfg(target_os = "windows")]
    {
        cleanup_legacy_electron_entries();

        // Keep Run key present so Windows Settings -> Apps -> Startup and Task Manager
        // always list "Wallpaper Sync App" and let the user toggle it on or off there.
        reg_write_sz(RUN_KEY_PATH, APP_RUN_VALUE_NAME, &expected_cmd)?;

        // Update StartupApproved state: 0x02 = Enabled, 0x03 = Disabled
        let mut approved_payload = [0u8; 12];
        approved_payload[0] = if enabled { 0x02 } else { 0x03 };
        reg_write_binary(STARTUP_APPROVED_KEY_PATH, APP_RUN_VALUE_NAME, &approved_payload)?;

        if let Some(handle) = app {
            if enabled {
                let _ = handle.autolaunch().enable();
                // Re-write exact Run + StartupApproved values in case plugin modified key format
                let _ = reg_write_sz(RUN_KEY_PATH, APP_RUN_VALUE_NAME, &expected_cmd);
                let _ = reg_write_binary(
                    STARTUP_APPROVED_KEY_PATH,
                    APP_RUN_VALUE_NAME,
                    &approved_payload,
                );
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    let _ = (app, expected_cmd);

    let mut s = load_settings();
    s.open_at_login = enabled;
    s.startup_registered = enabled;
    s.startup_registered_exec_path = exe_str;
    s.startup_v6_migrated = true;
    save_settings(&s)?;

    Ok(get_live_startup_state())
}

pub fn sync_startup_on_boot(app: &AppHandle) -> StartupStatus {
    #[cfg(target_os = "windows")]
    cleanup_legacy_electron_entries();

    let mut s = load_settings();
    let current_exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let live = get_live_startup_state();

    if !s.startup_v6_migrated {
        // First time running v6.0.1+: migrate away from stale Electron keys and enable
        // Windows Startup by default while ensuring it shows cleanly in Startup Apps.
        let desired = if live.registered && !live.approved_by_windows {
            // Respect explicit Windows Settings disable if user already disabled the Tauri entry
            false
        } else {
            true
        };
        if let Ok(updated_status) = set_startup_enabled(Some(app), desired) {
            return updated_status;
        }
    } else {
        // Keep the Run key executable path fresh after upgrades/relocations without
        // overriding whether the user enabled or disabled it in Windows Startup Apps.
        #[cfg(target_os = "windows")]
        if !current_exe.is_empty() {
            let expected_cmd = format_startup_command(Path::new(&current_exe));
            if !live.registered || live.registry_command != expected_cmd {
                let _ = reg_write_sz(RUN_KEY_PATH, APP_RUN_VALUE_NAME, &expected_cmd);
            }
        }

        let refreshed = get_live_startup_state();
        if s.startup_registered != refreshed.enabled
            || s.open_at_login != refreshed.enabled
            || s.startup_registered_exec_path != current_exe
        {
            s.startup_registered = refreshed.enabled;
            s.open_at_login = refreshed.enabled;
            s.startup_registered_exec_path = current_exe;
            let _ = save_settings(&s);
        }
        return refreshed;
    }

    live
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_format_startup_command_quotes_spaces() {
        let p = Path::new("C:\\Users\\Demo\\AppData\\Local\\Wallpaper Sync App\\wallpaper-sync-app.exe");
        assert_eq!(
            format_startup_command(p),
            "\"C:\\Users\\Demo\\AppData\\Local\\Wallpaper Sync App\\wallpaper-sync-app.exe\" --startup"
        );
    }

    #[test]
    fn test_parse_startup_approved_enabled_states() {
        assert!(parse_startup_approved_enabled(None));
        assert!(parse_startup_approved_enabled(Some(&[0x02, 0, 0, 0])));
        assert!(!parse_startup_approved_enabled(Some(&[0x03, 0, 0, 0, 1, 2, 3, 4])));
    }
}
