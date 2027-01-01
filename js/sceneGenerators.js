/**
 * Procedural Happy New Year Scene Generators
 *
 * Generates high-contrast offscreen artwork for Scene 1 (Happy New Year)
 * and Scene 2 (Blooming New Year Flower). Both scenes are fed through the
 * exact same brightness-to-character sampler as the portrait so every stage
 * shares one unified visual language.
 */

function drawStarburst(ctx, cx, cy, outerR, innerR, points, color) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/**
 * Scene 1: "HAPPY NEW YEAR 2027" festive crest & typography.
 */
export function generateHappyNewYearCanvas(options = {}) {
  const {
    topLine = 'HAPPY',
    mainLine = 'NEW YEAR',
    yearText = String(new Date().getFullYear()),
  } = options;

  const width = 960;
  const height = 660;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5;

  // Festive firework crown rays above the typography
  ctx.save();
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const inner = 26;
    const outer = i % 2 === 0 ? 115 : 74;
    const grad = ctx.createLinearGradient(
      cx + Math.cos(angle) * inner,
      118 + Math.sin(angle) * inner,
      cx + Math.cos(angle) * outer,
      118 + Math.sin(angle) * outer
    );
    grad.addColorStop(0, 'rgba(255, 248, 220, 0.95)');
    grad.addColorStop(0.55, 'rgba(255, 200, 95, 0.65)');
    grad.addColorStop(1, 'rgba(255, 130, 80, 0)');

    ctx.strokeStyle = grad;
    ctx.lineWidth = i % 2 === 0 ? 5 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, 118 + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * outer, 118 + Math.sin(angle) * outer);
    ctx.stroke();
  }
  drawStarburst(ctx, cx, 118, 28, 10, 8, '#fff9e6');
  ctx.restore();

  // Helper to paint multi-pass metallic gold/ivory text so characters vary in lightness
  function drawShadedText(text, y, fontSize, letterSpacing = 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${fontSize}px "Georgia", "Times New Roman", "Noto Sans Thai", serif`;

    // Measure and manually place glyphs if letterSpacing requested
    const drawText = (fill, strokeWidth = 0) => {
      if (!letterSpacing) {
        if (strokeWidth > 0) {
          ctx.lineWidth = strokeWidth;
          ctx.strokeStyle = fill;
          ctx.lineJoin = 'round';
          ctx.strokeText(text, cx, y);
        } else {
          ctx.fillStyle = fill;
          ctx.fillText(text, cx, y);
        }
        return;
      }

      const chars = Array.from(text);
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      const totalWidth = widths.reduce((a, b) => a + b, 0) + letterSpacing * (chars.length - 1);
      let cursorX = cx - totalWidth * 0.5;
      for (let i = 0; i < chars.length; i++) {
        const chCenter = cursorX + widths[i] * 0.5;
        if (strokeWidth > 0) {
          ctx.lineWidth = strokeWidth;
          ctx.strokeStyle = fill;
          ctx.lineJoin = 'round';
          ctx.strokeText(chars[i], chCenter, y);
        } else {
          ctx.fillStyle = fill;
          ctx.fillText(chars[i], chCenter, y);
        }
        cursorX += widths[i] + letterSpacing;
      }
    };

    // Pass 1: Warm amber outer halo (creates darker edge characters)
    drawText('#8f541a', 14);
    // Pass 2: Rich golden mid-stroke
    drawText('#ebb24d', 6);
    // Pass 3: Luminous warm-white vertical gradient core
    const grad = ctx.createLinearGradient(0, y - fontSize * 0.5, 0, y + fontSize * 0.5);
    grad.addColorStop(0, '#fffdf5');
    grad.addColorStop(0.5, '#ffe7a3');
    grad.addColorStop(1, '#ffc86b');
    drawText(grad, 0);

    ctx.restore();
  }

  drawShadedText(topLine.toUpperCase(), 262, 118, 12);
  drawShadedText(mainLine.toUpperCase(), 392, 128, 8);

  // Ornamental divider & year
  ctx.save();
  const yYear = 528;
  const lineGradLeft = ctx.createLinearGradient(cx - 290, yYear, cx - 120, yYear);
  lineGradLeft.addColorStop(0, 'rgba(255, 190, 90, 0)');
  lineGradLeft.addColorStop(1, 'rgba(255, 232, 170, 0.95)');
  ctx.strokeStyle = lineGradLeft;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 290, yYear);
  ctx.lineTo(cx - 125, yYear);
  ctx.stroke();

  const lineGradRight = ctx.createLinearGradient(cx + 125, yYear, cx + 290, yYear);
  lineGradRight.addColorStop(0, 'rgba(255, 232, 170, 0.95)');
  lineGradRight.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.strokeStyle = lineGradRight;
  ctx.beginPath();
  ctx.moveTo(cx + 125, yYear);
  ctx.lineTo(cx + 290, yYear);
  ctx.stroke();

  drawShadedText(yearText, yYear, 94, 14);
  ctx.restore();

  // Symmetrical sparkle stars framing the text
  const sparkles = [
    [135, 185, 22],
    [825, 185, 22],
    [95, 395, 18],
    [865, 395, 18],
    [165, 530, 16],
    [795, 530, 16],
    [320, 96, 13],
    [640, 96, 13],
  ];
  for (const [sx, sy, sr] of sparkles) {
    drawStarburst(ctx, sx, sy, sr, sr * 0.3, 4, '#ffe6b3');
  }

  return canvas;
}

/**
 * Scene 2: "Dandelion Puffball" (ดอกแดนดิไลออน).
 * Draws a luminous spherical dandelion head with slender stem, serrated leaves,
 * glowing core, radial seed stalks with delicate parachute pappus crowns,
 * and a few detached seeds already drifting into the upper-right breeze.
 */
export function generateFlowerCanvas() {
  const size = 940;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Position dandelion slightly left of center so floating seeds have open sky on the right
  const cx = size * 0.44;
  const cy = size * 0.41;

  // 1. Slender curved stem & dandelion leaves at bottom
  ctx.save();
  const stemBaseX = cx - 28;
  const stemBaseY = size - 55;

  const stemGrad = ctx.createLinearGradient(cx, cy + 36, stemBaseX, stemBaseY);
  stemGrad.addColorStop(0, '#a8eec8');
  stemGrad.addColorStop(0.45, '#59bf8c');
  stemGrad.addColorStop(1, '#286e4d');

  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 32);
  ctx.bezierCurveTo(cx + 12, cy + 170, cx - 44, cy + 310, stemBaseX, stemBaseY);
  ctx.stroke();

  // Bright inner highlight along stem so 6px sampling reads a solid line
  ctx.strokeStyle = 'rgba(220, 255, 236, 0.78)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 2, cy + 38);
  ctx.bezierCurveTo(cx + 8, cy + 170, cx - 48, cy + 310, stemBaseX - 3, stemBaseY - 6);
  ctx.stroke();

  function drawDandelionLeaf(baseX, baseY, angle, length, width) {
    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(angle);

    const grad = ctx.createLinearGradient(0, 0, length, 0);
    grad.addColorStop(0, '#2c7854');
    grad.addColorStop(0.55, '#62cc98');
    grad.addColorStop(1, '#c8ffe4');

    // Classic jagged/lobed dandelion leaf silhouette
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(length * 0.25, -width * 0.9, length * 0.36, -width * 0.42);
    ctx.quadraticCurveTo(length * 0.55, -width * 1.05, length * 0.68, -width * 0.46);
    ctx.quadraticCurveTo(length * 0.85, -width * 0.8, length, 0);
    ctx.quadraticCurveTo(length * 0.85, width * 0.8, length * 0.68, width * 0.46);
    ctx.quadraticCurveTo(length * 0.55, width * 1.05, length * 0.36, width * 0.42);
    ctx.quadraticCurveTo(length * 0.25, width * 0.9, 0, 0);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(225, 255, 240, 0.82)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(length * 0.9, 0);
    ctx.stroke();

    ctx.restore();
  }

  drawDandelionLeaf(stemBaseX + 4, stemBaseY - 115, -0.52, 165, 38);
  drawDandelionLeaf(stemBaseX - 2, stemBaseY - 72, Math.PI + 0.46, 158, 36);
  ctx.restore();

  // 2. Soft spherical misty aura behind the puffball for rich 3D volume
  const auraGrad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 245);
  auraGrad.addColorStop(0, 'rgba(255, 244, 212, 0.48)');
  auraGrad.addColorStop(0.32, 'rgba(240, 232, 220, 0.16)');
  auraGrad.addColorStop(0.75, 'rgba(255, 250, 242, 0.14)');
  auraGrad.addColorStop(0.92, 'rgba(255, 252, 246, 0.24)');
  auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 245, 0, Math.PI * 2);
  ctx.fill();

  // Helper to draw a single dandelion seed (achene + slender stalk + umbrella pappus)
  function drawDandelionSeed(startX, startY, angle, length, pappusSpan, alpha, isDetached = false) {
    ctx.save();
    ctx.translate(startX, startY);
    ctx.rotate(angle);

    const tipX = length;

    // Seed achene (base point)
    ctx.fillStyle = `rgba(218, 178, 118, ${Math.min(1, alpha + 0.12).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(isDetached ? 5 : 4, 0, 6.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fine radiant stalk
    ctx.strokeStyle = `rgba(242, 236, 226, ${(alpha * 0.78).toFixed(2)})`;
    ctx.lineWidth = isDetached ? 3.2 : 2.6;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(tipX, 0);
    ctx.stroke();

    // Fluffy parachute pappus crown at the outer tip
    const rayCount = isDetached ? 7 : 5;
    const crownDepth = pappusSpan * 0.56;
    for (let j = 0; j < rayCount; j++) {
      const ratio = rayCount === 1 ? 0 : (j / (rayCount - 1)) * 2 - 1;
      const spreadY = ratio * pappusSpan;
      const endX = tipX + Math.cos(ratio * 0.85) * crownDepth;

      ctx.strokeStyle = `rgba(255, 252, 245, ${alpha.toFixed(2)})`;
      ctx.lineWidth = isDetached ? 2.8 : 2.3;
      ctx.beginPath();
      ctx.moveTo(tipX, 0);
      ctx.quadraticCurveTo(tipX + crownDepth * 0.45, spreadY * 0.7, endX, spreadY);
      ctx.stroke();
    }

    // Luminous puff dot at tip for crisp outer lace ring when downsampled
    const dotGrad = ctx.createRadialGradient(tipX + crownDepth * 0.45, 0, 1, tipX + crownDepth * 0.45, 0, pappusSpan * 0.95);
    dotGrad.addColorStop(0, `rgba(255, 253, 248, ${(alpha * 0.72).toFixed(2)})`);
    dotGrad.addColorStop(1, 'rgba(255, 253, 248, 0)');
    ctx.fillStyle = dotGrad;
    ctx.beginPath();
    ctx.arc(tipX + crownDepth * 0.45, 0, pappusSpan * 0.95, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Deterministic pseudo-random helper for organic dandelion fluff placement
  let seedRng = 42027;
  const nextRand = () => {
    seedRng = (1664525 * seedRng + 1013904223) >>> 0;
    return seedRng / 4294967296;
  };

  // 3. Concentric rings of radial dandelion seeds forming a fluffy 3D globe
  const rings = [
    { count: 44, minLen: 185, maxLen: 215, pappus: 24, alpha: 0.92, skipUpperRight: true },
    { count: 32, minLen: 132, maxLen: 162, pappus: 20, alpha: 0.76, skipUpperRight: true },
    { count: 22, minLen: 78, maxLen: 108, pappus: 16, alpha: 0.65, skipUpperRight: false },
  ];

  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      const baseAngle = (i / ring.count) * Math.PI * 2;
      const angle = baseAngle + (nextRand() - 0.5) * 0.08;

      // Leave a small natural wind-kissed gap on the upper-right rim where seeds flew off
      if (ring.skipUpperRight && angle > -0.62 && angle < -0.05 && nextRand() < 0.52) {
        continue;
      }

      const len = ring.minLen + nextRand() * (ring.maxLen - ring.minLen);
      const startOffset = 18 + nextRand() * 10;
      drawDandelionSeed(
        cx + Math.cos(angle) * startOffset,
        cy + Math.sin(angle) * startOffset,
        angle,
        len,
        ring.pappus,
        ring.alpha,
        false
      );
    }
  }

  // 4. Glowing golden-ivory receptacle core at the center of the dandelion
  const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 42);
  coreGrad.addColorStop(0, '#fffef4');
  coreGrad.addColorStop(0.42, '#ffe39c');
  coreGrad.addColorStop(0.78, '#c78a36');
  coreGrad.addColorStop(1, 'rgba(90, 58, 22, 0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();

  // 5. Detached parachute seeds already drifting upward-right in a gentle breeze
  const floatingSeeds = [
    { x: cx + 225, y: cy - 82, angle: -0.68, len: 52, pappus: 23 },
    { x: cx + 278, y: cy - 155, angle: -0.88, len: 48, pappus: 21 },
    { x: cx + 318, y: cy - 58, angle: -0.50, len: 46, pappus: 20 },
    { x: cx + 365, y: cy - 195, angle: -0.78, len: 44, pappus: 19 },
    { x: cx + 245, y: cy - 235, angle: -1.04, len: 45, pappus: 20 },
    { x: cx + 408, y: cy - 115, angle: -0.62, len: 42, pappus: 18 },
    { x: cx + 352, y: cy - 275, angle: -0.92, len: 38, pappus: 17 },
  ];

  for (const s of floatingSeeds) {
    drawDandelionSeed(s.x, s.y, s.angle, s.len, s.pappus, 0.96, true);
  }

  return canvas;
}
