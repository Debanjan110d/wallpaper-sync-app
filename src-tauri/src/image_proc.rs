use crate::config;
use fast_image_resize::images::Image;
use fast_image_resize::{IntoImageView, PixelType, ResizeAlg, ResizeOptions, Resizer};
use image::{metadata::Orientation, DynamicImage, ImageDecoder, ImageFormat, ImageReader};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EnhanceSettings {
    #[serde(default = "default_enhance_preset")]
    pub preset: String,
    #[serde(default)]
    pub upscale_to_display: bool,
    #[serde(default)]
    pub sharpness: f32,
    #[serde(default)]
    pub contrast: f32,
    #[serde(default)]
    pub vibrance: f32,
    #[serde(default)]
    pub brightness: f32,
    #[serde(default)]
    pub shadow_lift: f32,
}

fn default_enhance_preset() -> String {
    "off".to_string()
}

impl Default for EnhanceSettings {
    fn default() -> Self {
        Self {
            preset: default_enhance_preset(),
            upscale_to_display: false,
            sharpness: 0.0,
            contrast: 0.0,
            vibrance: 0.0,
            brightness: 0.0,
            shadow_lift: 0.0,
        }
    }
}

impl EnhanceSettings {
    pub fn from_preset(name: &str) -> Self {
        match name.trim().to_ascii_lowercase().as_str() {
            "crisp" => Self {
                preset: "crisp".into(),
                upscale_to_display: true,
                sharpness: 0.42,
                contrast: 0.08,
                vibrance: 0.06,
                brightness: 0.0,
                shadow_lift: 0.0,
            },
            "vivid" => Self {
                preset: "vivid".into(),
                upscale_to_display: true,
                sharpness: 0.30,
                contrast: 0.12,
                vibrance: 0.20,
                brightness: 0.01,
                shadow_lift: 0.0,
            },
            "amoled" => Self {
                preset: "amoled".into(),
                upscale_to_display: true,
                sharpness: 0.32,
                contrast: 0.18,
                vibrance: 0.10,
                brightness: -0.04,
                shadow_lift: -0.06,
            },
            "cinema" => Self {
                preset: "cinema".into(),
                upscale_to_display: false,
                sharpness: 0.18,
                contrast: 0.06,
                vibrance: -0.06,
                brightness: 0.02,
                shadow_lift: 0.06,
            },
            "soft" => Self {
                preset: "soft".into(),
                upscale_to_display: false,
                sharpness: 0.12,
                contrast: -0.04,
                vibrance: -0.08,
                brightness: -0.02,
                shadow_lift: 0.03,
            },
            _ => Self::default(),
        }
    }

    pub fn resolved(&self) -> Self {
        let p = self.preset.trim().to_ascii_lowercase();
        let mut s = if p == "custom" {
            self.clone()
        } else {
            let mut preset = Self::from_preset(&p);
            if p != "off" {
                preset.upscale_to_display = self.upscale_to_display;
            }
            preset
        };
        s.sharpness = s.sharpness.clamp(0.0, 1.5);
        s.contrast = s.contrast.clamp(-0.35, 0.45);
        s.vibrance = s.vibrance.clamp(-0.45, 0.55);
        s.brightness = s.brightness.clamp(-0.25, 0.25);
        s.shadow_lift = s.shadow_lift.clamp(-0.15, 0.15);
        s
    }

    pub fn is_noop(&self) -> bool {
        let r = self.resolved();
        if r.preset == "off" {
            return true;
        }
        !r.upscale_to_display
            && r.sharpness.abs() < 0.005
            && r.contrast.abs() < 0.005
            && r.vibrance.abs() < 0.005
            && r.brightness.abs() < 0.005
            && r.shadow_lift.abs() < 0.005
    }

    pub fn cache_key(&self, target_dims: Option<(u32, u32)>) -> String {
        let r = self.resolved();
        let dims = target_dims.unwrap_or((0, 0));
        let raw = format!(
            "{}|{}|{:.2}|{:.2}|{:.2}|{:.2}|{:.2}|{}x{}",
            r.preset,
            r.upscale_to_display as u8,
            r.sharpness,
            r.contrast,
            r.vibrance,
            r.brightness,
            r.shadow_lift,
            dims.0,
            dims.1
        );
        let mut hasher = Sha256::new();
        hasher.update(raw.as_bytes());
        hex::encode(hasher.finalize())[..10].to_string()
    }
}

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

/// Reads the EXIF orientation tag via header-only inspection (no full pixel decode).
pub fn read_exif_orientation(path: &Path) -> Orientation {
    let reader = match ImageReader::open(path).and_then(|r| r.with_guessed_format()) {
        Ok(r) => r,
        Err(_) => return Orientation::NoTransforms,
    };
    match reader.into_decoder() {
        Ok(mut decoder) => decoder.orientation().unwrap_or(Orientation::NoTransforms),
        Err(_) => Orientation::NoTransforms,
    }
}

/// Returns true when the EXIF orientation swaps width and height (90°/270° transforms).
pub fn orientation_swaps_dims(o: Orientation) -> bool {
    matches!(
        o,
        Orientation::Rotate90
            | Orientation::Rotate270
            | Orientation::Rotate90FlipH
            | Orientation::Rotate270FlipH
    )
}

/// Decodes an image and physically applies its EXIF orientation tag so downstream
/// resizing, thumbnailing, enhancement, and explicit monitor rotation operate on
/// upright pixels even when output formats strip EXIF metadata.
pub fn open_oriented_image(path: &Path) -> Result<DynamicImage, String> {
    let mut decoder = ImageReader::open(path)
        .map_err(|e| format!("Failed opening image: {}", e))?
        .with_guessed_format()
        .map_err(|e| format!("Failed detecting image format: {}", e))?
        .into_decoder()
        .map_err(|e| format!("Failed creating image decoder: {}", e))?;
    let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
    let mut img = DynamicImage::from_decoder(decoder)
        .map_err(|e| format!("Failed decoding image: {}", e))?;
    if orientation != Orientation::NoTransforms {
        img.apply_orientation(orientation);
    }
    Ok(img)
}

/// Reads display-oriented (EXIF-adjusted) image dimensions without full pixel decode.
pub fn read_oriented_dimensions(path: &Path) -> Option<(u32, u32)> {
    let reader = ImageReader::open(path).ok()?.with_guessed_format().ok()?;
    let mut decoder = reader.into_decoder().ok()?;
    let (w, h) = decoder.dimensions();
    let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
    if orientation_swaps_dims(orientation) {
        Some((h, w))
    } else {
        Some((w, h))
    }
}

/// Returns true if the thumbnail is missing, tiny, unreadable, or has swapped
/// portrait/landscape orientation compared to the EXIF-oriented source image.
pub fn is_thumbnail_orientation_mismatched(source_path: &Path, thumb_path: &Path) -> bool {
    if !thumb_path.exists() {
        return true;
    }
    if fs::metadata(thumb_path).map(|m| m.len() < 64).unwrap_or(true) {
        return true;
    }
    let (src_w, src_h) = match read_oriented_dimensions(source_path) {
        Some(d) if d.0 > 0 && d.1 > 0 => d,
        _ => return false,
    };
    let (th_w, th_h) = match image::image_dimensions(thumb_path) {
        Ok(d) if d.0 > 0 && d.1 > 0 => d,
        _ => return true,
    };
    let src_is_portrait = src_h > src_w;
    let th_is_portrait = th_h > th_w;
    src_is_portrait != th_is_portrait
}

pub fn get_existing_thumbnail(source_path: &Path) -> Option<PathBuf> {
    let thumb_dir = config::thumbnails_dir();
    let stem = source_path.file_stem()?.to_string_lossy();
    // 1. Prefer EXIF-corrected v2 WebP thumbnail (also bypasses stale WebView2 cache)
    let webp_v2 = thumb_dir.join(format!("thumb_v2_{}.webp", stem));
    if webp_v2.exists() {
        return Some(webp_v2);
    }
    // 2. Prefer upright legacy Electron thumbnail over pre-v6.1.2 sideways WebP cache
    if let Some(name) = source_path.file_name() {
        let legacy = thumb_dir.join(format!("thumb_{}", name.to_string_lossy()));
        if legacy.exists() {
            return Some(legacy);
        }
    }
    // 3. Fallback to v1 WebP only when no v2 or legacy thumbnail exists
    let webp_v1 = thumb_dir.join(format!("thumb_{}.webp", stem));
    if webp_v1.exists() {
        return Some(webp_v1);
    }
    None
}

pub fn ensure_webp_thumbnail(source_path: &Path) -> Option<PathBuf> {
    ensure_webp_thumbnail_inner(source_path, false)
}

pub fn ensure_webp_thumbnail_force(source_path: &Path) -> Option<PathBuf> {
    ensure_webp_thumbnail_inner(source_path, true)
}

fn ensure_webp_thumbnail_inner(source_path: &Path, force: bool) -> Option<PathBuf> {
    let thumb_dir = config::thumbnails_dir();
    let stem = source_path.file_stem()?.to_string_lossy();
    let out_path = thumb_dir.join(format!("thumb_v2_{}.webp", stem));
    if !force && out_path.exists() {
        if fs::metadata(&out_path).map(|m| m.len() >= 64).unwrap_or(false) {
            return Some(out_path);
        }
    }

    let img = open_oriented_image(source_path).ok()?;
    let w = img.width();
    let h = img.height();
    if w == 0 || h == 0 {
        return None;
    }

    if w <= 420 {
        // Save lightweight WebP directly
        let tmp = thumb_dir.join(format!(".thumb_v2_{}.webp.tmp", stem));
        if img.save_with_format(&tmp, ImageFormat::WebP).is_ok() {
            if out_path.exists() {
                let _ = fs::remove_file(&out_path);
            }
            if fs::rename(&tmp, &out_path).is_ok() {
                return Some(out_path);
            }
            let _ = fs::remove_file(&tmp);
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

    let tmp = thumb_dir.join(format!(".thumb_v2_{}.webp.tmp", stem));
    if let Ok(file) = File::create(&tmp) {
        let mut writer = BufWriter::new(file);
        if rgba.write_to(&mut writer, ImageFormat::WebP).is_ok() {
            drop(writer);
            if out_path.exists() {
                let _ = fs::remove_file(&out_path);
            }
            if fs::rename(&tmp, &out_path).is_ok() {
                return Some(out_path);
            }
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
    render_enhanced_monitor_image(
        source_path,
        monitor_id,
        rotation_deg,
        &EnhanceSettings::default(),
        None,
    )
}

/// Non-destructive rotation + optional Smart Lanczos3 upscale + tone/vibrance LUT +
/// thresholded luma-aware unsharp mask. Never mutates source files in `wallpapers/`.
pub fn render_enhanced_monitor_image(
    source_path: &Path,
    monitor_id: &str,
    rotation_deg: u16,
    enhance: &EnhanceSettings,
    target_dims: Option<(u32, u32)>,
) -> Result<PathBuf, String> {
    let norm_deg = rotation_deg % 360;
    let resolved = enhance.resolved();
    let needs_enhance = !resolved.is_noop();

    if norm_deg == 0 && !needs_enhance {
        return Ok(source_path.to_path_buf());
    }

    let mut hasher = Sha256::new();
    hasher.update(monitor_id.as_bytes());
    let mon_short = &hex::encode(hasher.finalize())[..8];

    let stem = source_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("wallpaper");

    let e_key = if needs_enhance {
        format!("_e{}", resolved.cache_key(target_dims))
    } else {
        String::new()
    };

    let rendered_dir = config::rendered_monitors_dir();
    let out_path = rendered_dir.join(format!("v2_{}_{}_r{}{}.jpg", mon_short, stem, norm_deg, e_key));

    // Reuse cached render if valid
    if out_path.exists() {
        if let Ok(m) = fs::metadata(&out_path) {
            if m.len() >= 512 {
                return Ok(out_path);
            }
        }
    }

    // Apply EXIF orientation BEFORE any explicit monitor rotation or enhancement
    // so output pixels are upright even though JPEG re-encoding drops EXIF tags.
    let mut img = open_oriented_image(source_path)?;

    // 1. Rotation (non-destructive)
    img = match norm_deg {
        90 => img.rotate90(),
        180 => img.rotate180(),
        270 => img.rotate270(),
        _ => img,
    };

    // 2. Smart Lanczos3 upscale ONLY when source is smaller than target display (never downscales 4K!)
    if needs_enhance && resolved.upscale_to_display {
        if let Some((tw, th)) = target_dims {
            let max_w = tw.clamp(1, 3840);
            let max_h = th.clamp(1, 2160);
            let sw = img.width();
            let sh = img.height();
            if sw > 0 && sh > 0 && (sw < max_w || sh < max_h) {
                let scale = ((max_w as f64 / sw as f64).min(max_h as f64 / sh as f64))
                    .min(2.0); // Cap at 2x to prevent soft over-stretching
                if scale > 1.05 {
                    let nw = ((sw as f64 * scale).round() as u32).clamp(sw, 3840);
                    let nh = ((sh as f64 * scale).round() as u32).clamp(sh, 2160);
                    let rgb_raw = img.to_rgb8();
                    if let Ok(src_view) = Image::from_vec_u8(sw, sh, rgb_raw.into_raw(), PixelType::U8x3) {
                        let mut dst_img = Image::new(nw, nh, PixelType::U8x3);
                        let mut resizer = Resizer::new();
                        let opts = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(
                            fast_image_resize::FilterType::Lanczos3,
                        ));
                        if resizer.resize(&src_view, &mut dst_img, Some(&opts)).is_ok() {
                            if let Some(buf) = image::RgbImage::from_raw(nw, nh, dst_img.into_vec()) {
                                img = image::DynamicImage::ImageRgb8(buf);
                            }
                        }
                    }
                }
            }
        }
    }

    let mut rgb = img.to_rgb8();

    // 3. Tone LUT (S-curve contrast + brightness + shadow lift / highlight soft roll-off) & Vibrance
    if needs_enhance {
        let lut = build_tone_lut(resolved.contrast, resolved.brightness, resolved.shadow_lift);
        apply_tone_and_vibrance(&mut rgb, &lut, resolved.vibrance);

        // 4. Thresholded luma-aware unsharp mask (prevents color fringes & noise amplification)
        if resolved.sharpness > 0.01 {
            apply_luma_unsharp_mask(&mut rgb, resolved.sharpness, 3.5);
        }
    }

    // 5. Atomic high-quality JPEG export (quality 94)
    let tmp_path = rendered_dir.join(format!(".{}_{}_r{}{}.tmp", mon_short, stem, norm_deg, e_key));
    {
        let file = File::create(&tmp_path).map_err(|e| format!("Failed creating temp render: {}", e))?;
        let mut writer = BufWriter::new(file);
        let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut writer, 94);
        encoder
            .encode_image(&image::DynamicImage::ImageRgb8(rgb))
            .map_err(|e| {
                let _ = fs::remove_file(&tmp_path);
                format!("Failed encoding enhanced render: {}", e)
            })?;
    }

    if out_path.exists() {
        let _ = fs::remove_file(&out_path);
    }
    fs::rename(&tmp_path, &out_path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("Failed finalizing render: {}", e)
    })?;

    prune_rendered_cache(&rendered_dir, 40);
    Ok(out_path)
}

/// Builds a 256-entry tone curve LUT combining brightness, S-curve midtone contrast,
/// shadow lift (cinema / amoled black protection), and smooth highlight roll-off.
fn build_tone_lut(contrast: f32, brightness: f32, shadow_lift: f32) -> [u8; 256] {
    let mut lut = [0u8; 256];
    let gamma = (1.0 - brightness * 0.65).clamp(0.75, 1.35);

    for (i, slot) in lut.iter_mut().enumerate() {
        let mut x = i as f32 / 255.0;

        // Subtle exposure/gamma shift preserves blacks and whites better than linear addition
        x = x.powf(gamma);

        // Shadow lift / AMOLED crush control concentrated in lower tones
        if shadow_lift.abs() > 0.001 {
            let shadow_weight = (1.0 - x).powf(2.2);
            x += shadow_lift * shadow_weight;
        }

        // Smooth S-curve contrast centered at 0.5 with soft shoulder near 0 and 1
        if contrast.abs() > 0.001 {
            let c = x - 0.5;
            let shoulder = 1.0 - (2.0 * c).powf(4.0) * 0.35;
            x += contrast * c * (1.0 - 2.0 * c.abs() * 0.45) * shoulder;
        }

        *slot = (x.clamp(0.0, 1.0) * 255.0).round() as u8;
    }
    lut
}

/// Applies the precomputed tone LUT and vibrance-weighted saturation in perceptual luminance space.
/// Vibrance protects already-vivid anime/neon colors from clipping when boosting muted tones.
fn apply_tone_and_vibrance(rgb: &mut image::RgbImage, lut: &[u8; 256], vibrance: f32) {
    let has_vib = vibrance.abs() > 0.005;
    for px in rgb.pixels_mut() {
        let r = lut[px[0] as usize] as f32;
        let g = lut[px[1] as usize] as f32;
        let b = lut[px[2] as usize] as f32;

        if has_vib {
            let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            let max_c = r.max(g).max(b);
            let min_c = r.min(g).min(b);
            let sat = if max_c > 1.0 { (max_c - min_c) / max_c } else { 0.0 };
            let factor = if vibrance > 0.0 {
                // Boost muted tones more strongly, protect already-saturated pixels
                1.0 + vibrance * (1.0 - sat * 0.72)
            } else {
                1.0 + vibrance
            };
            px[0] = (luma + (r - luma) * factor).clamp(0.0, 255.0).round() as u8;
            px[1] = (luma + (g - luma) * factor).clamp(0.0, 255.0).round() as u8;
            px[2] = (luma + (b - luma) * factor).clamp(0.0, 255.0).round() as u8;
        } else {
            px[0] = r as u8;
            px[1] = g as u8;
            px[2] = b as u8;
        }
    }
}

/// Thresholded luma-only unsharp mask using a fast separable 3-tap blur `[1, 2, 1] / 4`.
/// Only enhances luminance edges above `threshold`, preventing chroma fringing and flat-area noise.
fn apply_luma_unsharp_mask(rgb: &mut image::RgbImage, amount: f32, threshold: f32) {
    let (w, h) = rgb.dimensions();
    if w < 3 || h < 3 {
        return;
    }
    let w_usize = w as usize;
    let h_usize = h as usize;
    let raw = rgb.as_raw();

    // Extract Rec.709 luminance plane
    let mut luma = vec![0.0f32; w_usize * h_usize];
    for (i, chunk) in raw.chunks_exact(3).enumerate() {
        luma[i] = 0.2126 * chunk[0] as f32 + 0.7152 * chunk[1] as f32 + 0.0722 * chunk[2] as f32;
    }

    // Horizontal blur pass
    let mut tmp = vec![0.0f32; w_usize * h_usize];
    for y in 0..h_usize {
        let row = y * w_usize;
        tmp[row] = luma[row];
        tmp[row + w_usize - 1] = luma[row + w_usize - 1];
        for x in 1..(w_usize - 1) {
            tmp[row + x] = (luma[row + x - 1] + 2.0 * luma[row + x] + luma[row + x + 1]) * 0.25;
        }
    }

    // Vertical blur pass + apply clamped luma detail delta equally to RGB
    let max_delta = 28.0f32 * amount.min(1.5);
    let raw_mut = rgb.as_mut();
    for y in 1..(h_usize - 1) {
        let row = y * w_usize;
        for x in 1..(w_usize - 1) {
            let idx = row + x;
            let blurred = (tmp[idx - w_usize] + 2.0 * tmp[idx] + tmp[idx + w_usize]) * 0.25;
            let diff = luma[idx] - blurred;
            if diff.abs() <= threshold {
                continue;
            }
            let delta = (diff * amount).clamp(-max_delta, max_delta);
            let p = idx * 3;
            raw_mut[p] = (raw_mut[p] as f32 + delta).clamp(0.0, 255.0).round() as u8;
            raw_mut[p + 1] = (raw_mut[p + 1] as f32 + delta).clamp(0.0, 255.0).round() as u8;
            raw_mut[p + 2] = (raw_mut[p + 2] as f32 + delta).clamp(0.0, 255.0).round() as u8;
        }
    }
}

/// Keeps `rendered_monitors/` bounded by removing oldest cached files beyond `max_files`.
pub fn prune_rendered_cache(dir: &Path, max_files: usize) {
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = entries
        .flatten()
        .filter_map(|ent| {
            let p = ent.path();
            if !p.is_file() {
                return None;
            }
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
            if !name.ends_with(".jpg") {
                return None;
            }
            let mtime = ent.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH);
            Some((mtime, p))
        })
        .collect();

    if files.len() <= max_files {
        return;
    }
    files.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, old_path) in files.into_iter().skip(max_files) {
        let _ = fs::remove_file(old_path);
    }
}

pub fn clear_rendered_cache() -> usize {
    let dir = config::rendered_monitors_dir();
    let mut removed = 0usize;
    if let Ok(entries) = fs::read_dir(&dir) {
        for ent in entries.flatten() {
            let p = ent.path();
            if p.is_file() && fs::remove_file(&p).is_ok() {
                removed += 1;
            }
        }
    }
    removed
}

/// Converts Windows-unfriendly wallpaper formats (e.g. `.webp`) to a cached `.jpg` inside
/// `rendered_monitors/` without ever modifying the original file on disk.
pub fn ensure_windows_compatible_wallpaper(source_path: &Path) -> Result<PathBuf, String> {
    let ext = source_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    if ext != "webp" {
        return Ok(source_path.to_path_buf());
    }

    let stem = source_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("wallpaper");

    let rendered_dir = config::rendered_monitors_dir();
    let out_path = rendered_dir.join(format!("wincompat_v2_{}.jpg", stem));
    if out_path.exists() {
        if let Ok(m) = fs::metadata(&out_path) {
            if m.len() >= 512 {
                return Ok(out_path);
            }
        }
    }

    let img = open_oriented_image(source_path).map_err(|e| format!("Failed decoding WebP wallpaper: {}", e))?;
    let tmp_path = rendered_dir.join(format!(".wincompat_v2_{}.tmp", stem));
    img.to_rgb8()
        .save_with_format(&tmp_path, ImageFormat::Jpeg)
        .map_err(|e| {
            let _ = fs::remove_file(&tmp_path);
            format!("Failed encoding JPEG copy for Windows desktop: {}", e)
        })?;
    fs::rename(&tmp_path, &out_path)
        .map_err(|e| format!("Failed finalizing compatible wallpaper: {}", e))?;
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

    #[test]
    fn test_enhance_presets_and_non_destructive_render() {
        let off = EnhanceSettings::default();
        assert!(off.is_noop());

        let crisp = EnhanceSettings::from_preset("crisp");
        assert!(!crisp.is_noop());
        assert!(crisp.sharpness > 0.3);
        assert_ne!(crisp.cache_key(Some((1920, 1080))), EnhanceSettings::from_preset("vivid").cache_key(Some((1920, 1080))));

        let tmp_src = std::env::temp_dir().join("ws_test_enhance_src.jpg");
        let mut img = image::RgbImage::new(64, 36);
        for y in 0..36 {
            for x in 0..64 {
                let v = if (x / 8 + y / 8) % 2 == 0 { 90 } else { 150 };
                img.put_pixel(x, y, image::Rgb([v, (v as u16 + 15) as u8, (v.saturating_sub(15))]));
            }
        }
        image::DynamicImage::ImageRgb8(img)
            .save_with_format(&tmp_src, ImageFormat::Jpeg)
            .expect("save enhance test jpg");
        let orig_sha = compute_file_sha256(&tmp_src).unwrap();

        let rendered = render_enhanced_monitor_image(
            &tmp_src,
            "ENH_TEST_MON",
            0,
            &crisp,
            Some((128, 72)),
        )
        .unwrap();
        assert_ne!(rendered, tmp_src);
        assert!(rendered.exists());

        let dims = read_dimensions_fast(&rendered).unwrap();
        assert_eq!(dims, (128, 72), "Smart Lanczos3 upscale should reach target display size");
        assert_eq!(
            compute_file_sha256(&tmp_src).unwrap(),
            orig_sha,
            "Source wallpaper must never be mutated by enhancement"
        );

        let _ = fs::remove_file(&tmp_src);
        let _ = fs::remove_file(&rendered);
    }

    #[test]
    fn test_tone_lut_preserves_endpoints_and_monotonic_feel() {
        let lut = build_tone_lut(0.18, 0.0, -0.04);
        assert!(lut[0] <= 5, "Blacks should stay deep");
        assert!(lut[255] >= 250, "Whites should not clip harshly");
        assert!(lut[128] > lut[64] && lut[192] > lut[128], "Tone curve should remain monotonic");
    }

    #[test]
    fn test_enhance_clamping_and_all_presets() {
        for p in ["off", "crisp", "vivid", "amoled", "cinema", "soft"] {
            let s = EnhanceSettings::from_preset(p).resolved();
            assert_eq!(s.preset, p);
            if p == "off" {
                assert!(s.is_noop());
            } else {
                assert!(!s.is_noop());
            }
        }
        let extreme = EnhanceSettings {
            preset: "custom".into(),
            upscale_to_display: false,
            sharpness: 99.0,
            contrast: -5.0,
            vibrance: 5.0,
            brightness: 2.0,
            shadow_lift: -2.0,
        }
        .resolved();
        assert_eq!(extreme.sharpness, 1.5);
        assert_eq!(extreme.contrast, -0.35);
        assert_eq!(extreme.vibrance, 0.55);
        assert_eq!(extreme.brightness, 0.25);
        assert_eq!(extreme.shadow_lift, -0.15);
    }

    #[test]
    fn test_luma_unsharp_gate_and_chroma_purity() {
        // 1. Flat uniform image stays untouched (noise gate)
        let mut flat = image::RgbImage::from_pixel(16, 16, image::Rgb([120, 120, 120]));
        apply_luma_unsharp_mask(&mut flat, 0.8, 3.5);
        assert_eq!(flat.get_pixel(8, 8).0, [120, 120, 120]);

        // 2. Grayscale step edge sharpens while keeping R == G == B (zero chroma fringing)
        let mut edge = image::RgbImage::new(16, 16);
        for y in 0..16 {
            for x in 0..16 {
                let v = if x < 8 { 80 } else { 180 };
                edge.put_pixel(x, y, image::Rgb([v, v, v]));
            }
        }
        apply_luma_unsharp_mask(&mut edge, 0.6, 3.5);
        let right_edge = edge.get_pixel(8, 8).0;
        assert!(right_edge[0] > 180, "Bright edge pixel should increase contrast");
        assert_eq!(right_edge[0], right_edge[1]);
        assert_eq!(right_edge[1], right_edge[2]);
    }

    #[test]
    fn test_vibrance_protects_saturated_pixels() {
        let identity: [u8; 256] = std::array::from_fn(|i| i as u8);
        let mut img = image::RgbImage::new(2, 1);
        img.put_pixel(0, 0, image::Rgb([140, 110, 110])); // muted warm tone
        img.put_pixel(1, 0, image::Rgb([250, 20, 20]));   // already vivid red

        apply_tone_and_vibrance(&mut img, &identity, 0.35);

        let muted = img.get_pixel(0, 0).0;
        let vivid = img.get_pixel(1, 0).0;
        let muted_gain = (muted[0] as i32 - muted[1] as i32) - 30;
        assert!(muted_gain > 0, "Muted pixel should gain vibrance");
        assert!(vivid[0] >= 245 && vivid[1] <= 25, "Vivid pixel should remain natural without blowing out");
    }

    #[test]
    fn test_webp_windows_compat_conversion_and_cache_prune() {
        let tmp_webp = std::env::temp_dir().join("ws_test_wincompat.webp");
        let img = image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(32, 32, image::Rgb([20, 120, 220])));
        img.save_with_format(&tmp_webp, ImageFormat::WebP).unwrap();

        let jpg_path = ensure_windows_compatible_wallpaper(&tmp_webp).unwrap();
        assert_eq!(jpg_path.extension().and_then(|e| e.to_str()), Some("jpg"));
        assert!(jpg_path.exists());
        assert!(tmp_webp.exists(), "Original WebP must never be removed");

        // Verify prune keeps newest N
        let prune_dir = std::env::temp_dir().join(format!("ws_test_prune_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&prune_dir).unwrap();
        for i in 0..5 {
            fs::write(prune_dir.join(format!("r_{}.jpg", i)), b"jpgdata").unwrap();
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
        prune_rendered_cache(&prune_dir, 2);
        let remaining = fs::read_dir(&prune_dir).unwrap().count();
        assert_eq!(remaining, 2);

        let _ = fs::remove_file(&tmp_webp);
        let _ = fs::remove_file(&jpg_path);
        let _ = fs::remove_dir_all(&prune_dir);
    }

    #[test]
    fn test_extract_dominant_color() {
        let tmp = std::env::temp_dir().join("ws_test_dom_color.jpg");
        let img = image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(32, 32, image::Rgb([200, 40, 60])));
        img.save_with_format(&tmp, ImageFormat::Jpeg).unwrap();
        let dom = extract_dominant_color(&tmp.to_string_lossy()).unwrap();
        assert!(dom.hex.starts_with('#') && dom.hex.len() == 7);
        assert!(dom.r > dom.g && dom.r > dom.b);
        let _ = fs::remove_file(&tmp);
    }

    /// Injects a minimal APP1 EXIF Orientation tag right after JPEG SOI (0xFF 0xD8).
    fn inject_exif_orientation(jpeg: &[u8], orientation: u16) -> Vec<u8> {
        assert!(jpeg.len() >= 2 && jpeg[0] == 0xFF && jpeg[1] == 0xD8);
        let mut tiff = Vec::new();
        tiff.extend_from_slice(b"II"); // little-endian
        tiff.extend_from_slice(&42u16.to_le_bytes());
        tiff.extend_from_slice(&8u32.to_le_bytes()); // IFD0 offset
        tiff.extend_from_slice(&1u16.to_le_bytes()); // 1 IFD entry
        tiff.extend_from_slice(&0x0112u16.to_le_bytes()); // Orientation tag
        tiff.extend_from_slice(&3u16.to_le_bytes()); // SHORT
        tiff.extend_from_slice(&1u32.to_le_bytes()); // count = 1
        tiff.extend_from_slice(&orientation.to_le_bytes());
        tiff.extend_from_slice(&0u16.to_le_bytes()); // padding
        tiff.extend_from_slice(&0u32.to_le_bytes()); // next IFD = 0

        let mut payload = b"Exif\0\0".to_vec();
        payload.extend_from_slice(&tiff);
        let seg_len = (payload.len() + 2) as u16;

        let mut out = Vec::with_capacity(jpeg.len() + payload.len() + 4);
        out.extend_from_slice(&jpeg[..2]);
        out.extend_from_slice(&[0xFF, 0xE1]);
        out.extend_from_slice(&seg_len.to_be_bytes());
        out.extend_from_slice(&payload);
        out.extend_from_slice(&jpeg[2..]);
        out
    }

    #[test]
    fn test_exif_orientation_8_and_6_apply_to_thumbnails_and_renders() {
        for exif_val in [8u16, 6u16] {
            let tag = format!("ws_test_exif_{}_{}", exif_val, uuid::Uuid::new_v4());
            let tmp_src = std::env::temp_dir().join(format!("{}.jpg", tag));

            // Raw portrait pixels (36x64) tagged EXIF 8 or 6 -> true upright landscape (64x36)
            let raw = image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(
                36,
                64,
                image::Rgb([40, 140, 220]),
            ));
            let mut buf = std::io::Cursor::new(Vec::new());
            raw.write_to(&mut buf, ImageFormat::Jpeg).unwrap();
            let with_exif = inject_exif_orientation(&buf.into_inner(), exif_val);
            fs::write(&tmp_src, &with_exif).unwrap();

            assert_eq!(
                read_oriented_dimensions(&tmp_src),
                Some((64, 36)),
                "EXIF {} must report upright landscape dims",
                exif_val
            );

            let upright = open_oriented_image(&tmp_src).unwrap();
            assert_eq!((upright.width(), upright.height()), (64, 36));

            // Thumbnail must be landscape (upright), NOT sideways portrait
            let thumb = ensure_webp_thumbnail_force(&tmp_src).expect("build exif thumb");
            let (tw, th) = image::image_dimensions(&thumb).unwrap();
            assert!(tw > th, "EXIF {} thumbnail must be landscape, got {}x{}", exif_val, tw, th);
            assert!(!is_thumbnail_orientation_mismatched(&tmp_src, &thumb));

            // Synthetic sideways thumbnail must be detected as mismatched
            let sideways = std::env::temp_dir().join(format!("{}_bad_thumb.webp", tag));
            image::DynamicImage::ImageRgb8(image::RgbImage::new(36, 64))
                .save_with_format(&sideways, ImageFormat::WebP)
                .unwrap();
            assert!(is_thumbnail_orientation_mismatched(&tmp_src, &sideways));

            // 0° + enhancement MUST stay upright landscape (64x36)
            let crisp = EnhanceSettings::from_preset("crisp");
            let enh_0 = render_enhanced_monitor_image(&tmp_src, "EXIF_TEST", 0, &crisp, None).unwrap();
            assert_eq!(image::image_dimensions(&enh_0).unwrap(), (64, 36));

            // 90° MUST rotate relative to upright landscape -> portrait (36x64)
            let rot_90 = render_enhanced_monitor_image(
                &tmp_src,
                "EXIF_TEST",
                90,
                &EnhanceSettings::default(),
                None,
            )
            .unwrap();
            assert_eq!(image::image_dimensions(&rot_90).unwrap(), (36, 64));

            let _ = fs::remove_file(&tmp_src);
            let _ = fs::remove_file(&thumb);
            let _ = fs::remove_file(&sideways);
            let _ = fs::remove_file(&enh_0);
            let _ = fs::remove_file(&rot_90);
        }
    }
}
