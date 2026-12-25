export type RotationDegrees = 0 | 90 | 180 | 270;

export function normalizeRotation(deg: number): RotationDegrees {
  const mod = ((deg % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

export interface TransformImageOptions {
  rotationDeg?: number;
  crop16x9?: boolean;
  mimeType?: string;
}

/**
 * Loads an image cleanly from either a local File or a same-origin/remote URL.
 * Same-origin URLs are fetched with credentials to avoid canvas tainting on auth-protected routes.
 */
async function loadImageElement(source: File | string, filename: string): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  let objectUrl = "";
  let shouldRevoke = false;

  if (typeof source === "string") {
    const isSameOrigin = source.startsWith("/") || (typeof window !== "undefined" && source.startsWith(window.location.origin));
    if (isSameOrigin) {
      const res = await fetch(source, { credentials: "same-origin" });
      if (!res.ok) {
        throw new Error(`Failed to fetch ${filename} (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);
      shouldRevoke = true;
    } else {
      objectUrl = source;
    }
  } else {
    objectUrl = URL.createObjectURL(source);
    shouldRevoke = true;
  }

  const cleanup = () => {
    if (shouldRevoke && objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  };

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (!shouldRevoke) {
        el.crossOrigin = "anonymous";
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to decode ${filename}`));
      el.src = objectUrl;
    });
    return { img, cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}

export type EnhancePreset = "off" | "crisp" | "vivid";

/**
 * Applies optional gentle vibrance + S-curve contrast + thresholded luma unsharp masking
 * directly on an HTML5 canvas before publishing compressed/Instagram-sourced captures.
 */
function applyCanvasEnhancement(
  canvas: HTMLCanvasElement,
  preset: EnhancePreset
) {
  if (preset === "off") return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  if (w < 3 || h < 3) return;

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const cfg =
    preset === "vivid"
      ? { contrast: 0.11, vibrance: 0.18, sharp: 0.28 }
      : { contrast: 0.08, vibrance: 0.06, sharp: 0.42 };

  // 1. Precompute 256-entry S-curve LUT with soft highlight shoulder
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    let x = i / 255;
    const c = x - 0.5;
    const shoulder = 1 - Math.pow(2 * c, 4) * 0.35;
    x += cfg.contrast * c * (1 - 2 * Math.abs(c) * 0.45) * shoulder;
    lut[i] = Math.round(Math.max(0, Math.min(1, x)) * 255);
  }

  // 2. Apply LUT + vibrance-weighted saturation (protects already saturated neon/anime hues)
  const luma = new Float32Array(w * h);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    let r = lut[data[p]];
    let g = lut[data[p + 1]];
    let b = lut[data[p + 2]];

    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 1 ? (maxC - minC) / maxC : 0;
    const factor = 1 + cfg.vibrance * (1 - sat * 0.72);

    r = Math.max(0, Math.min(255, Math.round(y + (r - y) * factor)));
    g = Math.max(0, Math.min(255, Math.round(y + (g - y) * factor)));
    b = Math.max(0, Math.min(255, Math.round(y + (b - y) * factor)));

    data[p] = r;
    data[p + 1] = g;
    data[p + 2] = b;
    luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // 3. Thresholded luma-only separable unsharp mask (prevents color fringes & flat noise)
  if (cfg.sharp > 0.01) {
    const tmp = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      tmp[row] = luma[row];
      tmp[row + w - 1] = luma[row + w - 1];
      for (let x = 1; x < w - 1; x++) {
        tmp[row + x] = (luma[row + x - 1] + 2 * luma[row + x] + luma[row + x + 1]) * 0.25;
      }
    }
    const maxDelta = 24 * cfg.sharp;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const blurred = (tmp[idx - w] + 2 * tmp[idx] + tmp[idx + w]) * 0.25;
        const diff = luma[idx] - blurred;
        if (Math.abs(diff) <= 3.5) continue;
        const delta = Math.max(-maxDelta, Math.min(maxDelta, diff * cfg.sharp));
        const p = idx * 4;
        data[p] = Math.max(0, Math.min(255, Math.round(data[p] + delta)));
        data[p + 1] = Math.max(0, Math.min(255, Math.round(data[p + 1] + delta)));
        data[p + 2] = Math.max(0, Math.min(255, Math.round(data[p + 2] + delta)));
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Renders an image URL or File rotated by 0/90/180/270 degrees, optionally center-cropped
 * to exact 16:9 landscape aspect ratio, and optionally enhanced using an offscreen HTML5 canvas.
 */
export async function renderRotatedImageFile(
  source: File | string,
  filename: string,
  rotationDeg: number,
  mimeType = "image/jpeg",
  crop16x9 = false,
  enhancePreset: EnhancePreset = "off"
): Promise<File> {
  const deg = normalizeRotation(rotationDeg);
  if (deg === 0 && !crop16x9 && enhancePreset === "off" && typeof source !== "string") {
    return source;
  }

  const { img, cleanup } = await loadImageElement(source, filename);
  try {
    // Step 1: Rotate onto an intermediate canvas
    const swapDims = deg === 90 || deg === 270;
    const rotW = swapDims ? img.naturalHeight : img.naturalWidth;
    const rotH = swapDims ? img.naturalWidth : img.naturalHeight;

    const rotCanvas = document.createElement("canvas");
    rotCanvas.width = rotW;
    rotCanvas.height = rotH;
    const rotCtx = rotCanvas.getContext("2d");
    if (!rotCtx) {
      throw new Error("Canvas 2D context unavailable");
    }

    rotCtx.translate(rotW / 2, rotH / 2);
    rotCtx.rotate((deg * Math.PI) / 180);
    rotCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

    // Step 2: Optional center 16:9 crop for upright Instagram portraits/squares
    let outCanvas = rotCanvas;
    if (crop16x9) {
      const targetRatio = 16 / 9;
      const curRatio = rotW / rotH;
      let sx = 0;
      let sy = 0;
      let sw = rotW;
      let sh = rotH;

      if (curRatio > targetRatio) {
        sw = Math.round(rotH * targetRatio);
        sx = Math.round((rotW - sw) / 2);
      } else if (curRatio < targetRatio) {
        sh = Math.round(rotW / targetRatio);
        sy = Math.round((rotH - sh) / 2);
      }

      if (sw !== rotW || sh !== rotH) {
        const cropCanvas = document.createElement("canvas");
        cropCanvas.width = Math.max(1, sw);
        cropCanvas.height = Math.max(1, sh);
        const cropCtx = cropCanvas.getContext("2d");
        if (!cropCtx) {
          throw new Error("Crop canvas 2D context unavailable");
        }
        cropCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, cropCanvas.width, cropCanvas.height);
        outCanvas = cropCanvas;
      }
    }

    // Step 3: Optional pre-publish enhancement pass
    if (enhancePreset !== "off") {
      applyCanvasEnhancement(outCanvas, enhancePreset);
    }

    const outType =
      mimeType === "image/png" || mimeType === "image/webp"
        ? mimeType
        : "image/jpeg";

    const blob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))),
        outType,
        0.94
      );
    });

    return new File([blob], filename, { type: outType });
  } finally {
    cleanup();
  }
}

export function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve({ width: 0, height: 0 });
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}
