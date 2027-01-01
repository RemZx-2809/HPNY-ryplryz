/**
 * Full-Color & Luminance Image Sampler
 *
 * Downscales source images/canvases to a grid of spacing CELL,
 * reads pixel RGBA brightness, skips dark background pixels,
 * and produces 1 character target per point with true RGB color
 * (where brighter points stay lighter and shadows stay darker).
 */

const ASCII_BY_LIGHTNESS = '.:-=+*#%@';

export function splitGraphemes(text) {
  const cleaned = (text || 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789').replace(/\s+/g, '');
  if (!cleaned) return ['A'];

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter('th', { granularity: 'grapheme' });
    const list = [];
    for (const seg of segmenter.segment(cleaned)) {
      if (seg.segment.trim()) list.push(seg.segment);
    }
    return list.length ? list : ['A'];
  }

  return Array.from(cleaned);
}

function seededShuffle(targets, seed = 2027) {
  let state = seed >>> 0;
  for (let i = targets.length - 1; i > 0; i--) {
    state = (1664525 * state + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = targets[i];
    targets[i] = targets[j];
    targets[j] = tmp;
  }
  return targets;
}

function resolveColor(r, g, b, lum, contrast, colorMode) {
  const L = Math.max(0, Math.min(1, lum / 255));
  const shapedL = contrast !== 1 ? Math.pow(L, 1 / Math.max(0.35, contrast)) : L;

  if (colorMode === 'bone') {
    const k = 0.16 + shapedL * 0.84;
    return {
      r: Math.round(230 * k),
      g: Math.round(218 * k),
      b: Math.round(204 * k),
    };
  }

  if (colorMode === 'gold') {
    return {
      r: Math.round(95 + shapedL * 160),
      g: Math.round(64 + Math.pow(shapedL, 0.92) * 180),
      b: Math.round(28 + Math.pow(shapedL, 1.4) * 200),
    };
  }

  if (colorMode === 'silver') {
    const v = Math.round(45 + shapedL * 210);
    return { r: v, g: v, b: Math.min(255, v + 8) };
  }

  // 'photo-color': preserves full natural RGB hue while applying brightness/contrast curve
  // so brighter areas are lighter/more luminous and dark areas remain deep.
  const ratio = L > 0.005 ? shapedL / L : 1;
  // Gentle highlight lift at very bright areas so highlights feel luminous
  const lift = Math.pow(shapedL, 2.2) * 24;
  return {
    r: Math.min(255, Math.max(0, Math.round(r * ratio + lift))),
    g: Math.min(255, Math.max(0, Math.round(g * ratio + lift))),
    b: Math.min(255, Math.max(0, Math.round(b * ratio + lift))),
  };
}

/**
 * Samples an HTMLImageElement or HTMLCanvasElement into full-color text targets.
 */
export function sampleSourceToTargets(source, options = {}) {
  const {
    viewportWidth = 1280,
    viewportHeight = 720,
    cellSize: requestedCell = 6,
    maxParticles = 10500,
    threshold = 22,
    contrast = 1.08,
    vignetteStrength = 0,
    invert = false,
    charMode = 'random',
    phrase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    colorMode = 'photo-color',
    fitFractionW = 0.84,
    fitFractionH = 0.84,
    shuffleSeed = 2027,
  } = options;

  const srcW = source.naturalWidth || source.videoWidth || source.width || 1;
  const srcH = source.naturalHeight || source.videoHeight || source.height || 1;
  const aspect = srcW / srcH;

  const maxDisplayW = Math.max(180, viewportWidth * fitFractionW);
  const maxDisplayH = Math.max(180, viewportHeight * fitFractionH);

  let displayW = maxDisplayW;
  let displayH = displayW / aspect;
  if (displayH > maxDisplayH) {
    displayH = maxDisplayH;
    displayW = displayH * aspect;
  }

  let cellSize = Math.max(4, requestedCell);
  let cols = Math.max(8, Math.floor(displayW / cellSize));
  let rows = Math.max(8, Math.floor(displayH / cellSize));

  // Adjust cellSize cleanly so grid density never causes moire gaps or lag
  while (cols * rows > maxParticles && cellSize < 24) {
    cellSize += 0.5;
    cols = Math.max(8, Math.floor(displayW / cellSize));
    rows = Math.max(8, Math.floor(displayH / cellSize));
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = cols;
  offscreen.height = rows;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, cols, rows);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, cols, rows);

  const px = ctx.getImageData(0, 0, cols, rows).data;
  const ox = (viewportWidth - cols * cellSize) * 0.5;
  const oy = (viewportHeight - rows * cellSize) * 0.5;

  const chars =
    charMode === 'ascii'
      ? splitGraphemes(ASCII_BY_LIGHTNESS)
      : splitGraphemes(phrase);
  const charCount = chars.length;

  const targets = [];
  let phraseCursor = 0;
  let rng = (shuffleSeed ^ 0x9e3779b9) >>> 0;

  for (let y = 0; y < rows; y++) {
    const ny = (y / Math.max(1, rows - 1)) * 2 - 1;
    for (let x = 0; x < cols; x++) {
      const nx = (x / Math.max(1, cols - 1)) * 2 - 1;
      const i = (y * cols + x) * 4;

      let r = px[i];
      let g = px[i + 1];
      let b = px[i + 2];
      const a = px[i + 3];
      if (a < 24) continue;

      if (invert) {
        r = 255 - r;
        g = 255 - g;
        b = 255 - b;
      }

      let lum = ((0.3 * r + 0.59 * g + 0.11 * b) * a) / 255;

      // Soft radial vignette to fade busy room corners gracefully into black sky
      let edgeFade = 1;
      if (vignetteStrength > 0) {
        const radial = Math.sqrt(nx * nx * 0.92 + ny * ny * 0.78);
        edgeFade = Math.max(
          0,
          1 - Math.pow(Math.max(0, radial - 0.44) / 0.72, 2) * vignetteStrength
        );
        lum *= edgeFade;
        r *= edgeFade;
        g *= edgeFade;
        b *= edgeFade;
      }

      if (lum < threshold) continue;

      let char;
      if (charMode === 'phrase') {
        char = chars[phraseCursor % charCount];
        phraseCursor++;
      } else if (charMode === 'ascii') {
        const idx = Math.min(charCount - 1, Math.floor((lum / 256) * charCount));
        char = chars[idx];
      } else {
        rng = (1664525 * rng + 1013904223) >>> 0;
        char = chars[rng % charCount];
      }

      const color = resolveColor(r, g, b, lum, contrast, colorMode);

      targets.push({
        tx: ox + x * cellSize,
        ty: oy + y * cellSize,
        r: color.r,
        g: color.g,
        b: color.b,
        char,
      });
    }
  }

  seededShuffle(targets, shuffleSeed);

  return {
    targets,
    cols,
    rows,
    cellSize,
  };
}
