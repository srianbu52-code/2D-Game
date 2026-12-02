/**
 * Compass Bellows — Complete 2D Nautical Adventure Game Engine
 * ---------------------------------------------------------------------------
 * Orchestrates cached ocean chart rendering, navigation, Bellows Rig & air storage,
 * multiple linked hearths, expansion/contraction cycles, declination storms,
 * resource management, three-level progression, scoring, and audio/animations.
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
      musicEnabled: "compassBellows.musicEnabled",
      muted: "compassBellows.muted",
    },
    assetPaths: {
      images: "assets/images/",
      sprites: "assets/sprites/",
      sfx: "assets/sfx/",
    },
  });

  /**
   * Asset manifest for preloaded nautical sound effects & background music.
   */
  const ASSET_MANIFEST = Object.freeze({
    images: [],
    sprites: [],
    sfx: [
      "nautical-theme.wav",
      "bellows-pump.wav",
      "air-transfer.wav",
      "hearth-stoke.wav",
      "storm-warning.wav",
      "checkpoint-chime.wav",
      "level-complete.wav",
    ],
  });

  /**
   * High-level lifecycle states for the game shell.
   */
  const GameState = Object.freeze({
    BOOT: "boot",
    LOADING: "loading",
    MENU: "menu",
    HUD: "hud",
  });

  /**
   * Complete Sound Effects & Background Music Manager.
   * Handles browser autoplay unlocking, independent Music/SFX toggles,
   * Master Mute/Unmute, asset playback, and simultaneous-duplicate prevention.
   */
  class SoundManager {
    constructor() {
      this.sfxEnabled = this.loadBoolPref(CONFIG.storageKeys.soundEnabled, true);
      this.musicEnabled = this.loadBoolPref(CONFIG.storageKeys.musicEnabled, true);
      this.muted = this.loadBoolPref(CONFIG.storageKeys.muted, false);
      this.audioCtx = null;
      this.assets = new Map();
      this.musicAudio = null;
      this.musicPlaying = false;
      this.audioUnlocked = false;
      this.activeCues = new Map();
      this.lastCueTime = new Map();

      this.handleUserUnlock = this.handleUserUnlock.bind(this);
      this.bindAutoplayUnlock();
    }

    get enabled() {
      return !this.muted && this.sfxEnabled;
    }

    set enabled(val) {
      this.setSfxEnabled(Boolean(val));
    }

    loadBoolPref(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        return raw === null ? fallback : raw === "true";
      } catch {
        return fallback;
      }
    }

    saveBoolPref(key, val) {
      try {
        window.localStorage.setItem(key, String(Boolean(val)));
      } catch {
        // Ignore storage errors in restricted browser contexts.
      }
    }

    bindAutoplayUnlock() {
      if (typeof window === "undefined") return;
      ["pointerdown", "keydown", "click"].forEach((evt) => {
        window.addEventListener(evt, this.handleUserUnlock, { capture: true, passive: true });
      });
    }

    handleUserUnlock(event) {
      if (event && event.isTrusted === false) {
        return;
      }
      if (this.audioUnlocked && this.audioCtx && this.audioCtx.state === "running") {
        return;
      }
      this.audioUnlocked = true;
      this.ensureContext();
      this.syncMusicPlayback();
    }

    attachAssets(sfxMap) {
      if (!(sfxMap instanceof Map)) return;
      this.assets = sfxMap;

      const theme = this.assets.get("nautical-theme.wav");
      if (theme) {
        this.musicAudio = theme;
        this.musicAudio.loop = true;
        this.musicAudio.volume = 0.26;
        this.syncMusicPlayback();
      }
    }

    ensureContext() {
      if (!this.audioUnlocked) {
        return null;
      }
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

    isMusicActive() {
      return !this.muted && this.musicEnabled;
    }

    isSfxActive() {
      return !this.muted && this.sfxEnabled;
    }

    syncMusicPlayback() {
      if (!this.musicAudio) {
        return;
      }
      this.musicAudio.muted = !this.isMusicActive();

      if (this.isMusicActive()) {
        if (!this.audioUnlocked) {
          return;
        }
        const playPromise = this.musicAudio.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise
            .then(() => {
              this.musicPlaying = true;
            })
            .catch(() => {
              this.musicPlaying = false;
            });
        } else {
          this.musicPlaying = !this.musicAudio.paused;
        }
      } else {
        this.musicAudio.pause();
        this.musicPlaying = false;
      }
    }

    setMusicEnabled(nextValue) {
      this.musicEnabled = Boolean(nextValue);
      this.saveBoolPref(CONFIG.storageKeys.musicEnabled, this.musicEnabled);
      this.syncMusicPlayback();
      if (this.isSfxActive()) {
        this.playToggleOn();
      }
      return this.musicEnabled;
    }

    toggleMusic() {
      return this.setMusicEnabled(!this.musicEnabled);
    }

    setSfxEnabled(nextValue) {
      this.sfxEnabled = Boolean(nextValue);
      this.saveBoolPref(CONFIG.storageKeys.soundEnabled, this.sfxEnabled);
      if (!this.isSfxActive()) {
        this.stopAllSfx();
      } else {
        this.playToggleOn();
      }
      return this.sfxEnabled;
    }

    setEnabled(nextValue) {
      return this.setSfxEnabled(nextValue);
    }

    toggleSfx() {
      return this.setSfxEnabled(!this.sfxEnabled);
    }

    setMuted(nextMuted) {
      this.muted = Boolean(nextMuted);
      this.saveBoolPref(CONFIG.storageKeys.muted, this.muted);
      this.syncMusicPlayback();
      if (this.muted) {
        this.stopAllSfx();
      } else if (this.sfxEnabled) {
        this.playToggleOn();
      }
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    toggle() {
      return this.toggleSfx();
    }

    stopAllSfx() {
      for (const el of this.activeCues.values()) {
        try {
          if (el && typeof el.pause === "function") {
            el.pause();
            el.currentTime = 0;
          }
        } catch {
          // ignore
        }
      }
    }

    canTriggerCue(cueKey, minIntervalMs = 110) {
      if (!this.isSfxActive()) return false;
      const now = performance.now();
      const last = this.lastCueTime.get(cueKey) || 0;
      if (now - last < minIntervalMs) {
        return false;
      }

      const activeEl = this.activeCues.get(cueKey);
      if (
        activeEl &&
        !activeEl.paused &&
        !activeEl.ended &&
        Number.isFinite(activeEl.duration) &&
        activeEl.currentTime < activeEl.duration - 0.04
      ) {
        // Prevent playing a duplicate copy of the same active sound simultaneously
        return false;
      }

      this.lastCueTime.set(cueKey, now);
      return true;
    }

    playAssetCue(cueKey, assetFile, { volume = 0.45, minIntervalMs = 120, fallbackFn = null } = {}) {
      if (!this.canTriggerCue(cueKey, minIntervalMs)) {
        return false;
      }

      const assetEl = this.assets.get(assetFile);
      if (assetEl && this.audioUnlocked) {
        try {
          assetEl.volume = volume;
          assetEl.currentTime = 0;
          this.activeCues.set(cueKey, assetEl);
          const p = assetEl.play();
          if (p && typeof p.catch === "function") {
            p.catch(() => {});
          }
          return true;
        } catch {
          // fall back gracefully below
        }
      }

      if (typeof fallbackFn === "function") {
        fallbackFn();
      }
      return true;
    }

    playTone(frequency, duration, type = "sine", volume = 0.06, slideTo = null) {
      if (!this.isSfxActive()) {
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
      if (!this.canTriggerCue("ui:hover", 90)) return;
      this.playTone(520, 0.055, "triangle", 0.025, 620);
    }

    playClick() {
      if (!this.canTriggerCue("ui:click", 75)) return;
      this.playTone(380, 0.09, "triangle", 0.055, 560);
    }

    playClose() {
      if (!this.canTriggerCue("ui:close", 85)) return;
      this.playTone(420, 0.08, "sine", 0.04, 290);
    }

    playToggleOn() {
      if (!this.canTriggerCue("ui:toggle", 85)) return;
      this.playTone(440, 0.08, "triangle", 0.05, 660);
    }

    playCheckpoint(isDestination = false) {
      if (isDestination) {
        this.playLevelComplete();
        return;
      }
      this.playAssetCue("sfx:checkpoint", "checkpoint-chime.wav", {
        volume: 0.45,
        minIntervalMs: 180,
        fallbackFn: () => this.playTone(440, 0.14, "triangle", 0.055, 659.25),
      });
    }

    playLevelComplete() {
      this.playAssetCue("sfx:levelComplete", "level-complete.wav", {
        volume: 0.5,
        minIntervalMs: 300,
        fallbackFn: () => this.playTone(523.25, 0.22, "triangle", 0.06, 784),
      });
    }

    playBellowsPump() {
      this.playAssetCue("sfx:bellowsPump", "bellows-pump.wav", {
        volume: 0.5,
        minIntervalMs: 140,
        fallbackFn: () => {
          this.playTone(150, 0.14, "triangle", 0.06, 95);
          this.playTone(280, 0.22, "sine", 0.035, 520);
        },
      });
    }

    playAirTransfer() {
      this.playAssetCue("sfx:airTransfer", "air-transfer.wav", {
        volume: 0.46,
        minIntervalMs: 140,
        fallbackFn: () => this.playTone(340, 0.16, "sine", 0.045, 590),
      });
    }

    playStormWarning() {
      this.playAssetCue("sfx:stormWarning", "storm-warning.wav", {
        volume: 0.48,
        minIntervalMs: 260,
        fallbackFn: () => this.playTone(210, 0.18, "triangle", 0.055, 165),
      });
    }

    playWarning() {
      this.playStormWarning();
    }

    playForgeStoke() {
      this.playAssetCue("sfx:forgeStoke", "hearth-stoke.wav", {
        volume: 0.48,
        minIntervalMs: 160,
        fallbackFn: () => {
          this.playTone(130, 0.24, "sawtooth", 0.03, 210);
          this.playTone(320, 0.2, "triangle", 0.04, 480);
        },
      });
    }

    playPhaseShift(phase) {
      if (!this.canTriggerCue("sfx:phaseShift", 250)) return;
      const isExp = phase === "Expansion";
      this.playTone(isExp ? 330 : 440, 0.22, "sine", 0.045, isExp ? 495 : 294);
    }

    getState() {
      return {
        musicEnabled: this.musicEnabled,
        sfxEnabled: this.sfxEnabled,
        muted: this.muted,
        musicActive: this.isMusicActive(),
        sfxActive: this.isSfxActive(),
        musicPlaying: this.musicPlaying,
        loadedAssets: [...this.assets.keys()],
        activeCueCount: this.activeCues.size,
      };
    }
  }

  /**
   * Procedural cartographer-style 2D ocean map renderer for the game backdrop.
   * Uses dark blue, ocean blue, teal, and antique parchment tones with subtle
   * animated waves, coastal surf, sea routes, corner compass rose, and destination marker.
   */
  class OceanMapRenderer {
    constructor(ctx) {
      this.ctx = ctx;
      this.width = CONFIG.logicalWidth;
      this.height = CONFIG.logicalHeight;

      this.particles = this.createParticles(44);
      this.islands = this.createIslands();
      this.currents = this.createOceanCurrents();

      // Primary navigation route from Port Calder (west) to Bellows Haven (east)
      this.primaryRoute = [
        { x: 186, y: 318, name: "Port Calder" },
        { x: 295, y: 410, name: "Calder Shoal" },
        { x: 430, y: 505, name: "Gale Sound" },
        { x: 640, y: 575, name: "Meridian Buoy" },
        { x: 855, y: 485, name: "Azure Channel" },
        { x: 965, y: 345, name: "Siren Pass" },
        { x: 1096, y: 224, name: "Bellows Haven" },
      ];

      // Secondary northern alternative route connecting Port Calder to Bellows Haven
      this.secondaryRoute = [
        { x: 186, y: 318, name: "Port Calder" },
        { x: 255, y: 215, name: "North Reef" },
        { x: 410, y: 125, name: "Tradewind Passage" },
        { x: 645, y: 100, name: "Highcrown Strait" },
        { x: 880, y: 128, name: "Bastion Bank" },
        { x: 1030, y: 175, name: "Lantern Reach" },
        { x: 1096, y: 224, name: "Bellows Haven" },
      ];

      this.channelRadius = 40;
      this.routes = {
        southern: {
          id: "southern",
          name: "South Route",
          points: this.primaryRoute,
          curveOffsetY: 22,
          sampled: this.sampleRoutePolyline(this.primaryRoute, 22, 24),
        },
        northern: {
          id: "northern",
          name: "North Route",
          points: this.secondaryRoute,
          curveOffsetY: -16,
          sampled: this.sampleRoutePolyline(this.secondaryRoute, -16, 24),
        },
      };
      this.sampledPrimaryRoute = this.routes.southern.sampled;
      this.activeRouteId = "southern";
      this.routeStates = {
        southern: { blocked: false },
        northern: { blocked: false },
      };
      this.declinationStorms = [];
      this.showSecondaryRoute = true;
      this.checkpoints = [];
      this.wake = [];

      this.compassCenter = { x: 158, y: 558, radius: 82 };
      this.playerPos = { x: 186, y: 318 };
      this.playerHeading = Math.atan2(1096 - 186, -(224 - 318));
      this.playerSpeedRatio = 0;
      this.destination = { x: 1096, y: 224, label: "DESTINATION" };
      this.showCornerRose = true;
      this.sightlinePulse = 0;
      this.staticChartCanvas = this.buildStaticChartLayer();
    }

    /**
     * Pre-render unchanging ocean base, grid, rhumb lines, and watermark rose onto an offscreen canvas.
     */
    buildStaticChartLayer() {
      if (typeof document === "undefined") {
        return null;
      }
      const offCanvas = document.createElement("canvas");
      offCanvas.width = this.width;
      offCanvas.height = this.height;
      const offCtx = offCanvas.getContext("2d");
      if (!offCtx) {
        return null;
      }

      const mainCtx = this.ctx;
      try {
        this.ctx = offCtx;
        this.drawOceanBase();
        this.drawCartographyGrid();
        this.drawRhumbLines(this.compassCenter.x, this.compassCenter.y);
        this.drawRhumbLines(960, 185);
        this.drawChartWatermarkRose(640, 340, 118);
      } finally {
        this.ctx = mainCtx;
      }
      return offCanvas;
    }

    drawChartWatermarkRose(cx, cy, radius) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = "rgba(212, 169, 98, 0.065)";
      ctx.fillStyle = "rgba(212, 169, 98, 0.045)";
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 8; i += 1) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 4);
        const len = i % 2 === 0 ? radius * 0.94 : radius * 0.64;
        ctx.beginPath();
        ctx.moveTo(0, -len);
        ctx.lineTo(10, 0);
        ctx.lineTo(-10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    /**
     * Sample quadratic Bezier route segments into a cumulative arc-length polyline.
     */
    sampleRoutePolyline(points, curveOffsetY = 22, samplesPerSeg = 24) {
      const samples = [];
      let totalLength = 0;

      for (let i = 0; i < points.length - 1; i += 1) {
        const p0 = points[i];
        const p2 = points[i + 1];
        const ctrl = {
          x: (p0.x + p2.x) * 0.5,
          y: (p0.y + p2.y) * 0.5 + curveOffsetY,
        };

        const startStep = i === 0 ? 0 : 1;
        for (let s = startStep; s <= samplesPerSeg; s += 1) {
          const u = s / samplesPerSeg;
          const inv = 1 - u;
          const x = inv * inv * p0.x + 2 * inv * u * ctrl.x + u * u * p2.x;
          const y = inv * inv * p0.y + 2 * inv * u * ctrl.y + u * u * p2.y;

          if (samples.length > 0) {
            const prev = samples[samples.length - 1];
            totalLength += Math.hypot(x - prev.x, y - prev.y);
          }
          samples.push({ x, y, dist: totalLength });
        }
      }

      return { samples, totalLength };
    }

    setPlayerPosition(x, y, heading = this.playerHeading, speedRatio = this.playerSpeedRatio) {
      this.playerPos.x = x;
      this.playerPos.y = y;
      this.playerHeading = heading;
      this.playerSpeedRatio = speedRatio;
    }

    setCheckpoints(checkpoints) {
      this.checkpoints = checkpoints;
    }

    setRouteVisualState(activeRouteId, routeStates) {
      if (activeRouteId && this.routes[activeRouteId]) {
        this.activeRouteId = activeRouteId;
      }
      if (routeStates) {
        this.routeStates = {
          southern: { blocked: Boolean(routeStates.southern?.blocked) },
          northern: { blocked: Boolean(routeStates.northern?.blocked) },
        };
      }
    }

    setDeclinationStorms(storms) {
      this.declinationStorms = Array.isArray(storms) ? storms : [];
    }

    addWakePoint(x, y) {
      this.wake.push({ x, y, life: 1 });
      if (this.wake.length > 26) {
        this.wake.shift();
      }
    }

    setDestination(x, y, label = "DESTINATION") {
      this.destination.x = x;
      this.destination.y = y;
      this.destination.label = label;
    }

    triggerSightlinePulse() {
      this.sightlinePulse = 1;
    }

    createParticles(count) {
      const items = [];
      for (let i = 0; i < count; i += 1) {
        items.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          radius: 0.9 + Math.random() * 1.7,
          speedX: 5 + Math.random() * 12,
          speedY: -1.8 + Math.random() * 3.6,
          alpha: 0.12 + Math.random() * 0.3,
          tone: i % 3 === 0 ? "parchment" : "teal",
        });
      }
      return items;
    }

    createOceanCurrents() {
      return [
        { x: 250, y: 245, len: 140, amp: 12, speed: 0.9, phase: 0.2 },
        { x: 340, y: 605, len: 170, amp: 10, speed: 0.75, phase: 1.4 },
        { x: 895, y: 395, len: 150, amp: 11, speed: 0.85, phase: 2.3 },
        { x: 760, y: 155, len: 130, amp: 9, speed: 0.7, phase: 3.1 },
        { x: 515, y: 642, len: 165, amp: 8, speed: 0.8, phase: 4.0 },
      ];
    }

    createIslands() {
      return [
        {
          name: "Mariner's Reach",
          labelPos: { x: 154, y: 146 },
          hasHills: true,
          points: [
            [72, 118], [116, 86], [176, 82], [228, 108],
            [244, 152], [212, 188], [156, 202], [102, 192], [68, 156],
          ],
        },
        {
          name: "Mist Cay",
          labelPos: null,
          hasHills: false,
          points: [
            [264, 158], [302, 146], [326, 174], [304, 202], [268, 192],
          ],
        },
        {
          name: "Port Calder",
          labelPos: { x: 160, y: 356 },
          hasHills: true,
          points: [
            [74, 282], [134, 254], [202, 268], [234, 312],
            [212, 356], [150, 372], [90, 352], [62, 318],
          ],
        },
        {
          name: "Bellows Haven",
          labelPos: { x: 1114, y: 170 },
          hasHills: true,
          points: [
            [1018, 156], [1072, 112], [1148, 108], [1206, 146],
            [1222, 206], [1188, 258], [1124, 272], [1054, 248], [1014, 204],
          ],
        },
        {
          name: "Siren's Tooth",
          labelPos: null,
          hasHills: false,
          points: [
            [952, 266], [984, 254], [1006, 278], [986, 304], [954, 294],
          ],
        },
        {
          name: "Coral Shoals",
          labelPos: { x: 1072, y: 586 },
          hasHills: true,
          points: [
            [974, 514], [1048, 488], [1128, 504], [1174, 554],
            [1160, 614], [1092, 646], [1006, 636], [958, 588], [956, 544],
          ],
        },
        {
          name: "Gale Rock",
          labelPos: null,
          hasHills: false,
          points: [
            [382, 578], [418, 566], [442, 592], [420, 620], [384, 608],
          ],
        },
      ];
    }

    update(dt) {
      if (this.sightlinePulse > 0) {
        this.sightlinePulse = Math.max(0, this.sightlinePulse - dt * 0.45);
      }

      for (let i = this.wake.length - 1; i >= 0; i -= 1) {
        this.wake[i].life -= dt * 1.15;
        if (this.wake[i].life <= 0) {
          this.wake.splice(i, 1);
        }
      }

      for (const cp of this.checkpoints) {
        if (cp.ripple > 0) {
          cp.ripple = Math.max(0, cp.ripple - dt * 0.75);
        }
      }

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

      if (this.staticChartCanvas) {
        ctx.drawImage(this.staticChartCanvas, 0, 0);
      } else {
        this.drawOceanBase();
        this.drawCartographyGrid();
        this.drawRhumbLines(this.compassCenter.x, this.compassCenter.y);
        this.drawRhumbLines(960, 185);
      }
      this.drawAnimatedWaves(t);
      this.drawOceanCurrents(t);
      this.drawIslands(t);
      this.drawNavigableChannel();
      if (this.showSecondaryRoute || this.showCornerRose) {
        this.drawNavigationRoute(this.secondaryRoute, t, true, "northern");
      }
      this.drawNavigationRoute(this.primaryRoute, t, false, "southern");
      this.drawBearingSightline(t);
      this.drawOriginPortMarker();
      this.drawCheckpoints(t);
      this.drawDeclinationStorms(t);
      this.drawDestinationMarker(t);
      this.drawPlayerMarker(t);
      if (this.showCornerRose) {
        this.drawCornerCompassRose(t);
        this.drawScaleBar();
      }
      this.drawChartNeatline();
      this.drawParticles();
    }

    drawNavigableChannel() {
      if (this.showCornerRose) {
        return;
      }
      const ctx = this.ctx;
      const drawLane = (samples, isSelected, isBlocked) => {
        if (!samples || samples.length < 2) {
          return;
        }
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        samples.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });

        ctx.lineWidth = this.channelRadius * 2 + 2;
        if (isBlocked) {
          ctx.strokeStyle = "rgba(226, 78, 58, 0.14)";
        } else if (isSelected) {
          ctx.strokeStyle = "rgba(86, 194, 196, 0.18)";
        } else {
          ctx.strokeStyle = "rgba(96, 214, 180, 0.08)";
        }
        ctx.stroke();

        ctx.lineWidth = this.channelRadius * 2 - 4;
        if (isBlocked) {
          ctx.strokeStyle = "rgba(130, 28, 32, 0.16)";
        } else if (isSelected) {
          ctx.strokeStyle = "rgba(24, 96, 126, 0.24)";
        } else {
          ctx.strokeStyle = "rgba(24, 96, 118, 0.11)";
        }
        ctx.stroke();
        ctx.restore();
      };

      const altId = this.activeRouteId === "southern" ? "northern" : "southern";
      if (this.showSecondaryRoute) {
        drawLane(this.routes[altId].sampled.samples, false, this.routeStates[altId]?.blocked);
      }
      drawLane(
        this.routes[this.activeRouteId].sampled.samples,
        true,
        this.routeStates[this.activeRouteId]?.blocked
      );
    }

    drawCheckpoints(t) {
      if (this.showCornerRose || this.checkpoints.length === 0) {
        return;
      }
      const ctx = this.ctx;
      ctx.save();

      this.checkpoints.forEach((cp, idx) => {
        const isFinal = idx === this.checkpoints.length - 1;
        if (isFinal && !cp.reached) {
          return;
        }

        ctx.save();
        ctx.translate(cp.x, cp.y);

        // Celebration arrival ripple
        if (cp.ripple > 0) {
          const r = 12 + (1 - cp.ripple) * 34;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(126, 227, 234, ${cp.ripple * 0.85})`;
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }

        if (!isFinal) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + idx);
          ctx.beginPath();
          ctx.arc(0, 0, cp.reached ? 9 : 7.5 + pulse * 1.8, 0, Math.PI * 2);
          ctx.fillStyle = cp.reached ? "rgba(23, 86, 98, 0.92)" : "rgba(10, 32, 56, 0.88)";
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = cp.reached ? "#7ee3ea" : "rgba(240, 207, 139, 0.85)";
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(0, 0, cp.reached ? 3.5 : 2.6, 0, Math.PI * 2);
          ctx.fillStyle = cp.reached ? "#f0cf8b" : "#56c2c4";
          ctx.fill();
        }

        ctx.restore();
      });

      ctx.restore();
    }

    drawBearingSightline(t) {
      const ctx = this.ctx;
      const baseAlpha = this.showCornerRose ? 0 : 0.22;
      const alpha = Math.min(0.85, baseAlpha + this.sightlinePulse * 0.6);
      if (alpha <= 0.01) {
        return;
      }

      ctx.save();
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = -t * 28;
      ctx.strokeStyle = `rgba(86, 194, 196, ${alpha})`;
      ctx.lineWidth = 1.6 + this.sightlinePulse * 1.4;
      ctx.beginPath();
      ctx.moveTo(this.playerPos.x, this.playerPos.y);
      ctx.lineTo(this.destination.x, this.destination.y);
      ctx.stroke();
      ctx.restore();
    }

    drawPlayerMarker(t) {
      if (this.showCornerRose) {
        return;
      }
      const { x, y } = this.playerPos;
      const ctx = this.ctx;

      // Water wake trail behind ship
      if (this.wake.length > 0) {
        ctx.save();
        for (const w of this.wake) {
          ctx.beginPath();
          ctx.arc(w.x, w.y, 2 + (1 - w.life) * 5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(126, 227, 234, ${w.life * 0.28})`;
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(x, y);

      // Gentle vessel aura & ping ring
      const ringScale = 14 + Math.sin(t * 2.4) * 1.8 + this.sightlinePulse * 14;
      ctx.beginPath();
      ctx.arc(0, 0, ringScale, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(240, 207, 139, ${0.32 + this.sightlinePulse * 0.45})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Rotate ship to current sailing heading + subtle sea roll
      const sway = Math.sin(t * 3.1) * (0.03 + this.playerSpeedRatio * 0.03);
      ctx.rotate(this.playerHeading + sway);

      // Wooden hull
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(8.5, -3, 7, 11);
      ctx.lineTo(0, 14);
      ctx.lineTo(-7, 11);
      ctx.quadraticCurveTo(-8.5, -3, 0, -14);
      ctx.closePath();
      ctx.fillStyle = "#b88240";
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#f5e3ba";
      ctx.stroke();

      // Billowing parchment mainsail
      const sailCurve = 4.5 + this.playerSpeedRatio * 3.5;
      ctx.beginPath();
      ctx.moveTo(-7, 2);
      ctx.quadraticCurveTo(0, -sailCurve, 7, 2);
      ctx.quadraticCurveTo(0, 0, -7, 2);
      ctx.closePath();
      ctx.fillStyle = "#f7eed8";
      ctx.fill();

      // Bow lantern spark
      ctx.beginPath();
      ctx.arc(0, -11, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = "#7ee3ea";
      ctx.fill();

      ctx.restore();
    }

    drawOceanBase() {
      const ctx = this.ctx;

      // Deep ocean navy to ocean-blue gradient
      const oceanGrad = ctx.createRadialGradient(
        this.width * 0.52,
        this.height * 0.44,
        70,
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.74
      );
      oceanGrad.addColorStop(0, "#14496d");
      oceanGrad.addColorStop(0.42, "#0c3052");
      oceanGrad.addColorStop(0.78, "#071d36");
      oceanGrad.addColorStop(1, "#04101e");

      ctx.fillStyle = oceanGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      // Subtle teal sea-shelf glows near eastern & western archipelagos
      const tealWest = ctx.createRadialGradient(170, 260, 20, 170, 260, 240);
      tealWest.addColorStop(0, "rgba(36, 139, 148, 0.2)");
      tealWest.addColorStop(1, "rgba(36, 139, 148, 0)");
      ctx.fillStyle = tealWest;
      ctx.fillRect(0, 0, 440, 520);

      const tealEast = ctx.createRadialGradient(1100, 220, 20, 1100, 220, 260);
      tealEast.addColorStop(0, "rgba(45, 160, 164, 0.22)");
      tealEast.addColorStop(1, "rgba(45, 160, 164, 0)");
      ctx.fillStyle = tealEast;
      ctx.fillRect(820, 0, 460, 520);
    }

    drawCartographyGrid() {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(218, 198, 158, 0.08)";
      ctx.lineWidth = 1;

      const latStep = 120;
      const lonStep = 160;

      for (let x = lonStep; x < this.width; x += lonStep) {
        ctx.beginPath();
        ctx.moveTo(x, 28);
        ctx.lineTo(x, this.height - 28);
        ctx.stroke();
      }
      for (let y = latStep; y < this.height; y += latStep) {
        ctx.beginPath();
        ctx.moveTo(28, y);
        ctx.lineTo(this.width - 28, y);
        ctx.stroke();
      }

      // Subtle antique parchment coordinate ticks
      ctx.fillStyle = "rgba(230, 213, 178, 0.34)";
      ctx.font = '600 10px Georgia, "Palatino Linotype", serif';
      ctx.textAlign = "center";
      const lonLabels = ["50°W", "40°W", "30°W", "20°W", "10°W", "0°", "10°E"];
      for (let i = 0; i < lonLabels.length; i += 1) {
        const x = lonStep * (i + 1);
        if (x < this.width - 60) {
          ctx.fillText(lonLabels[i], x, 46);
        }
      }

      ctx.textAlign = "left";
      const latLabels = ["35°N", "25°N", "15°N", "5°N", "5°S"];
      for (let j = 0; j < latLabels.length; j += 1) {
        const y = latStep * (j + 1);
        if (y < this.height - 60) {
          ctx.fillText(latLabels[j], 38, y - 5);
        }
      }

      ctx.restore();
    }

    drawRhumbLines(originX, originY) {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(212, 169, 98, 0.09)";
      ctx.lineWidth = 0.9;

      const rays = 16;
      const radius = 1500;
      for (let i = 0; i < rays; i += 1) {
        const angle = (i / rays) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(originX + Math.cos(angle) * radius, originY + Math.sin(angle) * radius);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawAnimatedWaves(t) {
      const ctx = this.ctx;
      ctx.save();

      const rows = 9;
      for (let r = 0; r < rows; r += 1) {
        const baseY = 64 + r * 76;
        const phase = r * 0.85 + t * 0.88;
        ctx.strokeStyle =
          r % 2 === 0 ? "rgba(86, 194, 196, 0.14)" : "rgba(130, 206, 224, 0.09)";
        ctx.lineWidth = r % 2 === 0 ? 1.6 : 1.25;

        ctx.beginPath();
        for (let x = 24; x <= this.width - 24; x += 20) {
          const y =
            baseY +
            Math.sin(x * 0.009 + phase) * 8 +
            Math.cos(x * 0.005 - t * 0.62 + r * 0.4) * 4.5;
          if (x === 24) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();

        // Sunlit / moonlit specular shimmer along rolling swell crests
        if (r % 2 === 0) {
          ctx.save();
          ctx.setLineDash([18, 64]);
          ctx.lineDashOffset = -t * (22 + r * 2);
          ctx.strokeStyle = "rgba(176, 240, 246, 0.12)";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Stylized cartographer wave-crest curls scattered on open water
      const crests = [
        [330, 280], [450, 190], [875, 165], [910, 465], [510, 625], [780, 605],
      ];
      ctx.strokeStyle = "rgba(116, 210, 214, 0.16)";
      ctx.lineWidth = 1.3;
      crests.forEach(([cx, cy], idx) => {
        const driftX = Math.sin(t * 0.6 + idx) * 6;
        const bobY = Math.cos(t * 0.9 + idx) * 2.5;
        ctx.beginPath();
        ctx.moveTo(cx - 18 + driftX, cy + bobY);
        ctx.quadraticCurveTo(cx - 8 + driftX, cy - 6 + bobY, cx + driftX, cy + bobY);
        ctx.quadraticCurveTo(cx + 8 + driftX, cy - 6 + bobY, cx + 18 + driftX, cy + bobY);
        ctx.stroke();
      });

      ctx.restore();
    }

    drawOceanCurrents(t) {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(86, 194, 196, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([16, 14]);
      ctx.lineDashOffset = -t * 22;

      for (const c of this.currents) {
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.bezierCurveTo(
          c.x + c.len * 0.35,
          c.y - c.amp,
          c.x + c.len * 0.65,
          c.y + c.amp,
          c.x + c.len,
          c.y - 4
        );
        ctx.stroke();
      }

      ctx.setLineDash([]);
      ctx.restore();
    }

    /**
     * Build a smooth closed path through polygon points using midpoint quadratic curves.
     */
    traceSmoothIslandPath(points) {
      const ctx = this.ctx;
      const count = points.length;
      if (count < 3) return;

      const startMidX = (points[count - 1][0] + points[0][0]) * 0.5;
      const startMidY = (points[count - 1][1] + points[0][1]) * 0.5;
      ctx.beginPath();
      ctx.moveTo(startMidX, startMidY);

      for (let i = 0; i < count; i += 1) {
        const curr = points[i];
        const next = points[(i + 1) % count];
        const midX = (curr[0] + next[0]) * 0.5;
        const midY = (curr[1] + next[1]) * 0.5;
        ctx.quadraticCurveTo(curr[0], curr[1], midX, midY);
      }
      ctx.closePath();
    }

    drawIslands(t) {
      const ctx = this.ctx;
      ctx.save();

      this.islands.forEach((island, idx) => {
        const pts = island.points;
        const pulse = Math.sin(t * 1.45 + idx * 1.1);

        // Outer teal bathymetric shelf
        this.traceSmoothIslandPath(pts);
        ctx.lineWidth = 22 + pulse * 2.5;
        ctx.strokeStyle = "rgba(38, 145, 152, 0.14)";
        ctx.stroke();

        // Inner surf ripple ring
        this.traceSmoothIslandPath(pts);
        ctx.lineWidth = 9 + pulse * 2;
        ctx.strokeStyle = `rgba(99, 197, 218, ${0.18 + pulse * 0.05})`;
        ctx.stroke();

        // Antique parchment landmass fill
        this.traceSmoothIslandPath(pts);
        const xs = pts.map(([x]) => x);
        const ys = pts.map(([, y]) => y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);

        const landGrad = ctx.createLinearGradient(minX, minY, maxX, maxY);
        landGrad.addColorStop(0, "rgba(222, 200, 158, 0.44)");
        landGrad.addColorStop(0.55, "rgba(180, 152, 108, 0.38)");
        landGrad.addColorStop(1, "rgba(128, 104, 68, 0.42)");
        ctx.fillStyle = landGrad;
        ctx.fill();

        // Crisp dark-ink & antique-parchment coastline edge
        ctx.lineWidth = 2;
        ctx.strokeStyle = "rgba(234, 215, 180, 0.68)";
        ctx.stroke();

        // Inner topographic elevation lines & cartography hill marks
        if (island.hasHills) {
          const cx = (minX + maxX) * 0.5;
          const cy = (minY + maxY) * 0.5;
          ctx.save();
          ctx.strokeStyle = "rgba(234, 215, 180, 0.28)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(cx, cy, (maxX - minX) * 0.24, (maxY - minY) * 0.2, -0.2, 0, Math.PI * 2);
          ctx.stroke();

          // Small stylized ridge peaks
          ctx.beginPath();
          ctx.moveTo(cx - 14, cy + 4);
          ctx.lineTo(cx - 5, cy - 8);
          ctx.lineTo(cx + 3, cy + 4);
          ctx.moveTo(cx + 1, cy + 5);
          ctx.lineTo(cx + 10, cy - 5);
          ctx.lineTo(cx + 18, cy + 5);
          ctx.stroke();
          ctx.restore();
        }

        // Island sea-chart label
        if (island.labelPos) {
          ctx.save();
          ctx.fillStyle = "rgba(238, 224, 194, 0.72)";
          ctx.font = 'italic 12px Georgia, "Palatino Linotype", serif';
          ctx.textAlign = "center";
          ctx.fillText(island.name, island.labelPos.x, island.labelPos.y);
          ctx.restore();
        }
      });

      ctx.restore();
    }

    drawNavigationRoute(points, t, isSecondary, routeId = isSecondary ? "northern" : "southern") {
      const ctx = this.ctx;
      const isSelected = this.activeRouteId === routeId;
      const isBlocked = Boolean(this.routeStates[routeId]?.blocked);
      const anyBlocked = this.routeStates.southern?.blocked || this.routeStates.northern?.blocked;

      ctx.save();

      ctx.setLineDash(isBlocked ? [6, 8] : isSelected ? [10, 6] : [5, 7]);
      ctx.lineDashOffset = isBlocked ? 0 : isSelected ? -t * 22 : -t * 12;

      if (isBlocked) {
        ctx.strokeStyle = "rgba(255, 102, 78, 0.72)";
        ctx.lineWidth = 2.4;
      } else if (isSelected) {
        ctx.strokeStyle = "rgba(240, 207, 139, 0.8)";
        ctx.lineWidth = 2.4;
      } else if (anyBlocked) {
        // Highlight clear alternative route when the other route is storm-blocked
        ctx.strokeStyle = "rgba(114, 224, 180, 0.78)";
        ctx.lineWidth = 2.1;
      } else {
        ctx.strokeStyle = isSecondary
          ? "rgba(99, 197, 218, 0.42)"
          : "rgba(234, 215, 180, 0.56)";
        ctx.lineWidth = 1.6;
      }

      ctx.beginPath();
      points.forEach((pt, idx) => {
        if (idx === 0) {
          ctx.moveTo(pt.x, pt.y);
        } else {
          const prev = points[idx - 1];
          const midX = (prev.x + pt.x) * 0.5;
          const midY = (prev.y + pt.y) * 0.5 + (isSecondary ? -16 : 22);
          ctx.quadraticCurveTo(midX, midY, pt.x, pt.y);
        }
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Show sea-lane status pill when HUD is visible
      if (!this.showCornerRose) {
        const anchorIdx = isSecondary ? 2 : 3;
        const anchor = points[anchorIdx];
        if (anchor && (isBlocked || (anyBlocked && !isBlocked))) {
          const badgeText = isBlocked ? "ROUTE BLOCKED" : "ALT ROUTE OPEN";
          const badgeW = 94;
          const badgeH = 16;
          const bx = anchor.x - badgeW * 0.5;
          const by = isSecondary ? anchor.y - 28 : anchor.y + 16;

          ctx.fillStyle = isBlocked ? "rgba(62, 16, 22, 0.88)" : "rgba(12, 54, 58, 0.88)";
          ctx.strokeStyle = isBlocked ? "rgba(255, 118, 92, 0.85)" : "rgba(114, 224, 180, 0.88)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (typeof ctx.roundRect === "function") {
            ctx.roundRect(bx, by, badgeW, badgeH, 4);
          } else {
            ctx.rect(bx, by, badgeW, badgeH);
          }
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isBlocked ? "#ffb5a6" : "#a4f5d3";
          ctx.font = '700 8.5px "Segoe UI", sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(badgeText, anchor.x, by + badgeH * 0.5 + 0.5);
        }
      }

      if (!isSecondary && this.showCornerRose) {
        points.forEach((pt, idx) => {
          if (idx === 0 || idx === points.length - 1) return;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(234, 215, 180, 0.78)";
          ctx.fill();
          ctx.strokeStyle = "rgba(10, 32, 56, 0.9)";
          ctx.lineWidth = 1.2;
          ctx.stroke();
        });
      }

      ctx.restore();
    }

    drawDeclinationStorms(t) {
      if (this.showCornerRose || this.declinationStorms.length === 0) {
        return;
      }

      const ctx = this.ctx;
      const paletteMap = {
        Mild: { rgb: "86, 194, 196", core: "#7ee3ea", arc: "#a4f5f8" },
        Moderate: { rgb: "245, 158, 66", core: "#ffc270", arc: "#ff8c3a" },
        Severe: { rgb: "204, 118, 255", core: "#e6baff", arc: "#ff5c6a" },
      };

      this.declinationStorms.forEach((storm, idx) => {
        if (storm.status !== "warning" && storm.status !== "active") {
          return;
        }
        const pal = paletteMap[storm.intensity] || paletteMap.Moderate;
        const r = storm.radius || 64;
        const pulse = 0.5 + 0.5 * Math.sin(t * 3.8 + idx);

        ctx.save();
        ctx.translate(storm.x, storm.y);

        if (storm.status === "warning") {
          const warnGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, r);
          warnGrad.addColorStop(0, `rgba(${pal.rgb}, ${0.14 + pulse * 0.1})`);
          warnGrad.addColorStop(1, `rgba(${pal.rgb}, 0)`);
          ctx.fillStyle = warnGrad;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();

          // Dashed warning perimeter
          ctx.save();
          ctx.rotate(t * 0.45);
          ctx.setLineDash([7, 6]);
          ctx.strokeStyle = `rgba(245, 191, 88, ${0.55 + pulse * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // Brewing countdown progress ring
          const ratio = Math.max(0, Math.min(1, storm.progress || 0));
          ctx.strokeStyle = pal.core;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, r - 6, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
          ctx.stroke();

          // Warning label pill
          const secLeft = Math.max(1, Math.ceil(storm.remaining || 0));
          const warnLabel = `STORM WARNING · ${storm.intensity.toUpperCase()} (${secLeft}s)`;
          ctx.fillStyle = "rgba(38, 26, 10, 0.9)";
          ctx.strokeStyle = "rgba(245, 191, 88, 0.85)";
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          if (typeof ctx.roundRect === "function") {
            ctx.roundRect(-84, -12, 168, 22, 5);
          } else {
            ctx.rect(-84, -12, 168, 22);
          }
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = "#ffe09c";
          ctx.font = '700 9px "Segoe UI", sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(warnLabel, 0, -1);
        } else {
          // Active swirling declination storm cloud & magnetic distortion
          const cloudGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, r);
          cloudGrad.addColorStop(0, `rgba(${pal.rgb}, 0.52)`);
          cloudGrad.addColorStop(0.55, "rgba(14, 24, 48, 0.72)");
          cloudGrad.addColorStop(0.92, `rgba(${pal.rgb}, 0.28)`);
          cloudGrad.addColorStop(1, `rgba(${pal.rgb}, 0)`);
          ctx.fillStyle = cloudGrad;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();

          // Counter-rotating storm vortex arms & billowing cloud lobes
          for (let lobe = 0; lobe < 5; lobe += 1) {
            const ang = t * 0.9 + (lobe * Math.PI * 2) / 5;
            const lx = Math.cos(ang) * (r * 0.36);
            const ly = Math.sin(ang) * (r * 0.36);
            ctx.beginPath();
            ctx.arc(lx, ly, r * 0.34, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${pal.rgb}, ${0.09 + pulse * 0.06})`;
            ctx.fill();
          }

          for (let ring = 0; ring < 3; ring += 1) {
            const ringR = r * (0.42 + ring * 0.24);
            const speed = (ring % 2 === 0 ? 1 : -1.35) * (storm.intensity === "Severe" ? 2.2 : 1.4);
            ctx.save();
            ctx.rotate(t * speed + ring * 1.4);
            ctx.strokeStyle = `rgba(${pal.rgb}, ${0.58 - ring * 0.1})`;
            ctx.lineWidth = 2.3 - ring * 0.4;
            ctx.setLineDash([16, 10]);
            ctx.beginPath();
            ctx.arc(0, 0, ringR, 0, Math.PI * 1.65);
            ctx.stroke();
            ctx.restore();
          }

          // Expanding barometric shockwave ring
          const shockPhase = (t * 0.65 + idx * 0.3) % 1;
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.35 + shockPhase * 0.68), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${pal.rgb}, ${(1 - shockPhase) * 0.38})`;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Magnetic lightning arcs inside active zone with glow halo
          const boltCount = storm.intensity === "Severe" ? 4 : storm.intensity === "Moderate" ? 3 : 2;
          ctx.save();
          ctx.shadowColor = pal.core;
          ctx.shadowBlur = 10;
          ctx.strokeStyle = pal.core;
          ctx.lineWidth = 1.7;
          for (let b = 0; b < boltCount; b += 1) {
            const baseAng = t * 2.4 + (b * Math.PI * 2) / boltCount;
            const r1 = r * 0.22;
            const r2 = r * 0.8;
            const midAng = baseAng + Math.sin(t * 9 + b * 3) * 0.28;
            ctx.beginPath();
            ctx.moveTo(Math.cos(baseAng) * r1, Math.sin(baseAng) * r1);
            ctx.lineTo(Math.cos(midAng) * (r * 0.54), Math.sin(midAng) * (r * 0.54));
            ctx.lineTo(Math.cos(baseAng + 0.18) * r2, Math.sin(baseAng + 0.18) * r2);
            ctx.stroke();
          }
          ctx.restore();

          // Outer hazard ring
          ctx.strokeStyle = `rgba(${pal.rgb}, ${0.72 + pulse * 0.24})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
          ctx.stroke();

          // Blockade emblem + Storm Zone label
          ctx.strokeStyle = pal.arc;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-7, -7);
          ctx.lineTo(7, 7);
          ctx.moveTo(7, -7);
          ctx.lineTo(-7, 7);
          ctx.stroke();

          const activeLabel = `${storm.zone.toUpperCase()} · ${storm.intensity.toUpperCase()}`;
          ctx.fillStyle = "rgba(12, 18, 34, 0.92)";
          ctx.strokeStyle = pal.core;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          if (typeof ctx.roundRect === "function") {
            ctx.roundRect(-86, r - 12, 172, 18, 4);
          } else {
            ctx.rect(-86, r - 12, 172, 18);
          }
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = pal.core;
          ctx.font = '700 8.5px "Segoe UI", sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(activeLabel, 0, r - 2.5);
        }

        ctx.restore();
      });
    }

    drawOriginPortMarker() {
      const origin = this.primaryRoute[0];
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(origin.x, origin.y);

      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(13, 44, 74, 0.92)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(234, 215, 180, 0.88)";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = "#56c2c4";
      ctx.fill();

      ctx.restore();
    }

    drawDestinationMarker(t) {
      const { x, y, label } = this.destination;
      const ctx = this.ctx;
      const pulse = (t * 0.55) % 1;

      ctx.save();
      ctx.translate(x, y);

      // Expanding beacon ripple
      ctx.beginPath();
      ctx.arc(0, 0, 12 + pulse * 26, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(86, 194, 196, ${(1 - pulse) * 0.55})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Warm parchment halo
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
      glow.addColorStop(0, "rgba(240, 207, 139, 0.48)");
      glow.addColorStop(1, "rgba(240, 207, 139, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();

      // Cartographer's X-marks-the-spot + ring
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(10, 30, 52, 0.85)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#f0cf8b";
      ctx.stroke();

      ctx.strokeStyle = "#e37b42";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.lineTo(6, 6);
      ctx.moveTo(6, -6);
      ctx.lineTo(-6, 6);
      ctx.stroke();

      // Antique parchment destination tag
      const tagW = 96;
      const tagH = 20;
      const tagX = -tagW / 2;
      const tagY = 20;
      const tagR = 4;
      ctx.fillStyle = "rgba(18, 43, 70, 0.9)";
      ctx.strokeStyle = "rgba(234, 215, 180, 0.72)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(tagX, tagY, tagW, tagH, tagR);
      } else {
        ctx.moveTo(tagX + tagR, tagY);
        ctx.lineTo(tagX + tagW - tagR, tagY);
        ctx.quadraticCurveTo(tagX + tagW, tagY, tagX + tagW, tagY + tagR);
        ctx.lineTo(tagX + tagW, tagY + tagH - tagR);
        ctx.quadraticCurveTo(tagX + tagW, tagY + tagH, tagX + tagW - tagR, tagY + tagH);
        ctx.lineTo(tagX + tagR, tagY + tagH);
        ctx.quadraticCurveTo(tagX, tagY + tagH, tagX, tagY + tagH - tagR);
        ctx.lineTo(tagX, tagY + tagR);
        ctx.quadraticCurveTo(tagX, tagY, tagX + tagR, tagY);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f2e4c6";
      ctx.font = '700 9.5px Georgia, "Palatino Linotype", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 0, tagY + tagH * 0.5 + 0.5);

      ctx.restore();
    }

    drawCornerCompassRose(t) {
      const { x, y, radius } = this.compassCenter;
      const ctx = this.ctx;

      ctx.save();
      ctx.translate(x, y);

      // Soft dark backdrop disc so compass stays crisp over map lines
      ctx.beginPath();
      ctx.arc(0, 0, radius + 8, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(5, 18, 34, 0.78)";
      ctx.fill();

      // Outer antique parchment & brass rings
      ctx.strokeStyle = "rgba(234, 215, 180, 0.78)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(212, 169, 98, 0.48)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, radius - 9, 0, Math.PI * 2);
      ctx.stroke();

      // 72-step degree tick ring
      for (let i = 0; i < 72; i += 1) {
        const angle = (i / 72) * Math.PI * 2;
        const isMajor = i % 9 === 0;
        const innerR = isMajor ? radius - 11 : i % 3 === 0 ? radius - 7 : radius - 4;
        ctx.strokeStyle = isMajor ? "rgba(240, 207, 139, 0.85)" : "rgba(212, 169, 98, 0.42)";
        ctx.lineWidth = isMajor ? 1.6 : 0.9;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * innerR, Math.sin(angle) * innerR);
        ctx.lineTo(Math.cos(angle) * (radius - 1), Math.sin(angle) * (radius - 1));
        ctx.stroke();
      }

      // Secondary intercardinal star (NE, SE, SW, NW)
      const interLen = radius * 0.56;
      const interBase = 11;
      for (let k = 0; k < 4; k += 1) {
        ctx.save();
        ctx.rotate((k * Math.PI) / 2 + Math.PI / 4);
        ctx.beginPath();
        ctx.moveTo(0, -interLen);
        ctx.lineTo(interBase, 0);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fillStyle = "rgba(212, 169, 98, 0.68)";
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -interLen);
        ctx.lineTo(-interBase, 0);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fillStyle = "rgba(18, 52, 84, 0.9)";
        ctx.fill();
        ctx.restore();
      }

      // Primary cardinal star (N, E, S, W)
      const cardLen = radius * 0.78;
      const cardBase = 14;
      for (let k = 0; k < 4; k += 1) {
        ctx.save();
        ctx.rotate((k * Math.PI) / 2);

        ctx.beginPath();
        ctx.moveTo(0, -cardLen);
        ctx.lineTo(cardBase, 0);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fillStyle = k === 0 ? "#e37b42" : "#ead7b4";
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -cardLen);
        ctx.lineTo(-cardBase, 0);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fillStyle = k === 0 ? "#9c4b22" : "#8b7248";
        ctx.fill();
        ctx.restore();
      }

      // Gently oscillating magnetic pointer overlay
      ctx.save();
      ctx.rotate(Math.sin(t * 0.9) * 0.06);
      ctx.strokeStyle = "rgba(245, 232, 200, 0.75)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -radius * 0.62);
      ctx.lineTo(0, radius * 0.45);
      ctx.stroke();
      ctx.restore();

      // Center brass cap
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fillStyle = "#f0cf8b";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#08192e";
      ctx.stroke();

      // Cardinal letters
      ctx.fillStyle = "#f2e4c6";
      ctx.font = '700 12px Georgia, "Palatino Linotype", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const labelOffset = radius + 17;
      ctx.fillText("N", 0, -labelOffset);
      ctx.fillText("S", 0, labelOffset);
      ctx.fillText("E", labelOffset, 0);
      ctx.fillText("W", -labelOffset, 0);

      ctx.restore();
    }

    drawScaleBar() {
      const ctx = this.ctx;
      const x = 1015;
      const y = 668;
      const w = 150;
      const h = 6;

      ctx.save();
      ctx.fillStyle = "rgba(234, 215, 180, 0.72)";
      ctx.font = '600 9.5px Georgia, "Palatino Linotype", serif';
      ctx.textAlign = "center";
      ctx.fillText("0          50         100 LEAGUES", x + w * 0.5, y - 6);

      const segments = 4;
      const segW = w / segments;
      for (let i = 0; i < segments; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(234, 215, 180, 0.78)" : "rgba(16, 52, 84, 0.85)";
        ctx.fillRect(x + i * segW, y, segW, h);
      }
      ctx.strokeStyle = "rgba(234, 215, 180, 0.78)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }

    drawChartNeatline() {
      const ctx = this.ctx;
      const margin = 24;
      const w = this.width - margin * 2;
      const h = this.height - margin * 2;

      ctx.save();
      ctx.strokeStyle = "rgba(234, 215, 180, 0.24)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(margin, margin, w, h);

      ctx.strokeStyle = "rgba(86, 194, 196, 0.14)";
      ctx.lineWidth = 1;
      ctx.strokeRect(margin + 5, margin + 5, w - 10, h - 10);
      ctx.restore();
    }

    drawParticles() {
      const ctx = this.ctx;
      ctx.save();
      for (const p of this.particles) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle =
          p.tone === "parchment"
            ? `rgba(234, 215, 180, ${p.alpha})`
            : `rgba(86, 194, 196, ${p.alpha})`;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /**
   * Centralized game state factory shared across HUD, Bellows Rig, and Air Pressure systems.
   */
  const createInitialGameState = () => ({
    level: 3,
    airPressure: 40,
    airPressureMax: 100,
    forgeTemp: 627,
    forgeTempMin: 100,
    forgeTempMax: 1200,
    forgeTargetTemp: 717,
    hearths: [
      {
        id: "aft",
        label: "Hearth I",
        shortLabel: "I",
        temp: 680,
        min: 100,
        max: 1200,
        target: 700,
        lowThreshold: 600,
        highThreshold: 800,
      },
      {
        id: "core",
        label: "Hearth II",
        shortLabel: "II",
        temp: 540,
        min: 100,
        max: 1200,
        target: 800,
        lowThreshold: 700,
        highThreshold: 900,
      },
      {
        id: "bow",
        label: "Hearth III",
        shortLabel: "III",
        temp: 660,
        min: 100,
        max: 1200,
        target: 650,
        lowThreshold: 550,
        highThreshold: 750,
      },
    ],
    heatingObjective: {
      holdSeconds: 0,
      requiredSeconds: 1.5,
      completed: false,
    },
    energy: 85,
    energyMax: 100,
    progress: 0,
    phase: "Expansion",
    phaseDuration: 25,
    phaseRemaining: 25,
    ambientTemp: 22,
    ambientTempMin: 8,
    ambientTempMax: 46,
    ambientDriftRate: 3.5,
    bellowsActive: false,
    bellowsPumpCount: 0,
    usingStoredAir: false,
    airBladders: [
      { id: "port", label: "Port Bladder", stored: 0, max: 100 },
      { id: "starboard", label: "Stbd Bladder", stored: 0, max: 100 },
    ],
    selectedRoute: "southern",
    routes: {
      southern: { id: "southern", name: "South Route", blocked: false },
      northern: { id: "northern", name: "North Route", blocked: false },
    },
    stormStatus: "Clear",
    stormIntensity: null,
    storms: [],
    resources: {
      lowThresholds: {
        compressedAir: 25,
        storedAir: 40,
        energy: 25,
      },
      costs: {
        bellowsPumpEnergy: 6,
        bladderTransferEnergy: 2,
        hearthStokeEnergy: 2,
        hearthStokeAir: 12,
      },
      consumed: {
        compressedAir: 0,
        storedAir: 0,
        energy: 0,
      },
      hearthUsage: {
        aft: { stokes: 0, airUsed: 0, energyUsed: 0 },
        core: { stokes: 0, airUsed: 0, energyUsed: 0 },
        bow: { stokes: 0, airUsed: 0, energyUsed: 0 },
      },
      dynamoRechargeRate: 1.6,
    },
    scoring: {
      stageScore: 0,
      totalScore: 0,
      breakdown: {
        actions: 0,
        objectives: 0,
        efficiency: 0,
        penalties: 0,
      },
      levelBestScores: { 1: 0, 2: 0, 3: 0 },
      levelRatings: {},
    },
  });

  /**
   * Manages the Player Heads-Up Display (HUD) backed by the centralized game state.
   */
  class PlayerHUD {
    constructor(container, gameState) {
      this.container = container;
      this.state = gameState;
      this.root = document.getElementById("game-hud");
      this.elements = {
        levelValue: document.getElementById("hud-level-value"),
        phaseCard: document.getElementById("hud-phase-card"),
        phaseValue: document.getElementById("hud-phase-value"),
        phaseTimer: document.getElementById("hud-phase-timer"),
        phaseAmbient: document.getElementById("hud-ambient-temp"),
        phaseBarFill: document.getElementById("hud-phase-bar-fill"),
        phaseIcon: document.querySelector("#hud-phase-card .hud-phase-icon"),
        ambientAtmosphere: document.getElementById("ambient-atmosphere"),
        hearthsAmbientChip: document.getElementById("hearths-ambient-badge"),
        progressValue: document.getElementById("hud-progress-value"),
        progressTrack: document.getElementById("hud-progress-track"),
        progressFill: document.getElementById("hud-progress-fill"),
        energyCard: document.getElementById("hud-energy-card"),
        energyStateTag: document.getElementById("hud-energy-state-tag"),
        energyValue: document.getElementById("hud-energy-value"),
        energyTrack: document.getElementById("hud-energy-track"),
        energyFill: document.getElementById("hud-energy-fill"),
        airCard: document.getElementById("hud-air-card"),
        airStateTag: document.getElementById("hud-air-state-tag"),
        airValue: document.getElementById("hud-air-value"),
        airTrack: document.getElementById("hud-air-track"),
        airFill: document.getElementById("hud-air-fill"),
        forgeCard: document.getElementById("hud-forge-card"),
        forgeStateTag: document.getElementById("hud-forge-state-tag"),
        forgeTargetMarker: document.getElementById("hud-forge-target-marker"),
        forgeValue: document.getElementById("hud-forge-value"),
        forgeTrack: document.getElementById("hud-forge-track"),
        forgeFill: document.getElementById("hud-forge-fill"),
      };

      this.update(this.state);
    }

    show() {
      if (!this.root) return;
      this.root.classList.remove("is-hidden");
      if (this.container) {
        this.container.classList.add("is-hud-active");
      }
    }

    hide() {
      if (!this.root) return;
      this.root.classList.add("is-hidden");
      if (this.container) {
        this.container.classList.remove("is-hud-active");
      }
    }

    clamp(value, min, max) {
      const numeric = Number(value);
      if (Number.isNaN(numeric)) return min;
      return Math.max(min, Math.min(max, numeric));
    }

    updateBarGauge(trackEl, fillEl, value, max) {
      const safeMax = Math.max(1, Number(max) || 100);
      const safeVal = this.clamp(value, 0, safeMax);
      const pct = (safeVal / safeMax) * 100;

      if (fillEl) {
        fillEl.style.width = `${pct.toFixed(1)}%`;
      }
      if (trackEl) {
        trackEl.setAttribute("aria-valuemax", String(safeMax));
        trackEl.setAttribute("aria-valuenow", String(Math.round(safeVal)));
      }
      return { safeVal, safeMax, pct };
    }

    setLevel(level) {
      const safeLevel = Math.max(1, Math.round(Number(level) || 1));
      this.state.level = safeLevel;
      if (this.elements.levelValue) {
        this.elements.levelValue.textContent = String(safeLevel).padStart(2, "0");
      }
      return safeLevel;
    }

    setAirPressure(value, max = this.state.airPressureMax) {
      const { safeVal, safeMax, pct } = this.updateBarGauge(
        this.elements.airTrack,
        this.elements.airFill,
        value,
        max
      );
      this.state.airPressure = safeVal;
      this.state.airPressureMax = safeMax;

      const roundedPct = Math.round(pct);
      const isLow = roundedPct <= 25;
      const isMax = roundedPct >= 100;
      const isUsing = Boolean(this.state.usingStoredAir && safeVal > 0);

      if (this.elements.airValue) {
        this.elements.airValue.textContent = `${roundedPct}%`;
      }
      if (this.elements.airCard) {
        this.elements.airCard.classList.toggle("is-low-pressure", isLow);
        this.elements.airCard.classList.toggle("is-max-pressure", isMax);
        this.elements.airCard.classList.toggle("is-using-air", isUsing);
      }
      if (this.elements.airStateTag) {
        const tag = this.elements.airStateTag;
        tag.classList.toggle("is-hidden", !isLow && !isMax);
        tag.classList.toggle("is-low", isLow);
        tag.classList.toggle("is-max", isMax);
        if (isLow) tag.textContent = "LOW";
        else if (isMax) tag.textContent = "MAX";
      }
      return safeVal;
    }

    setForgeTemperature(
      value,
      min = this.state.forgeTempMin,
      max = this.state.forgeTempMax,
      target = this.state.forgeTargetTemp,
      bandOverride = null
    ) {
      const safeMin = Number(min) || 100;
      const safeMax = Math.max(safeMin + 1, Number(max) || 1200);
      const safeVal = this.clamp(value, safeMin, safeMax);
      const span = safeMax - safeMin;
      const pct = ((safeVal - safeMin) / span) * 100;
      const targetPct = this.clamp(((Number(target) - safeMin) / span) * 100, 0, 100);

      this.state.forgeTemp = safeVal;
      this.state.forgeTempMin = safeMin;
      this.state.forgeTempMax = safeMax;
      this.state.forgeTargetTemp = Number(target) || 717;

      if (this.elements.forgeFill) {
        this.elements.forgeFill.style.width = `${pct.toFixed(1)}%`;
      }
      if (this.elements.forgeTrack) {
        this.elements.forgeTrack.setAttribute("aria-valuemin", String(safeMin));
        this.elements.forgeTrack.setAttribute("aria-valuemax", String(safeMax));
        this.elements.forgeTrack.setAttribute("aria-valuenow", String(Math.round(safeVal)));
      }
      if (this.elements.forgeTargetMarker) {
        this.elements.forgeTargetMarker.style.left = `${targetPct.toFixed(1)}%`;
        this.elements.forgeTargetMarker.setAttribute("title", `Target Avg: ${Math.round(this.state.forgeTargetTemp)}°C`);
      }
      if (this.elements.forgeValue) {
        this.elements.forgeValue.textContent = `${Math.round(safeVal)}°C`;
      }

      const band = bandOverride || (safeVal < 600 ? "low" : safeVal > 900 ? "high" : "stable");
      const isLow = band === "low";
      const isHigh = band === "high";
      const isStable = band === "stable";

      if (this.elements.forgeCard) {
        this.elements.forgeCard.classList.toggle("is-forge-low", isLow);
        this.elements.forgeCard.classList.toggle("is-forge-stable", isStable);
        this.elements.forgeCard.classList.toggle("is-forge-high", isHigh);
      }
      if (this.elements.forgeStateTag) {
        const tag = this.elements.forgeStateTag;
        tag.classList.toggle("is-low", isLow);
        tag.classList.toggle("is-stable", isStable);
        tag.classList.toggle("is-high", isHigh);
        tag.textContent = isLow ? "LOW" : isHigh ? "HIGH" : "STABLE";
      }

      return safeVal;
    }

    setEnergy(current, max = this.state.energyMax) {
      const { safeVal, safeMax, pct } = this.updateBarGauge(
        this.elements.energyTrack,
        this.elements.energyFill,
        current,
        max
      );
      this.state.energy = safeVal;
      this.state.energyMax = safeMax;
      const rounded = Math.round(safeVal);
      const isEmpty = rounded <= 0;
      const isLow = rounded <= (this.state.resources?.lowThresholds?.energy ?? 25);

      if (this.elements.energyValue) {
        this.elements.energyValue.textContent = `${rounded} / ${Math.round(safeMax)}`;
      }
      if (this.elements.energyCard) {
        this.elements.energyCard.classList.toggle("is-low-energy", isLow);
      }
      if (this.elements.energyStateTag) {
        const tag = this.elements.energyStateTag;
        tag.classList.toggle("is-hidden", !isLow);
        if (isEmpty) tag.textContent = "EMPTY";
        else if (isLow) tag.textContent = "LOW";
      }
      return safeVal;
    }

    setProgress(percent) {
      const { safeVal } = this.updateBarGauge(
        this.elements.progressTrack,
        this.elements.progressFill,
        percent,
        100
      );
      this.state.progress = safeVal;
      if (this.elements.progressValue) {
        this.elements.progressValue.textContent = `${Math.round(safeVal)}%`;
      }
      return safeVal;
    }

    setPhase(
      phase,
      remaining = this.state.phaseRemaining,
      duration = this.state.phaseDuration,
      ambientTemp = this.state.ambientTemp
    ) {
      const normalized =
        String(phase).trim().toLowerCase() === "contraction" ? "Contraction" : "Expansion";
      this.state.phase = normalized;

      const isExpansion = normalized === "Expansion";
      const safeDuration = Math.max(1, Number(duration) || 25);
      const safeRemaining = this.clamp(remaining, 0, safeDuration);
      const barPct = (safeRemaining / safeDuration) * 100;
      const roundedAmb = Math.round(Number(ambientTemp) ?? 22);
      const arrow = isExpansion ? "▲" : "▼";

      if (this.elements.phaseCard) {
        this.elements.phaseCard.classList.toggle("is-expansion", isExpansion);
        this.elements.phaseCard.classList.toggle("is-contraction", !isExpansion);
      }
      if (this.elements.phaseValue) {
        this.elements.phaseValue.textContent = normalized;
      }
      if (this.elements.phaseTimer) {
        this.elements.phaseTimer.textContent = `${Math.ceil(safeRemaining)}s`;
      }
      if (this.elements.phaseAmbient) {
        this.elements.phaseAmbient.textContent = `${roundedAmb}°C ${arrow}`;
      }
      if (this.elements.phaseBarFill) {
        this.elements.phaseBarFill.style.width = `${barPct.toFixed(1)}%`;
      }
      if (this.elements.ambientAtmosphere) {
        this.elements.ambientAtmosphere.classList.toggle("is-expansion", isExpansion);
        this.elements.ambientAtmosphere.classList.toggle("is-contraction", !isExpansion);
      }
      if (this.elements.hearthsAmbientChip) {
        this.elements.hearthsAmbientChip.classList.toggle("is-expansion", isExpansion);
        this.elements.hearthsAmbientChip.classList.toggle("is-contraction", !isExpansion);
        this.elements.hearthsAmbientChip.textContent = `Amb ${roundedAmb}°C ${arrow}`;
      }
      if (this.elements.phaseIcon) {
        const pathData = isExpansion
          ? "M8 8L4 12L8 16 M16 8L20 12L16 16 M4 12H9.5 M14.5 12H20"
          : "M4 8L8 12L4 16 M20 8L16 12L20 16 M2 12H8 M16 12H22";
        const pathEl = this.elements.phaseIcon.querySelector("path");
        if (pathEl) {
          pathEl.setAttribute("d", pathData);
        }
      }
      return normalized;
    }

    update(data = {}) {
      if (data.level !== undefined) this.setLevel(data.level);
      if (data.airPressure !== undefined || data.airPressureMax !== undefined) {
        this.setAirPressure(
          data.airPressure !== undefined ? data.airPressure : this.state.airPressure,
          data.airPressureMax !== undefined ? data.airPressureMax : this.state.airPressureMax
        );
      }
      if (data.forgeTemp !== undefined || data.forgeTempMax !== undefined) {
        this.setForgeTemperature(
          data.forgeTemp !== undefined ? data.forgeTemp : this.state.forgeTemp,
          this.state.forgeTempMin,
          data.forgeTempMax !== undefined ? data.forgeTempMax : this.state.forgeTempMax,
          this.state.forgeTargetTemp
        );
      }
      if (data.energy !== undefined || data.energyMax !== undefined) {
        this.setEnergy(
          data.energy !== undefined ? data.energy : this.state.energy,
          data.energyMax !== undefined ? data.energyMax : this.state.energyMax
        );
      }
      if (data.progress !== undefined) this.setProgress(data.progress);
      if (data.phase !== undefined) this.setPhase(data.phase);
    }

    getState() {
      return { ...this.state };
    }
  }

  /**
   * Interactive Compass Navigation System.
   * Computes azimuth (0-359 deg) from player position to destination coordinates
   * and drives smooth spring-damped needle rotation + destination direction indicators.
   */
  class CompassNavigator {
    constructor(mapRenderer) {
      this.mapRenderer = mapRenderer;
      this.elements = {
        nav: document.getElementById("compass-nav"),
        dialBtn: document.getElementById("compass-dial-btn"),
        ticksGroup: document.getElementById("compass-ticks"),
        needle: document.getElementById("compass-azimuth-needle"),
        destBug: document.getElementById("compass-dest-bug"),
        degreeValue: document.getElementById("compass-degree-value"),
        cardinalValue: document.getElementById("compass-cardinal-value"),
        destIndicator: document.getElementById("compass-dest-indicator"),
        stormAlert: document.getElementById("compass-storm-alert"),
        stormAlertText: document.getElementById("compass-storm-alert-text"),
      };

      this.playerPos = { x: 186, y: 318 };
      this.destination = { x: 1096, y: 224, name: "Bellows Haven" };

      this.targetAngle = this.computeAzimuth(this.playerPos, this.destination);
      this.currentAngle = this.targetAngle;
      this.angularVelocity = 0;
      this.pingTimer = 0;

      this.declinationAmplitude = 0;
      this.declinationOffset = 0;
      this.declinationTime = 0;
      this.stormMeta = {
        state: "clear",
        intensity: null,
        selectedRouteBlocked: false,
        alternativeRouteName: null,
        selectedRouteName: "South Route",
      };

      this.buildDialTicks();
      this.syncReadouts();
    }

    buildDialTicks() {
      const group = this.elements.ticksGroup;
      if (!group || group.childElementCount > 0) {
        return;
      }

      const svgNs = "http://www.w3.org/2000/svg";
      const cx = 110;
      const cy = 110;

      for (let i = 0; i < 72; i += 1) {
        const angleRad = ((i * 5) - 90) * (Math.PI / 180);
        const isCardinal = i % 18 === 0;
        const isMajor = i % 6 === 0;
        const outerR = 99;
        const innerR = isCardinal ? 87 : isMajor ? 90 : 94;

        const line = document.createElementNS(svgNs, "line");
        line.setAttribute("x1", (cx + Math.cos(angleRad) * innerR).toFixed(2));
        line.setAttribute("y1", (cy + Math.sin(angleRad) * innerR).toFixed(2));
        line.setAttribute("x2", (cx + Math.cos(angleRad) * outerR).toFixed(2));
        line.setAttribute("y2", (cy + Math.sin(angleRad) * outerR).toFixed(2));
        line.setAttribute(
          "stroke",
          isCardinal ? "#f0cf8b" : isMajor ? "rgba(234, 215, 180, 0.72)" : "rgba(212, 169, 98, 0.35)"
        );
        line.setAttribute("stroke-width", isCardinal ? "2" : isMajor ? "1.3" : "0.85");
        group.appendChild(line);
      }
    }

    computeAzimuth(from, to) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      if (dx === 0 && dy === 0) {
        return 0;
      }
      const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
      return ((deg % 360) + 360) % 360;
    }

    normalizeDegrees(deg) {
      return ((deg % 360) + 360) % 360;
    }

    formatCompassCardinal(deg) {
      const sectors = [
        "N", "NNE", "NE", "ENE",
        "E", "ESE", "SE", "SSE",
        "S", "SSW", "SW", "WSW",
        "W", "WNW", "NW", "NNW",
      ];
      const index = Math.round(this.normalizeDegrees(deg) / 22.5) % 16;
      return sectors[index];
    }

    setPlayerPosition(x, y) {
      this.playerPos.x = Number(x) || 0;
      this.playerPos.y = Number(y) || 0;
      this.mapRenderer.setPlayerPosition(this.playerPos.x, this.playerPos.y);
      this.recalculate();
    }

    setDestination(x, y, name = this.destination.name) {
      this.destination.x = Number(x) || 0;
      this.destination.y = Number(y) || 0;
      this.destination.name = name;
      this.mapRenderer.setDestination(this.destination.x, this.destination.y, "DESTINATION");
      this.recalculate();
    }

    recalculate() {
      this.targetAngle = this.computeAzimuth(this.playerPos, this.destination);
      this.syncReadouts();
    }

    ping() {
      this.angularVelocity += 165;
      this.pingTimer = 1.1;
      if (this.elements.dialBtn) {
        this.elements.dialBtn.classList.add("is-pinging");
      }
      this.mapRenderer.triggerSightlinePulse();
    }

    setDeclinationState(meta = {}) {
      this.declinationAmplitude = Number(meta.interferenceDeg) || 0;
      this.stormMeta = {
        state: meta.state || "clear",
        intensity: meta.intensity || null,
        selectedRouteBlocked: Boolean(meta.selectedRouteBlocked),
        alternativeRouteName: meta.alternativeRouteName || null,
        selectedRouteName: meta.selectedRouteName || "South Route",
      };

      if (this.declinationAmplitude <= 0) {
        this.declinationOffset = 0;
      }

      const { nav, stormAlert, stormAlertText } = this.elements;
      const isDeclinationActive = this.stormMeta.state === "active" && this.declinationAmplitude > 0;
      const isWarning = this.stormMeta.state === "warning";

      if (nav) {
        nav.classList.toggle("has-declination", isDeclinationActive);
      }

      if (stormAlert && stormAlertText) {
        if (this.stormMeta.selectedRouteBlocked && this.stormMeta.alternativeRouteName) {
          stormAlert.classList.remove("is-hidden", "is-warning");
          stormAlertText.textContent = `Route Blocked · Switch ${this.stormMeta.alternativeRouteName}`;
        } else if (isDeclinationActive) {
          stormAlert.classList.remove("is-hidden", "is-warning");
          stormAlertText.textContent = `${this.stormMeta.intensity} Declination ±${Math.round(this.declinationAmplitude)}°`;
        } else if (isWarning) {
          stormAlert.classList.remove("is-hidden");
          stormAlert.classList.add("is-warning");
          stormAlertText.textContent = `Storm Warning · ${this.stormMeta.intensity || "Brewing"}`;
        } else {
          stormAlert.classList.add("is-hidden");
          stormAlert.classList.remove("is-warning");
        }
      }

      this.syncReadouts();
    }

    step(dt, reduceMotion = false) {
      if (this.pingTimer > 0) {
        this.pingTimer = Math.max(0, this.pingTimer - dt);
        if (this.pingTimer === 0 && this.elements.dialBtn) {
          this.elements.dialBtn.classList.remove("is-pinging");
        }
      }

      if (this.declinationAmplitude > 0) {
        this.declinationTime += dt;
        const wobble =
          Math.sin(this.declinationTime * 3.1) * 0.72 +
          Math.cos(this.declinationTime * 6.4) * 0.28;
        this.declinationOffset = wobble * this.declinationAmplitude;
      } else {
        this.declinationOffset = 0;
      }

      const effectiveTarget = this.normalizeDegrees(this.targetAngle + this.declinationOffset);

      if (reduceMotion) {
        this.currentAngle = effectiveTarget;
        this.angularVelocity = 0;
        this.syncReadouts();
        return;
      }

      const delta = ((effectiveTarget - this.currentAngle + 540) % 360) - 180;
      const stiffness = 46;
      const damping = 9.2;

      this.angularVelocity += (delta * stiffness - this.angularVelocity * damping) * dt;
      this.currentAngle = this.normalizeDegrees(this.currentAngle + this.angularVelocity * dt);
      this.syncReadouts();
    }

    syncReadouts() {
      const { needle, destBug, degreeValue, cardinalValue, destIndicator } = this.elements;
      const displayDeg = Math.round(this.currentAngle) % 360;
      const targetDeg = Math.round(this.targetAngle) % 360;
      const needleStr = this.currentAngle.toFixed(2);
      const bugStr = this.targetAngle.toFixed(2);
      if (!this.lastReadout) {
        this.lastReadout = { needleStr: "", bugStr: "", degText: "", cardText: "", destText: "" };
      }

      if (needle && this.lastReadout.needleStr !== needleStr) {
        this.lastReadout.needleStr = needleStr;
        needle.setAttribute("transform", `rotate(${needleStr} 110 110)`);
      }
      if (destBug && this.lastReadout.bugStr !== bugStr) {
        this.lastReadout.bugStr = bugStr;
        destBug.setAttribute("transform", `rotate(${bugStr} 110 110)`);
      }
      const degText = `${String(displayDeg).padStart(3, "0")}°`;
      if (degreeValue && this.lastReadout.degText !== degText) {
        this.lastReadout.degText = degText;
        degreeValue.textContent = degText;
      }
      const cardText = this.formatCompassCardinal(displayDeg);
      if (cardinalValue && this.lastReadout.cardText !== cardText) {
        this.lastReadout.cardText = cardText;
        cardinalValue.textContent = cardText;
      }
      if (destIndicator) {
        const destText =
          this.stormMeta?.selectedRouteBlocked && this.stormMeta?.alternativeRouteName
            ? `Blocked · Plot ${this.stormMeta.alternativeRouteName}`
            : `Dest ${String(targetDeg).padStart(3, "0")}° · ${this.stormMeta?.selectedRouteName || "Bellows Haven"}`;
        if (this.lastReadout.destText !== destText) {
          this.lastReadout.destText = destText;
          destIndicator.textContent = destText;
        }
      }
    }

    getState() {
      return {
        playerPos: { ...this.playerPos },
        destination: { ...this.destination },
        targetDegrees: Math.round(this.targetAngle) % 360,
        currentDegrees: Math.round(this.currentAngle) % 360,
        cardinal: this.formatCompassCardinal(this.currentAngle),
        declinationOffset: Number(this.declinationOffset.toFixed(1)),
        declinationAmplitude: this.declinationAmplitude,
        routeBlocked: Boolean(this.stormMeta?.selectedRouteBlocked),
      };
    }
  }

  /**
   * Player Movement System.
   * Supports smooth Arrow/WASD sailing constrained within map bounds and the
   * designated sea-route corridor, updating compass, checkpoints, and HUD progress.
   */
  class PlayerController {
    constructor(mapRenderer, compass, hud, sound) {
      this.mapRenderer = mapRenderer;
      this.compass = compass;
      this.hud = hud;
      this.sound = sound;

      this.elements = {
        posValue: document.getElementById("compass-pos-value"),
        toast: document.getElementById("hud-checkpoint-toast"),
        toastEyebrow: document.getElementById("hud-checkpoint-eyebrow"),
        toastTitle: document.getElementById("hud-checkpoint-title"),
      };

      this.bounds = {
        minX: 44,
        maxX: CONFIG.logicalWidth - 44,
        minY: 44,
        maxY: CONFIG.logicalHeight - 44,
      };

      this.maxSpeed = 152;
      this.accel = 9.5;
      this.drag = 7.5;
      this.checkpointRadius = 26;

      this.pressedKeys = new Set();
      this.active = false;
      this.wakeTimer = 0;
      this.toastTimer = 0;
      this.selectedRouteId = "southern";
      this.stormObstacles = [];
      this.stormToastCooldown = 0;
      this.southernFilterNames = null;

      this.reset();
    }

    configureForLevel(levelConfig = {}) {
      this.maxSpeed = Number(levelConfig.shipMaxSpeed) || 152;
      this.southernFilterNames = Array.isArray(levelConfig.southernWaypoints)
        ? levelConfig.southernWaypoints
        : null;
      this.reset();
    }

    reset() {
      const start = this.mapRenderer.primaryRoute[0];
      const dest = this.mapRenderer.primaryRoute[this.mapRenderer.primaryRoute.length - 1];

      this.pos = { x: start.x, y: start.y };
      this.vel = { x: 0, y: 0 };
      this.heading = Math.atan2(dest.x - start.x, -(dest.y - start.y));

      const buildCheckpoints = (pts, filterNames = null) =>
        pts
          .slice(1)
          .filter((pt) => !filterNames || filterNames.includes(pt.name))
          .map((pt, idx) => ({
            x: pt.x,
            y: pt.y,
            name: pt.name || `Waypoint ${idx + 1}`,
            reached: false,
            ripple: 0,
          }));

      this.routeCheckpoints = {
        southern: buildCheckpoints(this.mapRenderer.primaryRoute, this.southernFilterNames),
        northern: buildCheckpoints(this.mapRenderer.secondaryRoute),
      };
      this.selectedRouteId = "southern";
      this.checkpoints = this.routeCheckpoints.southern;

      this.hideBanner();
      this.mapRenderer.setCheckpoints(this.checkpoints);
      this.syncVisuals(0);
    }

    hideBanner() {
      this.toastTimer = 0;
      if (this.elements.toast) {
        this.elements.toast.classList.add("is-hidden");
      }
    }

    isDestinationReached() {
      return (
        this.checkpoints.length > 0 &&
        Boolean(this.checkpoints[this.checkpoints.length - 1].reached)
      );
    }

    setSelectedRoute(routeId) {
      if (!this.routeCheckpoints || !this.routeCheckpoints[routeId]) {
        return;
      }
      this.selectedRouteId = routeId;
      this.checkpoints = this.routeCheckpoints[routeId];
      this.mapRenderer.setCheckpoints(this.checkpoints);
      const proj = this.projectOntoSeaRoute(this.pos.x, this.pos.y);
      this.syncVisuals(proj.progressRatio, this.getSpeedRatio());
    }

    setStormObstacles(storms) {
      this.stormObstacles = Array.isArray(storms) ? storms : [];
    }

    setActive(isActive) {
      this.active = Boolean(isActive);
      if (!this.active) {
        this.clearKeys();
      }
    }

    clearKeys() {
      this.pressedKeys.clear();
      this.vel.x = 0;
      this.vel.y = 0;
    }

    isMovementKey(code) {
      return (
        code === "ArrowUp" ||
        code === "ArrowDown" ||
        code === "ArrowLeft" ||
        code === "ArrowRight" ||
        code === "KeyW" ||
        code === "KeyS" ||
        code === "KeyA" ||
        code === "KeyD"
      );
    }

    handleKeyDown(event) {
      if (!this.active || !this.isMovementKey(event.code)) {
        return false;
      }
      event.preventDefault();
      this.pressedKeys.add(event.code);
      return true;
    }

    handleKeyUp(event) {
      if (!this.isMovementKey(event.code)) {
        return false;
      }
      this.pressedKeys.delete(event.code);
      return true;
    }

    getInputVector() {
      let ix = 0;
      let iy = 0;

      if (this.pressedKeys.has("ArrowUp") || this.pressedKeys.has("KeyW")) iy -= 1;
      if (this.pressedKeys.has("ArrowDown") || this.pressedKeys.has("KeyS")) iy += 1;
      if (this.pressedKeys.has("ArrowLeft") || this.pressedKeys.has("KeyA")) ix -= 1;
      if (this.pressedKeys.has("ArrowRight") || this.pressedKeys.has("KeyD")) ix += 1;

      if (ix !== 0 && iy !== 0) {
        const inv = 1 / Math.SQRT2;
        ix *= inv;
        iy *= inv;
      }

      return { ix, iy };
    }

    /**
     * Find closest point and route arc-length distance along the selected sea lane.
     */
    projectOntoSeaRoute(x, y) {
      const routeEntry =
        this.mapRenderer.routes?.[this.selectedRouteId] || {
          sampled: this.mapRenderer.sampledPrimaryRoute,
        };
      const { samples, totalLength } = routeEntry.sampled;
      let bestDistSq = Infinity;
      let closestX = x;
      let closestY = y;
      let arcDist = 0;

      for (let i = 0; i < samples.length - 1; i += 1) {
        const a = samples[i];
        const b = samples[i + 1];
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const lenSq = abx * abx + aby * aby;
        const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / lenSq)) : 0;

        const px = a.x + abx * t;
        const py = a.y + aby * t;
        const dx = x - px;
        const dy = y - py;
        const dSq = dx * dx + dy * dy;

        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          closestX = px;
          closestY = py;
          arcDist = a.dist + (b.dist - a.dist) * t;
        }
      }

      return {
        closestX,
        closestY,
        distance: Math.sqrt(bestDistSq),
        progressRatio: totalLength > 0 ? arcDist / totalLength : 0,
      };
    }

    step(dt, reduceMotion = false) {
      if (this.toastTimer > 0) {
        this.toastTimer = Math.max(0, this.toastTimer - dt);
        if (this.toastTimer === 0 && this.elements.toast) {
          this.elements.toast.classList.add("is-hidden");
        }
      }
      if (this.stormToastCooldown > 0) {
        this.stormToastCooldown = Math.max(0, this.stormToastCooldown - dt);
      }

      if (!this.active) {
        return;
      }

      const { ix, iy } = this.getInputVector();
      const targetVx = ix * this.maxSpeed;
      const targetVy = iy * this.maxSpeed;
      const rate = ix !== 0 || iy !== 0 ? this.accel : this.drag;
      const blend = reduceMotion ? 1 : Math.min(1, rate * dt);

      this.vel.x += (targetVx - this.vel.x) * blend;
      this.vel.y += (targetVy - this.vel.y) * blend;

      if (Math.abs(this.vel.x) < 0.5 && ix === 0) this.vel.x = 0;
      if (Math.abs(this.vel.y) < 0.5 && iy === 0) this.vel.y = 0;

      let nextX = this.pos.x + this.vel.x * dt;
      let nextY = this.pos.y + this.vel.y * dt;

      // Clamp to playable map neatline boundaries
      nextX = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, nextX));
      nextY = Math.max(this.bounds.minY, Math.min(this.bounds.maxY, nextY));

      // Keep ship inside the designated sea-route corridor
      const channelRadius = this.mapRenderer.channelRadius;
      const proj = this.projectOntoSeaRoute(nextX, nextY);
      if (proj.distance > channelRadius) {
        const nx = (nextX - proj.closestX) / proj.distance;
        const ny = (nextY - proj.closestY) / proj.distance;
        const targetX = proj.closestX + nx * channelRadius;
        const targetY = proj.closestY + ny * channelRadius;
        const excess = proj.distance - channelRadius;

        if (excess > 16 && !reduceMotion) {
          // Smoothly guide vessel onto newly selected alternative sea lane
          const pull = Math.min(excess, this.maxSpeed * 3.2 * dt);
          nextX -= nx * pull;
          nextY -= ny * pull;
        } else {
          nextX = targetX;
          nextY = targetY;

          // Dampen outward normal velocity for smooth edge gliding
          const vn = this.vel.x * nx + this.vel.y * ny;
          if (vn > 0) {
            this.vel.x -= vn * nx;
            this.vel.y -= vn * ny;
          }
        }
      }

      // Prevent sailing into active declination storm obstacle zones
      for (const storm of this.stormObstacles) {
        if (storm.status !== "active") {
          continue;
        }
        const dx = nextX - storm.x;
        const dy = nextY - storm.y;
        const dist = Math.hypot(dx, dy);
        const safeRadius = (storm.radius || 64) + 6;
        if (dist < safeRadius) {
          const nx = dist > 0.001 ? dx / dist : -1;
          const ny = dist > 0.001 ? dy / dist : 0;
          nextX = storm.x + nx * safeRadius;
          nextY = storm.y + ny * safeRadius;
          const vn = this.vel.x * nx + this.vel.y * ny;
          if (vn < 0) {
            this.vel.x -= vn * nx;
            this.vel.y -= vn * ny;
          }
          if (typeof this.onStormCollision === "function") {
            this.onStormCollision(storm);
          }
        }
      }

      this.pos.x = nextX;
      this.pos.y = nextY;

      const speed = Math.hypot(this.vel.x, this.vel.y);
      const speedRatio = Math.min(1, speed / this.maxSpeed);

      if (speed > 6) {
        const targetHeading = Math.atan2(this.vel.x, -this.vel.y);
        const diff = ((targetHeading - this.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        this.heading += diff * (reduceMotion ? 1 : Math.min(1, 10 * dt));

        this.wakeTimer += dt;
        if (this.wakeTimer >= 0.065) {
          this.wakeTimer = 0;
          const tailX = this.pos.x - Math.sin(this.heading) * 12;
          const tailY = this.pos.y + Math.cos(this.heading) * 12;
          this.mapRenderer.addWakePoint(tailX, tailY);
        }
      }

      this.checkCheckpoints();
      this.syncVisuals(proj.progressRatio, speedRatio);
    }

    checkCheckpoints() {
      const total = this.checkpoints.length;
      this.checkpoints.forEach((cp, idx) => {
        if (cp.reached) {
          return;
        }
        const dist = Math.hypot(this.pos.x - cp.x, this.pos.y - cp.y);
        if (dist <= this.checkpointRadius) {
          cp.reached = true;
          cp.ripple = 1;
          const isFinal = idx === total - 1;
          this.sound.playCheckpoint(isFinal);
          this.showCheckpointBanner(cp.name, idx + 1, total, isFinal);
          if (typeof this.onCheckpointReached === "function") {
            this.onCheckpointReached({ checkpoint: cp, index: idx, total, isFinal });
          }
        }
      });
    }

    showCheckpointBanner(name, index, total, isFinal) {
      const { toast, toastEyebrow, toastTitle } = this.elements;
      if (!toast) return;

      if (toastEyebrow) {
        toastEyebrow.textContent = isFinal ? "Destination Reached" : "Checkpoint Reached";
      }
      if (toastTitle) {
        toastTitle.textContent = `${name} (${index}/${total})`;
      }

      toast.classList.remove("is-hidden");
      this.toastTimer = 2.8;
    }

    syncVisuals(progressRatio = 0, speedRatio = 0) {
      this.mapRenderer.setPlayerPosition(this.pos.x, this.pos.y, this.heading, speedRatio);
      this.compass.setPlayerPosition(this.pos.x, this.pos.y);

      if (this.elements.posValue) {
        this.elements.posValue.textContent = `${Math.round(this.pos.x)}, ${Math.round(this.pos.y)}`;
      }
      this.hud.setProgress(Math.round(progressRatio * 100));
    }

    getSpeedRatio() {
      return Math.min(1, Math.hypot(this.vel.x, this.vel.y) / this.maxSpeed);
    }

    getState() {
      return {
        pos: { x: Math.round(this.pos.x), y: Math.round(this.pos.y) },
        vel: { x: Math.round(this.vel.x), y: Math.round(this.vel.y) },
        checkpointsReached: this.checkpoints.filter((c) => c.reached).length,
        totalCheckpoints: this.checkpoints.length,
        checkpoints: this.checkpoints.map((c) => ({ name: c.name, reached: c.reached })),
      };
    }
  }

  /**
   * Interactive 2D Bellows Rig Machine.
   * Uses the centralized gameState for pump count and active state,
   * drives mechanical animations, and notifies AirPressureSystem on every pump.
   */
  class BellowsRig {
    constructor(sound, gameState) {
      this.sound = sound;
      this.gameState = gameState;
      this.elements = {
        rig: document.getElementById("bellows-rig"),
        operateBtn: document.getElementById("btn-operate-bellows"),
        statusBadge: document.getElementById("bellows-status-badge"),
        statusText: document.getElementById("bellows-status-text"),
        pumpCount: document.getElementById("bellows-pump-count"),
      };

      this.activeTimer = 0;
      this.strokeDuration = 0.78;
      this.pumpListeners = new Set();
      this.resourceManager = null;

      this.syncUI();
    }

    setResourceManager(resourceManager) {
      this.resourceManager = resourceManager;
    }

    /**
     * Trigger one mechanical bellows pump stroke.
     */
    operate() {
      const energyCost = this.gameState.resources?.costs?.bellowsPumpEnergy ?? 6;
      if (this.resourceManager && !this.resourceManager.consumeEnergy(energyCost, "Bellows Rig")) {
        if (typeof this.onOperateBlocked === "function") {
          this.onOperateBlocked("insufficient_energy");
        }
        return {
          operated: false,
          reason: "insufficient_energy",
          pumpCount: this.gameState.bellowsPumpCount,
          energy: this.gameState.energy,
        };
      }

      this.gameState.bellowsPumpCount += 1;
      this.gameState.bellowsActive = true;
      this.activeTimer = this.strokeDuration;

      this.restartPumpAnimation();
      this.syncUI();
      this.sound.playBellowsPump();

      const payload = {
        operated: true,
        pumpCount: this.gameState.bellowsPumpCount,
        active: this.gameState.bellowsActive,
        pressureImpulse: 15,
        energyCost,
        timestamp: Date.now(),
      };

      for (const listener of this.pumpListeners) {
        try {
          listener(payload);
        } catch (err) {
          console.error("[BellowsRig] Pump listener error:", err);
        }
      }

      window.dispatchEvent(new CustomEvent("compassBellows:pump", { detail: payload }));
      return payload;
    }

    restartPumpAnimation() {
      const rig = this.elements.rig;
      if (!rig) return;
      rig.classList.remove("is-pumping");
      // Force layout reflow so rapid clicks reliably replay the stroke animation.
      void rig.offsetWidth;
      rig.classList.add("is-pumping");
    }

    step(dt) {
      if (!this.gameState.bellowsActive) {
        return;
      }
      this.activeTimer = Math.max(0, this.activeTimer - dt);
      if (this.activeTimer === 0) {
        this.gameState.bellowsActive = false;
        if (this.elements.rig) {
          this.elements.rig.classList.remove("is-pumping");
        }
        this.syncUI();
      }
    }

    syncUI() {
      const { rig, statusBadge, statusText, pumpCount } = this.elements;
      const isActive = this.gameState.bellowsActive;

      if (rig) {
        rig.classList.toggle("is-active", isActive);
      }
      if (statusBadge) {
        statusBadge.classList.toggle("is-active", isActive);
        statusBadge.classList.toggle("is-inactive", !isActive);
      }
      if (statusText) {
        statusText.textContent = isActive ? "Active" : "Inactive";
      }
      if (pumpCount) {
        pumpCount.textContent = String(this.gameState.bellowsPumpCount);
      }
    }

    /**
     * Register a callback for Air Pressure integration.
     */
    onPump(callback) {
      if (typeof callback === "function") {
        this.pumpListeners.add(callback);
      }
      return () => this.pumpListeners.delete(callback);
    }

    reset() {
      this.gameState.bellowsPumpCount = 0;
      this.gameState.bellowsActive = false;
      this.activeTimer = 0;
      if (this.elements.rig) {
        this.elements.rig.classList.remove("is-pumping");
      }
      this.syncUI();
    }

    getState() {
      return {
        active: this.gameState.bellowsActive,
        pumpCount: this.gameState.bellowsPumpCount,
      };
    }
  }

  /**
   * Centralized Air Pressure Management System.
   * Connects to BellowsRig pump strokes, enforces 0%-100% bounds, shows low/max feedback,
   * and applies gradual pressure reduction whenever stored air is used.
   */
  class AirPressureSystem {
    constructor(gameState, hud, bellows, player) {
      this.gameState = gameState;
      this.hud = hud;
      this.bellows = bellows;
      this.player = player;

      this.minPressure = 0;
      this.maxPressure = 100;
      this.lowThreshold = 25;
      this.defaultPumpGain = 15;
      this.drainRatePerSec = 6.5;

      this.manualConsuming = false;
      this.toastTimer = 0;
      this.resourceManager = null;

      this.elements = {
        toast: document.getElementById("hud-pressure-toast"),
        toastText: document.getElementById("hud-pressure-toast-text"),
      };

      this.bellows.onPump((payload) => {
        this.handlePump(payload?.pressureImpulse ?? this.defaultPumpGain);
      });

      this.setPressure(this.gameState.airPressure, false);
    }

    setResourceManager(resourceManager) {
      this.resourceManager = resourceManager;
    }

    clamp(value) {
      const num = Number(value);
      if (Number.isNaN(num)) return this.minPressure;
      return Math.max(this.minPressure, Math.min(this.maxPressure, num));
    }

    handlePump(gain = this.defaultPumpGain) {
      const next = this.clamp(this.gameState.airPressure + gain);
      this.setPressure(next);

      if (next >= this.maxPressure) {
        this.showMaxPressureMessage();
      }
      return next;
    }

    setPressure(value, trackConsumption = true) {
      const prev = Number(this.gameState.airPressure) || 0;
      const clamped = this.clamp(value);
      this.gameState.airPressureMax = this.maxPressure;
      this.hud.setAirPressure(clamped, this.maxPressure);

      if (trackConsumption && clamped < prev && this.resourceManager) {
        this.resourceManager.recordCompressedAirConsumed(prev - clamped);
      } else if (this.resourceManager) {
        this.resourceManager.syncUI();
      }

      window.dispatchEvent(
        new CustomEvent("compassBellows:airPressure", {
          detail: this.getState(),
        })
      );
      return clamped;
    }

    useAir(amount) {
      const drain = Math.max(0, Number(amount) || 0);
      return this.setPressure(this.gameState.airPressure - drain, true);
    }

    setConsuming(isConsuming) {
      this.manualConsuming = Boolean(isConsuming);
    }

    showMessage(text) {
      const { toast, toastText } = this.elements;
      if (!toast) return;
      if (toastText) {
        toastText.textContent = text;
      }
      toast.classList.remove("is-hidden");
      this.toastTimer = 2.6;
    }

    hideMessage() {
      this.toastTimer = 0;
      if (this.elements.toast) {
        this.elements.toast.classList.add("is-hidden");
      }
    }

    resetForLevel() {
      this.manualConsuming = false;
      this.gameState.usingStoredAir = false;
      this.hideMessage();
    }

    showMaxPressureMessage() {
      this.showMessage("Maximum Air Pressure Reached (100%)");
    }

    step(dt, isHudActive = false) {
      if (this.toastTimer > 0) {
        this.toastTimer = Math.max(0, this.toastTimer - dt);
        if (this.toastTimer === 0 && this.elements.toast) {
          this.elements.toast.classList.add("is-hidden");
        }
      }

      const speedRatio = isHudActive && this.player ? this.player.getSpeedRatio() : 0;
      const isConsuming =
        isHudActive &&
        (speedRatio > 0.02 || this.manualConsuming) &&
        this.gameState.airPressure > this.minPressure;

      if (this.gameState.usingStoredAir !== isConsuming) {
        this.gameState.usingStoredAir = isConsuming;
        this.hud.setAirPressure(this.gameState.airPressure, this.maxPressure);
      }

      if (isConsuming) {
        const factor = speedRatio > 0.02 ? speedRatio : 1;
        this.setPressure(this.gameState.airPressure - this.drainRatePerSec * factor * dt);
      }
    }

    getState() {
      const pressure = Math.round(this.gameState.airPressure);
      return {
        airPressure: this.gameState.airPressure,
        percentage: pressure,
        min: this.minPressure,
        max: this.maxPressure,
        isLow: pressure <= this.lowThreshold,
        isMax: pressure >= this.maxPressure,
        usingStoredAir: this.gameState.usingStoredAir,
      };
    }
  }

  /**
   * Air Bladder Storage System.
   * Connects directly to the centralized gameState and AirPressureSystem,
   * transferring compressed air 1:1 from the Bellows Rig without duplication.
   */
  class AirBladderSystem {
    constructor(gameState, airPressure, sound) {
      this.gameState = gameState;
      this.airPressure = airPressure;
      this.sound = sound;

      this.defaultTransferAmount = 15;
      this.fillTimers = new Map();
      this.manifoldTimer = 0;
      this.resourceManager = null;

      this.elements = {
        manifold: document.getElementById("bladder-manifold"),
        totalValue: document.getElementById("bladders-total-value"),
        bladders: new Map(),
      };

      for (const bladder of this.gameState.airBladders) {
        this.elements.bladders.set(bladder.id, {
          card: document.getElementById(`bladder-card-${bladder.id}`),
          fill: document.getElementById(`bladder-fill-${bladder.id}`),
          pct: document.getElementById(`bladder-pct-${bladder.id}`),
          badge: document.getElementById(`bladder-status-${bladder.id}`),
          btn: document.getElementById(`btn-fill-${bladder.id}`),
        });
      }

      this.syncUI();
    }

    setResourceManager(resourceManager) {
      this.resourceManager = resourceManager;
    }

    findBladder(bladderId) {
      return this.gameState.airBladders.find((b) => b.id === bladderId) || null;
    }

    /**
     * Transfer compressed air from the Bellows Rig pressure tank into a target bladder.
     * Conserves total air strictly (amount added to bladder === amount deducted from rig).
     */
    transferFromBellows(bladderId, requestedAmount = this.defaultTransferAmount) {
      const bladder = this.findBladder(bladderId);
      if (!bladder) {
        return { transferred: 0, reason: "invalid_bladder" };
      }

      if (bladder.stored >= bladder.max) {
        this.sound.playWarning();
        this.airPressure.showMessage(`${bladder.label} is Full (100%)`);
        this.syncUI();
        return { transferred: 0, reason: "full", bladderId };
      }

      const rigAvailable = Math.max(0, this.gameState.airPressure);
      if (rigAvailable <= 0.0001) {
        this.sound.playWarning();
        this.airPressure.showMessage("Bellows Air Empty (0%) — Operate Bellows");
        this.syncUI();
        return { transferred: 0, reason: "empty_rig", bladderId };
      }

      const remainingSpace = bladder.max - bladder.stored;
      const amount = Math.max(0, Number(requestedAmount) || 0);
      const actualTransfer = Math.min(amount, rigAvailable, remainingSpace);

      if (actualTransfer <= 0) {
        return { transferred: 0, reason: "none", bladderId };
      }

      const transferEnergyCost = this.gameState.resources?.costs?.bladderTransferEnergy ?? 2;
      if (
        this.resourceManager &&
        !this.resourceManager.consumeEnergy(transferEnergyCost, "Bladder Valve")
      ) {
        return { transferred: 0, reason: "insufficient_energy", bladderId };
      }

      // 1:1 Conserved transfer through centralized gameState (does not double-count as consumed)
      this.airPressure.setPressure(this.gameState.airPressure - actualTransfer, false);
      bladder.stored = Math.min(bladder.max, bladder.stored + actualTransfer);

      this.triggerFillAnimation(bladder.id);
      this.sound.playAirTransfer();
      this.syncUI();
      if (this.resourceManager) {
        this.resourceManager.syncUI();
      }

      if (bladder.stored >= bladder.max) {
        this.airPressure.showMessage(`${bladder.label} Full (100%)`);
      }

      window.dispatchEvent(
        new CustomEvent("compassBellows:bladderTransfer", {
          detail: {
            bladderId: bladder.id,
            transferred: actualTransfer,
            state: this.getState(),
          },
        })
      );

      return { transferred: actualTransfer, reason: "ok", bladderId };
    }

    /**
     * Draw stored air out of a specific bladder (prepared for future systems).
     */
    consumeFromBladder(bladderId, amount) {
      const bladder = this.findBladder(bladderId);
      if (!bladder) return 0;

      const drain = Math.min(bladder.stored, Math.max(0, Number(amount) || 0));
      bladder.stored = Math.max(0, bladder.stored - drain);
      this.syncUI();

      if (bladder.stored <= 0) {
        this.airPressure.showMessage(`${bladder.label} Empty (0%)`);
      }
      return drain;
    }

    /**
     * Draw up to `amount` stored air across all available bladders.
     */
    consumeAnyStoredAir(amount) {
      let remainingNeed = Math.max(0, Number(amount) || 0);
      let totalDrawn = 0;

      for (const bladder of this.gameState.airBladders) {
        if (remainingNeed <= 0) break;
        if (bladder.stored <= 0) continue;

        const take = Math.min(bladder.stored, remainingNeed);
        bladder.stored = Math.max(0, bladder.stored - take);
        remainingNeed -= take;
        totalDrawn += take;

        if (bladder.stored <= 0) {
          this.airPressure.showMessage(`${bladder.label} Empty (0%)`);
        }
      }

      if (totalDrawn > 0) {
        this.syncUI();
      }
      return totalDrawn;
    }

    triggerFillAnimation(bladderId) {
      const ui = this.elements.bladders.get(bladderId);
      if (ui?.card) {
        ui.card.classList.remove("is-filling");
        void ui.card.offsetWidth;
        ui.card.classList.add("is-filling");
        this.fillTimers.set(bladderId, 0.65);
      }
      if (this.elements.manifold) {
        this.elements.manifold.classList.remove("is-surging");
        void this.elements.manifold.offsetWidth;
        this.elements.manifold.classList.add("is-surging");
        this.manifoldTimer = 0.55;
      }
    }

    step(dt) {
      if (this.manifoldTimer > 0) {
        this.manifoldTimer = Math.max(0, this.manifoldTimer - dt);
        if (this.manifoldTimer === 0 && this.elements.manifold) {
          this.elements.manifold.classList.remove("is-surging");
        }
      }

      for (const [bladderId, timer] of this.fillTimers.entries()) {
        const next = Math.max(0, timer - dt);
        if (next === 0) {
          this.fillTimers.delete(bladderId);
          const ui = this.elements.bladders.get(bladderId);
          if (ui?.card) {
            ui.card.classList.remove("is-filling");
          }
        } else {
          this.fillTimers.set(bladderId, next);
        }
      }
    }

    syncUI() {
      let totalStored = 0;
      let totalMax = 0;

      for (const bladder of this.gameState.airBladders) {
        const clampedStored = Math.max(0, Math.min(bladder.max, bladder.stored));
        bladder.stored = clampedStored;
        totalStored += clampedStored;
        totalMax += bladder.max;

        const pct = Math.round((clampedStored / bladder.max) * 100);
        const isEmpty = pct <= 0;
        const isFull = pct >= 100;
        const ui = this.elements.bladders.get(bladder.id);

        if (!ui) continue;
        if (ui.fill) {
          ui.fill.style.height = `${pct}%`;
        }
        if (ui.pct) {
          ui.pct.textContent = `${pct}%`;
        }
        if (ui.card) {
          ui.card.classList.toggle("is-empty", isEmpty);
          ui.card.classList.toggle("is-full", isFull);
        }
        if (ui.badge) {
          ui.badge.classList.toggle("is-empty", isEmpty);
          ui.badge.classList.toggle("is-full", isFull);
          ui.badge.classList.toggle("is-storing", !isEmpty && !isFull);
          ui.badge.textContent = isEmpty ? "EMPTY" : isFull ? "FULL" : "STORING";
        }
      }

      if (this.elements.totalValue) {
        const totalPct = totalMax > 0 ? Math.round((totalStored / totalMax) * 100) : 0;
        this.elements.totalValue.textContent = `${totalPct}% (${Math.round(totalStored)}/${totalMax})`;
      }
    }

    getState() {
      const totalStored = this.gameState.airBladders.reduce((acc, b) => acc + b.stored, 0);
      const totalCapacity = this.gameState.airBladders.reduce((acc, b) => acc + b.max, 0);
      return {
        totalStored,
        totalCapacity,
        totalPercentage: totalCapacity > 0 ? Math.round((totalStored / totalCapacity) * 100) : 0,
        bladders: this.gameState.airBladders.map((b) => ({
          id: b.id,
          label: b.label,
          stored: b.stored,
          max: b.max,
          percentage: Math.round((b.stored / b.max) * 100),
          isEmpty: b.stored <= 0,
          isFull: b.stored >= b.max,
        })),
      };
    }
  }

  /**
   * Multiple Linked Hearths Temperature Management System.
   * Reuses AirBladderSystem to supply compressed air to individual hearths,
   * updates per-hearth fire animations, highlights hearths needing attention,
   * and tracks the combined heating objective across all 3 hearths.
   */
  class ForgeSystem {
    constructor(gameState, hud, airBladders, airPressure, sound) {
      this.gameState = gameState;
      this.hud = hud;
      this.airBladders = airBladders;
      this.airPressure = airPressure;
      this.sound = sound;

      this.airCostPerStoke = 12;
      this.heatPerFullStoke = 120;
      this.coolRatePerSec = 5.5;
      this.stokeTimers = new Map();
      this.resourceManager = null;
      this.activeHearthIds = ["aft", "core", "bow"];
      this.ambientEnabled = true;

      this.elements = {
        furnace: document.getElementById("forge-furnace"),
        summaryBadge: document.getElementById("hearths-summary-badge"),
        summaryText: document.getElementById("hearths-summary-text"),
        objectiveText: document.getElementById("hearths-objective-text"),
        objectivePct: document.getElementById("hearths-objective-pct"),
        objectiveFill: document.getElementById("hearths-objective-fill"),
        hearths: new Map(),
      };

      for (const hearth of this.gameState.hearths) {
        this.elements.hearths.set(hearth.id, {
          card: document.getElementById(`hearth-card-${hearth.id}`),
          statusBadge: document.getElementById(`hearth-status-${hearth.id}`),
          tempVal: document.getElementById(`hearth-temp-${hearth.id}`),
          targetVal: document.getElementById(`hearth-target-${hearth.id}`),
          fill: document.getElementById(`hearth-fill-${hearth.id}`),
          marker: document.getElementById(`hearth-marker-${hearth.id}`),
          pill: document.getElementById(`dash-pill-${hearth.id}`),
          btn: document.getElementById(`btn-stoke-${hearth.id}`),
        });
      }

      this.syncAll();
    }

    setResourceManager(resourceManager) {
      this.resourceManager = resourceManager;
    }

    setActiveHearthIds(ids) {
      this.activeHearthIds = Array.isArray(ids) && ids.length > 0 ? [...ids] : ["aft", "core", "bow"];
      if (this.elements.furnace) {
        this.elements.furnace.classList.toggle("is-single-hearth", this.activeHearthIds.length === 1);
      }
      this.syncAll();
    }

    configureForLevel(levelConfig = {}) {
      this.stokeTimers.clear();
      this.ambientEnabled = levelConfig.ambientCycleEnabled !== false;
      this.coolRatePerSec = Number(levelConfig.forgeCoolRate) || 5.5;
      this.airCostPerStoke =
        this.gameState.resources?.costs?.hearthStokeAir ?? Number(levelConfig.hearthStokeAir || 12);

      const defaults = { aft: 680, core: 540, bow: 660 };
      const initialTemps = levelConfig.initialHearthTemps || defaults;
      for (const hearth of this.gameState.hearths) {
        hearth.temp = initialTemps[hearth.id] ?? defaults[hearth.id] ?? 650;
      }

      this.gameState.heatingObjective = {
        holdSeconds: 0,
        requiredSeconds: Number(levelConfig.objectiveHoldSeconds) || 1.5,
        completed: false,
      };
      this.setActiveHearthIds(levelConfig.activeHearthIds || ["aft", "core", "bow"]);
    }

    getActiveHearths() {
      return this.gameState.hearths.filter((h) => this.activeHearthIds.includes(h.id));
    }

    findHearth(hearthId) {
      return this.gameState.hearths.find((h) => h.id === hearthId) || null;
    }

    clampForHearth(hearth, value) {
      const num = Number(value);
      if (Number.isNaN(num)) return hearth.min;
      return Math.max(hearth.min, Math.min(hearth.max, num));
    }

    getHearthBand(hearth) {
      if (hearth.temp < hearth.lowThreshold) return "low";
      if (hearth.temp > hearth.highThreshold) return "high";
      return "stable";
    }

    /**
     * Supply compressed air from AirBladderSystem to a specific hearth.
     */
    stoke(hearthId = "core") {
      const hearth = this.findHearth(hearthId);
      if (!hearth) {
        return { heated: false, airUsed: 0, energyUsed: 0, hearthId };
      }

      const storedTotal = this.gameState.airBladders.reduce((sum, b) => sum + b.stored, 0);
      if (storedTotal <= 0) {
        this.sound.playWarning();
        this.airPressure.showMessage("No Stored Air in Bladders — Fill Bladders First!");
        if (typeof this.onResourceFailure === "function") {
          this.onResourceFailure("no_stored_air");
        }
        return { heated: false, reason: "no_stored_air", airUsed: 0, energyUsed: 0, hearthId, temp: hearth.temp };
      }

      const energyCost = this.gameState.resources?.costs?.hearthStokeEnergy ?? 2;
      if (this.resourceManager && !this.resourceManager.consumeEnergy(energyCost, hearth.label)) {
        if (typeof this.onResourceFailure === "function") {
          this.onResourceFailure("insufficient_energy");
        }
        return { heated: false, reason: "insufficient_energy", airUsed: 0, energyUsed: 0, hearthId, temp: hearth.temp };
      }

      const stokeAirCost = this.gameState.resources?.costs?.hearthStokeAir ?? this.airCostPerStoke;
      const airUsed = this.airBladders.consumeAnyStoredAir(stokeAirCost);
      if (airUsed <= 0) {
        this.sound.playWarning();
        this.airPressure.showMessage("No Stored Air in Bladders — Fill Bladders First!");
        return { heated: false, reason: "no_stored_air", airUsed: 0, energyUsed: 0, hearthId, temp: hearth.temp };
      }

      if (this.resourceManager) {
        this.resourceManager.recordStoredAirConsumed(airUsed, hearth.id, energyCost);
      }

      const heatGain = (airUsed / stokeAirCost) * this.heatPerFullStoke;
      const nextTemp = this.setHearthTemperature(hearth.id, hearth.temp + heatGain);

      this.stokeTimers.set(hearth.id, 0.56);
      const ui = this.elements.hearths.get(hearth.id);
      if (ui?.card) {
        ui.card.classList.remove("is-stoking");
        void ui.card.offsetWidth;
        ui.card.classList.add("is-stoking");
      }
      this.sound.playForgeStoke();

      if (nextTemp >= hearth.max) {
        this.airPressure.showMessage(`${hearth.label} at Maximum Limit (${hearth.max}°C)!`);
      }

      return { heated: true, airUsed, energyUsed: energyCost, hearthId, temp: nextTemp };
    }

    setHearthTemperature(hearthId, value) {
      const hearth = this.findHearth(hearthId);
      if (!hearth) return 0;

      const prevBand = this.getHearthBand(hearth);
      hearth.temp = this.clampForHearth(hearth, value);
      const nextBand = this.getHearthBand(hearth);

      if (prevBand !== nextBand) {
        if (nextBand === "high") {
          this.airPressure.showMessage(`${hearth.label} Too High (${Math.round(hearth.temp)}°C)!`);
        } else if (nextBand === "low") {
          this.airPressure.showMessage(`${hearth.label} Too Low (${Math.round(hearth.temp)}°C)`);
        }
      }

      this.syncAll();

      window.dispatchEvent(
        new CustomEvent("compassBellows:forgeTemp", {
          detail: this.getState(),
        })
      );
      return hearth.temp;
    }

    setTemperature(value) {
      return this.setHearthTemperature("core", value);
    }

    step(dt, isHudActive = false) {
      for (const [id, timer] of this.stokeTimers.entries()) {
        const next = Math.max(0, timer - dt);
        if (next === 0) {
          this.stokeTimers.delete(id);
          const ui = this.elements.hearths.get(id);
          if (ui?.card) {
            ui.card.classList.remove("is-stoking");
          }
        } else {
          this.stokeTimers.set(id, next);
        }
      }

      if (!isHudActive) {
        return;
      }

      let tempChanged = false;
      const driftRate = this.ambientEnabled ? (Number(this.gameState.ambientDriftRate) || 0) : 0;
      const activeHearths = this.getActiveHearths();
      for (const hearth of activeHearths) {
        const isStoking = (this.stokeTimers.get(hearth.id) || 0) > 0;
        if (!isStoking && driftRate !== 0) {
          const prevBand = this.getHearthBand(hearth);
          const nextTemp = this.clampForHearth(hearth, hearth.temp + driftRate * dt);
          if (nextTemp !== hearth.temp) {
            hearth.temp = nextTemp;
            tempChanged = true;

            const nextBand = this.getHearthBand(hearth);
            if (prevBand === "stable" && nextBand !== "stable") {
              const reason =
                this.gameState.phase === "Contraction"
                  ? "Contraction Cooling!"
                  : "Expansion Heat!";
              this.airPressure.showMessage(
                `${hearth.label} Unstable (${nextBand === "low" ? "Low" : "High"}) — ${reason}`
              );
              if (typeof this.onHearthInstability === "function") {
                this.onHearthInstability(hearth, nextBand);
              }
            }
          }
        }
      }

      const obj = this.gameState.heatingObjective;
      const allStable = activeHearths.every((h) => this.getHearthBand(h) === "stable");

      if (!obj.completed) {
        if (allStable) {
          obj.holdSeconds = Math.min(obj.requiredSeconds, obj.holdSeconds + dt);
          if (obj.holdSeconds >= obj.requiredSeconds) {
            obj.completed = true;
            this.sound.playCheckpoint(true);
            this.airPressure.showMessage(
              activeHearths.length === 1
                ? "Core Forge Stabilized!"
                : "Heating Objective Complete — All 3 Hearths Stabilized!"
            );
            if (this.resourceManager) {
              this.resourceManager.grantEnergy(18, "Forge Dynamo Bonus");
            }
            if (typeof this.onObjectiveCompleted === "function") {
              this.onObjectiveCompleted(activeHearths.length);
            }
          }
        } else if (obj.holdSeconds > 0) {
          obj.holdSeconds = Math.max(0, obj.holdSeconds - dt * 1.5);
        }
      }

      if (tempChanged || allStable || obj.holdSeconds > 0) {
        this.syncAll();
      }
    }

    syncAll() {
      const hearths = this.gameState.hearths;
      const activeHearths = this.getActiveHearths();
      let stableCount = 0;
      let hasHigh = false;
      let hasLow = false;
      let tempSum = 0;
      let targetSum = 0;

      for (const hearth of hearths) {
        const isActiveHearth = this.activeHearthIds.includes(hearth.id);
        const band = this.getHearthBand(hearth);
        const span = hearth.max - hearth.min;
        const pct = ((hearth.temp - hearth.min) / span) * 100;
        const targetPct = ((hearth.target - hearth.min) / span) * 100;
        const heatRatio = (hearth.temp - hearth.min) / span;
        const needsAttn = isActiveHearth && band !== "stable";

        if (isActiveHearth) {
          if (band === "stable") stableCount += 1;
          if (band === "high") hasHigh = true;
          if (band === "low") hasLow = true;
          tempSum += hearth.temp;
          targetSum += hearth.target;
        }

        const ui = this.elements.hearths.get(hearth.id);
        if (!ui) continue;

        if (ui.card) {
          ui.card.style.setProperty("--hearth-heat", heatRatio.toFixed(3));
          ui.card.classList.toggle("is-low", band === "low");
          ui.card.classList.toggle("is-stable", band === "stable");
          ui.card.classList.toggle("is-high", band === "high");
          ui.card.classList.toggle("needs-attention", needsAttn);
        }
        if (ui.statusBadge) {
          ui.statusBadge.classList.toggle("is-low", band === "low");
          ui.statusBadge.classList.toggle("is-stable", band === "stable");
          ui.statusBadge.classList.toggle("is-high", band === "high");
          ui.statusBadge.textContent = band === "low" ? "Low" : band === "high" ? "High" : "Stable";
        }
        if (ui.tempVal) {
          ui.tempVal.textContent = `${Math.round(hearth.temp)}°C`;
        }
        if (ui.targetVal) {
          ui.targetVal.textContent = `T:${hearth.target}°`;
        }
        if (ui.fill) {
          ui.fill.style.width = `${pct.toFixed(1)}%`;
        }
        if (ui.marker) {
          ui.marker.style.left = `${targetPct.toFixed(1)}%`;
        }
        if (ui.pill) {
          ui.pill.classList.toggle("is-low", band === "low");
          ui.pill.classList.toggle("is-stable", band === "stable");
          ui.pill.classList.toggle("is-high", band === "high");
          ui.pill.textContent = `${hearth.shortLabel}: ${Math.round(hearth.temp)}°C`;
        }
      }

      const activeCount = Math.max(1, activeHearths.length);
      const avgTemp = tempSum / activeCount;
      const avgTarget = targetSum / activeCount;
      const overallBand = hasHigh ? "high" : hasLow ? "low" : "stable";

      this.hud.setForgeTemperature(avgTemp, 100, 1200, avgTarget, overallBand);

      const obj = this.gameState.heatingObjective;
      const objPct = obj.completed
        ? 100
        : Math.min(100, Math.round((obj.holdSeconds / obj.requiredSeconds) * 100));

      if (this.elements.furnace) {
        this.elements.furnace.classList.toggle("is-objective-complete", obj.completed);
      }
      if (this.elements.summaryBadge) {
        this.elements.summaryBadge.classList.toggle("is-low", overallBand === "low");
        this.elements.summaryBadge.classList.toggle("is-stable", overallBand === "stable");
        this.elements.summaryBadge.classList.toggle("is-high", overallBand === "high");
      }
      if (this.elements.summaryText) {
        this.elements.summaryText.textContent = `${stableCount}/${activeCount} Stable`;
      }
      if (this.elements.objectiveText) {
        if (obj.completed) {
          this.elements.objectiveText.textContent =
            activeCount === 1 ? "Core Forge Stabilized!" : "Heating Objective Complete!";
        } else if (stableCount === activeCount) {
          this.elements.objectiveText.textContent =
            activeCount === 1 ? "Stabilizing Core Forge..." : "Stabilizing All 3 Hearths...";
        } else {
          this.elements.objectiveText.textContent =
            activeCount === 1 ? "Heat Core Forge to 700–900°C" : "Maintain All 3 Hearths in Range";
        }
      }
      if (this.elements.objectivePct) {
        this.elements.objectivePct.textContent = obj.completed ? "DONE" : `${objPct}%`;
      }
      if (this.elements.objectiveFill) {
        this.elements.objectiveFill.style.width = `${objPct}%`;
      }
    }

    getState() {
      return {
        averageCelsius: Math.round(this.gameState.forgeTemp),
        objective: { ...this.gameState.heatingObjective },
        hearths: this.gameState.hearths.map((h) => ({
          id: h.id,
          label: h.label,
          temp: h.temp,
          celsius: Math.round(h.temp),
          target: h.target,
          min: h.min,
          max: h.max,
          status: this.getHearthBand(h),
          needsAttention: this.getHearthBand(h) !== "stable",
        })),
      };
    }
  }

  /**
   * Ambient Temperature Cycle System.
   * Cycles automatically between Expansion (gradually warming ambient & hearths)
   * and Contraction (gradually cooling ambient & hearths) with a live countdown timer.
   */
  class AmbientCycleSystem {
    constructor(gameState, hud, airPressure, sound) {
      this.gameState = gameState;
      this.hud = hud;
      this.airPressure = airPressure;
      this.sound = sound;

      this.ambientRiseRate = 1.1; // °C/s during Expansion
      this.ambientDropRate = 1.2; // °C/s during Contraction
      this.hearthWarmDrift = 3.5; // °C/s onto all 3 hearths during Expansion
      this.hearthCoolDrift = -7.0; // °C/s onto all 3 hearths during Contraction
      this.enabled = true;

      this.applyPhasePhysics(this.gameState.phase);
      this.syncUI();
    }

    configureForLevel(levelConfig = {}) {
      this.enabled = levelConfig.ambientCycleEnabled !== false;
      this.gameState.phaseDuration = Number(levelConfig.phaseDuration) || 25;
      this.gameState.phaseRemaining = this.gameState.phaseDuration;
      this.gameState.ambientTemp = 22;
      this.hearthWarmDrift = Number(levelConfig.hearthWarmDrift) || 3.5;
      this.hearthCoolDrift = Number(levelConfig.hearthCoolDrift) || -7.0;
      this.applyPhasePhysics("Expansion");
      this.syncUI();
    }

    applyPhasePhysics(phase) {
      const isExpansion = phase === "Expansion";
      this.gameState.phase = isExpansion ? "Expansion" : "Contraction";
      this.gameState.ambientDriftRate = isExpansion ? this.hearthWarmDrift : this.hearthCoolDrift;
    }

    setPhase(nextPhase, resetTimer = true) {
      const normalized =
        String(nextPhase).trim().toLowerCase() === "contraction" ? "Contraction" : "Expansion";
      const changed = this.gameState.phase !== normalized;

      this.applyPhasePhysics(normalized);
      if (resetTimer) {
        this.gameState.phaseRemaining = this.gameState.phaseDuration;
      }

      this.syncUI();

      if (changed) {
        this.sound.playPhaseShift(normalized);
        this.airPressure.showMessage(
          normalized === "Expansion"
            ? "Expansion Phase — Ambient Heat Rising! Monitor Hearths"
            : "Contraction Phase — Ambient Temp Dropping! Supply Air"
        );
      }

      window.dispatchEvent(
        new CustomEvent("compassBellows:phaseChange", {
          detail: this.getState(),
        })
      );
      return normalized;
    }

    step(dt, isHudActive = false) {
      if (!isHudActive || !this.enabled) {
        return;
      }

      const isExpansion = this.gameState.phase === "Expansion";
      const nextAmbient = isExpansion
        ? Math.min(this.gameState.ambientTempMax, this.gameState.ambientTemp + this.ambientRiseRate * dt)
        : Math.max(this.gameState.ambientTempMin, this.gameState.ambientTemp - this.ambientDropRate * dt);
      this.gameState.ambientTemp = nextAmbient;

      this.gameState.phaseRemaining = Math.max(0, this.gameState.phaseRemaining - dt);
      if (this.gameState.phaseRemaining <= 0) {
        this.setPhase(isExpansion ? "Contraction" : "Expansion", true);
        return;
      }

      this.syncUI();
    }

    syncUI() {
      this.hud.setPhase(
        this.gameState.phase,
        this.gameState.phaseRemaining,
        this.gameState.phaseDuration,
        this.gameState.ambientTemp
      );
    }

    getState() {
      return {
        phase: this.gameState.phase,
        remainingSeconds: Number(this.gameState.phaseRemaining.toFixed(2)),
        durationSeconds: this.gameState.phaseDuration,
        ambientTemp: Number(this.gameState.ambientTemp.toFixed(1)),
        ambientCelsius: Math.round(this.gameState.ambientTemp),
        hearthDriftRate: this.gameState.ambientDriftRate,
      };
    }
  }

  /**
   * Dynamic Declination Storm System.
   * Manages dynamic storm zones (warning -> active -> clear) across sea routes with
   * Mild, Moderate, and Severe intensities, compass interference, and alternative routing.
   */
  class DeclinationStormSystem {
    constructor(gameState, mapRenderer, compass, player, airPressure, sound) {
      this.gameState = gameState;
      this.mapRenderer = mapRenderer;
      this.compass = compass;
      this.player = player;
      this.airPressure = airPressure;
      this.sound = sound;

      this.elements = {
        bar: document.getElementById("hud-storm-bar"),
        statusText: document.getElementById("hud-storm-status-text"),
        intensityTag: document.getElementById("hud-storm-intensity"),
        routeBtnSouthern: document.getElementById("btn-route-southern"),
        routeBtnNorthern: document.getElementById("btn-route-northern"),
        routeStatusSouthern: document.getElementById("route-status-southern"),
        routeStatusNorthern: document.getElementById("route-status-northern"),
      };

      this.intensitySpecs = {
        Mild: { declinationDeg: 14, activeDuration: 8.5, warningDuration: 4.0 },
        Moderate: { declinationDeg: 26, activeDuration: 10.0, warningDuration: 4.5 },
        Severe: { declinationDeg: 42, activeDuration: 11.5, warningDuration: 5.0 },
      };

      this.stormCatalog = [
        {
          id: "storm-gale-sound",
          zone: "Gale Sound",
          routeId: "southern",
          x: 520,
          y: 535,
          radius: 66,
          intensity: "Moderate",
        },
        {
          id: "storm-highcrown",
          zone: "Highcrown Strait",
          routeId: "northern",
          x: 645,
          y: 106,
          radius: 62,
          intensity: "Mild",
        },
        {
          id: "storm-azure-channel",
          zone: "Azure Channel",
          routeId: "southern",
          x: 840,
          y: 470,
          radius: 74,
          intensity: "Severe",
        },
        {
          id: "storm-bastion-bank",
          zone: "Bastion Bank",
          routeId: "northern",
          x: 878,
          y: 132,
          radius: 68,
          intensity: "Severe",
        },
      ];

      this.calmDuration = 3.2;
      this.calmTimer = this.calmDuration;
      this.catalogIndex = 0;
      this.activeStorm = null;
      this.enabled = true;

      this.syncAll();
    }

    configureForLevel(levelConfig = {}) {
      this.enabled = Boolean(levelConfig.stormsEnabled);
      this.catalogIndex = 0;
      this.gameState.selectedRoute = "southern";
      this.mapRenderer.showSecondaryRoute = this.enabled;
      this.clearStorms();
    }

    /**
     * Spawn the next storm in warning state before activating its hazard blockade.
     */
    triggerStorm(indexOrId = this.catalogIndex, immediateActive = false) {
      let template = null;
      if (typeof indexOrId === "string") {
        template = this.stormCatalog.find((s) => s.id === indexOrId);
      } else {
        const idx = ((Number(indexOrId) || 0) % this.stormCatalog.length + this.stormCatalog.length) % this.stormCatalog.length;
        template = this.stormCatalog[idx];
      }
      if (!template) {
        return null;
      }

      const spec = this.intensitySpecs[template.intensity] || this.intensitySpecs.Moderate;
      const status = immediateActive ? "active" : "warning";
      const duration = immediateActive ? spec.activeDuration : spec.warningDuration;

      this.activeStorm = {
        ...template,
        status,
        duration,
        remaining: duration,
        progress: immediateActive ? 1 : 0,
        declinationDeg: spec.declinationDeg,
      };

      this.calmTimer = 0;
      this.syncAll();

      if (status === "warning") {
        this.sound.playWarning();
        this.airPressure.showMessage(
          `Storm Warning: ${this.activeStorm.intensity} cell forming over ${this.activeStorm.zone}`
        );
      } else {
        this.announceActiveStorm();
      }

      return this.getState();
    }

    announceActiveStorm() {
      if (!this.activeStorm) return;
      const blockedRoute = this.gameState.routes[this.activeStorm.routeId];
      const altId = this.activeStorm.routeId === "southern" ? "northern" : "southern";
      const altRoute = this.gameState.routes[altId];

      this.sound.playWarning();
      this.airPressure.showMessage(
        `${this.activeStorm.intensity} Storm in ${this.activeStorm.zone} — ${blockedRoute.name} Blocked! Use ${altRoute.name}`
      );
    }

    clearStorms() {
      this.activeStorm = null;
      this.calmTimer = this.calmDuration;
      this.syncAll();
    }

    /**
     * Allow player to select an unblocked navigation route; reject storm-blocked routes.
     */
    selectRoute(routeId) {
      const route = this.gameState.routes[routeId];
      if (!route) {
        return false;
      }

      if (route.blocked) {
        const altId = routeId === "southern" ? "northern" : "southern";
        const altName = this.gameState.routes[altId].name;
        this.sound.playWarning();
        this.airPressure.showMessage(
          `${route.name} is blocked by Declination Storm — Sail ${altName}!`
        );
        if (typeof this.onBlockedRouteAttempt === "function") {
          this.onBlockedRouteAttempt(route);
        }
        return false;
      }

      const changed = this.gameState.selectedRoute !== routeId;
      this.gameState.selectedRoute = routeId;
      this.player.setSelectedRoute(routeId);
      this.sound.playClick();
      this.syncAll();

      if (changed) {
        this.airPressure.showMessage(`Course plotted: ${route.name} to Bellows Haven`);
      }
      return true;
    }

    step(dt, isHudActive = false) {
      if (!isHudActive || !this.enabled) {
        return;
      }

      if (!this.activeStorm) {
        this.calmTimer = Math.max(0, this.calmTimer - dt);
        if (this.calmTimer <= 0) {
          this.triggerStorm(this.catalogIndex, false);
        }
        return;
      }

      this.activeStorm.remaining = Math.max(0, this.activeStorm.remaining - dt);

      if (this.activeStorm.status === "warning") {
        this.activeStorm.progress =
          this.activeStorm.duration > 0
            ? 1 - this.activeStorm.remaining / this.activeStorm.duration
            : 1;

        if (this.activeStorm.remaining <= 0) {
          const spec =
            this.intensitySpecs[this.activeStorm.intensity] || this.intensitySpecs.Moderate;
          this.activeStorm.status = "active";
          this.activeStorm.duration = spec.activeDuration;
          this.activeStorm.remaining = spec.activeDuration;
          this.activeStorm.progress = 1;
          this.syncAll();
          this.announceActiveStorm();
          return;
        }
      } else if (this.activeStorm.status === "active") {
        if (this.activeStorm.remaining <= 0) {
          const clearedZone = this.activeStorm.zone;
          this.catalogIndex = (this.catalogIndex + 1) % this.stormCatalog.length;
          this.activeStorm = null;
          this.calmTimer = this.calmDuration;
          this.syncAll();
          this.airPressure.showMessage(`${clearedZone} Declination Storm dissipated — Sea Lanes Clear`);
          return;
        }
      }

      this.syncAll();
    }

    syncAll() {
      const storm = this.activeStorm;
      const isWarning = storm?.status === "warning";
      const isActive = storm?.status === "active";

      this.gameState.routes.southern.blocked = Boolean(isActive && storm.routeId === "southern");
      this.gameState.routes.northern.blocked = Boolean(isActive && storm.routeId === "northern");
      this.gameState.storms = storm ? [{ ...storm }] : [];
      this.gameState.stormStatus = isActive ? "Active" : isWarning ? "Warning" : "Clear";
      this.gameState.stormIntensity = storm ? storm.intensity : null;

      this.mapRenderer.setDeclinationStorms(this.gameState.storms);
      this.mapRenderer.setRouteVisualState(this.gameState.selectedRoute, this.gameState.routes);
      this.player.setStormObstacles(this.gameState.storms);

      const selectedId = this.gameState.selectedRoute;
      const selectedRoute = this.gameState.routes[selectedId];
      const altId = selectedId === "southern" ? "northern" : "southern";
      const altRoute = this.gameState.routes[altId];

      this.compass.setDeclinationState({
        interferenceDeg: isActive ? storm.declinationDeg : 0,
        state: isActive ? "active" : isWarning ? "warning" : "clear",
        intensity: storm ? storm.intensity : null,
        selectedRouteBlocked: Boolean(selectedRoute?.blocked),
        alternativeRouteName: !altRoute.blocked ? altRoute.name : null,
        selectedRouteName: selectedRoute.name,
      });

      this.syncUI();
    }

    syncUI() {
      const {
        bar,
        statusText,
        intensityTag,
        routeBtnSouthern,
        routeBtnNorthern,
        routeStatusSouthern,
        routeStatusNorthern,
      } = this.elements;

      const storm = this.activeStorm;
      const isWarning = storm?.status === "warning";
      const isActive = storm?.status === "active";
      const intensityLower = storm ? storm.intensity.toLowerCase() : "clear";

      if (bar) {
        bar.classList.toggle("is-clear", !storm);
        bar.classList.toggle("is-warning", Boolean(isWarning));
        bar.classList.toggle("is-active", Boolean(isActive));
        bar.classList.toggle("is-severe", Boolean(isActive && storm.intensity === "Severe"));
      }

      if (statusText) {
        if (isActive) {
          const secs = Math.ceil(storm.remaining);
          statusText.textContent = `${storm.zone} Blocked (${secs}s)`;
        } else if (isWarning) {
          const secs = Math.ceil(storm.remaining);
          statusText.textContent = `Storm Warning: ${storm.zone} (${secs}s)`;
        } else {
          statusText.textContent = "Sea Lanes Clear";
        }
      }

      if (intensityTag) {
        intensityTag.className = "storm-intensity-tag";
        if (isWarning) {
          intensityTag.classList.add("is-warning");
          intensityTag.textContent = `WARN · ${storm.intensity.toUpperCase()}`;
        } else if (isActive) {
          intensityTag.classList.add(`is-${intensityLower}`);
          intensityTag.textContent = storm.intensity.toUpperCase();
        } else {
          intensityTag.classList.add("is-clear");
          intensityTag.textContent = "CALM";
        }
      }

      const selectedId = this.gameState.selectedRoute;
      const selectedBlocked = Boolean(this.gameState.routes[selectedId]?.blocked);

      const syncRouteButton = (routeId, btn, pill) => {
        const route = this.gameState.routes[routeId];
        const isSelected = selectedId === routeId;
        const isBlocked = Boolean(route.blocked);
        const isRecommended = selectedBlocked && !isBlocked;

        if (btn) {
          btn.classList.toggle("is-selected", isSelected);
          btn.classList.toggle("is-blocked", isBlocked);
          btn.classList.toggle("is-recommended", isRecommended);
          btn.disabled = isBlocked;
          btn.setAttribute("aria-pressed", String(isSelected));
          btn.title = isBlocked
            ? `${route.name} is temporarily blocked by Declination Storm`
            : `Navigate along ${route.name}`;
        }

        if (pill) {
          if (isBlocked) {
            pill.textContent = "BLOCKED";
          } else if (isSelected) {
            pill.textContent = "ACTIVE";
          } else if (isRecommended) {
            pill.textContent = "ALT OPEN";
          } else {
            pill.textContent = "OPEN";
          }
        }
      };

      syncRouteButton("southern", routeBtnSouthern, routeStatusSouthern);
      syncRouteButton("northern", routeBtnNorthern, routeStatusNorthern);
    }

    getState() {
      return {
        selectedRoute: this.gameState.selectedRoute,
        routes: {
          southern: { ...this.gameState.routes.southern },
          northern: { ...this.gameState.routes.northern },
        },
        stormStatus: this.gameState.stormStatus,
        stormIntensity: this.gameState.stormIntensity,
        activeStorm: this.activeStorm
          ? {
              ...this.activeStorm,
              remaining: Number(this.activeStorm.remaining.toFixed(2)),
            }
          : null,
        calmRemaining: Number(this.calmTimer.toFixed(2)),
      };
    }
  }

  /**
   * Centralized Resource Management System.
   * Tracks compressed air, stored bladder air, and machine energy directly from gameState,
   * validates availability before consumption, emits low-resource warnings, displays live
   * per-hearth resource usage across all 3 hearths, and rewards objective completion.
   */
  class ResourceManagementSystem {
    constructor(gameState, hud, airPressure, sound) {
      this.gameState = gameState;
      this.hud = hud;
      this.airPressure = airPressure;
      this.sound = sound;

      this.flashTimers = new Map();
      this.lastLowWarnTime = 0;

      this.elements = {
        panel: document.getElementById("hud-resource-panel"),
        statusBadge: document.getElementById("res-status-badge"),
        warningBanner: document.getElementById("res-warning-banner"),
        warningText: document.getElementById("res-warning-text"),
        energyCard: document.getElementById("hud-energy-card"),
        rows: {
          compressedAir: document.getElementById("res-row-compressed"),
          storedAir: document.getElementById("res-row-stored"),
          energy: document.getElementById("res-row-energy"),
        },
        avail: {
          compressedAir: document.getElementById("res-avail-compressed"),
          storedAir: document.getElementById("res-avail-stored"),
          energy: document.getElementById("res-avail-energy"),
        },
        used: {
          compressedAir: document.getElementById("res-used-compressed"),
          storedAir: document.getElementById("res-used-stored"),
          energy: document.getElementById("res-used-energy"),
        },
        bars: {
          compressedAir: document.getElementById("res-bar-compressed"),
          storedAir: document.getElementById("res-bar-stored"),
          energy: document.getElementById("res-bar-energy"),
        },
        hearths: {
          aft: document.getElementById("res-hearth-aft"),
          core: document.getElementById("res-hearth-core"),
          bow: document.getElementById("res-hearth-bow"),
        },
      };

      this.syncUI();
    }

    getStoredTotals() {
      const bladders = this.gameState.airBladders || [];
      return {
        stored: bladders.reduce((sum, b) => sum + b.stored, 0),
        max: bladders.reduce((sum, b) => sum + b.max, 0) || 200,
      };
    }

    consumeEnergy(amount, sourceLabel = "Machine") {
      const cost = Math.max(0, Number(amount) || 0);
      if (this.gameState.energy + 0.0001 < cost) {
        this.sound.playWarning();
        this.airPressure.showMessage(
          `Insufficient Energy for ${sourceLabel} (${Math.round(this.gameState.energy)}/${cost} needed)`
        );
        this.syncUI();
        return false;
      }

      const nextEnergy = Math.max(0, this.gameState.energy - cost);
      this.hud.setEnergy(nextEnergy, this.gameState.energyMax);
      this.gameState.resources.consumed.energy += cost;

      this.triggerConsumeFlash("energy");
      if (this.elements.energyCard) {
        this.elements.energyCard.classList.remove("is-consuming");
        void this.elements.energyCard.offsetWidth;
        this.elements.energyCard.classList.add("is-consuming");
        this.flashTimers.set("energyCard", 0.35);
      }

      const lowThreshold = this.gameState.resources.lowThresholds.energy;
      if (nextEnergy <= 0 && typeof this.onEnergyDepleted === "function") {
        this.onEnergyDepleted();
      }
      if (nextEnergy <= lowThreshold && Date.now() - this.lastLowWarnTime > 2200) {
        this.lastLowWarnTime = Date.now();
        this.airPressure.showMessage(
          nextEnergy <= 0
            ? "Machine Energy Depleted (0) — Stabilize Hearths or Checkpoints to Recharge!"
            : `Low Machine Energy (${Math.round(nextEnergy)}/${this.gameState.energyMax})`
        );
      }

      this.syncUI();
      return true;
    }

    grantEnergy(amount, reason = "") {
      const gain = Math.max(0, Number(amount) || 0);
      if (gain <= 0) return this.gameState.energy;
      const next = Math.min(this.gameState.energyMax, this.gameState.energy + gain);
      this.hud.setEnergy(next, this.gameState.energyMax);
      if (reason) {
        this.airPressure.showMessage(`${reason}: +${Math.round(gain)} Energy`);
      }
      this.syncUI();
      return next;
    }

    recordCompressedAirConsumed(amount) {
      const used = Math.max(0, Number(amount) || 0);
      if (used <= 0) return;
      this.gameState.resources.consumed.compressedAir += used;
      this.triggerConsumeFlash("compressedAir");
      this.syncUI();
    }

    recordStoredAirConsumed(amount, hearthId = null, energyCost = 0) {
      const used = Math.max(0, Number(amount) || 0);
      if (used <= 0) return;
      this.gameState.resources.consumed.storedAir += used;
      this.triggerConsumeFlash("storedAir");

      if (hearthId && this.gameState.resources.hearthUsage[hearthId]) {
        const usage = this.gameState.resources.hearthUsage[hearthId];
        usage.stokes += 1;
        usage.airUsed += used;
        usage.energyUsed += energyCost;
        this.triggerConsumeFlash(`hearth:${hearthId}`);
      }

      this.syncUI();
    }

    triggerConsumeFlash(key) {
      let el = this.elements.rows[key];
      if (!el && key.startsWith("hearth:")) {
        el = this.elements.hearths[key.slice(7)];
      }
      if (!el) return;
      el.classList.remove("is-consuming");
      void el.offsetWidth;
      el.classList.add("is-consuming");
      this.flashTimers.set(key, 0.45);
    }

    step(dt, isHudActive = false) {
      for (const [key, timer] of this.flashTimers.entries()) {
        const next = Math.max(0, timer - dt);
        if (next === 0) {
          this.flashTimers.delete(key);
          if (key === "energyCard" && this.elements.energyCard) {
            this.elements.energyCard.classList.remove("is-consuming");
          } else if (key.startsWith("hearth:")) {
            this.elements.hearths[key.slice(7)]?.classList.remove("is-consuming");
          } else {
            this.elements.rows[key]?.classList.remove("is-consuming");
          }
        } else {
          this.flashTimers.set(key, next);
        }
      }

      if (!isHudActive) {
        return;
      }

      // Passive steam-dynamo recovery when bellows is idle; bonus recovery if forge objective stabilized
      const baseRate = Number(this.gameState.resources?.dynamoRechargeRate) || 1.6;
      const bonus = this.gameState.heatingObjective?.completed ? 0.9 : 0;
      if (!this.gameState.bellowsActive && this.gameState.energy < this.gameState.energyMax) {
        const nextEnergy = Math.min(
          this.gameState.energyMax,
          this.gameState.energy + (baseRate + bonus) * dt
        );
        this.hud.setEnergy(nextEnergy, this.gameState.energyMax);
        this.syncUI();
      }
    }

    syncUI() {
      const compAvail = Math.round(this.gameState.airPressure);
      const compMax = Math.round(this.gameState.airPressureMax || 100);
      const { stored: storedAvail, max: storedMax } = this.getStoredTotals();
      const energyAvail = Math.round(this.gameState.energy);
      const energyMax = Math.round(this.gameState.energyMax || 100);

      const consumed = this.gameState.resources.consumed;
      const thresholds = this.gameState.resources.lowThresholds;

      const compLow = compAvail <= thresholds.compressedAir;
      const storedLow = storedAvail <= thresholds.storedAir;
      const energyLow = energyAvail <= thresholds.energy;

      const compPct = Math.max(0, Math.min(100, (compAvail / compMax) * 100));
      const storedPct = Math.max(0, Math.min(100, (storedAvail / storedMax) * 100));
      const energyPct = Math.max(0, Math.min(100, (energyAvail / energyMax) * 100));

      if (this.elements.avail.compressedAir) this.elements.avail.compressedAir.textContent = `${compAvail}%`;
      if (this.elements.used.compressedAir) this.elements.used.compressedAir.textContent = `-${Math.round(consumed.compressedAir)}%`;
      if (this.elements.bars.compressedAir) this.elements.bars.compressedAir.style.width = `${compPct.toFixed(1)}%`;
      if (this.elements.rows.compressedAir) this.elements.rows.compressedAir.classList.toggle("is-low", compLow);

      if (this.elements.avail.storedAir) this.elements.avail.storedAir.textContent = `${Math.round(storedAvail)}/${storedMax}`;
      if (this.elements.used.storedAir) this.elements.used.storedAir.textContent = `-${Math.round(consumed.storedAir)}`;
      if (this.elements.bars.storedAir) this.elements.bars.storedAir.style.width = `${storedPct.toFixed(1)}%`;
      if (this.elements.rows.storedAir) this.elements.rows.storedAir.classList.toggle("is-low", storedLow);

      if (this.elements.avail.energy) this.elements.avail.energy.textContent = `${energyAvail}/${energyMax}`;
      if (this.elements.used.energy) this.elements.used.energy.textContent = `-${Math.round(consumed.energy)}`;
      if (this.elements.bars.energy) this.elements.bars.energy.style.width = `${energyPct.toFixed(1)}%`;
      if (this.elements.rows.energy) this.elements.rows.energy.classList.toggle("is-low", energyLow);

      const usage = this.gameState.resources.hearthUsage;
      const labels = { aft: "I", core: "II", bow: "III" };
      ["aft", "core", "bow"].forEach((id) => {
        const el = this.elements.hearths[id];
        if (el && usage[id]) {
          el.textContent = `${labels[id]}: ${Math.round(usage[id].airUsed)}u (${usage[id].stokes})`;
        }
      });

      const lowMessages = [];
      if (energyAvail <= 0) lowMessages.push("Energy Empty!");
      else if (energyLow) lowMessages.push("Energy Low");
      if (compAvail <= 0) lowMessages.push("Comp Air Empty");
      else if (compLow) lowMessages.push("Comp Air Low");
      if (storedAvail <= 0) lowMessages.push("Bladders Empty");
      else if (storedLow) lowMessages.push("Bladders Low");

      const anyCritical = energyAvail <= 0 || (compAvail <= 0 && storedAvail <= 0);
      const anyLow = lowMessages.length > 0;

      if (this.elements.panel) {
        this.elements.panel.classList.toggle("has-low-resource", anyLow);
      }
      if (this.elements.statusBadge) {
        this.elements.statusBadge.classList.toggle("is-nominal", !anyLow);
        this.elements.statusBadge.classList.toggle("is-low", anyLow && !anyCritical);
        this.elements.statusBadge.classList.toggle("is-critical", anyCritical);
        this.elements.statusBadge.textContent = anyCritical ? "CRITICAL" : anyLow ? "LOW" : "NOMINAL";
      }
      if (this.elements.warningBanner && this.elements.warningText) {
        this.elements.warningBanner.classList.toggle("is-low", anyLow);
        if (anyLow) {
          this.elements.warningText.textContent = `Warning: ${lowMessages.join(" · ")}`;
        } else {
          const costs = this.gameState.resources.costs;
          this.elements.warningText.textContent =
            `Pump -${costs.bellowsPumpEnergy}E · Fill -${costs.bladderTransferEnergy}E · Stoke -${costs.hearthStokeAir}A/-${costs.hearthStokeEnergy}E`;
        }
      }
    }

    resetUsage() {
      this.gameState.resources.consumed = { compressedAir: 0, storedAir: 0, energy: 0 };
      this.gameState.resources.hearthUsage = {
        aft: { stokes: 0, airUsed: 0, energyUsed: 0 },
        core: { stokes: 0, airUsed: 0, energyUsed: 0 },
        bow: { stokes: 0, airUsed: 0, energyUsed: 0 },
      };
      this.syncUI();
    }

    configureForLevel(levelConfig = {}) {
      const profile = levelConfig.resourceProfile || {};
      this.gameState.resources.costs = {
        bellowsPumpEnergy: profile.bellowsPumpEnergy ?? 6,
        bladderTransferEnergy: profile.bladderTransferEnergy ?? 2,
        hearthStokeEnergy: profile.hearthStokeEnergy ?? 2,
        hearthStokeAir: profile.hearthStokeAir ?? 12,
      };
      this.gameState.resources.dynamoRechargeRate = profile.dynamoRechargeRate ?? 1.6;
      this.hud.setEnergy(profile.initialEnergy ?? 85, 100);
      this.airPressure.setPressure(profile.initialAirPressure ?? 40, false);
      for (const bladder of this.gameState.airBladders) {
        bladder.stored = 0;
      }
      this.resetUsage();
    }

    getState() {
      const { stored, max } = this.getStoredTotals();
      const consumed = this.gameState.resources.consumed;
      return {
        available: {
          compressedAir: Math.round(this.gameState.airPressure),
          compressedAirMax: this.gameState.airPressureMax,
          storedAir: Math.round(stored),
          storedAirMax: max,
          energy: Math.round(this.gameState.energy),
          energyMax: this.gameState.energyMax,
        },
        consumed: {
          compressedAir: Math.round(consumed.compressedAir),
          storedAir: Math.round(consumed.storedAir),
          energy: Math.round(consumed.energy),
        },
        hearthUsage: {
          aft: { ...this.gameState.resources.hearthUsage.aft },
          core: { ...this.gameState.resources.hearthUsage.core },
          bow: { ...this.gameState.resources.hearthUsage.bow },
        },
        lowFlags: {
          compressedAir: this.gameState.airPressure <= this.gameState.resources.lowThresholds.compressedAir,
          storedAir: stored <= this.gameState.resources.lowThresholds.storedAir,
          energy: this.gameState.energy <= this.gameState.resources.lowThresholds.energy,
        },
      };
    }
  }

  /**
   * Centralized Scoring and Reward System.
   * Tracks stage points, prevents duplicate rewards on completed objectives,
   * awards hearth maintenance & efficiency bonuses, deducts penalties for failures/waste,
   * drives animated HUD score feedback, computes Bronze/Silver/Gold ratings,
   * and maintains campaign totals across all three levels.
   */
  class ScoringSystem {
    constructor(app) {
      this.app = app;
      this.gameState = app.gameState;

      this.displayedScore = 0;
      this.elapsedSeconds = 0;
      this.maintenanceTimer = 0;
      this.deltaTimer = 0;
      this.cardFlashTimer = 0;
      this.awardedKeys = new Set();
      this.penaltyCooldowns = new Map();

      this.ratingThresholds = {
        1: { gold: 450, silver: 280, parSeconds: 65 },
        2: { gold: 650, silver: 420, parSeconds: 95 },
        3: { gold: 750, silver: 480, parSeconds: 115 },
      };

      this.elements = {
        card: document.getElementById("hud-score-card"),
        value: document.getElementById("hud-score-value"),
        totalValue: document.getElementById("hud-total-score-value"),
        delta: document.getElementById("hud-score-delta"),
      };

      this.syncHUD(true);
    }

    resetForLevel(levelId, savedScores = { 1: 0, 2: 0, 3: 0 }, savedRatings = {}) {
      const scoring = this.gameState.scoring;
      scoring.stageScore = 0;
      scoring.breakdown = { actions: 0, objectives: 0, efficiency: 0, penalties: 0 };
      scoring.levelBestScores = {
        1: Number(savedScores[1]) || 0,
        2: Number(savedScores[2]) || 0,
        3: Number(savedScores[3]) || 0,
      };
      scoring.levelRatings = { ...savedRatings };
      scoring.totalScore = this.computeSavedTotal();

      this.displayedScore = 0;
      this.elapsedSeconds = 0;
      this.maintenanceTimer = 0;
      this.deltaTimer = 0;
      this.cardFlashTimer = 0;
      this.awardedKeys.clear();
      this.penaltyCooldowns.clear();
      this.activeLevelId = Number(levelId) || 1;

      if (this.elements.delta) {
        this.elements.delta.classList.add("is-hidden");
      }
      this.syncHUD(true);
    }

    computeSavedTotal() {
      const best = this.gameState.scoring.levelBestScores;
      return (Number(best[1]) || 0) + (Number(best[2]) || 0) + (Number(best[3]) || 0);
    }

    getLiveTotalScore() {
      const lvl = Number(this.activeLevelId || this.app.levels?.currentLevelId || 1);
      const best = this.gameState.scoring.levelBestScores;
      let total = 0;
      for (const id of [1, 2, 3]) {
        const saved = Number(best[id]) || 0;
        total += id === lvl ? Math.max(saved, this.gameState.scoring.stageScore) : saved;
      }
      return total;
    }

    awardPoints(points, reason = "Reward", category = "actions") {
      const amount = Math.max(0, Math.round(Number(points) || 0));
      if (amount <= 0) return 0;

      const scoring = this.gameState.scoring;
      scoring.stageScore += amount;
      if (scoring.breakdown[category] !== undefined) {
        scoring.breakdown[category] += amount;
      }
      scoring.totalScore = this.getLiveTotalScore();

      this.showDeltaAnimation(amount, true, reason);
      this.syncHUD();
      return scoring.stageScore;
    }

    awardOnce(uniqueKey, points, reason = "Objective", category = "objectives") {
      if (!uniqueKey || this.awardedKeys.has(uniqueKey)) {
        return false;
      }
      this.awardedKeys.add(uniqueKey);
      this.awardPoints(points, reason, category);
      return true;
    }

    deductPoints(points, reason = "Penalty", cooldownKey = null, cooldownMs = 2000) {
      const amount = Math.max(0, Math.round(Number(points) || 0));
      if (amount <= 0) return 0;

      const now = Date.now();
      if (cooldownKey) {
        const last = this.penaltyCooldowns.get(cooldownKey) || 0;
        if (now - last < cooldownMs) {
          return 0;
        }
        this.penaltyCooldowns.set(cooldownKey, now);
      }

      const scoring = this.gameState.scoring;
      const actualDeduction = Math.min(scoring.stageScore, amount);
      scoring.stageScore = Math.max(0, scoring.stageScore - amount);
      scoring.breakdown.penalties += amount;
      scoring.totalScore = this.getLiveTotalScore();

      this.showDeltaAnimation(amount, false, reason);
      this.syncHUD();
      return actualDeduction > 0 ? actualDeduction : amount;
    }

    showDeltaAnimation(amount, isGain, reason) {
      const { card, delta } = this.elements;
      if (delta) {
        delta.classList.remove("is-hidden", "is-gain", "is-loss");
        void delta.offsetWidth;
        delta.classList.add(isGain ? "is-gain" : "is-loss");
        delta.textContent = isGain ? `+${amount}` : `-${amount}`;
        delta.title = reason;
        this.deltaTimer = 0.95;
      }
      if (card) {
        card.classList.remove("is-scoring-gain", "is-scoring-loss");
        void card.offsetWidth;
        card.classList.add(isGain ? "is-scoring-gain" : "is-scoring-loss");
        this.cardFlashTimer = 0.45;
      }
    }

    getRatingForScore(levelId, score) {
      const t = this.ratingThresholds[levelId] || this.ratingThresholds[1];
      if (score >= t.gold) return "Gold";
      if (score >= t.silver) return "Silver";
      return "Bronze";
    }

    finalizeLevel(levelId = 1) {
      const lvl = Number(levelId) || 1;
      const effKey = `efficiency:L${lvl}`;
      const thresholds = this.ratingThresholds[lvl] || this.ratingThresholds[1];
      const scoring = this.gameState.scoring;

      if (!this.awardedKeys.has(effKey)) {
        const par = thresholds.parSeconds;
        const timeRatio = Math.max(0, Math.min(1, (par - this.elapsedSeconds) / par));
        const timeBonus = Math.round(30 + timeRatio * 120);
        const energyRatio = Math.max(
          0,
          Math.min(1, (this.gameState.energy || 0) / (this.gameState.energyMax || 100))
        );
        const resourceBonus = Math.round(energyRatio * 100);
        const cleanBonus = scoring.breakdown.penalties === 0 ? 50 : 0;
        const totalEfficiency = timeBonus + resourceBonus + cleanBonus;

        this.awardOnce(effKey, totalEfficiency, "Efficiency Bonus", "efficiency");
      }

      const stageScore = scoring.stageScore;
      const rating = this.getRatingForScore(lvl, stageScore);
      const prevBest = Number(scoring.levelBestScores[lvl]) || 0;
      if (stageScore >= prevBest) {
        scoring.levelBestScores[lvl] = stageScore;
        scoring.levelRatings[lvl] = rating;
      } else if (!scoring.levelRatings[lvl]) {
        scoring.levelRatings[lvl] = this.getRatingForScore(lvl, prevBest);
      }
      scoring.totalScore = this.computeSavedTotal();
      this.displayedScore = stageScore;
      this.syncHUD(true);

      return {
        levelId: lvl,
        stageScore,
        totalScore: scoring.totalScore,
        rating,
        breakdown: { ...scoring.breakdown },
        elapsedSeconds: Number(this.elapsedSeconds.toFixed(1)),
      };
    }

    finalizeFailedLevel(levelId = 1, reason = "Objective Failed") {
      const lvl = Number(levelId) || 1;
      const failKey = `failedPenalty:L${lvl}`;
      if (!this.awardedKeys.has(failKey)) {
        this.awardedKeys.add(failKey);
        this.deductPoints(50, reason);
      }

      const scoring = this.gameState.scoring;
      scoring.totalScore = this.computeSavedTotal();
      this.displayedScore = scoring.stageScore;
      this.syncHUD(true);

      return {
        levelId: lvl,
        stageScore: scoring.stageScore,
        totalScore: scoring.totalScore,
        breakdown: { ...scoring.breakdown },
        elapsedSeconds: Number(this.elapsedSeconds.toFixed(1)),
      };
    }

    step(dt, isHudActive = false) {
      if (this.deltaTimer > 0) {
        this.deltaTimer = Math.max(0, this.deltaTimer - dt);
        if (this.deltaTimer === 0 && this.elements.delta) {
          this.elements.delta.classList.add("is-hidden");
        }
      }

      if (this.cardFlashTimer > 0) {
        this.cardFlashTimer = Math.max(0, this.cardFlashTimer - dt);
        if (this.cardFlashTimer === 0 && this.elements.card) {
          this.elements.card.classList.remove("is-scoring-gain", "is-scoring-loss");
        }
      }

      if (isHudActive && !this.app.levels?.levelCompleted) {
        this.elapsedSeconds += dt;

        // Periodic reward for maintaining all active hearths within target ranges
        const activeHearths = this.app.forge.getActiveHearths();
        const allStable =
          activeHearths.length > 0 &&
          activeHearths.every((h) => this.app.forge.getHearthBand(h) === "stable");

        if (allStable) {
          this.maintenanceTimer += dt;
          if (this.maintenanceTimer >= 2.0) {
            this.maintenanceTimer -= 2.0;
            this.awardPoints(10, "Hearths Target Maintained", "objectives");
          }
        } else {
          this.maintenanceTimer = 0;
        }
      }

      // Smooth count-up / count-down counter animation
      const target = this.gameState.scoring.stageScore;
      if (Math.abs(target - this.displayedScore) > 0.4) {
        this.displayedScore += (target - this.displayedScore) * Math.min(1, dt * 14);
        this.syncHUD(false);
      } else if (this.displayedScore !== target) {
        this.displayedScore = target;
        this.syncHUD(false);
      }
    }

    syncHUD(snapDisplay = false) {
      if (snapDisplay) {
        this.displayedScore = this.gameState.scoring.stageScore;
      }
      if (this.elements.value) {
        this.elements.value.textContent = String(Math.round(this.displayedScore));
      }
      if (this.elements.totalValue) {
        this.elements.totalValue.textContent = String(this.getLiveTotalScore());
      }
    }

    getState() {
      return {
        stageScore: this.gameState.scoring.stageScore,
        displayedScore: Math.round(this.displayedScore),
        totalScore: this.getLiveTotalScore(),
        breakdown: { ...this.gameState.scoring.breakdown },
        levelBestScores: { ...this.gameState.scoring.levelBestScores },
        levelRatings: { ...this.gameState.scoring.levelRatings },
        elapsedSeconds: Number(this.elapsedSeconds.toFixed(1)),
      };
    }
  }

  const LEVEL_CONFIGS = [
    {
      id: 1,
      name: "Basic Bellows Training",
      difficulty: "Cadet",
      diffClass: "is-cadet",
      overview:
        "Learn sea-lane navigation with the compass, pump compressed air with the Bellows Rig, fill your bladders, and heat the Core Forge.",
      instructions: [
        {
          title: "Sail by the Compass",
          body: "Use WASD or Arrow Keys to sail Port Calder -> Calder Shoal -> Meridian Buoy -> Bellows Haven.",
        },
        {
          title: "Pump & Store Compressed Air",
          body: "Operate the Bellows Rig to build Air Pressure, then press +Fill to store air in your bladders.",
        },
        {
          title: "Heat the Core Forge",
          body: "Supply stored air (+Air) to raise Hearth II (Core) into 700–900°C before or upon docking.",
        },
      ],
      objectivesSummary: [
        "Sail through 3 training checkpoints to Bellows Haven",
        "Operate Bellows & fill Air Bladder storage",
        "Stabilize Core Forge (700–900°C)",
      ],
      multiHearth: false,
      activeHearthIds: ["core"],
      initialHearthTemps: { aft: 680, core: 560, bow: 660 },
      ambientCycleEnabled: false,
      stormsEnabled: false,
      southernWaypoints: ["Calder Shoal", "Meridian Buoy", "Bellows Haven"],
      shipMaxSpeed: 160,
      objectiveHoldSeconds: 1.0,
      forgeCoolRate: 3.5,
      resourceProfile: {
        initialEnergy: 100,
        initialAirPressure: 45,
        bellowsPumpEnergy: 4,
        bladderTransferEnergy: 1,
        hearthStokeEnergy: 1,
        hearthStokeAir: 10,
        dynamoRechargeRate: 2.4,
      },
    },
    {
      id: 2,
      name: "Multiple Hearth Challenge",
      difficulty: "Navigator",
      diffClass: "is-navigator",
      overview:
        "Balance all three linked hearths across Expansion warming and Contraction cooling cycles while managing air pressure and machine energy.",
      instructions: [
        {
          title: "Maintain Three Linked Hearths",
          body: "Keep Hearth I, Hearth II, and Hearth III simultaneously inside their target temperature bands.",
        },
        {
          title: "Counter Environmental Cycles",
          body: "Watch the Expansion/Contraction phase timer—Contraction cools all hearths rapidly.",
        },
        {
          title: "Navigate All 6 Sea Checkpoints",
          body: "Budget Energy and Compressed Air carefully across the full Southern channel.",
        },
      ],
      objectivesSummary: [
        "Stabilize all 3 linked hearths simultaneously",
        "Adapt to Expansion & Contraction temperature cycles",
        "Reach all 6 navigation checkpoints to Bellows Haven",
      ],
      multiHearth: true,
      activeHearthIds: ["aft", "core", "bow"],
      initialHearthTemps: { aft: 680, core: 540, bow: 660 },
      ambientCycleEnabled: true,
      phaseDuration: 24,
      hearthWarmDrift: 3.5,
      hearthCoolDrift: -7.0,
      stormsEnabled: false,
      southernWaypoints: null,
      shipMaxSpeed: 152,
      objectiveHoldSeconds: 1.5,
      forgeCoolRate: 5.5,
      resourceProfile: {
        initialEnergy: 85,
        initialAirPressure: 40,
        bellowsPumpEnergy: 6,
        bladderTransferEnergy: 2,
        hearthStokeEnergy: 2,
        hearthStokeAir: 12,
        dynamoRechargeRate: 1.6,
      },
    },
    {
      id: 3,
      name: "Declination Storm Challenge",
      difficulty: "Master Captain",
      diffClass: "is-master",
      overview:
        "Brave Mild, Moderate, and Severe declination storms that block sea lanes and deflect compass bearings while juggling all three hearths.",
      instructions: [
        {
          title: "Heed Storm Warnings & Reroute",
          body: "When a Declination Storm blocks South or North Route, switch to the clear alternative route.",
        },
        {
          title: "Compensate for Compass Interference",
          body: "Storms deflect the azimuth needle—follow the golden Destination Bug and chart beacons.",
        },
        {
          title: "Master All Voyage Systems",
          body: "Sustain all 3 hearths against faster cycles, manage strict resources, and dock at Bellows Haven.",
        },
      ],
      objectivesSummary: [
        "Survive dynamic Declination Storms & switch open routes",
        "Maintain all 3 hearths under intense Expansion/Contraction swings",
        "Manage compressed air, bladders & energy to reach Bellows Haven",
      ],
      multiHearth: true,
      activeHearthIds: ["aft", "core", "bow"],
      initialHearthTemps: { aft: 670, core: 530, bow: 640 },
      ambientCycleEnabled: true,
      phaseDuration: 18,
      hearthWarmDrift: 4.2,
      hearthCoolDrift: -8.2,
      stormsEnabled: true,
      southernWaypoints: null,
      shipMaxSpeed: 142,
      objectiveHoldSeconds: 2.0,
      forgeCoolRate: 6.2,
      resourceProfile: {
        initialEnergy: 80,
        initialAirPressure: 35,
        bellowsPumpEnergy: 7,
        bladderTransferEnergy: 2,
        hearthStokeEnergy: 3,
        hearthStokeAir: 14,
        dynamoRechargeRate: 1.4,
      },
    },
  ];

  const SESSION_PROGRESS_KEY = "compassBellows.sessionProgress";

  /**
   * Three-Level Progression System.
   * Orchestrates Level 1, 2, and 3 configurations, Level Selection, Pre-Level Briefing,
   * Level Completion summary, progressive unlocking, and sessionStorage persistence.
   */
  class LevelProgressionSystem {
    constructor(app) {
      this.app = app;
      this.levels = LEVEL_CONFIGS;
      this.sessionProgress = this.loadSessionProgress();
      this.currentLevelId = this.sessionProgress.unlockedLevel;
      this.pendingLevelId = this.currentLevelId;
      this.levelCompleted = false;
      this.levelEnded = null; // null | "won" | "lost"
      this.failureReason = "";
      this.harborReminded = false;
      this.resourceReminded = false;
      this.criticalResourceTimer = 0;

      this.elements = {
        hudRoot: document.getElementById("game-hud"),
        hudObjectives: document.getElementById("hud-level-objectives"),
        levelCardsGrid: document.getElementById("level-cards-grid"),
        sessionSummary: document.getElementById("level-session-summary"),
        briefingEyebrow: document.getElementById("briefing-eyebrow"),
        briefingTitle: document.getElementById("briefing-title"),
        briefingSubtitle: document.getElementById("briefing-subtitle"),
        briefingList: document.getElementById("briefing-instructions-list"),
        startLevelBtn: document.getElementById("btn-start-level"),
        briefingLevelsBtn: document.getElementById("btn-briefing-levels"),
        completeEyebrow: document.getElementById("complete-eyebrow"),
        completeTitle: document.getElementById("complete-title"),
        completeLevelName: document.getElementById("complete-level-name"),
        completeBanner: document.getElementById("complete-unlock-banner"),
        ratingBadge: document.getElementById("complete-rating-badge"),
        stageScore: document.getElementById("complete-stage-score"),
        totalScore: document.getElementById("complete-total-score"),
        ptsActions: document.getElementById("complete-pts-actions"),
        ptsObjectives: document.getElementById("complete-pts-objectives"),
        ptsEfficiency: document.getElementById("complete-pts-efficiency"),
        ptsPenalties: document.getElementById("complete-pts-penalties"),
        statCheckpoints: document.getElementById("complete-stat-checkpoints"),
        statHearths: document.getElementById("complete-stat-hearths"),
        statAir: document.getElementById("complete-stat-air"),
        statEnergy: document.getElementById("complete-stat-energy"),
        nextLevelBtn: document.getElementById("btn-next-level"),
        replayLevelBtn: document.getElementById("btn-replay-level"),
        completeLevelsBtn: document.getElementById("btn-complete-levels"),
        completeMainMenuBtn: document.getElementById("btn-complete-main-menu"),
        gameoverLevelName: document.getElementById("gameover-level-name"),
        gameoverReasonText: document.getElementById("gameover-reason-text"),
        gameoverStageScore: document.getElementById("gameover-stage-score"),
        gameoverTotalScore: document.getElementById("gameover-total-score"),
        gameoverStatCheckpoints: document.getElementById("gameover-stat-checkpoints"),
        gameoverStatHearths: document.getElementById("gameover-stat-hearths"),
        retryLevelBtn: document.getElementById("btn-retry-level"),
        gameoverMainMenuBtn: document.getElementById("btn-gameover-main-menu"),
      };

      this.renderLevelSelect();
    }

    loadSessionProgress() {
      const fallback = {
        unlockedLevel: 1,
        completedLevels: [],
        levelScores: { 1: 0, 2: 0, 3: 0 },
        levelRatings: {},
        totalScore: 0,
      };
      try {
        const raw = window.sessionStorage.getItem(SESSION_PROGRESS_KEY);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        const unlocked = Math.max(1, Math.min(3, Number(parsed?.unlockedLevel) || 1));
        const completed = Array.isArray(parsed?.completedLevels)
          ? [...new Set(parsed.completedLevels.map(Number).filter((n) => n >= 1 && n <= 3))]
          : [];
        const levelScores = {
          1: Number(parsed?.levelScores?.[1]) || 0,
          2: Number(parsed?.levelScores?.[2]) || 0,
          3: Number(parsed?.levelScores?.[3]) || 0,
        };
        const levelRatings =
          parsed?.levelRatings && typeof parsed.levelRatings === "object"
            ? parsed.levelRatings
            : {};
        const totalScore = levelScores[1] + levelScores[2] + levelScores[3];
        return {
          unlockedLevel: unlocked,
          completedLevels: completed,
          levelScores,
          levelRatings,
          totalScore,
        };
      } catch {
        return fallback;
      }
    }

    saveSessionProgress() {
      try {
        window.sessionStorage.setItem(SESSION_PROGRESS_KEY, JSON.stringify(this.sessionProgress));
      } catch {
        // ignore storage quota or restricted context
      }
    }

    getLevelConfig(levelId) {
      return this.levels.find((lvl) => lvl.id === Number(levelId)) || this.levels[0];
    }

    isUnlocked(levelId) {
      return Number(levelId) <= this.sessionProgress.unlockedLevel;
    }

    isCompleted(levelId) {
      return this.sessionProgress.completedLevels.includes(Number(levelId));
    }

    renderLevelSelect() {
      const { levelCardsGrid, sessionSummary } = this.elements;
      const totalPts = this.sessionProgress.totalScore || 0;
      if (sessionSummary) {
        sessionSummary.textContent = `${this.sessionProgress.unlockedLevel} / ${this.levels.length} Unlocked · ${this.sessionProgress.completedLevels.length} Cleared · ${totalPts} pts`;
      }
      if (!levelCardsGrid) return;

      levelCardsGrid.innerHTML = "";
      this.levels.forEach((lvl) => {
        const unlocked = this.isUnlocked(lvl.id);
        const completed = this.isCompleted(lvl.id);

        const card = document.createElement("article");
        card.className = `level-card ${unlocked ? "is-unlocked" : "is-locked"} ${completed ? "is-completed" : ""}`;
        card.setAttribute("data-level-card", String(lvl.id));

        const bestScore = Number(this.sessionProgress.levelScores?.[lvl.id]) || 0;
        const savedRating = this.sessionProgress.levelRatings?.[lvl.id];
        const stateLabel = completed
          ? savedRating
            ? `${savedRating} · ${bestScore}`
            : "Completed ✓"
          : unlocked
            ? "Unlocked"
            : "Locked";
        const stateClass = completed ? "is-completed" : unlocked ? "is-unlocked" : "is-locked";
        const btnLabel = completed ? "Replay" : unlocked ? "Play Stage" : "Locked";

        const objectivesHtml = lvl.objectivesSummary.map((obj) => `<li>${obj}</li>`).join("");

        card.innerHTML = `
          <div>
            <div class="level-card-top">
              <span class="level-num-badge">Level 0${lvl.id}</span>
              <span class="level-diff-badge ${lvl.diffClass}">${lvl.difficulty}</span>
            </div>
            <h3 class="level-card-title">${lvl.name}</h3>
            <ul class="level-card-objectives">${objectivesHtml}</ul>
          </div>
          <div class="level-card-footer">
            <span class="level-state-tag ${stateClass}">${stateLabel}</span>
            <button
              id="btn-select-level-${lvl.id}"
              class="level-select-btn"
              type="button"
              data-select-level="${lvl.id}"
              ${unlocked ? "" : "disabled"}
            >${btnLabel}</button>
          </div>
        `;
        levelCardsGrid.appendChild(card);
      });

      levelCardsGrid.querySelectorAll("[data-select-level]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const levelId = Number(btn.getAttribute("data-select-level"));
          if (this.isUnlocked(levelId)) {
            this.app.sound.playClick();
            this.openBriefing(levelId, btn);
          }
        });
      });
    }

    openLevelSelect(opener = null) {
      this.renderLevelSelect();
      this.app.openModal("levelSelect", opener);
    }

    openBriefing(levelId = this.sessionProgress.unlockedLevel, opener = null) {
      if (!this.isUnlocked(levelId)) {
        this.app.sound.playWarning();
        return false;
      }

      const cfg = this.getLevelConfig(levelId);
      this.pendingLevelId = cfg.id;

      const { briefingEyebrow, briefingTitle, briefingSubtitle, briefingList } = this.elements;
      if (briefingEyebrow) briefingEyebrow.textContent = `Level 0${cfg.id} · ${cfg.difficulty}`;
      if (briefingTitle) briefingTitle.textContent = cfg.name;
      if (briefingSubtitle) briefingSubtitle.textContent = cfg.overview;

      if (briefingList) {
        briefingList.innerHTML = cfg.instructions
          .map(
            (step, idx) => `
            <li>
              <span class="instruction-badge">0${idx + 1}</span>
              <div>
                <strong>${step.title}</strong>
                <p>${step.body}</p>
              </div>
            </li>
          `
          )
          .join("");
      }

      this.app.openModal("levelBriefing", opener);
      return true;
    }

    isGameplayActive() {
      return (
        this.app.state === GameState.HUD &&
        !this.app.activeModal &&
        this.levelEnded === null
      );
    }

    isResourceObjectiveDone() {
      const pumped = (this.app.gameState.bellowsPumpCount || 0) >= 1;
      const storedTotals = this.app.resources.getStoredTotals();
      const storedConsumed = this.app.gameState.resources?.consumed?.storedAir || 0;
      const managedStorage = storedTotals.stored > 0 || storedConsumed > 0;
      const hasEnergy = (this.app.gameState.energy || 0) > 0;
      return pumped && managedStorage && hasEnergy;
    }

    startLevel(levelId = this.pendingLevelId) {
      if (!this.isUnlocked(levelId)) {
        return false;
      }

      const cfg = this.getLevelConfig(levelId);
      this.currentLevelId = cfg.id;
      this.pendingLevelId = cfg.id;
      this.levelCompleted = false;
      this.levelEnded = null;
      this.failureReason = "";
      this.harborReminded = false;
      this.resourceReminded = false;
      this.criticalResourceTimer = 0;

      if (this.elements.hudRoot) {
        this.elements.hudRoot.classList.toggle("is-level-1", cfg.id === 1);
        this.elements.hudRoot.classList.toggle("is-level-2", cfg.id === 2);
        this.elements.hudRoot.classList.toggle("is-level-3", cfg.id === 3);
      }

      this.app.hud.setLevel(cfg.id);
      this.app.bellows.reset();
      this.app.airPressure.resetForLevel();
      this.app.resources.configureForLevel(cfg);
      this.app.ambientCycle.configureForLevel(cfg);
      this.app.forge.configureForLevel(cfg);
      this.app.storms.configureForLevel(cfg);
      this.app.player.configureForLevel(cfg);
      if (this.app.scoring) {
        this.app.scoring.resetForLevel(
          cfg.id,
          this.sessionProgress.levelScores,
          this.sessionProgress.levelRatings
        );
      }

      this.syncObjectivesHUD();
      this.app.enterHudView();
      this.app.airPressure.showMessage(`Level ${cfg.id}: ${cfg.name} — Set Sail!`);
      return true;
    }

    syncObjectivesHUD() {
      const cfg = this.getLevelConfig(this.currentLevelId);
      const heatDone = Boolean(this.app.gameState.heatingObjective?.completed);
      const resDone = this.isResourceObjectiveDone();
      const reachedCount = this.app.player.checkpoints.filter((c) => c.reached).length;
      const totalCp = this.app.player.checkpoints.length;
      const harborDone = this.app.player.isDestinationReached();

      if (this.elements.hudObjectives) {
        const heatTag = cfg.multiHearth
          ? heatDone
            ? "Hearths ✓"
            : `Hearths ${this.app.forge.getActiveHearths().filter((h) => this.app.forge.getHearthBand(h) === "stable").length}/3`
          : heatDone
            ? "Forge ✓"
            : "Forge";
        const resTag = resDone ? "Res ✓" : "Res";
        const navTag = harborDone ? "Harbor ✓" : `Buoys ${reachedCount}/${totalCp}`;
        const nextText = `${heatTag} · ${resTag} · ${navTag}`;
        if (this.lastObjectivesText !== nextText) {
          this.lastObjectivesText = nextText;
          this.elements.hudObjectives.textContent = nextText;
        }
      }
    }

    evaluateLoseConditions(dt) {
      const activeHearths = this.app.forge.getActiveHearths();
      for (const hearth of activeHearths) {
        if (hearth.temp <= 320) {
          this.failCurrentLevel(
            `Hearth Thermal Failure: ${hearth.label} dropped to ${Math.round(hearth.temp)}°C (below 320°C safe limit).`
          );
          return true;
        }
        if (hearth.temp >= 1080) {
          this.failCurrentLevel(
            `Hearth Meltdown: ${hearth.label} surged to ${Math.round(hearth.temp)}°C (exceeded 1080°C safe threshold).`
          );
          return true;
        }
      }

      const energy = Number(this.app.gameState.energy) || 0;
      const airPressure = Number(this.app.gameState.airPressure) || 0;
      const storedTotal = this.app.resources.getStoredTotals().stored;
      const costs = this.app.gameState.resources?.costs || {};
      const pumpCost = costs.bellowsPumpEnergy ?? 6;
      const stokeAirCost = costs.hearthStokeAir ?? 12;

      if (energy <= 0 && airPressure <= 0 && storedTotal <= 0) {
        this.failCurrentLevel(
          "Essential Resources Unavailable: Machine Energy, Compressed Air, and Air Bladders all reached zero."
        );
        return true;
      }

      if (energy < pumpCost && storedTotal < stokeAirCost && airPressure < 5) {
        this.criticalResourceTimer += dt;
        if (this.criticalResourceTimer >= 2.5) {
          this.failCurrentLevel(
            "Critical Resource Deadlock: Insufficient Energy and Air to operate Bellows or supply Hearths."
          );
          return true;
        }
      } else {
        this.criticalResourceTimer = 0;
      }

      return false;
    }

    step(dt = 0, isHudActive = false) {
      if (!isHudActive || this.levelEnded) {
        return;
      }

      this.syncObjectivesHUD();

      if (this.evaluateLoseConditions(dt)) {
        return;
      }

      const heatDone = Boolean(this.app.gameState.heatingObjective?.completed);
      const resDone = this.isResourceObjectiveDone();
      const harborDone = this.app.player.isDestinationReached();

      if (harborDone && !heatDone && !this.harborReminded) {
        this.harborReminded = true;
        const cfg = this.getLevelConfig(this.currentLevelId);
        this.app.airPressure.showMessage(
          cfg.multiHearth
            ? "Docked at Bellows Haven! Stabilize all 3 Hearths to complete stage."
            : "Docked at Bellows Haven! Heat Core Forge into range to finish training."
        );
      } else if (harborDone && heatDone && !resDone && !this.resourceReminded) {
        this.resourceReminded = true;
        this.app.airPressure.showMessage(
          "Complete Resource Objective: Operate Bellows & Store Air in Bladders!"
        );
      }

      if (heatDone && resDone && harborDone) {
        this.completeCurrentLevel();
      }
    }

    completeCurrentLevel() {
      if (this.levelEnded) {
        return null;
      }
      this.levelEnded = "won";
      this.levelCompleted = true;
      this.app.player.setActive(false);

      const cfg = this.getLevelConfig(this.currentLevelId);
      const scoreSummary = this.app.scoring
        ? this.app.scoring.finalizeLevel(cfg.id)
        : {
            stageScore: 0,
            totalScore: 0,
            rating: "Bronze",
            breakdown: { actions: 0, objectives: 0, efficiency: 0, penalties: 0 },
          };

      if (!this.sessionProgress.completedLevels.includes(cfg.id)) {
        this.sessionProgress.completedLevels.push(cfg.id);
      }
      const prevUnlocked = this.sessionProgress.unlockedLevel;
      if (cfg.id < 3) {
        this.sessionProgress.unlockedLevel = Math.max(this.sessionProgress.unlockedLevel, cfg.id + 1);
      }
      this.sessionProgress.levelScores = { ...this.app.gameState.scoring.levelBestScores };
      this.sessionProgress.levelRatings = { ...this.app.gameState.scoring.levelRatings };
      this.sessionProgress.totalScore = scoreSummary.totalScore;
      this.saveSessionProgress();
      this.renderLevelSelect();

      const {
        completeEyebrow,
        completeTitle,
        completeLevelName,
        completeBanner,
        ratingBadge,
        stageScore,
        totalScore,
        ptsActions,
        ptsObjectives,
        ptsEfficiency,
        ptsPenalties,
        statCheckpoints,
        statHearths,
        statAir,
        statEnergy,
        nextLevelBtn,
      } = this.elements;

      if (ratingBadge) {
        const ratingLower = scoreSummary.rating.toLowerCase();
        ratingBadge.className = `complete-rating-badge is-${ratingLower}`;
        ratingBadge.textContent = `★ ${scoreSummary.rating.toUpperCase()}`;
      }
      if (stageScore) stageScore.textContent = String(scoreSummary.stageScore);
      if (totalScore) totalScore.textContent = String(scoreSummary.totalScore);
      if (ptsActions) ptsActions.textContent = `+${scoreSummary.breakdown.actions}`;
      if (ptsObjectives) ptsObjectives.textContent = `+${scoreSummary.breakdown.objectives}`;
      if (ptsEfficiency) ptsEfficiency.textContent = `+${scoreSummary.breakdown.efficiency}`;
      if (ptsPenalties) ptsPenalties.textContent = `-${scoreSummary.breakdown.penalties}`;

      if (completeEyebrow) {
        completeEyebrow.textContent = `Level 0${cfg.id} · ${cfg.difficulty} Victory`;
      }
      if (completeTitle) {
        completeTitle.textContent = "Victory!";
      }
      if (completeLevelName) {
        completeLevelName.textContent = `Level ${cfg.id}: ${cfg.name}`;
      }
      if (completeBanner) {
        if (cfg.id < 3) {
          const nextCfg = this.getLevelConfig(cfg.id + 1);
          completeBanner.textContent =
            prevUnlocked < cfg.id + 1
              ? `Unlocked: Level ${nextCfg.id} — ${nextCfg.name}!`
              : `Next Stage Ready: Level ${nextCfg.id} — ${nextCfg.name}`;
        } else {
          completeBanner.textContent =
            "All 3 Compass Bellows Stages Cleared — Master Navigator of the Archipelago!";
        }
      }

      const cpDone = this.app.player.checkpoints.filter((c) => c.reached).length;
      const cpTotal = this.app.player.checkpoints.length;
      const resState = this.app.resources.getState();

      if (statCheckpoints) statCheckpoints.textContent = `${cpDone} / ${cpTotal}`;
      if (statHearths) {
        statHearths.textContent = cfg.multiHearth ? "3 / 3 Stabilized" : "Core Stabilized";
      }
      if (statAir) {
        statAir.textContent = `${resState.consumed.storedAir + resState.consumed.compressedAir}u`;
      }
      if (statEnergy) {
        statEnergy.textContent = `${resState.consumed.energy}`;
      }

      if (nextLevelBtn) {
        nextLevelBtn.style.display = cfg.id < 3 ? "" : "none";
      }

      this.app.sound.playLevelComplete();
      this.app.openModal("levelComplete");
      return this.getState();
    }

    failCurrentLevel(reason = "Critical objective failed.") {
      if (this.levelEnded) {
        return null;
      }
      this.levelEnded = "lost";
      this.levelCompleted = false;
      this.failureReason = reason;
      this.app.player.setActive(false);

      const cfg = this.getLevelConfig(this.currentLevelId);
      const failSummary = this.app.scoring
        ? this.app.scoring.finalizeFailedLevel(cfg.id, reason)
        : { stageScore: 0, totalScore: 0 };

      const {
        gameoverLevelName,
        gameoverReasonText,
        gameoverStageScore,
        gameoverTotalScore,
        gameoverStatCheckpoints,
        gameoverStatHearths,
      } = this.elements;

      if (gameoverLevelName) {
        gameoverLevelName.textContent = `Level ${cfg.id}: ${cfg.name}`;
      }
      if (gameoverReasonText) {
        gameoverReasonText.textContent = reason;
      }
      if (gameoverStageScore) {
        gameoverStageScore.textContent = String(failSummary.stageScore);
      }
      if (gameoverTotalScore) {
        gameoverTotalScore.textContent = String(failSummary.totalScore);
      }

      const cpDone = this.app.player.checkpoints.filter((c) => c.reached).length;
      const cpTotal = this.app.player.checkpoints.length;
      const activeHearths = this.app.forge.getActiveHearths();
      const stableCount = activeHearths.filter(
        (h) => this.app.forge.getHearthBand(h) === "stable"
      ).length;

      if (gameoverStatCheckpoints) {
        gameoverStatCheckpoints.textContent = `${cpDone} / ${cpTotal}`;
      }
      if (gameoverStatHearths) {
        gameoverStatHearths.textContent = `${stableCount} / ${activeHearths.length} Stable`;
      }

      this.app.sound.playWarning();
      this.app.openModal("gameOver");
      return this.getState();
    }

    getState() {
      return {
        currentLevelId: this.currentLevelId,
        pendingLevelId: this.pendingLevelId,
        levelCompleted: this.levelCompleted,
        levelEnded: this.levelEnded,
        failureReason: this.failureReason,
        unlockedLevel: this.sessionProgress.unlockedLevel,
        completedLevels: [...this.sessionProgress.completedLevels],
        heatObjectiveDone: Boolean(this.app.gameState.heatingObjective?.completed),
        resourceObjectiveDone: this.isResourceObjectiveDone(),
        harborReached: this.app.player.isDestinationReached(),
      };
    }
  }

  /**
   * Main application controller for Compass Bellows.
   */
  class CompassBellowsApp {
    constructor() {
      this.state = GameState.BOOT;
      this.gameState = createInitialGameState();
      this.elements = this.queryElements();
      this.ctx = this.elements.canvas.getContext("2d");

      this.sound = new SoundManager();
      this.mapRenderer = new OceanMapRenderer(this.ctx);
      this.hud = new PlayerHUD(this.elements.container, this.gameState);
      this.compass = new CompassNavigator(this.mapRenderer);
      this.player = new PlayerController(this.mapRenderer, this.compass, this.hud, this.sound);
      this.bellows = new BellowsRig(this.sound, this.gameState);
      this.airPressure = new AirPressureSystem(this.gameState, this.hud, this.bellows, this.player);
      this.airBladders = new AirBladderSystem(this.gameState, this.airPressure, this.sound);
      this.forge = new ForgeSystem(
        this.gameState,
        this.hud,
        this.airBladders,
        this.airPressure,
        this.sound
      );
      this.ambientCycle = new AmbientCycleSystem(
        this.gameState,
        this.hud,
        this.airPressure,
        this.sound
      );
      this.storms = new DeclinationStormSystem(
        this.gameState,
        this.mapRenderer,
        this.compass,
        this.player,
        this.airPressure,
        this.sound
      );
      this.resources = new ResourceManagementSystem(
        this.gameState,
        this.hud,
        this.airPressure,
        this.sound
      );
      this.scoring = new ScoringSystem(this);

      this.bellows.setResourceManager(this.resources);
      this.airPressure.setResourceManager(this.resources);
      this.airBladders.setResourceManager(this.resources);
      this.forge.setResourceManager(this.resources);
      this.levels = new LevelProgressionSystem(this);
      this.scoring.resetForLevel(
        this.levels.currentLevelId,
        this.levels.sessionProgress.levelScores,
        this.levels.sessionProgress.levelRatings
      );

      this.bellows.onPump((payload) => {
        if (payload?.operated) {
          this.scoring.awardPoints(15, "Bellows Pump", "actions");
        }
      });
      this.bellows.onOperateBlocked = () => {
        this.scoring.deductPoints(10, "No Energy for Bellows", "penalty:bellows-no-energy", 2000);
      };
      this.forge.onResourceFailure = () => {
        this.scoring.deductPoints(10, "Insufficient Stoke Resources", "penalty:forge-no-res", 2000);
      };
      this.forge.onHearthInstability = (hearth, band) => {
        this.scoring.deductPoints(
          15,
          `${hearth.label} Unstable (${band})`,
          `penalty:hearth:${hearth.id}`,
          3500
        );
      };
      this.forge.onObjectiveCompleted = (activeCount) => {
        const lvl = this.levels.currentLevelId;
        this.scoring.awardOnce(
          `heatingObjective:L${lvl}`,
          activeCount === 1 ? 150 : 200,
          activeCount === 1 ? "Forge Stabilized" : "All 3 Hearths Stabilized",
          "objectives"
        );
      };
      this.resources.onEnergyDepleted = () => {
        this.scoring.deductPoints(15, "Machine Energy Depleted", "penalty:energy-zero", 3500);
      };
      this.storms.onBlockedRouteAttempt = (route) => {
        this.scoring.deductPoints(
          15,
          `${route.name} Blocked by Storm`,
          "penalty:blocked-route",
          2500
        );
      };
      this.player.onStormCollision = () => {
        this.scoring.deductPoints(15, "Declination Storm Impact", "penalty:storm-impact", 2500);
      };
      this.player.onCheckpointReached = ({ checkpoint, index, isFinal }) => {
        this.resources.grantEnergy(isFinal ? 18 : 10, isFinal ? "Harbor Dynamo Surge" : "Buoy Dynamo");
        const lvl = this.levels.currentLevelId;
        const dedupKey = `cp:L${lvl}:${isFinal ? "final" : `wp:${index}:${checkpoint.name}`}`;
        this.scoring.awardOnce(
          dedupKey,
          isFinal ? 150 : 50,
          isFinal ? "Harbor Reached" : `${checkpoint.name} Reached`,
          isFinal ? "objectives" : "actions"
        );
      };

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
      this.handleKeyUp = this.handleKeyUp.bind(this);
      this.handleBlur = this.handleBlur.bind(this);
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
      const levelSelectBtn = document.getElementById("btn-level-select");
      const instructionsBtn = document.getElementById("btn-instructions");
      const settingsBtn = document.getElementById("btn-settings");
      const creditsBtn = document.getElementById("btn-credits");

      const quickSoundBtn = document.getElementById("quick-sound-btn");
      const quickSoundLabel = document.getElementById("quick-sound-label");
      const settingsMusicToggle = document.getElementById("settings-music-toggle");
      const settingsMusicText = document.getElementById("settings-music-text");
      const settingsSoundToggle = document.getElementById("settings-sound-toggle");
      const settingsSoundText = document.getElementById("settings-sound-text");
      const settingsMuteToggle = document.getElementById("settings-mute-toggle");
      const settingsMuteText = document.getElementById("settings-mute-text");
      const hudLevelsBtn = document.getElementById("hud-levels-btn");
      const hudSoundBtn = document.getElementById("hud-sound-btn");
      const hudSoundLabel = document.getElementById("hud-sound-label");
      const hudMenuBtn = document.getElementById("hud-menu-btn");

      const modals = {
        play: document.getElementById("play-staging"),
        levelSelect: document.getElementById("modal-level-select"),
        levelBriefing: document.getElementById("modal-level-briefing"),
        levelComplete: document.getElementById("modal-level-complete"),
        gameOver: document.getElementById("modal-game-over"),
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
        levelSelectBtn,
        instructionsBtn,
        settingsBtn,
        creditsBtn,
        quickSoundBtn,
        quickSoundLabel,
        settingsMusicToggle,
        settingsMusicText,
        settingsSoundToggle,
        settingsSoundText,
        settingsMuteToggle,
        settingsMuteText,
        hudLevelsBtn,
        hudSoundBtn,
        hudSoundLabel,
        hudMenuBtn,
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
      window.addEventListener("keyup", this.handleKeyUp);
      window.addEventListener("blur", this.handleBlur);

      await this.runLoadingSequence();
      this.sound.attachAssets(this.assets.sfx);

      this.state = GameState.MENU;
      this.showMainMenu();
    }

    /**
     * Wire up all interactive main menu buttons, sound toggles, and modal controls.
     */
    bindEvents() {
      const {
        playBtn,
        levelSelectBtn,
        instructionsBtn,
        settingsBtn,
        creditsBtn,
        quickSoundBtn,
        settingsMusicToggle,
        settingsSoundToggle,
        settingsMuteToggle,
        hudLevelsBtn,
        hudSoundBtn,
        hudMenuBtn,
        modals,
      } = this.elements;

      const menuButtons = [
        playBtn,
        levelSelectBtn,
        instructionsBtn,
        settingsBtn,
        creditsBtn,
      ].filter(Boolean);
      menuButtons.forEach((btn) => {
        btn.addEventListener("mouseenter", () => this.sound.playHover());
      });

      if (playBtn) {
        playBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.levels.openBriefing(this.levels.sessionProgress.unlockedLevel, playBtn);
        });
      }

      if (levelSelectBtn) {
        levelSelectBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.levels.openLevelSelect(levelSelectBtn);
        });
      }

      if (hudLevelsBtn) {
        hudLevelsBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.levels.openLevelSelect(hudLevelsBtn);
        });
      }

      const {
        startLevelBtn,
        briefingLevelsBtn,
        nextLevelBtn,
        replayLevelBtn,
        completeLevelsBtn,
        completeMainMenuBtn,
        retryLevelBtn,
        gameoverMainMenuBtn,
      } = this.levels.elements;

      if (startLevelBtn) {
        startLevelBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.levels.startLevel(this.levels.pendingLevelId);
        });
      }

      if (briefingLevelsBtn) {
        briefingLevelsBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.levels.openLevelSelect(briefingLevelsBtn);
        });
      }

      if (nextLevelBtn) {
        nextLevelBtn.addEventListener("click", () => {
          this.sound.playClick();
          const nextId = Math.min(3, this.levels.currentLevelId + 1);
          this.levels.openBriefing(nextId, nextLevelBtn);
        });
      }

      if (replayLevelBtn) {
        replayLevelBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.levels.startLevel(this.levels.currentLevelId);
        });
      }

      if (retryLevelBtn) {
        retryLevelBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.levels.startLevel(this.levels.currentLevelId);
        });
      }

      if (completeLevelsBtn) {
        completeLevelsBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.levels.openLevelSelect(completeLevelsBtn);
        });
      }

      if (completeMainMenuBtn) {
        completeMainMenuBtn.addEventListener("click", () => {
          this.sound.playClose();
          this.returnToMenu();
        });
      }

      if (gameoverMainMenuBtn) {
        gameoverMainMenuBtn.addEventListener("click", () => {
          this.sound.playClose();
          this.returnToMenu();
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

      const handleMuteToggle = () => {
        this.sound.toggleMute();
        this.syncSoundUI();
      };

      const handleMusicToggle = () => {
        this.sound.toggleMusic();
        this.syncSoundUI();
      };

      const handleSfxToggle = () => {
        this.sound.toggleSfx();
        this.syncSoundUI();
      };

      if (quickSoundBtn) {
        quickSoundBtn.addEventListener("click", handleMuteToggle);
      }

      if (settingsMusicToggle) {
        settingsMusicToggle.addEventListener("click", handleMusicToggle);
      }

      if (settingsSoundToggle) {
        settingsSoundToggle.addEventListener("click", handleSfxToggle);
      }

      if (settingsMuteToggle) {
        settingsMuteToggle.addEventListener("click", handleMuteToggle);
      }

      if (hudSoundBtn) {
        hudSoundBtn.addEventListener("click", handleMuteToggle);
      }

      if (hudMenuBtn) {
        hudMenuBtn.addEventListener("click", () => {
          this.sound.playClose();
          this.returnToMenu();
        });
      }

      const compassDialBtn = this.compass.elements.dialBtn;
      if (compassDialBtn) {
        compassDialBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.compass.ping();
        });
      }

      const operateBellowsBtn = this.bellows.elements.operateBtn;
      if (operateBellowsBtn) {
        operateBellowsBtn.addEventListener("click", () => {
          if (!this.levels.isGameplayActive()) return;
          this.bellows.operate();
        });
      }

      document.querySelectorAll("[data-fill-bladder]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!this.levels.isGameplayActive()) return;
          const id = btn.getAttribute("data-fill-bladder");
          this.airBladders.transferFromBellows(id);
        });
      });

      document.querySelectorAll("[data-stoke-hearth]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!this.levels.isGameplayActive()) return;
          const id = btn.getAttribute("data-stoke-hearth");
          this.forge.stoke(id);
        });
      });

      document.querySelectorAll("[data-route-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!this.levels.isGameplayActive()) return;
          const routeId = btn.getAttribute("data-route-id");
          this.storms.selectRoute(routeId);
        });
      });

      // Close modal buttons & backdrop click (keep Victory & Game Over screens locked to explicit actions)
      Object.entries(modals).forEach(([key, modalEl]) => {
        if (!modalEl) return;

        modalEl.addEventListener("click", (event) => {
          const isOutcomeModal = key === "levelComplete" || key === "gameOver";
          if (
            (!isOutcomeModal && event.target === modalEl) ||
            event.target.closest("[data-close-modal]")
          ) {
            this.sound.playClose();
            this.closeActiveModal();
          }
        });
      });
    }

    /**
     * Synchronize Sound ON/OFF UI between Settings toggle, Quick Sound pill, and HUD control.
     */
    syncSoundUI() {
      const sfxOn = this.sound.sfxEnabled;
      const musicOn = this.sound.musicEnabled;
      const isMuted = this.sound.muted;
      const masterActive = !isMuted && (sfxOn || musicOn);

      const {
        quickSoundBtn,
        quickSoundLabel,
        settingsMusicToggle,
        settingsMusicText,
        settingsSoundToggle,
        settingsSoundText,
        settingsMuteToggle,
        settingsMuteText,
        hudSoundBtn,
        hudSoundLabel,
      } = this.elements;

      if (quickSoundBtn) {
        quickSoundBtn.classList.toggle("is-muted", !masterActive);
        quickSoundBtn.setAttribute("aria-pressed", String(isMuted));
      }
      if (quickSoundLabel) {
        quickSoundLabel.textContent = isMuted ? "Audio: MUTED" : "Audio: ON";
      }
      if (settingsMusicToggle) {
        settingsMusicToggle.classList.toggle("is-on", musicOn);
        settingsMusicToggle.setAttribute("aria-checked", String(musicOn));
      }
      if (settingsMusicText) {
        settingsMusicText.textContent = musicOn ? "ON" : "OFF";
      }
      if (settingsSoundToggle) {
        settingsSoundToggle.classList.toggle("is-on", sfxOn);
        settingsSoundToggle.setAttribute("aria-checked", String(sfxOn));
      }
      if (settingsSoundText) {
        settingsSoundText.textContent = sfxOn ? "ON" : "OFF";
      }
      if (settingsMuteToggle) {
        settingsMuteToggle.classList.toggle("is-on", isMuted);
        settingsMuteToggle.setAttribute("aria-checked", String(isMuted));
      }
      if (settingsMuteText) {
        settingsMuteText.textContent = isMuted ? "MUTED" : "UNMUTED";
      }
      if (hudSoundBtn) {
        hudSoundBtn.classList.toggle("is-muted", !masterActive);
        hudSoundBtn.setAttribute("aria-pressed", String(isMuted));
      }
      if (hudSoundLabel) {
        hudSoundLabel.textContent = isMuted ? "MUTED" : "ON";
      }
    }

    /**
     * Transition from Main Menu into the ocean map + Player HUD view.
     */
    enterHudView() {
      this.closeActiveModal(false);
      this.state = GameState.HUD;
      this.mapRenderer.showCornerRose = false;
      this.elements.mainMenu.classList.add("is-hidden");
      this.hud.show();
      this.player.setActive(true);
      this.compass.recalculate();
    }

    /**
     * Return from the Player HUD view back to the Main Menu.
     */
    returnToMenu() {
      this.closeActiveModal(false);
      this.player.setActive(false);
      this.player.hideBanner();
      this.airPressure.hideMessage();
      this.hud.hide();
      this.mapRenderer.showCornerRose = true;
      this.state = GameState.MENU;
      this.elements.mainMenu.classList.remove("is-hidden");
      if (this.elements.playBtn) {
        this.elements.playBtn.focus();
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
      if (event.key === "Escape") {
        if (this.activeModal) {
          if (this.levels.levelEnded) {
            return;
          }
          this.sound.playClose();
          this.closeActiveModal();
        } else if (this.state === GameState.HUD) {
          this.sound.playClose();
          this.returnToMenu();
        }
        return;
      }

      if (this.levels.isGameplayActive()) {
        this.player.handleKeyDown(event);
      }
    }

    handleKeyUp(event) {
      this.player.handleKeyUp(event);
    }

    handleBlur() {
      this.player.clearKeys();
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
      const isActive = this.levels.isGameplayActive();
      this.player.step(dt, reduceMotion);
      this.bellows.step(dt);
      this.airPressure.step(dt, isActive);
      this.airBladders.step(dt);
      this.ambientCycle.step(dt, isActive);
      this.forge.step(dt, isActive);
      this.storms.step(dt, isActive);
      this.resources.step(dt, isActive);
      this.scoring.step(dt, isActive);
      this.levels.step(dt, isActive);
      if (!reduceMotion) {
        this.mapRenderer.update(dt);
      }
      this.compass.step(dt, reduceMotion);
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
      return new Promise((resolve) => {
        const audio = new Audio();
        audio.preload = "auto";
        registry.set(key, audio);
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          this.sound.attachAssets(registry);
          resolve(audio);
        };
        audio.addEventListener("canplaythrough", finish, { once: true });
        audio.addEventListener("loadeddata", finish, { once: true });
        audio.addEventListener("error", finish, { once: true });
        window.setTimeout(finish, 500);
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
