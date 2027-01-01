import { sampleSourceToTargets } from './imageSampler.js';
import { generateHappyNewYearCanvas, generateFlowerCanvas } from './sceneGenerators.js';
import { ParticleShowEngine, PHASES } from './particleSystem.js';

const STORAGE_KEY = 'hpny_particle_portrait_settings_v5';

const DEFAULT_CONFIG = {
  cellSize: 6,
  threshold: 16,
  contrast: 1.15,
  vignetteStrength: 0.15,
  invert: false,
  phrase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
  charMode: 'random',
  portraitColorMode: 'photo-color',
  hnyTop: 'HAPPY',
  hnyMain: 'NEW YEAR',
  hnyYear: String(new Date().getFullYear()),
  holdMultiplier: 1.0,
  mouseRepel: false,
};

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const SAMPLE_FILENAME = 'sample-portrait.jpg';

function normalizePortraitItem(item) {
  if (!item || !item.url) return null;
  let url = String(item.url);
  if (url.startsWith('/portraits/')) {
    url = `.${url}`;
  }
  const name = item.name || decodeURIComponent(url.split('/').pop() || 'portrait');
  return {
    name,
    url,
    isSample: Boolean(item.isSample) || name === SAMPLE_FILENAME,
  };
}

function normalizeManifest(data) {
  if (!data || !Array.isArray(data.portraits)) return null;
  const list = data.portraits.map(normalizePortraitItem).filter(Boolean);
  if (!list.length) return null;
  const userList = list.filter((p) => !p.isSample);
  const active = userList.length > 0 ? userList : list;
  return {
    hasUserPortraits: userList.length > 0,
    portraits: active,
  };
}

async function tryFetchJsonManifest(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return normalizeManifest(data);
  } catch {
    return null;
  }
}

async function tryFetchDirectoryListing() {
  try {
    const res = await fetch('./portraits/', { cache: 'no-store' });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return null;

    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const seen = new Set();
    const items = [];

    for (const anchor of doc.querySelectorAll('a[href]')) {
      const rawHref = (anchor.getAttribute('href') || '').split('?')[0].split('#')[0];
      const filePart = rawHref.replace(/\/+$/, '').split('/').pop();
      if (!filePart || !IMAGE_EXT_RE.test(filePart)) continue;
      let decodedName;
      try {
        decodedName = decodeURIComponent(filePart);
      } catch {
        decodedName = filePart;
      }
      if (seen.has(decodedName)) continue;
      seen.add(decodedName);
      items.push({
        name: decodedName,
        url: `./portraits/${encodeURIComponent(decodedName)}`,
        isSample: decodedName === SAMPLE_FILENAME,
      });
    }

    items.sort((a, b) => a.name.localeCompare(b.name, 'th'));
    return normalizeManifest({ portraits: items });
  } catch {
    return null;
  }
}

async function tryFetchGitHubPagesDirectory() {
  try {
    const host = window.location.hostname.toLowerCase();
    if (!host.endsWith('.github.io')) return null;

    const owner = host.slice(0, -'.github.io'.length);
    const segments = window.location.pathname.split('/').filter(Boolean);
    const repo = segments[0] || host;
    if (!owner || !repo) return null;

    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/portraits`;
    const res = await fetch(apiUrl, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;

    const entries = await res.json();
    if (!Array.isArray(entries)) return null;

    const items = entries
      .filter((entry) => entry && entry.type === 'file' && IMAGE_EXT_RE.test(entry.name || ''))
      .map((entry) => ({
        name: entry.name,
        url: `./portraits/${encodeURIComponent(entry.name)}`,
        isSample: entry.name === SAMPLE_FILENAME,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'th'));

    return normalizeManifest({ portraits: items });
  } catch {
    return null;
  }
}

async function fetchLiveFallbackManifest() {
  const dirManifest = await tryFetchDirectoryListing();
  if (dirManifest) return dirManifest;

  const ghManifest = await tryFetchGitHubPagesDirectory();
  if (ghManifest) return ghManifest;

  return null;
}

async function fetchPortraitsManifest() {
  const host = window.location.hostname;
  const isLocal =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '' ||
    /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);

  if (isLocal) {
    const apiManifest = await tryFetchJsonManifest('./api/portraits');
    if (apiManifest) return apiManifest;

    const dirManifest = await tryFetchDirectoryListing();
    if (dirManifest) return dirManifest;

    const staticManifest = await tryFetchJsonManifest('./portraits/portraits.json');
    if (staticManifest) return staticManifest;
  } else {
    for (const url of ['./portraits/portraits.json', './api/portraits']) {
      const manifest = await tryFetchJsonManifest(url);
      if (manifest) return manifest;
    }

    const liveManifest = await fetchLiveFallbackManifest();
    if (liveManifest) return liveManifest;
  }

  return {
    hasUserPortraits: false,
    portraits: [
      {
        name: SAMPLE_FILENAME,
        url: `./portraits/${SAMPLE_FILENAME}`,
        isSample: true,
      },
    ],
  };
}

function createFallbackPortraitCanvas() {
  const c = document.createElement('canvas');
  c.width = 600;
  c.height = 600;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(230, 220, 20, 300, 300, 260);
  g.addColorStop(0, '#ffe8d6');
  g.addColorStop(0.55, '#e898ac');
  g.addColorStop(1, '#222');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 600, 600);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(300, 300, 250, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

class AppController {
  constructor() {
    this.canvas = document.getElementById('stage');
    this.config = loadConfig();

    this.portraitList = [];
    this.portraitIndex = 0;
    this.loadedPortraitName = '';
    this.currentPortraitSource = null;
    this.localOverrideItem = null;

    this.hnyCanvas = null;
    this.flowerCanvas = generateFlowerCanvas();
    this.effectiveCellSize = this.config.cellSize;

    this.resampleTimer = null;
    this.lastFrameTime = performance.now();

    this.engine = new ParticleShowEngine(this.canvas, {
      onPhaseChange: (phase, meta) => this.handlePhaseChange(phase, meta),
      onLoopComplete: () => this.handleLoopComplete(),
    });

    this.bindUI();
    this.syncControlsFromConfig();
    this.applyEngineSettings();
  }

  async init() {
    await this.refreshPortraitList(true);
    this.rebuildProceduralScenes();
    this.rebuildAllFormations();
    this.engine.startShow(PHASES.FIREWORKS_INTRO);

    window.addEventListener('resize', () => {
      clearTimeout(this.resampleTimer);
      this.resampleTimer = setTimeout(() => {
        this.engine.resize(window.innerWidth, window.innerHeight);
        this.rebuildAllFormations();
      }, 160);
    });

    requestAnimationFrame((t) => this.frame(t));
  }

  frame(now) {
    const dt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    this.engine.update(dt);
    this.engine.render();
    requestAnimationFrame((t) => this.frame(t));
  }

  renderPortraitSelectOptions() {
    const select = document.getElementById('select-portrait');
    if (!select) return;
    select.innerHTML = '';

    this.portraitList.forEach((item, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = item.isSample ? `${item.name} (ตัวอย่าง)` : item.name;
      select.appendChild(opt);
    });

    if (this.localOverrideItem) {
      const opt = document.createElement('option');
      opt.value = 'local';
      opt.textContent = `${this.localOverrideItem.name} (ชั่วคราว)`;
      select.appendChild(opt);
      select.value = 'local';
      return;
    }

    if (this.portraitIndex >= this.portraitList.length) {
      this.portraitIndex = 0;
    }
    select.value = String(this.portraitIndex);
  }

  async refreshPortraitList(loadActive = false) {
    const data = await fetchPortraitsManifest();
    this.portraitList = data.portraits || [];
    this.renderPortraitSelectOptions();

    if (this.localOverrideItem) return;

    if (loadActive || !this.currentPortraitSource) {
      await this.loadPortraitByIndex(this.portraitIndex);
    }
  }

  async tryLoadFirstValid(list, startIndex = 0) {
    if (!list.length) return false;
    const total = list.length;
    const startIdx = ((startIndex % total) + total) % total;

    for (let offset = 0; offset < total; offset++) {
      const idx = (startIdx + offset) % total;
      const item = list[idx];
      try {
        const sep = item.url.includes('?') ? '&' : '?';
        this.currentPortraitSource = await loadImage(`${item.url}${sep}t=${Date.now()}`);
        this.portraitIndex = idx;
        this.loadedPortraitName = item.name;
        const select = document.getElementById('select-portrait');
        if (select && !this.localOverrideItem) {
          select.value = String(idx);
        }
        return true;
      } catch {
        // Try next available portrait in manifest
      }
    }
    return false;
  }

  async loadPortraitByIndex(index) {
    if (await this.tryLoadFirstValid(this.portraitList, index)) {
      return;
    }

    // If cached/static portraits.json is stale after replacing files, try live discovery
    const liveManifest = await fetchLiveFallbackManifest();
    if (liveManifest && Array.isArray(liveManifest.portraits) && liveManifest.portraits.length) {
      this.portraitList = liveManifest.portraits;
      this.portraitIndex = 0;
      this.renderPortraitSelectOptions();
      if (await this.tryLoadFirstValid(this.portraitList, 0)) {
        return;
      }
    }

    console.warn('Failed to load portraits from portraits/; using fallback.');
    this.currentPortraitSource = createFallbackPortraitCanvas();
    this.loadedPortraitName = '';
  }

  rebuildProceduralScenes() {
    this.hnyCanvas = generateHappyNewYearCanvas({
      topLine: this.config.hnyTop || 'HAPPY',
      mainLine: this.config.hnyMain || 'NEW YEAR',
      yearText: this.config.hnyYear || String(new Date().getFullYear()),
    });
  }

  rebuildAllFormations() {
    const vw = this.engine.width;
    const vh = this.engine.height;
    const sharedOpts = {
      viewportWidth: vw,
      viewportHeight: vh,
      cellSize: this.config.cellSize,
      charMode: this.config.charMode,
      phrase: this.config.phrase,
    };

    const hnySampled = sampleSourceToTargets(this.hnyCanvas, {
      ...sharedOpts,
      maxParticles: 9000,
      threshold: 28,
      contrast: 1.2,
      colorMode: 'photo-color',
      fitFractionW: 0.82,
      fitFractionH: 0.70,
      shuffleSeed: 101,
    });

    const flowerSampled = sampleSourceToTargets(this.flowerCanvas, {
      ...sharedOpts,
      maxParticles: 9500,
      threshold: 22,
      contrast: 1.12,
      colorMode: 'photo-color',
      fitFractionW: 0.80,
      fitFractionH: 0.80,
      shuffleSeed: 202,
    });

    const portraitSource = this.currentPortraitSource || createFallbackPortraitCanvas();
    const portraitSampled = sampleSourceToTargets(portraitSource, {
      ...sharedOpts,
      maxParticles: 11000,
      threshold: this.config.threshold,
      contrast: this.config.contrast,
      vignetteStrength: this.config.vignetteStrength,
      invert: this.config.invert,
      colorMode: this.config.portraitColorMode,
      fitFractionW: 0.80,
      fitFractionH: 0.84,
      shuffleSeed: 303,
    });

    this.effectiveCellSize = Math.min(
      hnySampled.cellSize,
      flowerSampled.cellSize,
      portraitSampled.cellSize
    );

    this.engine.setFormations(
      {
        hny: hnySampled.targets,
        flower: flowerSampled.targets,
        portrait: portraitSampled.targets,
      },
      this.effectiveCellSize
    );

    const statEl = document.getElementById('particle-count-info');
    if (statEl) {
      statEl.textContent = `CELL ${this.effectiveCellSize}px · HNY ${hnySampled.targets.length} · Dandelion ${flowerSampled.targets.length} · Portrait ${portraitSampled.targets.length}`;
    }
  }

  scheduleResample(rebuildHny = false) {
    saveConfig(this.config);
    this.applyEngineSettings();
    clearTimeout(this.resampleTimer);
    this.resampleTimer = setTimeout(() => {
      if (rebuildHny) this.rebuildProceduralScenes();
      this.rebuildAllFormations();
    }, 65);
  }

  applyEngineSettings() {
    this.engine.holdMultiplier = this.config.holdMultiplier;
    this.engine.mouseRepel = this.config.mouseRepel;
  }

  handlePhaseChange(phase, meta) {
    const status = document.getElementById('phase-status');
    if (status && meta) status.textContent = `${meta.short} · ${meta.label}`;

    document.querySelectorAll('.chip').forEach((btn) => {
      btn.classList.toggle('active', meta && btn.dataset.scene === meta.scene);
    });
  }

  async handleLoopComplete() {
    if (this.localOverrideItem) return;
    const prevListSignature = this.portraitList.map((p) => p.name).join('|');
    await this.refreshPortraitList(false);
    const nextListSignature = this.portraitList.map((p) => p.name).join('|');

    // Only reload & resample if portrait list changed or there are multiple photos to cycle
    if (this.portraitList.length > 1) {
      await this.loadPortraitByIndex(this.portraitIndex + 1);
      this.rebuildAllFormations();
    } else if (prevListSignature !== nextListSignature && this.portraitList.length === 1) {
      await this.loadPortraitByIndex(0);
      this.rebuildAllFormations();
    }
  }

  async handleLocalFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const img = await loadImage(ev.target.result);
        this.localOverrideItem = { name: file.name, isSample: false };
        this.currentPortraitSource = img;
        await this.refreshPortraitList(false);
        this.rebuildAllFormations();
        this.engine.jumpToScene('portrait');
      } catch (err) {
        console.error(err);
      }
    };
    reader.readAsDataURL(file);
  }

  bindUI() {
    document.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine.jumpToScene(btn.dataset.scene);
      });
    });

    const btnPlayPause = document.getElementById('btn-play-pause');
    const togglePause = () => {
      this.engine.paused = !this.engine.paused;
      if (btnPlayPause) btnPlayPause.textContent = this.engine.paused ? '▶' : '❚❚';
    };
    btnPlayPause?.addEventListener('click', togglePause);

    const toggleFullscreen = () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    };
    document.getElementById('btn-fullscreen')?.addEventListener('click', toggleFullscreen);

    const panel = document.getElementById('control-panel');
    document.getElementById('btn-toggle-panel')?.addEventListener('click', () => {
      panel?.classList.toggle('hidden');
    });
    document.getElementById('btn-close-panel')?.addEventListener('click', () => {
      panel?.classList.add('hidden');
    });

    document.getElementById('select-portrait').addEventListener('change', async (e) => {
      const val = e.target.value;
      if (val === 'local') return;
      this.localOverrideItem = null;
      await this.loadPortraitByIndex(Number(val));
      this.rebuildAllFormations();
      this.engine.jumpToScene('portrait');
    });

    document.getElementById('btn-refresh-portraits').addEventListener('click', async () => {
      this.localOverrideItem = null;
      await this.refreshPortraitList(true);
      this.rebuildAllFormations();
    });

    document.getElementById('input-local-file').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) this.handleLocalFile(file);
    });

    const bindRange = (id, valId, key, formatFn, rebuildHny = false) => {
      const el = document.getElementById(id);
      const valEl = document.getElementById(valId);
      el.addEventListener('input', () => {
        this.config[key] = Number(el.value);
        valEl.textContent = formatFn(this.config[key]);
        this.scheduleResample(rebuildHny);
      });
    };

    bindRange('range-cell-size', 'val-cell-size', 'cellSize', (v) => `${v} px`);
    bindRange('range-threshold', 'val-threshold', 'threshold', (v) => String(v));
    bindRange('range-contrast', 'val-contrast', 'contrast', (v) => v.toFixed(2));
    bindRange('range-vignette', 'val-vignette', 'vignetteStrength', (v) => v.toFixed(2));
    bindRange('range-hold-mult', 'val-hold-mult', 'holdMultiplier', (v) => `${v.toFixed(1)}x`);

    document.getElementById('chk-invert').addEventListener('change', (e) => {
      this.config.invert = e.target.checked;
      this.scheduleResample();
    });

    document.getElementById('input-phrase').addEventListener('input', (e) => {
      this.config.phrase = e.target.value;
      this.scheduleResample();
    });

    document.getElementById('select-char-mode').addEventListener('change', (e) => {
      this.config.charMode = e.target.value;
      this.scheduleResample();
    });

    document.getElementById('select-portrait-color').addEventListener('change', (e) => {
      this.config.portraitColorMode = e.target.value;
      this.scheduleResample();
    });

    ['input-hny-top', 'input-hny-main', 'input-hny-year'].forEach((id, idx) => {
      const key = ['hnyTop', 'hnyMain', 'hnyYear'][idx];
      document.getElementById(id).addEventListener('input', (e) => {
        this.config[key] = e.target.value;
        this.scheduleResample(true);
      });
    });

    document.getElementById('chk-mouse-repel').addEventListener('change', (e) => {
      this.config.mouseRepel = e.target.checked;
      saveConfig(this.config);
      this.applyEngineSettings();
    });

    document.getElementById('btn-reset-settings').addEventListener('click', () => {
      this.config = { ...DEFAULT_CONFIG };
      saveConfig(this.config);
      this.syncControlsFromConfig();
      this.applyEngineSettings();
      this.rebuildProceduralScenes();
      this.rebuildAllFormations();
    });

    this.canvas.addEventListener('mousemove', (e) => {
      this.engine.pointer.x = e.clientX;
      this.engine.pointer.y = e.clientY;
      this.engine.pointer.active = true;
    });
    this.canvas.addEventListener('mouseleave', () => {
      this.engine.pointer.active = false;
    });

    const dropOverlay = document.getElementById('drop-overlay');
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth++;
      dropOverlay.classList.remove('hidden');
    });
    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropOverlay.classList.add('hidden');
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      dropOverlay.classList.add('hidden');
      const file = e.dataTransfer?.files?.[0];
      if (file) this.handleLocalFile(file);
    });

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePause();
      } else if (e.key === 'h' || e.key === 'H') {
        panel?.classList.toggle('hidden');
      } else if (e.key === 'r' || e.key === 'R') {
        this.engine.jumpToScene('fireworks');
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === '1') {
        this.engine.jumpToScene('hny');
      } else if (e.key === '2') {
        this.engine.jumpToScene('flower');
      } else if (e.key === '3') {
        this.engine.jumpToScene('portrait');
      } else if (e.key === '0') {
        this.engine.jumpToScene('fireworks');
      }
    });
  }

  syncControlsFromConfig() {
    document.getElementById('range-cell-size').value = String(this.config.cellSize);
    document.getElementById('val-cell-size').textContent = `${this.config.cellSize} px`;

    document.getElementById('range-threshold').value = String(this.config.threshold);
    document.getElementById('val-threshold').textContent = String(this.config.threshold);

    document.getElementById('range-contrast').value = String(this.config.contrast);
    document.getElementById('val-contrast').textContent = this.config.contrast.toFixed(2);

    document.getElementById('range-vignette').value = String(this.config.vignetteStrength);
    document.getElementById('val-vignette').textContent = this.config.vignetteStrength.toFixed(2);

    document.getElementById('chk-invert').checked = Boolean(this.config.invert);
    document.getElementById('input-phrase').value = this.config.phrase;
    document.getElementById('select-char-mode').value = this.config.charMode;
    document.getElementById('select-portrait-color').value = this.config.portraitColorMode;

    document.getElementById('input-hny-top').value = this.config.hnyTop;
    document.getElementById('input-hny-main').value = this.config.hnyMain;
    document.getElementById('input-hny-year').value = this.config.hnyYear;

    document.getElementById('range-hold-mult').value = String(this.config.holdMultiplier);
    document.getElementById('val-hold-mult').textContent = `${this.config.holdMultiplier.toFixed(1)}x`;

    document.getElementById('chk-mouse-repel').checked = Boolean(this.config.mouseRepel);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new AppController();
  app.init();
});
