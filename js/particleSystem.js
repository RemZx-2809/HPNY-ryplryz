/**
 * Smooth Continuous Drone-Swarm & Heart-Firework Text-Particle Engine
 *
 * Uses a pre-computed 32,768-color LUT + cached Canvas font rendering so full-color
 * portraits, golden New Year typography, and floral blooms run smoothly at 60 FPS,
 * while critically-damped spring physics with smoothstep pull ramp-in guarantee
 * zero jumps or stutter between scenes.
 */

export const PHASES = {
  FIREWORKS_INTRO: 'FIREWORKS_INTRO',
  HNY_FORM: 'HNY_FORM',
  HNY_HOLD: 'HNY_HOLD',
  FLOWER_BURST: 'FLOWER_BURST',
  FLOWER_FORM: 'FLOWER_FORM',
  FLOWER_HOLD: 'FLOWER_HOLD',
  PORTRAIT_FORM: 'PORTRAIT_FORM',
  PORTRAIT_HOLD: 'PORTRAIT_HOLD',
  FLY_OUT: 'FLY_OUT',
};

export const PHASE_META = {
  [PHASES.FIREWORKS_INTRO]: { label: 'จุดพลุหัวใจเปิดศักราช', short: 'พลุหัวใจ', scene: 'fireworks' },
  [PHASES.HNY_FORM]: { label: 'รวมตัวอักษร Happy New Year', short: '1. HNY', scene: 'hny' },
  [PHASES.HNY_HOLD]: { label: 'Happy New Year', short: '1. HNY', scene: 'hny' },
  [PHASES.FLOWER_BURST]: { label: 'ระเบิดเป็นดอกแดนดิไลออน', short: '2. แดนดิไลออน', scene: 'flower' },
  [PHASES.FLOWER_FORM]: { label: 'ก่อตัวเป็นดอกแดนดิไลออน', short: '2. แดนดิไลออน', scene: 'flower' },
  [PHASES.FLOWER_HOLD]: { label: 'ดอกแดนดิไลออน', short: '2. แดนดิไลออน', scene: 'flower' },
  [PHASES.PORTRAIT_FORM]: { label: 'ลมพัดปุยดอกไม้ลอยรวมเป็นภาพคน', short: '3. รูปคน', scene: 'portrait' },
  [PHASES.PORTRAIT_HOLD]: { label: 'ภาพบุคคลสีจากตัวอักษร', short: '3. รูปคน', scene: 'portrait' },
  [PHASES.FLY_OUT]: { label: 'บินออกรอบจอแล้ววนลูป', short: 'วนลูป', scene: 'fireworks' },
};

// Pre-built 15-bit RGB string lookup table (32 * 32 * 32 = 32,768 strings)
// Eliminates per-particle string allocations during 60fps full-color rendering.
const COLOR_LUT = new Array(32768);
for (let r5 = 0; r5 < 32; r5++) {
  const r8 = (r5 << 3) | (r5 >> 2);
  for (let g5 = 0; g5 < 32; g5++) {
    const g8 = (g5 << 3) | (g5 >> 2);
    for (let b5 = 0; b5 < 32; b5++) {
      const b8 = (b5 << 3) | (b5 >> 2);
      COLOR_LUT[(r5 << 10) | (g5 << 5) | b5] = `rgb(${r8},${g8},${b8})`;
    }
  }
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function randomPerimeter(width, height) {
  const R = Math.hypot(width, height) * 0.55;
  const a = Math.random() * Math.PI * 2;
  const r = R * (0.72 + Math.random() * 0.45);
  return {
    x: width * 0.5 + Math.cos(a) * r,
    y: height * 0.5 + Math.sin(a) * r,
  };
}

export class ParticleShowEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.callbacks = callbacks;

    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.cellSize = 6;

    this.count = 0;
    this.x = new Float32Array(0);
    this.y = new Float32Array(0);
    this.tx = new Float32Array(0);
    this.ty = new Float32Array(0);
    this.vx = new Float32Array(0);
    this.vy = new Float32Array(0);

    this.r = new Float32Array(0);
    this.g = new Float32Array(0);
    this.b = new Float32Array(0);
    this.tr = new Float32Array(0);
    this.tg = new Float32Array(0);
    this.tb = new Float32Array(0);

    this.alpha = new Float32Array(0);
    this.tAlpha = new Float32Array(0);
    this.delay = new Float32Array(0);
    this.speedFactor = new Float32Array(0);
    this.grav = new Float32Array(0);
    this.windPhase = new Float32Array(0);
    this.windGust = new Float32Array(0);

    this.chars = [];
    this.nextChars = [];

    this.fwGroup = new Uint8Array(0);
    this.active = new Uint8Array(0);
    this.launched = new Uint8Array(0);
    this.settled = new Uint8Array(0);
    this.drawOrder = new Uint32Array(0);

    this.formations = { hny: [], flower: [], portrait: [] };
    this.rockets = [];
    this.stars = [];

    this.phase = PHASES.FIREWORKS_INTRO;
    this.phaseTime = 0;
    this.totalTime = 0;
    this.windFromDandelion = false;
    this.paused = false;
    this.holdMultiplier = 1.0;
    this.mouseRepel = false;
    this.pointer = { x: -9999, y: -9999, active: false };

    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(cssWidth, cssHeight) {
    this.width = Math.max(320, cssWidth);
    this.height = Math.max(320, cssHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.initStars(90);
  }

  initStars(n) {
    this.stars = [];
    for (let i = 0; i < n; i++) {
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 0.6 + Math.random() * 1.1,
        a: 0.08 + Math.random() * 0.25,
        phase: Math.random() * 6.28,
      });
    }
  }

  allocatePool(needed) {
    if (needed <= this.count) return;
    const oldCount = this.count;
    const n = needed;

    const growFloat = (prev, initFn) => {
      const next = new Float32Array(n);
      next.set(prev);
      if (initFn) for (let i = oldCount; i < n; i++) next[i] = initFn(i);
      return next;
    };
    const growU8 = (prev, val = 0) => {
      const next = new Uint8Array(n);
      next.set(prev);
      if (val) next.fill(val, oldCount);
      return next;
    };

    this.x = growFloat(this.x);
    this.y = growFloat(this.y);
    this.tx = growFloat(this.tx);
    this.ty = growFloat(this.ty);
    this.vx = growFloat(this.vx);
    this.vy = growFloat(this.vy);

    this.r = growFloat(this.r, () => 255);
    this.g = growFloat(this.g, () => 210);
    this.b = growFloat(this.b, () => 180);
    this.tr = growFloat(this.tr, () => 255);
    this.tg = growFloat(this.tg, () => 210);
    this.tb = growFloat(this.tb, () => 180);

    this.alpha = growFloat(this.alpha, () => 0);
    this.tAlpha = growFloat(this.tAlpha, () => 0);
    this.delay = growFloat(this.delay, () => Math.random() * 0.35);
    this.speedFactor = growFloat(this.speedFactor, () => 0.88 + Math.random() * 0.26);
    this.grav = growFloat(this.grav, () => 14 + Math.random() * 12);
    this.windPhase = growFloat(this.windPhase, () => Math.random() * Math.PI * 2);
    this.windGust = growFloat(this.windGust, () => 0.72 + Math.random() * 0.65);

    this.fwGroup = growU8(this.fwGroup);
    this.active = growU8(this.active, 0);
    this.launched = growU8(this.launched, 0);
    this.settled = growU8(this.settled, 0);
    const nextOrder = new Uint32Array(n);
    for (let i = 0; i < n; i++) nextOrder[i] = i;
    this.drawOrder = nextOrder;

    const seedChars = ['★', '✦', 'H', 'P', 'N', 'Y', '2', '7'];
    for (let i = oldCount; i < n; i++) {
      const edge = randomPerimeter(this.width, this.height);
      this.x[i] = edge.x;
      this.y[i] = edge.y;
      this.tx[i] = edge.x;
      this.ty[i] = edge.y;
      this.chars[i] = seedChars[i % seedChars.length];
      this.nextChars[i] = this.chars[i];
      this.fwGroup[i] = i % 5;
    }

    this.count = n;
  }

  setFormations({ hny, flower, portrait }, cellSize = 6) {
    this.cellSize = cellSize;
    if (hny) this.formations.hny = hny;
    if (flower) this.formations.flower = flower;
    if (portrait) this.formations.portrait = portrait;

    const needed = Math.max(
      this.formations.hny.length,
      this.formations.flower.length,
      this.formations.portrait.length,
      3000
    );
    this.allocatePool(needed);

    if (this.phase === PHASES.HNY_FORM || this.phase === PHASES.HNY_HOLD) {
      this.assignTargets(this.formations.hny, false);
    } else if (this.phase === PHASES.FLOWER_FORM || this.phase === PHASES.FLOWER_HOLD) {
      this.assignTargets(this.formations.flower, false);
    } else if (this.phase === PHASES.PORTRAIT_FORM || this.phase === PHASES.PORTRAIT_HOLD) {
      this.assignTargets(this.formations.portrait, false);
    }
  }

  startShow(phase = PHASES.FIREWORKS_INTRO) {
    this.enterPhase(phase);
  }

  jumpToScene(sceneKey) {
    if (sceneKey === 'fireworks') {
      this.enterPhase(PHASES.FIREWORKS_INTRO);
    } else if (sceneKey === 'hny') {
      this.wakeDormantParticles();
      this.enterPhase(PHASES.HNY_FORM);
    } else if (sceneKey === 'flower') {
      this.wakeDormantParticles();
      this.enterPhase(PHASES.FLOWER_FORM);
    } else if (sceneKey === 'portrait') {
      const fromDandelion =
        this.phase === PHASES.FLOWER_HOLD || this.phase === PHASES.FLOWER_FORM;
      if (!fromDandelion) this.wakeDormantParticles();
      this.enterPhase(PHASES.PORTRAIT_FORM, { windFromDandelion: fromDandelion });
    }
  }

  wakeDormantParticles() {
    for (let i = 0; i < this.count; i++) {
      if (!this.launched[i] || this.alpha[i] < 0.05) {
        const edge = randomPerimeter(this.width, this.height);
        this.x[i] = edge.x;
        this.y[i] = edge.y;
        this.vx[i] = 0;
        this.vy[i] = 0;
        this.alpha[i] = 0.25;
        this.launched[i] = 1;
      }
    }
  }

  enterPhase(nextPhase, opts = {}) {
    const prevPhase = this.phase;
    this.phase = nextPhase;
    this.phaseTime = 0;

    if (typeof this.callbacks.onPhaseChange === 'function') {
      this.callbacks.onPhaseChange(nextPhase, PHASE_META[nextPhase]);
    }

    if (nextPhase === PHASES.FIREWORKS_INTRO) {
      this.windFromDandelion = false;
      this.setupFireworksIntro();
    } else if (nextPhase === PHASES.HNY_FORM) {
      this.windFromDandelion = false;
      this.assignTargets(this.formations.hny, true);
    } else if (nextPhase === PHASES.FLOWER_BURST) {
      this.windFromDandelion = false;
      this.triggerFlowerBurst();
    } else if (nextPhase === PHASES.FLOWER_FORM) {
      this.windFromDandelion = false;
      this.assignTargets(this.formations.flower, true);
    } else if (nextPhase === PHASES.PORTRAIT_FORM) {
      const useWind =
        opts.windFromDandelion !== undefined
          ? opts.windFromDandelion
          : prevPhase === PHASES.FLOWER_HOLD || prevPhase === PHASES.FLOWER_FORM;
      this.windFromDandelion = Boolean(useWind);
      if (this.windFromDandelion) {
        this.assignTargetsFromDandelionWind(this.formations.portrait);
      } else {
        this.assignTargets(this.formations.portrait, true);
      }
    } else if (nextPhase === PHASES.PORTRAIT_HOLD) {
      this.windFromDandelion = false;
    } else if (nextPhase === PHASES.FLY_OUT) {
      this.windFromDandelion = false;
      this.triggerFlyOut();
    }
  }

  setupFireworksIntro() {
    // 5 large heart firework rockets blooming grandly across the night sky
    const rocketDefs = [
      { delay: 0.0, sx: 0.22, tx: 0.22, ty: 0.36, tilt: -0.14, scale: 0.94, core: [255, 225, 236], rim: [255, 88, 146] },
      { delay: 0.36, sx: 0.78, tx: 0.78, ty: 0.35, tilt: 0.14, scale: 0.94, core: [255, 245, 210], rim: [255, 185, 82] },
      { delay: 0.74, sx: 0.50, tx: 0.50, ty: 0.43, tilt: 0.0, scale: 1.24, core: [255, 235, 240], rim: [255, 76, 132] },
      { delay: 1.12, sx: 0.34, tx: 0.34, ty: 0.58, tilt: 0.10, scale: 0.84, core: [255, 236, 224], rim: [255, 130, 175] },
      { delay: 1.44, sx: 0.66, tx: 0.66, ty: 0.57, tilt: -0.10, scale: 0.84, core: [255, 248, 220], rim: [255, 165, 110] },
    ];

    this.rockets = rocketDefs.map((d, id) => ({
      id,
      delay: d.delay,
      startX: d.sx * this.width,
      startY: this.height + 16,
      x: d.sx * this.width,
      y: this.height + 16,
      targetX: d.tx * this.width,
      targetY: d.ty * this.height,
      duration: 0.78,
      tilt: d.tilt,
      scale: d.scale,
      coreColor: d.core,
      rimColor: d.rim,
      exploded: false,
      trail: [],
    }));

    for (let i = 0; i < this.count; i++) {
      this.fwGroup[i] = i % this.rockets.length;
      this.launched[i] = 0;
      this.active[i] = 0;
      this.settled[i] = 0;
      this.vx[i] = 0;
      this.vy[i] = 0;
      this.alpha[i] = 0;
      this.tAlpha[i] = 0;
    }
  }

  detonateHeartRocket(rocket) {
    rocket.exploded = true;

    // Collect indices belonging to this heart rocket so angle parameter t spans [0, 2PI] evenly
    const groupIndices = [];
    for (let i = 0; i < this.count; i++) {
      if (this.fwGroup[i] === rocket.id) groupIndices.push(i);
    }
    if (!groupIndices.length) return;

    const drag = 2.55;
    const baseRadius = Math.min(this.width, this.height) * 0.245 * rocket.scale;
    const cosTilt = Math.cos(rocket.tilt);
    const sinTilt = Math.sin(rocket.tilt);

    const total = groupIndices.length;
    const outerCut = Math.floor(total * 0.56);
    const innerCut = Math.floor(total * 0.78);

    for (let k = 0; k < total; k++) {
      const i = groupIndices[k];
      this.launched[i] = 1;
      this.active[i] = 1;
      this.x[i] = rocket.x;
      this.y[i] = rocket.y;

      let t;
      let layerRadius;
      let isCore;

      if (k < outerCut) {
        // Primary crisp outer heart contour
        t = (k / outerCut) * Math.PI * 2 + (Math.random() - 0.5) * 0.03;
        layerRadius = 0.96 + Math.random() * 0.08;
        isCore = false;
      } else if (k < innerCut) {
        // Secondary inner glowing heart ring
        t = ((k - outerCut) / Math.max(1, innerCut - outerCut)) * Math.PI * 2 + (Math.random() - 0.5) * 0.04;
        layerRadius = 0.62 + Math.random() * 0.07;
        isCore = true;
      } else {
        // Soft shimmering sparkles inside the heart
        t = Math.random() * Math.PI * 2;
        layerRadius = 0.12 + Math.sqrt(Math.random()) * 0.72;
        isCore = Math.random() < 0.6;
      }

      // Parametric heart curve normalized to ~[-1, 1]
      const sinT = Math.sin(t);
      const hx = (16 * sinT * sinT * sinT) / 17;
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17;

      const rx = hx * cosTilt - hy * sinTilt;
      const ry = hx * sinTilt + hy * cosTilt;

      const speed = baseRadius * drag * layerRadius;
      this.vx[i] = rx * speed;
      this.vy[i] = ry * speed;

      const col = isCore ? rocket.coreColor : rocket.rimColor;
      this.r[i] = col[0];
      this.g[i] = col[1];
      this.b[i] = col[2];
      this.tr[i] = col[0];
      this.tg[i] = col[1];
      this.tb[i] = col[2];
      this.alpha[i] = 1;
      this.tAlpha[i] = 0.96;
    }
  }

  triggerFlyOut() {
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    for (let i = 0; i < this.count; i++) {
      this.settled[i] = 0;
      this.delay[i] = Math.random() * 0.32;
      const edge = randomPerimeter(this.width, this.height);
      this.tx[i] = edge.x;
      this.ty[i] = edge.y;
      const angle = Math.atan2(edge.y - cy, edge.x - cx);
      const speed = 70 + Math.random() * 140;
      this.vx[i] += Math.cos(angle) * speed;
      this.vy[i] += Math.sin(angle) * speed;
      this.tAlpha[i] = 0;
    }
  }

  assignTargets(targets, newTransition = true) {
    const list = targets || [];
    const targetLen = list.length;

    for (let i = 0; i < this.count; i++) {
      this.settled[i] = 0;
      if (newTransition) {
        this.delay[i] = Math.random() * 0.16;
        this.speedFactor[i] = 0.90 + Math.random() * 0.24;
      }

      if (i < targetLen) {
        const t = list[i];
        const wasDormant = !this.launched[i] || this.alpha[i] < 0.04;
        this.active[i] = 1;
        this.tx[i] = t.tx;
        this.ty[i] = t.ty;
        this.tr[i] = t.r;
        this.tg[i] = t.g;
        this.tb[i] = t.b;
        this.tAlpha[i] = 1;
        this.nextChars[i] = t.char;

        if (wasDormant) {
          const edge = randomPerimeter(this.width, this.height);
          this.x[i] = edge.x;
          this.y[i] = edge.y;
          this.vx[i] = (this.width * 0.5 - edge.x) * 0.25;
          this.vy[i] = (this.height * 0.5 - edge.y) * 0.25;
          this.alpha[i] = 0.05;
          this.launched[i] = 1;
        }
      } else {
        // Surplus particles disperse briefly and fade out quickly so old silhouettes never linger
        this.active[i] = 0;
        const edge = randomPerimeter(this.width, this.height);
        this.tx[i] = edge.x;
        this.ty[i] = edge.y;
        this.tAlpha[i] = 0;
        if (newTransition && this.alpha[i] > 0.04) {
          const angle = Math.random() * Math.PI * 2;
          const drift = 90 + Math.random() * 180;
          this.vx[i] += Math.cos(angle) * drift;
          this.vy[i] += Math.sin(angle) * drift;
        }
      }
    }

    this.sortDrawOrder();
  }

  assignTargetsFromDandelionWind(targets) {
    const list = targets || [];
    const targetLen = list.length;
    const cx = this.width * 0.45;
    const cy = this.height * 0.45;
    const radiusScale = Math.max(120, Math.min(this.width, this.height) * 0.34);

    // Collect currently visible dandelion seed indices so any extra portrait particles
    // emerge directly from the dandelion puffball rather than flying in from screen borders
    const donorIndices = [];
    for (let i = 0; i < this.count; i++) {
      if (this.active[i] && this.alpha[i] > 0.1) {
        donorIndices.push(i);
      }
    }

    for (let i = 0; i < this.count; i++) {
      this.settled[i] = 0;

      if (i < targetLen) {
        const t = list[i];
        const wasDormant = !this.launched[i] || this.alpha[i] < 0.04;

        if (wasDormant && donorIndices.length > 0) {
          const donor = donorIndices[i % donorIndices.length];
          this.x[i] = this.x[donor] + (Math.random() - 0.5) * 8;
          this.y[i] = this.y[donor] + (Math.random() - 0.5) * 8;
          this.r[i] = this.r[donor];
          this.g[i] = this.g[donor];
          this.b[i] = this.b[donor];
          this.chars[i] = this.chars[donor];
          this.alpha[i] = 0.06;
          this.launched[i] = 1;
        } else if (wasDormant) {
          this.x[i] = cx + (Math.random() - 0.5) * 40;
          this.y[i] = cy + (Math.random() - 0.5) * 40;
          this.alpha[i] = 0.06;
          this.launched[i] = 1;
        }

        this.active[i] = 1;
        this.vx[i] = 0;
        this.vy[i] = 0;
        this.tx[i] = t.tx;
        this.ty[i] = t.ty;
        this.tr[i] = t.r;
        this.tg[i] = t.g;
        this.tb[i] = t.b;
        this.tAlpha[i] = 1;
        this.nextChars[i] = t.char;
      } else {
        // Surplus dandelion seeds blow upward-right into the sky and fade naturally
        this.active[i] = 0;
        this.tAlpha[i] = 0;
      }

      const nx = (this.x[i] - cx) / radiusScale;
      const ny = (this.y[i] - cy) / radiusScale;
      const radial = Math.min(1.2, Math.hypot(nx, ny));
      const windSweep = Math.max(0, Math.min(1, (nx + 0.95) / 1.95));
      const coreHold = Math.max(0, 1 - radial) * 0.22;
      const stemHold = ny > 0.35 ? (ny - 0.35) * 0.25 : 0;

      this.delay[i] = Math.min(0.85, windSweep * 0.48 + coreHold + stemHold + Math.random() * 0.14);
      this.speedFactor[i] = 0.85 + Math.random() * 0.28;
      this.windPhase[i] = Math.random() * Math.PI * 2;
      this.windGust[i] = 0.78 + Math.random() * 0.55;
    }

    this.sortDrawOrder();
  }

  sortDrawOrder() {
    this.drawOrder.sort((a, b) => {
      const ka =
        (Math.min(31, (this.tr[a] + 4) >> 3) << 10) |
        (Math.min(31, (this.tg[a] + 4) >> 3) << 5) |
        Math.min(31, (this.tb[a] + 4) >> 3);
      const kb =
        (Math.min(31, (this.tr[b] + 4) >> 3) << 10) |
        (Math.min(31, (this.tg[b] + 4) >> 3) << 5) |
        Math.min(31, (this.tb[b] + 4) >> 3);
      return ka - kb;
    });
  }

  triggerFlowerBurst() {
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const baseImpulse = Math.min(this.width, this.height) * 0.72;

    for (let i = 0; i < this.count; i++) {
      if (!this.active[i]) continue;
      this.settled[i] = 0;
      const dx = this.x[i] - cx;
      const dy = this.y[i] - cy;
      const radialAngle = Math.atan2(dy, dx);
      // Mix strong random 360-deg burst with outward radial push so old text shatters completely
      const randomAngle = Math.random() * Math.PI * 2;
      const radialSpeed = baseImpulse * (0.25 + Math.random() * 0.65);
      const scatterSpeed = baseImpulse * (0.30 + Math.random() * 0.70);

      this.vx[i] = Math.cos(radialAngle) * radialSpeed + Math.cos(randomAngle) * scatterSpeed;
      this.vy[i] = Math.sin(radialAngle) * radialSpeed + Math.sin(randomAngle) * scatterSpeed;
      this.tr[i] = 255;
      this.tg[i] = 232 + Math.random() * 20;
      this.tb[i] = 185 + Math.random() * 55;
    }
  }

  update(rawDt) {
    if (this.paused) return;

    const dt = Math.min(rawDt, 0.04);
    this.phaseTime += dt;
    this.totalTime += dt;

    this.advanceStateMachine();

    if (this.phase === PHASES.FIREWORKS_INTRO) {
      this.updateFireworks(dt);
    } else if (this.phase === PHASES.FLOWER_BURST) {
      this.updateScatter(dt);
    } else if (this.phase === PHASES.PORTRAIT_FORM && this.windFromDandelion) {
      this.updateDandelionToPortrait(dt);
    } else if (this.phase === PHASES.FLY_OUT) {
      this.updateFlyOut(dt);
    } else {
      this.updateDroneSpring(dt);
    }
  }

  advanceStateMachine() {
    const hold = Math.max(0.4, this.holdMultiplier);

    switch (this.phase) {
      case PHASES.FIREWORKS_INTRO:
        if (this.phaseTime >= 3.85) this.enterPhase(PHASES.HNY_FORM);
        break;
      case PHASES.HNY_FORM:
        if (this.phaseTime >= 2.6) this.enterPhase(PHASES.HNY_HOLD);
        break;
      case PHASES.HNY_HOLD:
        if (this.phaseTime >= 4.2 * hold) this.enterPhase(PHASES.FLOWER_BURST);
        break;
      case PHASES.FLOWER_BURST:
        if (this.phaseTime >= 0.85) this.enterPhase(PHASES.FLOWER_FORM);
        break;
      case PHASES.FLOWER_FORM:
        if (this.phaseTime >= 2.5) this.enterPhase(PHASES.FLOWER_HOLD);
        break;
      case PHASES.FLOWER_HOLD:
        if (this.phaseTime >= 4.4 * hold) this.enterPhase(PHASES.PORTRAIT_FORM, { windFromDandelion: true });
        break;
      case PHASES.PORTRAIT_FORM:
        if (this.phaseTime >= (this.windFromDandelion ? 4.95 : 2.75)) {
          this.enterPhase(PHASES.PORTRAIT_HOLD);
        }
        break;
      case PHASES.PORTRAIT_HOLD:
        // Stay permanently on the portrait without dispersing or looping
        break;
      case PHASES.FLY_OUT:
        if (this.phaseTime >= 2.3) {
          if (typeof this.callbacks.onLoopComplete === 'function') {
            this.callbacks.onLoopComplete();
          }
          this.enterPhase(PHASES.FIREWORKS_INTRO);
        }
        break;
    }
  }

  updateFireworks(dt) {
    for (const rocket of this.rockets) {
      const elapsed = this.phaseTime - rocket.delay;
      if (elapsed < 0 || rocket.exploded) continue;

      const t = Math.min(1, elapsed / rocket.duration);
      const q = 1 - Math.pow(1 - t, 2.1);
      rocket.x = rocket.startX + (rocket.targetX - rocket.startX) * q;
      rocket.y = rocket.startY + (rocket.targetY - rocket.startY) * q;
      rocket.trail.push({ x: rocket.x, y: rocket.y, life: 1 });
      if (rocket.trail.length > 14) rocket.trail.shift();
      for (const node of rocket.trail) node.life -= dt * 2.8;

      if (t >= 1) this.detonateHeartRocket(rocket);
    }

    const drag = Math.exp(-2.55 * dt);
    for (let i = 0; i < this.count; i++) {
      if (!this.launched[i]) continue;
      this.vx[i] *= drag;
      this.vy[i] = (this.vy[i] + this.grav[i] * dt) * drag;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
    }
  }

  updateDandelionToPortrait(dt) {
    const surplusFadeRate = 1 - Math.exp(-3.6 * dt);
    const windBaseX = this.width * 0.90;
    const windBaseY = -this.height * 0.46;
    const swirlAmp = this.width * 0.24;
    const waveAmp = this.height * 0.24;

    for (let i = 0; i < this.count; i++) {
      const isActive = this.active[i] === 1;
      if (!isActive && this.alpha[i] < 0.015) continue;

      const d = this.delay[i];
      if (this.phaseTime < d) {
        // Attached dandelion seeds bend & quiver gently as the wind sweeps toward them
        const bend = 26 * this.windGust[i];
        const flutter = Math.sin(this.totalTime * 18 + this.windPhase[i]) * 16;
        this.x[i] += bend * dt;
        this.y[i] += (-8 + flutter) * dt;
        continue;
      }

      const flightAge = this.phaseTime - d;

      // Strong far-reaching wind gust carries seeds across the upper-right sky before arcing back
      const gustEnv = Math.exp(-1.15 * flightAge) * smoothstep(0, 0.12, flightAge);
      const wave = Math.sin(this.totalTime * 3.8 + this.y[i] * 0.009 + this.windPhase[i] * 0.55);
      const swirl = Math.cos(this.totalTime * 2.7 + this.x[i] * 0.007 - this.windPhase[i] * 0.45);

      const windAx = (windBaseX * this.windGust[i] + swirl * swirlAmp) * gustEnv;
      const windAy = (windBaseY * this.windGust[i] + wave * waveAmp) * gustEnv;

      if (!isActive) {
        // Surplus seeds continue drifting far off into the night sky and fade out
        const drag = Math.exp(-1.1 * dt);
        this.vx[i] = (this.vx[i] + windAx * dt) * drag;
        this.vy[i] = (this.vy[i] + windAy * dt) * drag;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
        this.alpha[i] += (0 - this.alpha[i]) * surplusFadeRate;
        continue;
      }

      // Smoothly transition color & character while soaring through the breeze
      const colorRate = 1 - Math.exp(-(1.2 + 5.0 * smoothstep(0.85, 2.55, flightAge)) * dt);
      this.r[i] += (this.tr[i] - this.r[i]) * colorRate;
      this.g[i] += (this.tg[i] - this.g[i]) * colorRate;
      this.b[i] += (this.tb[i] - this.b[i]) * colorRate;
      this.alpha[i] += (1 - this.alpha[i]) * (1 - Math.exp(-4.5 * dt));

      if (this.chars[i] !== this.nextChars[i] && flightAge > 0.75) {
        this.chars[i] = this.nextChars[i];
      }

      // Delay portrait pull until seeds have drifted far across the sky, then sweep smoothly in
      const springRamp = smoothstep(0.95, 2.55, flightAge);
      const stiffness = 24.5 * this.speedFactor[i] * springRamp;
      const damping = 1.12 + 8.6 * springRamp;
      const dampFactor = Math.exp(-damping * dt);

      const dx = this.tx[i] - this.x[i];
      const dy = this.ty[i] - this.y[i];

      this.vx[i] = (this.vx[i] + (windAx + dx * stiffness) * dt) * dampFactor;
      this.vy[i] = (this.vy[i] + (windAy + dy * stiffness) * dt) * dampFactor;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
    }
  }

  updateScatter(dt) {
    const drag = Math.exp(-2.1 * dt);
    const colorRate = 1 - Math.exp(-4.5 * dt);
    for (let i = 0; i < this.count; i++) {
      if (!this.active[i] && this.alpha[i] < 0.02) continue;
      this.vx[i] *= drag;
      this.vy[i] *= drag;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;

      this.r[i] += (this.tr[i] - this.r[i]) * colorRate;
      this.g[i] += (this.tg[i] - this.g[i]) * colorRate;
      this.b[i] += (this.tb[i] - this.b[i]) * colorRate;
      this.alpha[i] += (this.tAlpha[i] - this.alpha[i]) * colorRate;
    }
  }

  updateFlyOut(dt) {
    const colorRate = 1 - Math.exp(-2.2 * dt);
    for (let i = 0; i < this.count; i++) {
      if (this.alpha[i] < 0.015) continue;
      const ramp = smoothstep(this.delay[i], this.delay[i] + 0.7, this.phaseTime);
      const pull = 4.2 * ramp;
      const damp = Math.exp(-2.5 * dt);
      this.vx[i] = (this.vx[i] + (this.tx[i] - this.x[i]) * pull * dt) * damp;
      this.vy[i] = (this.vy[i] + (this.ty[i] - this.y[i]) * pull * dt) * damp;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.alpha[i] += (this.tAlpha[i] - this.alpha[i]) * colorRate;
    }
  }

  updateDroneSpring(dt) {
    const isForming =
      this.phase === PHASES.HNY_FORM ||
      this.phase === PHASES.FLOWER_FORM ||
      this.phase === PHASES.PORTRAIT_FORM;

    const colorRate = 1 - Math.exp(-5.8 * dt);
    const surplusFadeRate = 1 - Math.exp(-9.5 * dt);
    const hasPointer = this.mouseRepel && this.pointer.active;
    const px = this.pointer.x;
    const py = this.pointer.y;

    for (let i = 0; i < this.count; i++) {
      const isActive = this.active[i] === 1;
      if (!isActive && this.alpha[i] < 0.015) continue;

      // Smoothly interpolate color and opacity
      this.r[i] += (this.tr[i] - this.r[i]) * colorRate;
      this.g[i] += (this.tg[i] - this.g[i]) * colorRate;
      this.b[i] += (this.tb[i] - this.b[i]) * colorRate;
      this.alpha[i] += (this.tAlpha[i] - this.alpha[i]) * (isActive ? colorRate : surplusFadeRate);

      // Swap glyph silently mid-flight once moving toward new target
      if (isActive && this.chars[i] !== this.nextChars[i] && (!isForming || this.phaseTime > 0.35)) {
        this.chars[i] = this.nextChars[i];
      }

      if (!isActive) {
        // Surplus particles drift outward and fade rapidly so old shape vanishes cleanly
        const driftDamp = Math.exp(-1.8 * dt);
        this.vx[i] *= driftDamp;
        this.vy[i] *= driftDamp;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
        continue;
      }

      const dx = this.tx[i] - this.x[i];
      const dy = this.ty[i] - this.y[i];

      // Mouse interaction pushes nearby particles gently aside
      if (hasPointer) {
        const mdx = this.x[i] - px;
        const mdy = this.y[i] - py;
        const d2 = mdx * mdx + mdy * mdy;
        if (d2 > 1 && d2 < 6400) {
          this.settled[i] = 0;
          const d = Math.sqrt(d2);
          const push = ((80 - d) / 80) * 520;
          this.vx[i] += (mdx / d) * push * dt;
          this.vy[i] += (mdy / d) * push * dt;
        }
      }

      // C1-continuous critically-damped spring attraction:
      // Smoothstep ramps pull in rapidly (0.36s) so sparks curve out of scatter into the new shape with zero lingering ghosts.
      const ramp = isForming ? smoothstep(this.delay[i], this.delay[i] + 0.36, this.phaseTime) : 1;
      const stiffness = 24.0 * this.speedFactor[i] * ramp;
      const damping = isForming ? 2.6 + 7.0 * ramp : 9.6;
      const dampFactor = Math.exp(-damping * dt);

      this.vx[i] = (this.vx[i] + dx * stiffness * dt) * dampFactor;
      this.vy[i] = (this.vy[i] + dy * stiffness * dt) * dampFactor;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;

      if (!isForming && !this.settled[i] && Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25 && Math.abs(this.vx[i]) < 1.2 && Math.abs(this.vy[i]) < 1.2) {
        this.x[i] = this.tx[i];
        this.y[i] = this.ty[i];
        this.vx[i] = 0;
        this.vy[i] = 0;
        this.settled[i] = 1;
      }
    }
  }

  render() {
    const ctx = this.ctx;
    if (this.phase === PHASES.FIREWORKS_INTRO || this.phase === PHASES.FLOWER_BURST) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (this.phase === PHASES.PORTRAIT_FORM && this.windFromDandelion) {
      const clearAlpha = 0.34 + 0.66 * smoothstep(2.1, 3.6, this.phaseTime);
      ctx.fillStyle = `rgba(0, 0, 0, ${clearAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Background stars
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const tw = 0.55 + 0.45 * Math.sin(this.totalTime * 1.5 + s.phase);
      ctx.fillStyle = `rgba(220,224,235,${(s.a * tw).toFixed(2)})`;
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }

    if (this.phase === PHASES.FIREWORKS_INTRO) {
      this.renderRockets(ctx);
    }

    const fontSize = Math.max(6.5, this.cellSize + 1.4);
    ctx.font = `700 ${fontSize.toFixed(1)}px "Consolas", "Courier New", "Noto Sans Thai", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const W = this.width;
    const H = this.height;
    const isHnyHold = this.phase === PHASES.HNY_HOLD;
    const shimmerX = isHnyHold ? ((this.phaseTime * 360) % (W + 300)) - 150 : -9999;

    let lastAlphaBucket = -1;
    let lastColor = '';

    for (let k = 0; k < this.count; k++) {
      const i = this.drawOrder[k];
      const a = this.alpha[i];
      if (a < 0.03) continue;

      const px = this.x[i];
      const py = this.y[i];
      if (px < -16 || px > W + 16 || py < -16 || py > H + 16) continue;

      let rr = this.r[i];
      let gg = this.g[i];
      let bb = this.b[i];

      if (isHnyHold && this.active[i]) {
        const dist = Math.abs(px - shimmerX);
        if (dist < 72) {
          const boost = (1 - dist / 72) * 0.48;
          rr = rr + (255 - rr) * boost;
          gg = gg + (252 - gg) * boost;
          bb = bb + (238 - bb) * boost;
        }
      }

      const r5 = Math.max(0, Math.min(31, (rr + 4) >> 3));
      const g5 = Math.max(0, Math.min(31, (gg + 4) >> 3));
      const b5 = Math.max(0, Math.min(31, (bb + 4) >> 3));
      const colorStr = COLOR_LUT[(r5 << 10) | (g5 << 5) | b5];

      if (colorStr !== lastColor) {
        ctx.fillStyle = colorStr;
        lastColor = colorStr;
      }

      const aBucket = a >= 0.96 ? 20 : Math.max(1, (a * 20) | 0);
      if (aBucket !== lastAlphaBucket) {
        ctx.globalAlpha = aBucket / 20;
        lastAlphaBucket = aBucket;
      }

      ctx.fillText(this.chars[i], px, py);
    }

    ctx.globalAlpha = 1;
  }

  renderRockets(ctx) {
    for (const rocket of this.rockets) {
      if (rocket.exploded || this.phaseTime < rocket.delay) continue;
      for (let i = 0; i < rocket.trail.length; i++) {
        const node = rocket.trail[i];
        if (node.life <= 0) continue;
        ctx.fillStyle = `rgba(255,195,215,${(node.life * 0.7).toFixed(2)})`;
        ctx.fillRect(node.x - 1, node.y - 1, 2.5, 2.5);
      }
      ctx.fillStyle = '#fff5f8';
      ctx.fillRect(rocket.x - 2, rocket.y - 2, 4, 4);
    }
  }
}
