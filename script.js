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
    HUD: "hud",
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

    playCheckpoint(isDestination = false) {
      if (!this.enabled) {
        return;
      }
      this.playTone(isDestination ? 523.25 : 440, 0.14, "triangle", 0.055, isDestination ? 784 : 659.25);
    }

    playBellowsPump() {
      if (!this.enabled) {
        return;
      }
      // Low mechanical thump followed by rising air-rush tone
      this.playTone(150, 0.14, "triangle", 0.06, 95);
      this.playTone(280, 0.22, "sine", 0.035, 520);
    }

    playAirTransfer() {
      if (!this.enabled) {
        return;
      }
      this.playTone(340, 0.16, "sine", 0.045, 590);
    }

    playWarning() {
      if (!this.enabled) {
        return;
      }
      this.playTone(210, 0.12, "triangle", 0.05, 165);
    }

    playForgeStoke() {
      if (!this.enabled) {
        return;
      }
      this.playTone(130, 0.24, "sawtooth", 0.03, 210);
      this.playTone(320, 0.2, "triangle", 0.04, 480);
    }

    playPhaseShift(phase) {
      if (!this.enabled) {
        return;
      }
      const isExp = phase === "Expansion";
      this.playTone(isExp ? 330 : 440, 0.22, "sine", 0.045, isExp ? 495 : 294);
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

      // Secondary northern survey route
      this.secondaryRoute = [
        { x: 185, y: 170 },
        { x: 410, y: 112 },
        { x: 645, y: 92 },
        { x: 880, y: 118 },
        { x: 1045, y: 175 },
      ];

      this.channelRadius = 40;
      this.sampledPrimaryRoute = this.sampleRoutePolyline(this.primaryRoute, 22, 24);
      this.checkpoints = [];
      this.wake = [];

      this.compassCenter = { x: 158, y: 558, radius: 82 };
      this.playerPos = { x: 186, y: 318 };
      this.playerHeading = Math.atan2(1096 - 186, -(224 - 318));
      this.playerSpeedRatio = 0;
      this.destination = { x: 1096, y: 224, label: "DESTINATION" };
      this.showCornerRose = true;
      this.sightlinePulse = 0;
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

      this.drawOceanBase();
      this.drawCartographyGrid();
      this.drawRhumbLines(this.compassCenter.x, this.compassCenter.y);
      this.drawRhumbLines(960, 185);
      this.drawAnimatedWaves(t);
      this.drawOceanCurrents(t);
      this.drawIslands(t);
      this.drawNavigableChannel();
      this.drawNavigationRoute(this.secondaryRoute, t, true);
      this.drawNavigationRoute(this.primaryRoute, t, false);
      this.drawBearingSightline(t);
      this.drawOriginPortMarker();
      this.drawCheckpoints(t);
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
      const samples = this.sampledPrimaryRoute.samples;
      if (samples.length < 2) {
        return;
      }
      const ctx = this.ctx;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      samples.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });

      // Outer navigable sea-lane border glow
      ctx.lineWidth = this.channelRadius * 2 + 2;
      ctx.strokeStyle = "rgba(86, 194, 196, 0.16)";
      ctx.stroke();

      // Inner navigable sea channel tint
      ctx.lineWidth = this.channelRadius * 2 - 4;
      ctx.strokeStyle = "rgba(24, 96, 126, 0.22)";
      ctx.stroke();
      ctx.restore();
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

      const rows = 8;
      for (let r = 0; r < rows; r += 1) {
        const baseY = 72 + r * 84;
        const phase = r * 0.85 + t * 0.72;
        ctx.strokeStyle =
          r % 2 === 0 ? "rgba(86, 194, 196, 0.11)" : "rgba(130, 206, 224, 0.07)";
        ctx.lineWidth = 1.4;

        ctx.beginPath();
        for (let x = 24; x <= this.width - 24; x += 22) {
          const y =
            baseY +
            Math.sin(x * 0.009 + phase) * 7 +
            Math.cos(x * 0.0045 - t * 0.45) * 4;
          if (x === 24) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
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

    drawNavigationRoute(points, t, isSecondary) {
      const ctx = this.ctx;
      ctx.save();

      ctx.setLineDash(isSecondary ? [4, 7] : [10, 7]);
      ctx.lineDashOffset = isSecondary ? -t * 10 : -t * 20;
      ctx.strokeStyle = isSecondary
        ? "rgba(99, 197, 218, 0.34)"
        : "rgba(234, 215, 180, 0.62)";
      ctx.lineWidth = isSecondary ? 1.4 : 2.1;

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
      const { safeVal, safeMax } = this.updateBarGauge(
        this.elements.energyTrack,
        this.elements.energyFill,
        current,
        max
      );
      this.state.energy = safeVal;
      this.state.energyMax = safeMax;
      if (this.elements.energyValue) {
        this.elements.energyValue.textContent = `${Math.round(safeVal)} / ${Math.round(safeMax)}`;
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
        dialBtn: document.getElementById("compass-dial-btn"),
        ticksGroup: document.getElementById("compass-ticks"),
        needle: document.getElementById("compass-azimuth-needle"),
        destBug: document.getElementById("compass-dest-bug"),
        degreeValue: document.getElementById("compass-degree-value"),
        cardinalValue: document.getElementById("compass-cardinal-value"),
        destIndicator: document.getElementById("compass-dest-indicator"),
      };

      this.playerPos = { x: 186, y: 318 };
      this.destination = { x: 1096, y: 224, name: "Bellows Haven" };

      this.targetAngle = this.computeAzimuth(this.playerPos, this.destination);
      this.currentAngle = this.targetAngle;
      this.angularVelocity = 0;
      this.pingTimer = 0;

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

    step(dt, reduceMotion = false) {
      if (this.pingTimer > 0) {
        this.pingTimer = Math.max(0, this.pingTimer - dt);
        if (this.pingTimer === 0 && this.elements.dialBtn) {
          this.elements.dialBtn.classList.remove("is-pinging");
        }
      }

      if (reduceMotion) {
        this.currentAngle = this.targetAngle;
        this.angularVelocity = 0;
        this.syncReadouts();
        return;
      }

      const delta = ((this.targetAngle - this.currentAngle + 540) % 360) - 180;
      const stiffness = 42;
      const damping = 8.5;

      this.angularVelocity += (delta * stiffness - this.angularVelocity * damping) * dt;
      this.currentAngle = this.normalizeDegrees(this.currentAngle + this.angularVelocity * dt);
      this.syncReadouts();
    }

    syncReadouts() {
      const { needle, destBug, degreeValue, cardinalValue, destIndicator } = this.elements;
      const displayDeg = Math.round(this.currentAngle) % 360;
      const targetDeg = Math.round(this.targetAngle) % 360;

      if (needle) {
        needle.setAttribute("transform", `rotate(${this.currentAngle.toFixed(2)} 110 110)`);
      }
      if (destBug) {
        destBug.setAttribute("transform", `rotate(${this.targetAngle.toFixed(2)} 110 110)`);
      }
      if (degreeValue) {
        degreeValue.textContent = `${String(displayDeg).padStart(3, "0")}°`;
      }
      if (cardinalValue) {
        cardinalValue.textContent = this.formatCompassCardinal(displayDeg);
      }
      if (destIndicator) {
        destIndicator.textContent = `Dest ${String(targetDeg).padStart(3, "0")}° · ${this.destination.name}`;
      }
    }

    getState() {
      return {
        playerPos: { ...this.playerPos },
        destination: { ...this.destination },
        targetDegrees: Math.round(this.targetAngle) % 360,
        currentDegrees: Math.round(this.currentAngle) % 360,
        cardinal: this.formatCompassCardinal(this.currentAngle),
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

      this.reset();
    }

    reset() {
      const route = this.mapRenderer.primaryRoute;
      const start = route[0];
      const dest = route[route.length - 1];

      this.pos = { x: start.x, y: start.y };
      this.vel = { x: 0, y: 0 };
      this.heading = Math.atan2(dest.x - start.x, -(dest.y - start.y));

      this.checkpoints = route.slice(1).map((pt, idx) => ({
        x: pt.x,
        y: pt.y,
        name: pt.name || `Waypoint ${idx + 1}`,
        reached: false,
        ripple: 0,
      }));

      this.mapRenderer.setCheckpoints(this.checkpoints);
      this.syncVisuals(0);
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
     * Find closest point and route arc-length distance along the sampled sea lane.
     */
    projectOntoSeaRoute(x, y) {
      const { samples, totalLength } = this.mapRenderer.sampledPrimaryRoute;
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
        nextX = proj.closestX + nx * channelRadius;
        nextY = proj.closestY + ny * channelRadius;

        // Dampen outward normal velocity for smooth edge gliding
        const vn = this.vel.x * nx + this.vel.y * ny;
        if (vn > 0) {
          this.vel.x -= vn * nx;
          this.vel.y -= vn * ny;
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

      this.syncUI();
    }

    /**
     * Trigger one mechanical bellows pump stroke.
     */
    operate() {
      this.gameState.bellowsPumpCount += 1;
      this.gameState.bellowsActive = true;
      this.activeTimer = this.strokeDuration;

      this.restartPumpAnimation();
      this.syncUI();
      this.sound.playBellowsPump();

      const payload = {
        pumpCount: this.gameState.bellowsPumpCount,
        active: this.gameState.bellowsActive,
        pressureImpulse: 15,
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

      this.elements = {
        toast: document.getElementById("hud-pressure-toast"),
        toastText: document.getElementById("hud-pressure-toast-text"),
      };

      this.bellows.onPump((payload) => {
        this.handlePump(payload?.pressureImpulse ?? this.defaultPumpGain);
      });

      this.setPressure(this.gameState.airPressure);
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

    setPressure(value) {
      const clamped = this.clamp(value);
      this.gameState.airPressureMax = this.maxPressure;
      this.hud.setAirPressure(clamped, this.maxPressure);

      window.dispatchEvent(
        new CustomEvent("compassBellows:airPressure", {
          detail: this.getState(),
        })
      );
      return clamped;
    }

    useAir(amount) {
      const drain = Math.max(0, Number(amount) || 0);
      return this.setPressure(this.gameState.airPressure - drain);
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

      // 1:1 Conserved transfer through centralized gameState
      this.airPressure.setPressure(this.gameState.airPressure - actualTransfer);
      bladder.stored = Math.min(bladder.max, bladder.stored + actualTransfer);

      this.triggerFillAnimation(bladder.id);
      this.sound.playAirTransfer();
      this.syncUI();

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
        return { heated: false, airUsed: 0, hearthId };
      }

      const airUsed = this.airBladders.consumeAnyStoredAir(this.airCostPerStoke);
      if (airUsed <= 0) {
        this.sound.playWarning();
        this.airPressure.showMessage("No Stored Air in Bladders — Fill Bladders First!");
        return { heated: false, airUsed: 0, hearthId, temp: hearth.temp };
      }

      const heatGain = (airUsed / this.airCostPerStoke) * this.heatPerFullStoke;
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

      return { heated: true, airUsed, hearthId, temp: nextTemp };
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
      const driftRate = Number(this.gameState.ambientDriftRate) || 0;
      for (const hearth of this.gameState.hearths) {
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
            }
          }
        }
      }

      const obj = this.gameState.heatingObjective;
      const allStable = this.gameState.hearths.every((h) => this.getHearthBand(h) === "stable");

      if (!obj.completed) {
        if (allStable) {
          obj.holdSeconds = Math.min(obj.requiredSeconds, obj.holdSeconds + dt);
          if (obj.holdSeconds >= obj.requiredSeconds) {
            obj.completed = true;
            this.sound.playCheckpoint(true);
            this.airPressure.showMessage("Heating Objective Complete — All 3 Hearths Stabilized!");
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
      let stableCount = 0;
      let hasHigh = false;
      let hasLow = false;
      let tempSum = 0;
      let targetSum = 0;

      for (const hearth of hearths) {
        const band = this.getHearthBand(hearth);
        const span = hearth.max - hearth.min;
        const pct = ((hearth.temp - hearth.min) / span) * 100;
        const targetPct = ((hearth.target - hearth.min) / span) * 100;
        const heatRatio = (hearth.temp - hearth.min) / span;
        const needsAttn = band !== "stable";

        if (band === "stable") stableCount += 1;
        if (band === "high") hasHigh = true;
        if (band === "low") hasLow = true;

        tempSum += hearth.temp;
        targetSum += hearth.target;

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

      const avgTemp = tempSum / hearths.length;
      const avgTarget = targetSum / hearths.length;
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
        this.elements.summaryText.textContent = `${stableCount}/${hearths.length} Stable`;
      }
      if (this.elements.objectiveText) {
        this.elements.objectiveText.textContent = obj.completed
          ? "Heating Objective Complete!"
          : stableCount === hearths.length
            ? "Stabilizing All 3 Hearths..."
            : "Maintain All 3 Hearths in Range";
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

      this.applyPhasePhysics(this.gameState.phase);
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
      if (!isHudActive) {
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
      const instructionsBtn = document.getElementById("btn-instructions");
      const settingsBtn = document.getElementById("btn-settings");
      const creditsBtn = document.getElementById("btn-credits");

      const quickSoundBtn = document.getElementById("quick-sound-btn");
      const quickSoundLabel = document.getElementById("quick-sound-label");
      const settingsSoundToggle = document.getElementById("settings-sound-toggle");
      const settingsSoundText = document.getElementById("settings-sound-text");
      const hudSoundBtn = document.getElementById("hud-sound-btn");
      const hudSoundLabel = document.getElementById("hud-sound-label");
      const hudMenuBtn = document.getElementById("hud-menu-btn");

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
        hudSoundBtn,
        hudMenuBtn,
        modals,
      } = this.elements;

      const menuButtons = [playBtn, instructionsBtn, settingsBtn, creditsBtn].filter(Boolean);
      menuButtons.forEach((btn) => {
        btn.addEventListener("mouseenter", () => this.sound.playHover());
      });

      if (playBtn) {
        playBtn.addEventListener("click", () => {
          this.sound.playClick();
          this.enterHudView();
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
      };

      if (quickSoundBtn) {
        quickSoundBtn.addEventListener("click", handleSoundToggle);
      }

      if (settingsSoundToggle) {
        settingsSoundToggle.addEventListener("click", handleSoundToggle);
      }

      if (hudSoundBtn) {
        hudSoundBtn.addEventListener("click", handleSoundToggle);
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
          this.bellows.operate();
        });
      }

      document.querySelectorAll("[data-fill-bladder]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-fill-bladder");
          this.airBladders.transferFromBellows(id);
        });
      });

      document.querySelectorAll("[data-stoke-hearth]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-stoke-hearth");
          this.forge.stoke(id);
        });
      });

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
     * Synchronize Sound ON/OFF UI between Settings toggle, Quick Sound pill, and HUD control.
     */
    syncSoundUI() {
      const isOn = this.sound.enabled;
      const {
        quickSoundBtn,
        quickSoundLabel,
        settingsSoundToggle,
        settingsSoundText,
        hudSoundBtn,
        hudSoundLabel,
      } = this.elements;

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
      if (hudSoundBtn) {
        hudSoundBtn.classList.toggle("is-muted", !isOn);
        hudSoundBtn.setAttribute("aria-pressed", String(isOn));
      }
      if (hudSoundLabel) {
        hudSoundLabel.textContent = isOn ? "ON" : "OFF";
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
      this.player.setActive(false);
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
          this.sound.playClose();
          this.closeActiveModal();
        } else if (this.state === GameState.HUD) {
          this.sound.playClose();
          this.returnToMenu();
        }
        return;
      }

      if (this.state === GameState.HUD && !this.activeModal) {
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
      const isActive = this.state === GameState.HUD && !this.activeModal;
      this.player.step(dt, reduceMotion);
      this.bellows.step(dt);
      this.airPressure.step(dt, isActive);
      this.airBladders.step(dt);
      this.ambientCycle.step(dt, isActive);
      this.forge.step(dt, isActive);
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
