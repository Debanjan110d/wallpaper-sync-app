use crate::config;
use fast_image_resize::images::Image;
use fast_image_resize::{IntoImageView, PixelType, ResizeAlg, ResizeOptions, Resizer};
use image::ImageFormat;
use once_cell::sync::Lazy;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
pub struct DominantColor {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub hex: String,
}

static COLOR_CACHE: Lazy<Mutex<HashMap<String, DominantColor>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

pub fn extract_dominant_color(file_path: &str) -> Option<DominantColor> {
    let key = file_path.to_string();
    if let Ok(cache) = COLOR_CACHE.lock() {
        if let Some(hit) = cache.get(&key) {
            return Some(hit.clone());
        }
    }

    let path = Path::new(file_path);
    if !path.exists() {
        return None;
    }

    let img = image::open(path).ok()?;
    let rgb = img.to_rgba8();
    let src_w = rgb.width();
    let src_h = rgb.height();
    if src_w == 0 || src_h == 0 {
        return None;
    }

    let mut dst_image = Image::new(16, 16, PixelType::U8x4);
    let mut resizer = Resizer::new();
    let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(
        fast_image_resize::FilterType::Bilinear,
    ));
    if let Ok(src_view) = Image::from_vec_u8(src_w, src_h, rgb.into_raw(), PixelType::U8x4) {
        let _ = resizer.resize(&src_view, &mut dst_image, Some(&options));
    } else {
        return None;
    }

    let raw = dst_image.buffer();
    let mut v_r = 0.0f64;
    let mut v_g = 0.0f64;
    let mut v_b = 0.0f64;
    let mut v_total_weight = 0.0f64;
    let mut s_r = 0.0f64;
    let mut s_g = 0.0f64;
    let mut s_b = 0.0f64;
    let mut s_count = 0.0f64;

    for chunk in raw.chunks_exact(4) {
        let r = chunk[0] as f64;
        let g = chunk[1] as f64;
        let b = chunk[2] as f64;
        let br = (r * 299.0 + g * 587.0 + b * 114.0) / 1000.0;

        if br > 18.0 && br < 242.0 {
            s_r += r;
            s_g += g;
            s_b += b;
            s_count += 1.0;

            let max = r.max(g).max(b);
            let min = r.min(g).min(b);
            let delta = max - min;
            let sat = if max == 0.0 { 0.0 } else { delta / max };
            let weight = sat.powf(1.5) + 0.05;

            v_r += r * weight;
            v_g += g * weight;
            v_b += b * weight;
            v_total_weight += weight;
        }
    }

    if v_total_weight == 0.0 && s_count == 0.0 {
        for chunk in raw.chunks_exact(4) {
            v_r += chunk[0] as f64;
            v_g += chunk[1] as f64;
            v_b += chunk[2] as f64;
            v_total_weight += 1.0;
        }
    }

    let avg_r = if v_total_weight > 0.0 {
        (v_r / v_total_weight).round()
    } else {
        (s_r / s_count.max(1.0)).round()
    }
    .clamp(0.0, 255.0) as u8;

    let avg_g = if v_total_weight > 0.0 {
        (v_g / v_total_weight).round()
    } else {
        (s_g / s_count.max(1.0)).round()
    }
    .clamp(0.0, 255.0) as u8;

    let avg_b = if v_total_weight > 0.0 {
        (v_b / v_total_weight).round()
    } else {
        (s_b / s_count.max(1.0)).round()
    }
    .clamp(0.0, 255.0) as u8;

    let hex = format!("#{:02x}{:02x}{:02x}", avg_r, avg_g, avg_b);
    let result = DominantColor {
        r: avg_r,
        g: avg_g,
        b: avg_b,
        hex,
    };

    if let Ok(mut cache) = COLOR_CACHE.lock() {
        cache.insert(key, result.clone());
    }

    Some(result)
}

pub fn get_existing_thumbnail(source_path: &Path) -> Option<PathBuf> {
    let thumb_dir = config::thumbnails_dir();
    let stem = source_path.file_stem()?.to_string_lossy();
    let webp = thumb_dir.join(format!("thumb_{}.webp", stem));
    if webp.exists() {
        return Some(webp);
    }
    if let Some(name) = source_path.file_name() {
        let legacy = thumb_dir.join(format!("thumb_{}", name.to_string_lossy()));
        if legacy.exists() {
            return Some(legacy);
        }
    }
    None
}

pub fn ensure_webp_thumbnail(source_path: &Path) -> Option<PathBuf> {
    if let Some(existing) = get_existing_thumbnail(source_path) {
        if existing.extension().and_then(|e| e.to_str()) == Some("webp") {
            return Some(existing);
        }
    }

    let thumb_dir = config::thumbnails_dir();
    let stem = source_path.file_stem()?.to_string_lossy();
    let out_path = thumb_dir.join(format!("thumb_{}.webp", stem));
    if out_path.exists() {
        return Some(out_path);
    }

    let img = image::open(source_path).ok()?;
    let w = img.width();
    let h = img.height();
    if w == 0 || h == 0 {
        return None;
    }

    if w <= 420 {
        // Save lightweight WebP directly
        let tmp = thumb_dir.join(format!(".thumb_{}.webp.tmp", stem));
        if img.save_with_format(&tmp, ImageFormat::WebP).is_ok() {
            let _ = fs::rename(&tmp, &out_path);
            return Some(out_path);
        }
        return None;
    }

    let target_w = 380u32;
    let target_h = ((h as f64 / w as f64) * target_w as f64).round().max(1.0) as u32;

    let pixel_type = img.pixel_type().unwrap_or(PixelType::U8x4);
    let mut dst_image = Image::new(target_w, target_h, pixel_type);
    let mut resizer = Resizer::new();
    let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(
        fast_image_resize::FilterType::Lanczos3,
    ));

    if resizer.resize(&img, &mut dst_image, Some(&options)).is_err() {
        return None;
    }

    let rgba = match pixel_type {
        PixelType::U8x4 => image::DynamicImage::ImageRgba8(
            image::RgbaImage::from_raw(target_w, target_h, dst_image.into_vec())?,
        ),
        PixelType::U8x3 => image::DynamicImage::ImageRgb8(
            image::RgbImage::from_raw(target_w, target_h, dst_image.into_vec())?,
        ),
        _ => img.resize(target_w, target_h, image::imageops::FilterType::Triangle),
    };

    let tmp = thumb_dir.join(format!(".thumb_{}.webp.tmp", stem));
    if let Ok(file) = File::create(&tmp) {
        let mut writer = BufWriter::new(file);
        if rgba.write_to(&mut writer, ImageFormat::WebP).is_ok() {
            let _ = fs::rename(&tmp, &out_path);
            return Some(out_path);
        }
        let _ = fs::remove_file(&tmp);
    }

    None
}

/// Non-destructive per-monitor orientation render.
/// Never modifies original files in `wallpapers/` or gallery `thumbnails/`.
pub fn render_monitor_adapted_image(
    source_path: &Path,
    monitor_id: &str,
    rotation_deg: u16,
) -> Result<PathBuf, String> {
    let norm_deg = rotation_deg % 360;
    if norm_deg == 0 {
        return Ok(source_path.to_path_buf());
    }

    let mut hasher = Sha256::new();
    hasher.update(monitor_id.as_bytes());
    let mon_short = &hex::encode(hasher.finalize())[..10];

    let stem = source_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("wallpaper");

    let rendered_dir = config::rendered_monitors_dir();
    let out_path = rendered_dir.join(format!("{}_{}_r{}.jpg", mon_short, stem, norm_deg));

    // Reuse cached render if source hasn't changed
    if out_path.exists() {
        return Ok(out_path);
    }

    let img = image::open(source_path).map_err(|e| format!("Failed opening image: {}", e))?;
    let rotated = match norm_deg {
        90 => img.rotate90(),
        180 => img.rotate180(),
        270 => img.rotate270(),
        _ => img,
    };

    let tmp_path = rendered_dir.join(format!(".{}_{}_r{}.tmp", mon_short, stem, norm_deg));
    let rgb = rotated.to_rgb8();
    rgb.save_with_format(&tmp_path, ImageFormat::Jpeg)
        .map_err(|e| {
            let _ = fs::remove_file(&tmp_path);
            format!("Failed encoding monitor render: {}", e)
        })?;
    fs::rename(&tmp_path, &out_path).map_err(|e| format!("Failed finalizing render: {}", e))?;

    Ok(out_path)
}

pub fn read_dimensions_fast(path: &Path) -> Option<(u32, u32)> {
    image::image_dimensions(path).ok()
}

pub fn compute_file_sha256(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    std::io::copy(&mut file, &mut hasher).map_err(|e| e.to_string())?;
    Ok(hex::encode(hasher.finalize()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_render_monitor_adapted_image_non_destructive() {
        let tmp_src = std::env::temp_dir().join("ws_test_non_destructive_src.jpg");
        let img = image::DynamicImage::ImageRgb8(image::RgbImage::new(16, 10));
        img.save_with_format(&tmp_src, ImageFormat::Jpeg).expect("save src jpg");

        let passthrough = render_monitor_adapted_image(&tmp_src, "TEST_MON", 0).unwrap();
        assert_eq!(passthrough, tmp_src);

        let rotated = render_monitor_adapted_image(&tmp_src, "TEST_MON", 90).unwrap();
        assert_ne!(rotated, tmp_src);
        assert!(rotated.exists());

        let src_dims = read_dimensions_fast(&tmp_src).unwrap();
        let rot_dims = read_dimensions_fast(&rotated).unwrap();
        assert_eq!(src_dims, (16, 10), "Original source image must never be mutated");
        assert_eq!(rot_dims, (10, 16), "Monitor-adapted render should rotate 90deg");

        let _ = fs::remove_file(&tmp_src);
        let _ = fs::remove_file(&rotated);
    }
}
