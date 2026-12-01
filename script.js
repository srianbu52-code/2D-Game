/**
 * Compass Bellows — Core Application & Main Menu Controller
 * ---------------------------------------------------------------------------
 * Handles canvas scaling, asset loading, animated nautical ocean-map backdrop,
 * interactive main menu navigation, modal panels, and Sound ON/OFF state.
 * Gameplay logic is intentionally omitted at this stage.
 */

(() => {
  "use strict";

  /**
   * Central configuration for the game viewport and asset folders.
   */
  const CONFIG = Object.freeze({
    title: "Compass Bellows",
    logicalWidth: 1280,
    logicalHeight: 720,
    storageKeys: {
      soundEnabled: "compassBellows.soundEnabled",
    },
    assetPaths: {
      images: "assets/images/",
      sprites: "assets/sprites/",
      sfx: "assets/sfx/",
    },
  });

  /**
   * Placeholder asset manifest.
   * Add relative paths under each category when assets are introduced.
   */
  const ASSET_MANIFEST = Object.freeze({
    images: [],
    sprites: [],
    sfx: [],
  });

  /**
   * High-level lifecycle states for the game shell.
   */
  const GameState = Object.freeze({
    BOOT: "boot",
    LOADING: "loading",
    MENU: "menu",
  });

  /**
   * Manages UI sound state (ON/OFF) and lightweight Web Audio chimes.
   */
  class SoundManager {
    constructor() {
      this.enabled = this.loadSavedPreference();
      this.audioCtx = null;
    }

    loadSavedPreference() {
      try {
        const raw = window.localStorage.getItem(CONFIG.storageKeys.soundEnabled);
        return raw === null ? true : raw === "true";
      } catch {
        return true;
      }
    }

    savePreference() {
      try {
        window.localStorage.setItem(CONFIG.storageKeys.soundEnabled, String(this.enabled));
      } catch {
        // Ignore storage errors in restricted browser contexts.
      }
    }

    ensureContext() {
      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.audioCtx = new AudioCtx();
        }
      }
      if (this.audioCtx && this.audioCtx.state === "suspended") {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    }

    setEnabled(nextValue) {
      this.enabled = Boolean(nextValue);
      this.savePreference();
      if (this.enabled) {
        this.playToggleOn();
      }
      return this.enabled;
    }

    toggle() {
      return this.setEnabled(!this.enabled);
    }

    playTone(frequency, duration, type = "sine", volume = 0.06, slideTo = null) {
      if (!this.enabled) {
        return;
      }
      const ctx = this.ensureContext();
      if (!ctx) {
        return;
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(frequency, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playHover() {
      this.playTone(520, 0.055, "triangle", 0.025, 620);
    }

    playClick() {
      this.playTone(380, 0.09, "triangle", 0.055, 560);
    }

    playClose() {
      this.playTone(420, 0.08, "sine", 0.04, 290);
    }

    playToggleOn() {
      this.playTone(440, 0.08, "triangle", 0.05, 660);
    }
  }

  /**
   * Procedural ocean chart & vintage navigation renderer for the 2D canvas.
   */
  class OceanMapRenderer {
    constructor(ctx) {
      this.ctx = ctx;
      this.width = CONFIG.logicalWidth;
      this.height = CONFIG.logicalHeight;
      this.particles = this.createParticles(36);
      this.islands = this.createIslandPolygons();
      this.routePoints = [
        { x: 118, y: 540 },
        { x: 265, y: 465 },
        { x: 430, y: 515 },
        { x: 640, y: 360 },
        { x: 860, y: 265 },
        { x: 1030, y: 315 },
        { x: 1165, y: 190 },
      ];
    }

    createParticles(count) {
      const items = [];
      for (let i = 0; i < count; i += 1) {
        items.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          radius: 0.9 + Math.random() * 1.8,
          speedX: 6 + Math.random() * 14,
          speedY: -2 + Math.random() * 4,
          alpha: 0.14 + Math.random() * 0.34,
          warm: i % 4 === 0,
        });
      }
      return items;
    }

    createIslandPolygons() {
      return [
        // Northwest Archipelago
        [
          [75, 115], [140, 92], [215, 108], [248, 152],
          [205, 198], [146, 206], [88, 178],
        ],
        [
          [265, 170], [308, 158], [326, 188], [295, 212], [262, 195],
        ],
        // Southwest Reef Coast
        [
          [60, 560], [135, 525], [210, 565], [245, 635],
          [175, 678], [85, 665], [45, 615],
        ],
        // Eastern Crescent Atoll
        [
          [1010, 125], [1095, 96], [1185, 122], [1222, 185],
          [1175, 240], [1100, 218], [1040, 176],
        ],
        // Southeast Shoals
        [
          [945, 520], [1035, 495], [1115, 535], [1148, 602],
          [1065, 646], [965, 622], [925, 570],
        ],
      ];
    }

    update(dt) {
      for (const p of this.particles) {
        p.x += p.speedX * dt;
        p.y += p.speedY * dt;

        if (p.x > this.width + 12) {
          p.x = -12;
          p.y = Math.random() * this.height;
        }
        if (p.y < -12) {
          p.y = this.height + 12;
        } else if (p.y > this.height + 12) {
          p.y = -12;
        }
      }
    }

    render(timeSeconds, reduceMotion = false) {
      const ctx = this.ctx;
      if (!ctx) {
        return;
      }

      const t = reduceMotion ? 0 : timeSeconds;

      this.drawOceanBase();
      this.drawCartographyGrid();
      this.drawRhumbLines(240, 210);
      this.drawRhumbLines(1020, 490);
      this.drawAnimatedWaves(t);
      this.drawIslands();
      this.drawVoyageRoute(t);
      this.drawWatermarkCompass(t);
      this.drawParticles();
    }

    drawOceanBase() {
      const ctx = this.ctx;
      const radial = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.45,
        80,
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.72
      );
      radial.addColorStop(0, "#123861");
      radial.addColorStop(0.5, "#09213c");
      radial.addColorStop(1, "#040f1d");

      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    drawCartographyGrid() {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(99, 197, 218, 0.08)";
      ctx.lineWidth = 1;

      const step = 80;
      for (let x = step; x < this.width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.height);
        ctx.stroke();
      }
      for (let y = step; y < this.height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.width, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawRhumbLines(originX, originY) {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(212, 169, 98, 0.08)";
      ctx.lineWidth = 1;

      const rays = 16;
      const radius = 1400;
      for (let i = 0; i < rays; i += 1) {
        const angle = (i / rays) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(originX + Math.cos(angle) * radius, originY + Math.sin(angle) * radius);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(originX, originY, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawAnimatedWaves(t) {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(116, 206, 228, 0.09)";
      ctx.lineWidth = 1.4;

      const rows = 7;
      for (let r = 0; r < rows; r += 1) {
        const baseY = 95 + r * 92;
        const phase = r * 0.9 + t * 0.65;
        ctx.beginPath();
        for (let x = 0; x <= this.width; x += 24) {
          const y = baseY + Math.sin(x * 0.0085 + phase) * 8 + Math.cos(x * 0.004 - t * 0.4) * 4;
          if (x === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    drawIslands() {
      const ctx = this.ctx;
      ctx.save();

      for (const poly of this.islands) {
        // Outer bathymetric shelf halo
        ctx.beginPath();
        poly.forEach(([x, y], idx) => {
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();

        ctx.lineWidth = 14;
        ctx.strokeStyle = "rgba(99, 197, 218, 0.06)";
        ctx.stroke();

        // Landmass silhouette
        ctx.fillStyle = "rgba(18, 45, 72, 0.86)";
        ctx.fill();

        // Vintage ink shoreline
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = "rgba(212, 169, 98, 0.34)";
        ctx.stroke();
      }

      ctx.restore();
    }

    drawVoyageRoute(t) {
      const ctx = this.ctx;
      const pts = this.routePoints;
      ctx.save();

      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -t * 16;
      ctx.strokeStyle = "rgba(240, 207, 139, 0.32)";
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      pts.forEach((pt, idx) => {
        if (idx === 0) {
          ctx.moveTo(pt.x, pt.y);
        } else {
          const prev = pts[idx - 1];
          const midX = (prev.x + pt.x) / 2;
          const midY = (prev.y + pt.y) / 2 - 18;
          ctx.quadraticCurveTo(midX, midY, pt.x, pt.y);
        }
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Waypoint markers
      pts.forEach((pt, idx) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, idx === 0 || idx === pts.length - 1 ? 5 : 3.2, 0, Math.PI * 2);
        ctx.fillStyle = idx === pts.length - 1 ? "rgba(227, 123, 66, 0.72)" : "rgba(212, 169, 98, 0.55)";
        ctx.fill();
      });

      ctx.restore();
    }

    drawWatermarkCompass(t) {
      const ctx = this.ctx;
      const cx = this.width * 0.5;
      const cy = this.height * 0.5;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.03);

      ctx.strokeStyle = "rgba(212, 169, 98, 0.1)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 270, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 250, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 36; i += 1) {
        const angle = (i / 36) * Math.PI * 2;
        const inner = i % 3 === 0 ? 236 : 244;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
        ctx.lineTo(Math.cos(angle) * 252, Math.sin(angle) * 252);
        ctx.stroke();
      }

      ctx.restore();
    }

    drawParticles() {
      const ctx = this.ctx;
      ctx.save();
      for (const p of this.particles) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = p.warm
          ? `rgba(240, 207, 139, ${p.alpha})`
          : `rgba(128, 214, 232, ${p.alpha})`;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /**
   * Main application controller for Compass Bellows.
   */
  class CompassBellowsApp {
    constructor() {
      this.state = GameState.BOOT;
      this.elements = this.queryElements();
      this.ctx = this.elements.canvas.getContext("2d");

      this.sound = new SoundManager();
      this.mapRenderer = new OceanMapRenderer(this.ctx);

      this.assets = {
        images: new Map(),
        sprites: new Map(),
        sfx: new Map(),
      };

      this.activeModal = null;
      this.lastOpener = null;
      this.rafId = null;
      this.lastFrameTime = 0;
      this.reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

      this.handleResize = this.handleResize.bind(this);
      this.handleKeyDown = this.handleKeyDown.bind(this);
      this.tick = this.tick.bind(this);
    }

    /**
     * Collect and validate required DOM elements.
     */
    queryElements() {
      const container = document.getElementById("game-container");
      const canvas = document.getElementById("game-canvas");
      const loadingScreen = document.getElementById("loading-screen");
      const loadingStatus = document.getElementById("loading-status");
      const loadingPercent = document.getElementById("loading-percent");
      const progressFill = document.getElementById("progress-fill");
      const progressTrack = document.querySelector(".progress-track");

      const mainMenu = document.getElementById("main-menu");
      const playBtn = document.getElementById("btn-play");
      const instructionsBtn = document.getElementById("btn-instructions");
      const settingsBtn = document.getElementById("btn-settings");
      const creditsBtn = document.getElementById("btn-credits");

      const quickSoundBtn = document.getElementById("quick-sound-btn");
      const quickSoundLabel = document.getElementById("quick-sound-label");
      const settingsSoundToggle = document.getElementById("settings-sound-toggle");
      const settingsSoundText = document.getElementById("settings-sound-text");

      const modals = {
        play: document.getElementById("play-staging"),
        instructions: document.getElementById("modal-instructions"),
        settings: document.getElementById("modal-settings"),
        credits: document.getElementById("modal-credits"),
      };

      if (!container || !canvas || !loadingScreen || !mainMenu) {
        throw new Error("Required game container or menu elements are missing from index.html.");
      }

      return {
        container,
        canvas,
        loadingScreen,
        loadingStatus,
        loadingPercent,
        progressFill,
        progressTrack,
        mainMenu,
        playBtn,
        instructionsBtn,
        settingsBtn,
        creditsBtn,
        quickSoundBtn,
        quickSoundLabel,
        settingsSoundToggle,
        settingsSoundText,
        modals,
      };
    }

    /**
     * Boot the shell, attach responsive and menu listeners, and run loading.
     */
    async init() {
      this.state = GameState.LOADING;
      this.configureCanvas();
      this.syncSoundUI();
      this.bindEvents();
      this.startBackdropLoop();

      window.addEventListener("resize", this.handleResize);
      window.addEventListener("keydown", this.handleKeyDown);

      await this.runLoadingSequence();

      this.state = GameState.MENU;
      this.showMainMenu();
    }

    /**
     * Wire up all interactive main menu buttons, sound toggles, and modal controls.
     */
    bindEvents() {
      const {
        playBtn,
        instructionsBtn,
        settingsBtn,
        creditsBtn,
        quickSoundBtn,
        settingsSoundToggle,
        modals,
      } = this.elements;

      const menuButtons = [playBtn, instructionsBtn, settingsBtn, creditsBtn].filter(Boolean);
      menuButtons.forEach((btn) => {
        btn.addEventListener("mouseenter", () => this.sound.playHover());
      });

      if (playBtn) {
        playBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.openModal("play", playBtn);
        });
      }

      if (instructionsBtn) {
        instructionsBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.openModal("instructions", instructionsBtn);
        });
      }

      if (settingsBtn) {
        settingsBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.openModal("settings", settingsBtn);
        });
      }

      if (creditsBtn) {
        creditsBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.openModal("credits", creditsBtn);
        });
      }

      const handleSoundToggle = () => {
        this.sound.toggle();
        this.syncSoundUI();
        if (!this.sound.enabled) {
          // Visual feedback already updated; muted state produces no tone.
        }
      };

      if (quickSoundBtn) {
        quickSoundBtn.addEventListener("click", handleSoundToggle);
      }

      if (settingsSoundToggle) {
        settingsSoundToggle.addEventListener("click", handleSoundToggle);
      }

      // Close modal buttons & backdrop click
      Object.values(modals).forEach((modalEl) => {
        if (!modalEl) return;

        modalEl.addEventListener("click", (event) => {
          if (event.target === modalEl || event.target.closest("[data-close-modal]")) {
            this.sound.playClose();
            this.closeActiveModal();
          }
        });
      });
    }

    /**
     * Synchronize Sound ON/OFF UI between Settings toggle and Quick Sound pill.
     */
    syncSoundUI() {
      const isOn = this.sound.enabled;
      const { quickSoundBtn, quickSoundLabel, settingsSoundToggle, settingsSoundText } =
        this.elements;

      if (quickSoundBtn) {
        quickSoundBtn.classList.toggle("is-muted", !isOn);
        quickSoundBtn.setAttribute("aria-pressed", String(isOn));
      }
      if (quickSoundLabel) {
        quickSoundLabel.textContent = isOn ? "Sound: ON" : "Sound: OFF";
      }
      if (settingsSoundToggle) {
        settingsSoundToggle.classList.toggle("is-on", isOn);
        settingsSoundToggle.setAttribute("aria-checked", String(isOn));
      }
      if (settingsSoundText) {
        settingsSoundText.textContent = isOn ? "ON" : "OFF";
      }
    }

    /**
     * Open one of the nautical menu overlays ('play', 'instructions', 'settings', 'credits').
     */
    openModal(modalKey, opener = null) {
      const target = this.elements.modals[modalKey];
      if (!target) {
        return;
      }

      this.closeActiveModal(false);
      this.activeModal = target;
      this.lastOpener = opener || document.activeElement;

      target.classList.remove("is-hidden");

      const firstFocusable = target.querySelector(
        "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"
      );
      if (firstFocusable) {
        firstFocusable.focus();
      }
    }

    /**
     * Close any currently open modal and restore focus to its trigger button.
     */
    closeActiveModal(restoreFocus = true) {
      if (!this.activeModal) {
        return;
      }

      this.activeModal.classList.add("is-hidden");
      this.activeModal = null;

      if (restoreFocus && this.lastOpener && typeof this.lastOpener.focus === "function") {
        this.lastOpener.focus();
        this.lastOpener = null;
      }
    }

    handleKeyDown(event) {
      if (event.key === "Escape" && this.activeModal) {
        this.sound.playClose();
        this.closeActiveModal();
      }
    }

    /**
     * Keep canvas internal resolution aligned with logical dimensions and devicePixelRatio.
     */
    configureCanvas() {
      const { canvas } = this.elements;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(CONFIG.logicalWidth * dpr);
      canvas.height = Math.floor(CONFIG.logicalHeight * dpr);

      if (this.ctx) {
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    handleResize() {
      this.configureCanvas();
      this.mapRenderer.render(performance.now() * 0.001, this.reduceMotionQuery.matches);
    }

    startBackdropLoop() {
      if (this.rafId !== null) {
        return;
      }
      this.lastFrameTime = performance.now();
      this.rafId = window.requestAnimationFrame(this.tick);
    }

    tick(now) {
      const dt = Math.min((now - this.lastFrameTime) * 0.001, 0.05);
      this.lastFrameTime = now;

      const reduceMotion = this.reduceMotionQuery.matches;
      if (!reduceMotion) {
        this.mapRenderer.update(dt);
      }
      this.mapRenderer.render(now * 0.001, reduceMotion);

      this.rafId = window.requestAnimationFrame(this.tick);
    }

    /**
     * Update loading screen progress bar and status message.
     */
    updateLoadingUI(percent, statusText) {
      const clamped = Math.max(0, Math.min(100, Math.round(percent)));
      const { loadingStatus, loadingPercent, progressFill, progressTrack } = this.elements;

      if (loadingStatus && statusText) {
        loadingStatus.textContent = statusText;
      }
      if (loadingPercent) {
        loadingPercent.textContent = `${clamped}%`;
      }
      if (progressFill) {
        progressFill.style.width = `${clamped}%`;
      }
      if (progressTrack) {
        progressTrack.setAttribute("aria-valuenow", String(clamped));
      }
    }

    /**
     * Preload declared assets or perform initial engine warm-up steps.
     */
    async runLoadingSequence() {
      const totalManifestItems =
        ASSET_MANIFEST.images.length +
        ASSET_MANIFEST.sprites.length +
        ASSET_MANIFEST.sfx.length;

      if (totalManifestItems === 0) {
        const bootSteps = [
          { progress: 25, label: "Charting ocean meridians..." },
          { progress: 55, label: "Calibrating brass compass..." },
          { progress: 85, label: "Preparing main menu..." },
          { progress: 100, label: "All hands ready." },
        ];

        for (const step of bootSteps) {
          this.updateLoadingUI(step.progress, step.label);
          await this.delay(170);
        }
        return;
      }

      let loadedCount = 0;
      const advance = (label) => {
        loadedCount += 1;
        this.updateLoadingUI((loadedCount / totalManifestItems) * 100, label);
      };

      const tasks = [
        ...ASSET_MANIFEST.images.map((file) =>
          this.loadImage(CONFIG.assetPaths.images + file, this.assets.images, file).then(() =>
            advance(`Loaded image: ${file}`)
          )
        ),
        ...ASSET_MANIFEST.sprites.map((file) =>
          this.loadImage(CONFIG.assetPaths.sprites + file, this.assets.sprites, file).then(() =>
            advance(`Loaded sprite: ${file}`)
          )
        ),
        ...ASSET_MANIFEST.sfx.map((file) =>
          this.loadAudio(CONFIG.assetPaths.sfx + file, this.assets.sfx, file).then(() =>
            advance(`Loaded sound: ${file}`)
          )
        ),
      ];

      await Promise.all(tasks);
      this.updateLoadingUI(100, "All hands ready.");
    }

    loadImage(src, registry, key) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          registry.set(key, img);
          resolve(img);
        };
        img.onerror = () => reject(new Error(`Failed to load image asset: ${src}`));
        img.src = src;
      });
    }

    loadAudio(src, registry, key) {
      return new Promise((resolve, reject) => {
        const audio = new Audio();
        audio.preload = "auto";
        audio.oncanplaythrough = () => {
          registry.set(key, audio);
          resolve(audio);
        };
        audio.onerror = () => reject(new Error(`Failed to load audio asset: ${src}`));
        audio.src = src;
      });
    }

    /**
     * Reveal the nautical main menu once loading completes.
     */
    showMainMenu() {
      const { loadingScreen, mainMenu } = this.elements;
      loadingScreen.classList.add("is-hidden");
      mainMenu.classList.remove("is-hidden");
    }

    delay(ms) {
      return new Promise((resolve) => window.setTimeout(resolve, ms));
    }
  }

  /**
   * Bootstrap application once the DOM is ready.
   */
  document.addEventListener("DOMContentLoaded", () => {
    const app = new CompassBellowsApp();
    window.CompassBellows = app;
    app.init().catch((error) => {
      console.error("[Compass Bellows] Initialization error:", error);
    });
  });
})();
