use crate::config;
use crate::settings::{save_settings, AppSettings};
use chrono::Utc;
use once_cell::sync::Lazy;
use regex_lite_fallback::sanitize_sensitive;
use serde::Serialize;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::time::{SystemTime, UNIX_EPOCH};

mod regex_lite_fallback {
    pub fn sanitize_sensitive(raw: &str) -> String {
        let mut out = String::with_capacity(raw.len());
        // Redact Windows C:\Users\<user>\ segments cleanly without regex crate bloat
        let bytes = raw.as_bytes();
        let mut i = 0;
        let lower = raw.to_ascii_lowercase();
        while i < bytes.len() {
            if lower[i..].starts_with(":\\users\\") && i >= 1 {
                let prefix_end = i + 8; // past :\users\
                out.push_str(&raw[i..prefix_end]);
                if let Some(next_sep) = raw[prefix_end..].find(['\\', '/']) {
                    out.push_str("<user>");
                    i = prefix_end + next_sep;
                    continue;
                }
            }
            if lower[i..].starts_with("x-sync-token") {
                out.push_str("x-sync-token: [REDACTED]");
                if let Some(end) = raw[i..].find(['\n', ',', ';']) {
                    i += end;
                } else {
                    break;
                }
                continue;
            }
            if let Some(ch) = raw[i..].chars().next() {
                out.push(ch);
                i += ch.len_utf8();
            } else {
                break;
            }
        }
        out
    }
}

static DIAGNOSTICS_LOCK: Lazy<std::sync::Mutex<()>> = Lazy::new(|| std::sync::Mutex::new(()));

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsSummary {
    pub total_lines: usize,
    pub size_bytes: usize,
    pub recent_logs: Vec<String>,
}

pub fn log_problem(category: &str, message: &str, detail: Option<&str>) {
    let _guard = DIAGNOSTICS_LOCK.lock();
    let path = config::diagnostics_path();
    let timestamp = Utc::now().to_rfc3339();
    let clean_msg = sanitize_sensitive(message);
    let clean_detail = detail
        .map(|d| sanitize_sensitive(d).replace(['\r', '\n'], " -> "))
        .unwrap_or_default();

    let entry = if clean_detail.is_empty() {
        format!("[{}] [{}] {}\n", timestamp, category.to_uppercase(), clean_msg)
    } else {
        format!(
            "[{}] [{}] {} | {}\n",
            timestamp,
            category.to_uppercase(),
            clean_msg,
            clean_detail
        )
    };

    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
        let _ = file.write_all(entry.as_bytes());
    }

    // Rotate log if it exceeds 500 KB
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > 500 * 1024 {
            if let Ok(content) = fs::read_to_string(&path) {
                let keep_from = content.len().saturating_sub(250 * 1024);
                let mut idx = keep_from;
                while idx < content.len() && !content.is_char_boundary(idx) {
                    idx += 1;
                }
                let trimmed = format!("[...truncated older logs...]\n{}", &content[idx..]);
                let _ = fs::write(&path, trimmed);
            }
        }
    }
}

pub fn get_summary() -> DiagnosticsSummary {
    let path = config::diagnostics_path();
    if !path.exists() {
        return DiagnosticsSummary {
            total_lines: 0,
            size_bytes: 0,
            recent_logs: Vec::new(),
        };
    }

    match fs::read_to_string(&path) {
        Ok(content) => {
            let size_bytes = content.len();
            let lines: Vec<String> = content
                .lines()
                .filter(|l| !l.trim().is_empty())
                .map(|l| l.to_string())
                .collect();
            let total_lines = lines.len();
            let start = total_lines.saturating_sub(50);
            DiagnosticsSummary {
                total_lines,
                size_bytes,
                recent_logs: lines[start..].to_vec(),
            }
        }
        Err(_) => DiagnosticsSummary {
            total_lines: 0,
            size_bytes: 0,
            recent_logs: Vec::new(),
        },
    }
}

pub fn clear_logs() -> bool {
    let path = config::diagnostics_path();
    if path.exists() {
        fs::write(path, "").is_ok()
    } else {
        true
    }
}

pub async fn maybe_send_weekly_diagnostics(settings: &mut AppSettings) -> bool {
    if !settings.telemetry_enabled {
        return false;
    }

    const ONE_WEEK_MS: u64 = 7 * 24 * 60 * 60 * 1000;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    if now.saturating_sub(settings.last_telemetry_sent) < ONE_WEEK_MS {
        return false;
    }

    let path = config::diagnostics_path();
    let content = match fs::read_to_string(&path) {
        Ok(c) if !c.trim().is_empty() => c,
        _ => {
            settings.last_telemetry_sent = now;
            let _ = save_settings(settings);
            return false;
        }
    };

    let lines_count = content.lines().filter(|l| !l.trim().is_empty()).count();
    let api_url = config::resolve_api_url(&settings.api_url);
    let base = config::base_server_url(&api_url);
    let endpoint = format!("{}/api/diagnostics", base);

    let payload = serde_json::json!({
        "appVersion": config::APP_VERSION,
        "osPlatform": std::env::consts::OS,
        "osRelease": "windows",
        "arch": std::env::consts::ARCH,
        "errorCount": lines_count,
        "logs": content.chars().take(48_000).collect::<String>(),
        "submittedAt": Utc::now().to_rfc3339(),
    });

    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
    {
        Ok(c) => c,
        Err(_) => return false,
    };

    let token = config::resolve_sync_token(&settings.sync_token);
    match client
        .post(endpoint)
        .header("x-sync-token", token)
        .json(&payload)
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {
            settings.last_telemetry_sent = now;
            let _ = save_settings(settings);
            true
        }
        _ => false,
    }
}
