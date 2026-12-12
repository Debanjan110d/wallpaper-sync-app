use crate::config;
use crate::remote_config::{dismiss_notification, push_notification, InAppNotification};
use crate::settings::{load_settings, save_settings};
use once_cell::sync::Lazy;
use serde::Serialize;
use serde_json::Value;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStateSnapshot {
    pub supported: bool,
    pub available: bool,
    pub downloaded: bool,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub checking: bool,
    pub downloading: bool,
    pub progress: u8,
    pub ignored: bool,
    pub error: Option<String>,
    pub current_version: String,
    pub download_url: Option<String>,
    pub installer_path: Option<String>,
}

static UPDATE_STATE: Lazy<Mutex<UpdateStateSnapshot>> = Lazy::new(|| {
    Mutex::new(UpdateStateSnapshot {
        supported: cfg!(target_os = "windows"),
        available: false,
        downloaded: false,
        version: None,
        notes: None,
        checking: false,
        downloading: false,
        progress: 0,
        ignored: false,
        error: None,
        current_version: config::APP_VERSION.to_string(),
        download_url: None,
        installer_path: None,
    })
});

pub fn compare_semver(v1: &str, v2: &str) -> i8 {
    let parse = |s: &str| -> Vec<u64> {
        s.trim()
            .trim_start_matches(['v', 'V'])
            .split(['-', '+'])
            .next()
            .unwrap_or("")
            .split('.')
            .map(|p| p.parse::<u64>().unwrap_or(0))
            .collect()
    };
    let a = parse(v1);
    let b = parse(v2);
    let len = a.len().max(b.len());
    for i in 0..len {
        let x = *a.get(i).unwrap_or(&0);
        let y = *b.get(i).unwrap_or(&0);
        if x > y {
            return 1;
        }
        if x < y {
            return -1;
        }
    }
    0
}

pub async fn get_state() -> UpdateStateSnapshot {
    UPDATE_STATE.lock().await.clone()
}

pub async fn check_for_updates(app: Option<&AppHandle>) -> UpdateStateSnapshot {
    {
        let mut st = UPDATE_STATE.lock().await;
        if st.checking {
            return st.clone();
        }
        st.checking = true;
    }
    broadcast_state(app).await;

    let api_url = "https://api.github.com/repos/Debanjan110d/wallpaper-sync-app/releases/latest";
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent("wallpaper-sync-app")
        .build();

    if let Ok(cli) = client {
        if let Ok(resp) = cli
            .get(api_url)
            .header("Accept", "application/vnd.github+json")
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(data) = resp.json::<Value>().await {
                    let tag = data
                        .get("tag_name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let body_notes = data
                        .get("body")
                        .and_then(|v| v.as_str())
                        .map(|s| {
                            let clean = s.replace(['\r', '\n'], " ");
                            if clean.len() > 140 {
                                format!("{}…", &clean[..139])
                            } else {
                                clean
                            }
                        });
                    let exe_url = data
                        .get("assets")
                        .and_then(|v| v.as_array())
                        .and_then(|assets| {
                            assets.iter().find_map(|a| {
                                let name = a.get("name")?.as_str()?.to_ascii_lowercase();
                                if name.ends_with(".exe") {
                                    a.get("browser_download_url")
                                        .and_then(|u| u.as_str())
                                        .map(|s| s.to_string())
                                } else {
                                    None
                                }
                            })
                        })
                        .or_else(|| {
                            data.get("html_url")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string())
                        });

                    if !tag.is_empty() && compare_semver(&tag, config::APP_VERSION) > 0 {
                        let clean_ver = tag.trim_start_matches(['v', 'V']).to_string();
                        let s = load_settings();
                        let is_ignored = !s.ignored_update_version.trim().is_empty()
                            && s.ignored_update_version.trim() == clean_ver;

                        {
                            let mut st = UPDATE_STATE.lock().await;
                            st.available = true;
                            st.version = Some(clean_ver.clone());
                            st.notes = body_notes.clone();
                            st.download_url = exe_url;
                            st.ignored = is_ignored;
                            st.error = None;
                        }

                        if !is_ignored {
                            push_notification(
                                app,
                                InAppNotification {
                                    id: format!("update-available-{}", clean_ver),
                                    kind: "updates".to_string(),
                                    title: format!("Update v{} Available", clean_ver),
                                    body: body_notes
                                        .clone()
                                        .unwrap_or_else(|| "A new version of Wallpaper Sync is ready to download.".to_string()),
                                    message: None,
                                    time: "Just now".to_string(),
                                    action: Some("download-update".to_string()),
                                    action_type: None,
                                    action_label: None,
                                    action_url: None,
                                    unread: true,
                                },
                            )
                            .await;

                            if s.notify_app_updates {
                                if let Some(h) = app {
                                    let _ = h
                                        .notification()
                                        .builder()
                                        .title(format!("Wallpaper Sync v{} Available", clean_ver))
                                        .body("Open the dashboard to download and install the update, or ignore this version.")
                                        .show();
                                }
                            }
                        }
                    } else {
                        let mut st = UPDATE_STATE.lock().await;
                        st.available = false;
                        st.downloaded = false;
                        st.ignored = false;
                        st.error = None;
                        st.version = Some(config::APP_VERSION.to_string());
                    }
                }
            }
        }
    }

    {
        let mut st = UPDATE_STATE.lock().await;
        st.checking = false;
    }
    broadcast_state(app).await;
    get_state().await
}

async fn broadcast_state(app: Option<&AppHandle>) {
    if let Some(h) = app {
        let st = get_state().await;
        let _ = h.emit("updater:state-changed", &st);
    }
}

pub async fn ignore_update(app: Option<&AppHandle>, version: &str) -> UpdateStateSnapshot {
    let clean = version.trim().trim_start_matches(['v', 'V']).to_string();
    let mut s = load_settings();
    if !clean.is_empty() {
        s.ignored_update_version = clean.clone();
    } else if let Some(v) = get_state().await.version {
        s.ignored_update_version = v.clone();
    }
    let _ = save_settings(&s);

    let target_ver = s.ignored_update_version.clone();
    {
        let mut st = UPDATE_STATE.lock().await;
        st.ignored = true;
    }
    if !target_ver.is_empty() {
        dismiss_notification(app, &format!("update-available-{}", target_ver)).await;
    }
    broadcast_state(app).await;
    get_state().await
}

pub async fn clear_ignored_update(app: Option<&AppHandle>) -> UpdateStateSnapshot {
    let mut s = load_settings();
    s.ignored_update_version.clear();
    let _ = save_settings(&s);
    {
        let mut st = UPDATE_STATE.lock().await;
        st.ignored = false;
    }
    check_for_updates(app).await
}

pub async fn download_update(app: Option<&AppHandle>) -> Result<UpdateStateSnapshot, String> {
    let (url, ver) = {
        let mut st = UPDATE_STATE.lock().await;
        if st.downloading {
            return Ok(st.clone());
        }
        let u = st
            .download_url
            .clone()
            .ok_or_else(|| "No installer download URL available.".to_string())?;
        let v = st.version.clone().unwrap_or_else(|| "latest".to_string());
        st.downloading = true;
        st.downloaded = false;
        st.progress = 0;
        st.error = None;
        (u, v)
    };
    broadcast_state(app).await;

    let safe_ver: String = ver
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
        .collect();
    let dest: PathBuf = std::env::temp_dir().join(format!("Wallpaper-Sync-Setup-{}.exe", safe_ver));
    let tmp = std::env::temp_dir().join(format!("Wallpaper-Sync-Setup-{}.part", safe_ver));

    let result: Result<PathBuf, String> = async {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(300))
            .user_agent("wallpaper-sync-app")
            .build()
            .map_err(|e| e.to_string())?;

        let mut resp = client
            .get(&url)
            .send()
            .await
            .map_err(|e| format!("Download request failed: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("HTTP error {}", resp.status()));
        }

        let total = resp.content_length().unwrap_or(0);
        let mut file = File::create(&tmp).map_err(|e| e.to_string())?;
        let mut written = 0u64;
        let mut last_pct = 0u8;

        while let Some(chunk) = resp.chunk().await.map_err(|e| e.to_string())? {
            file.write_all(&chunk).map_err(|e| e.to_string())?;
            written += chunk.len() as u64;
            if total > 0 {
                let pct = ((written * 100) / total).min(99) as u8;
                if pct >= last_pct.saturating_add(5) {
                    last_pct = pct;
                    {
                        let mut st = UPDATE_STATE.lock().await;
                        st.progress = pct;
                    }
                    broadcast_state(app).await;
                }
            }
        }
        let _ = file.flush();
        drop(file);

        if written < 1024 {
            let _ = fs::remove_file(&tmp);
            return Err("Downloaded installer is empty or invalid.".to_string());
        }
        if dest.exists() {
            let _ = fs::remove_file(&dest);
        }
        fs::rename(&tmp, &dest).map_err(|e| e.to_string())?;
        Ok(dest)
    }
    .await;

    match result {
        Ok(final_path) => {
            let p_str = final_path.to_string_lossy().to_string();
            {
                let mut st = UPDATE_STATE.lock().await;
                st.downloading = false;
                st.downloaded = true;
                st.progress = 100;
                st.installer_path = Some(p_str);
                st.error = None;
            }
            push_notification(
                app,
                InAppNotification {
                    id: format!("update-ready-{}", ver),
                    kind: "updates".to_string(),
                    title: format!("Update v{} Ready to Install", ver),
                    body: "Installer downloaded successfully. Click Install Update to upgrade now.".to_string(),
                    message: None,
                    time: "Just now".to_string(),
                    action: Some("install-update".to_string()),
                    action_type: None,
                    action_label: None,
                    action_url: None,
                    unread: true,
                },
            )
            .await;
            broadcast_state(app).await;
            Ok(get_state().await)
        }
        Err(err) => {
            let _ = fs::remove_file(&tmp);
            {
                let mut st = UPDATE_STATE.lock().await;
                st.downloading = false;
                st.downloaded = false;
                st.progress = 0;
                st.error = Some(err.clone());
            }
            broadcast_state(app).await;
            Err(err)
        }
    }
}

pub async fn install_update(app: Option<&AppHandle>) -> Result<(), String> {
    let st = get_state().await;
    if let Some(ref installer) = st.installer_path {
        let p = PathBuf::from(installer);
        if p.exists() {
            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;

                let pid = std::process::id();
                let current_exe = std::env::current_exe()
                    .map(|e| e.to_string_lossy().to_string())
                    .unwrap_or_default();
                let installer_escaped = p.to_string_lossy().replace('\'', "''");
                let relaunch_escaped = current_exe.replace('\'', "''");
                let script_path = std::env::temp_dir().join("wallpaper-sync-seamless-update.ps1");

                let script_body = format!(
                    concat!(
                        "$ErrorActionPreference = 'SilentlyContinue'\n",
                        "Wait-Process -Id {pid} -Timeout 12 -ErrorAction SilentlyContinue\n",
                        "Start-Sleep -Milliseconds 350\n",
                        "$p = Start-Process -FilePath '{installer}' -ArgumentList '/S' -Wait -PassThru\n",
                        "if ($p -and $p.ExitCode -eq 0) {{\n",
                        "  $target = '{relaunch}'\n",
                        "  $defaultInst = Join-Path $env:LOCALAPPDATA 'Wallpaper Sync App\\wallpaper-sync-app.exe'\n",
                        "  if (Test-Path $defaultInst) {{ $target = $defaultInst }}\n",
                        "  if (-not [string]::IsNullOrWhiteSpace($target) -and (Test-Path $target)) {{\n",
                        "    Start-Process -FilePath $target\n",
                        "  }}\n",
                        "}} else {{\n",
                        "  Start-Process -FilePath '{installer}'\n",
                        "}}\n",
                        "Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue\n"
                    ),
                    pid = pid,
                    installer = installer_escaped,
                    relaunch = relaunch_escaped
                );

                if fs::write(&script_path, script_body).is_ok() {
                    let spawned = Command::new("powershell.exe")
                        .args([
                            "-NoProfile",
                            "-NonInteractive",
                            "-WindowStyle",
                            "Hidden",
                            "-ExecutionPolicy",
                            "Bypass",
                            "-File",
                            &script_path.to_string_lossy(),
                        ])
                        .creation_flags(CREATE_NO_WINDOW)
                        .spawn();

                    if spawned.is_ok() {
                        if let Some(h) = app {
                            h.exit(0);
                        }
                        return Ok(());
                    }
                }
            }

            // Fallback direct launch
            Command::new(&p)
                .spawn()
                .map_err(|e| format!("Failed to launch installer: {}", e))?;
            if let Some(h) = app {
                h.exit(0);
            }
            return Ok(());
        }
    }
    Err("Downloaded installer not found. Please download the update first.".to_string())
}

#[cfg(test)]
mod tests {
    use super::compare_semver;

    #[test]
    fn test_compare_semver_patch_and_prerelease() {
        assert_eq!(compare_semver("v6.0.1", "6.0.0"), 1);
        assert_eq!(compare_semver("6.0.0", "v6.0.1"), -1);
        assert_eq!(compare_semver("v6.0.1", "6.0.1"), 0);
        assert_eq!(compare_semver("v6.0.1-rc.1", "6.0.0"), 1);
    }
}
