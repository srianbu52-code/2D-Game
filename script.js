/**
 * Compass Bellows — Core Application Entry
 * ---------------------------------------------------------------------------
 * Project scaffold for HTML5 Canvas initialization, responsive scaling,
 * asset preloading hooks, and loading screen lifecycle.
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
    READY: "ready",
  });

  /**
   * Main application controller for Compass Bellows.
   */
  class CompassBellowsApp {
    constructor() {
      this.state = GameState.BOOT;
      this.elements = this.queryElements();
      this.ctx = this.elements.canvas.getContext("2d");

      this.assets = {
        images: new Map(),
        sprites: new Map(),
        sfx: new Map(),
      };

      this.handleResize = this.handleResize.bind(this);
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
      const standbyOverlay = document.getElementById("standby-overlay");

      if (!container || !canvas || !loadingScreen) {
        throw new Error("Required game container elements are missing from index.html.");
      }

      return {
        container,
        canvas,
        loadingScreen,
        loadingStatus,
        loadingPercent,
        progressFill,
        progressTrack,
        standbyOverlay,
      };
    }

    /**
     * Boot the shell, attach responsive listeners, and run initial asset loading.
     */
    async init() {
      this.state = GameState.LOADING;
      this.configureCanvas();
      window.addEventListener("resize", this.handleResize);

      await this.runLoadingSequence();

      this.state = GameState.READY;
      this.hideLoadingScreen();
      this.renderStandbyFrame();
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

    /**
     * Re-evaluate canvas scaling on desktop/laptop window resize.
     */
    handleResize() {
      this.configureCanvas();
      if (this.state === GameState.READY) {
        this.renderStandbyFrame();
      }
    }

    /**
     * Update loading screen progress bar and status message.
     * @param {number} percent - Progress value between 0 and 100.
     * @param {string} statusText - Human-readable loading step label.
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
          { progress: 25, label: "Configuring viewport..." },
          { progress: 60, label: "Checking asset directories..." },
          { progress: 90, label: "Preparing rendering surface..." },
          { progress: 100, label: "Ready." },
        ];

        for (const step of bootSteps) {
          this.updateLoadingUI(step.progress, step.label);
          await this.delay(180);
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
      this.updateLoadingUI(100, "Ready.");
    }

    /**
     * Load an image file into the provided registry.
     */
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

    /**
     * Load an audio file into the provided registry.
     */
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
     * Transition from the loading screen to the ready canvas state.
     */
    hideLoadingScreen() {
      const { loadingScreen, standbyOverlay } = this.elements;
      loadingScreen.classList.add("is-hidden");
      if (standbyOverlay) {
        standbyOverlay.classList.remove("is-hidden");
      }
    }

    /**
     * Render a clean background frame onto the 2D canvas without gameplay elements.
     */
    renderStandbyFrame() {
      if (!this.ctx) {
        return;
      }

      const { logicalWidth, logicalHeight } = CONFIG;
      const gradient = this.ctx.createLinearGradient(0, 0, 0, logicalHeight);
      gradient.addColorStop(0, "#141b24");
      gradient.addColorStop(1, "#0d1118");

      this.ctx.clearRect(0, 0, logicalWidth, logicalHeight);
      this.ctx.fillStyle = gradient;
      this.ctx.fillRect(0, 0, logicalWidth, logicalHeight);
    }

    /**
     * Utility promise delay for smooth loading feedback.
     */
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
