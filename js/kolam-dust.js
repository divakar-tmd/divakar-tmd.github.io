/**
 * COMPONENT: Kolam Dust (Rice Flour Wave Engine)
 *
 * Renders 4 non-uniform undulating waves of fine kolam powder (--color-content-primary)
 * drifting left-to-right with aspect-locked 1920vw wave geometry across mobile to 4K,
 * collapsing and dispersing into a soft dust cloud on cursor movement or touch/tap.
 */

(() => {
  const ALPHA_BUCKETS = 32;
  const TWO_PI = Math.PI * 2;
  const REF_WIDTH = 1920;
  const REF_HEIGHT = 980;

  /**
   * 4 undulating wave stream definitions calibrated to the 1920x980 reference canvas.
   * Uses bounded macro-waves instead of unbounded linear slopes so ultrawide/4K screens
   * maintain identical wave curvature without drifting out of band.
   */
  const STREAMS = [
    {
      // Wave 1: Upper sweeping ribbon
      yBase: 0.17,
      macroAmp: 0.020,
      macroFreq: 0.52,
      macroPhase: 0.3,
      amp1: 0.052,
      freq1: 1.45,
      speed1: 0.38,
      amp2: 0.024,
      freq2: 2.95,
      speed2: -0.24,
      spread: 0.039,
      pinchFreq: 2.10,
      speedPx: 36,
      alphaScale: 1.0,
    },
    {
      // Wave 2: Upper-mid primary kolam ribbon
      yBase: 0.36,
      macroAmp: 0.024,
      macroFreq: 0.46,
      macroPhase: 2.1,
      amp1: 0.066,
      freq1: 1.20,
      speed1: 0.34,
      amp2: 0.029,
      freq2: 2.55,
      speed2: 0.54,
      spread: 0.045,
      pinchFreq: 1.65,
      speedPx: 44,
      alphaScale: 1.04,
    },
    {
      // Wave 3: Lower-mid kolam ribbon (full visibility)
      yBase: 0.56,
      macroAmp: 0.022,
      macroFreq: 0.55,
      macroPhase: 4.0,
      amp1: 0.056,
      freq1: 1.56,
      speed1: 0.42,
      amp2: 0.025,
      freq2: 3.12,
      speed2: -0.21,
      spread: 0.043,
      pinchFreq: 1.95,
      speedPx: 38,
      alphaScale: 0.98,
    },
    {
      // Wave 4: Lower kolam ribbon below the 3rd (gently softer near bottom fade)
      yBase: 0.74,
      macroAmp: 0.018,
      macroFreq: 0.48,
      macroPhase: 5.4,
      amp1: 0.050,
      freq1: 1.34,
      speed1: 0.36,
      amp2: 0.022,
      freq2: 2.74,
      speed2: 0.28,
      spread: 0.044,
      pinchFreq: 1.80,
      speedPx: 34,
      alphaScale: 0.86,
    },
  ];

  class KolamDust {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: true });
      this.host = canvas.parentElement || document.body;

      // Declarative per-instance configuration via data-* attributes
      this.direction = canvas.dataset.kolamDirection === 'rtl' ? -1 : 1;
      this.fadeMode =
        canvas.dataset.kolamFade === 'top'
          ? 'top'
          : canvas.dataset.kolamFade === 'none'
            ? 'none'
            : 'bottom';
      this.dimText = canvas.dataset.kolamDimText !== 'false';

      // Mirror vertical stream anchors when fading at the top (so bottom spreads into footer)
      this.streams = STREAMS.map((s) => ({
        ...s,
        yBase: this.fadeMode === 'top' ? 1 - s.yBase : s.yBase,
      }));

      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      // Aspect-locked 1920vw wave metrics
      this.waveScale = 1;
      this.waveWidth = REF_WIDTH;
      this.waveHeight = REF_HEIGHT;
      this.grainScale = 1;

      this.time = Math.random() * 40;
      this.lastFrameTime = 0;
      this.rafId = null;
      this.isVisible = true;

      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.prefersReducedMotion = this.reducedMotionQuery.matches;

      // Color lookup table (populated from CSS --color-content-primary)
      this.rgb = { r: 254, g: 254, b: 254 };
      this.colorResolved = false;
      this.alphaStyles = new Array(ALPHA_BUCKETS);
      this.buckets = Array.from({ length: ALPHA_BUCKETS }, () => []);

      // Cached text bounds for subtle readability softening behind intro copy
      this.textZone = null;

      // Pointer & touch state
      this.pointer = {
        active: false,
        x: -9999,
        y: -9999,
        prevX: -9999,
        prevY: -9999,
        vx: 0,
        vy: 0,
        speed: 0,
        energy: 0, // Movement-driven disturbance envelope (decays smoothly when stationary)
        pulse: 0, // Tap / press radial burst
        lastMoveTime: 0,
      };

      this.particles = [];

      this.init();
    }

    init() {
      if (!this.ctx) return;

      this.resolveTokenColor();
      this.resize(true);
      this.bindEvents();

      if (this.prefersReducedMotion) {
        this.renderFrame(0);
      } else {
        this.start();
      }
    }

    /**
     * Reads computed `color` (bound to var(--color-content-primary) in CSS)
     * and pre-builds alpha fillStyle strings to avoid per-frame allocations.
     * Guards against reading the UA default black before stylesheets finish applying.
     */
    resolveTokenColor() {
      const computed = window.getComputedStyle(this.canvas);
      const colorStr = computed.color;
      const tokenReady = computed.getPropertyValue('--color-content-primary').trim() !== '';
      const stylesReady = computed.pointerEvents === 'none' && tokenReady;
      const match = colorStr && colorStr.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);

      if (match) {
        const r = Number(match[1]);
        const g = Number(match[2]);
        const b = Number(match[3]);
        if (stylesReady || r !== 0 || g !== 0 || b !== 0) {
          this.rgb.r = r;
          this.rgb.g = g;
          this.rgb.b = b;
        }
      }

      const { r, g, b } = this.rgb;
      for (let i = 0; i < ALPHA_BUCKETS; i++) {
        const alpha = ((i + 1) / ALPHA_BUCKETS) * 0.64;
        this.alphaStyles[i] = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      }
      this.colorResolved = stylesReady;
    }

    /**
     * Updates 1920vw reference scaling so wavelength-to-amplitude curvature stays
     * identical on mobile (no squishing), 1920px desktop, ultrawide, and 4K (no flattening).
     */
    updateWaveMetrics() {
      this.waveScale = Math.max(0.75, Math.min(1.45, Math.sqrt(this.height / REF_HEIGHT)));
      this.waveWidth = REF_WIDTH * this.waveScale;
      this.waveHeight = REF_HEIGHT * this.waveScale;
      this.grainScale = Math.max(0.90, Math.min(1.65, this.waveScale));
    }

    /**
     * Caches foreground text bounding box relative to host section (no layout thrashing in rAF).
     */
    updateTextZone() {
      if (!this.dimText) {
        this.textZone = null;
        return;
      }
      const titleEl = this.host.querySelector('.intro-title');
      const copyEl = this.host.querySelector('.intro-copy');
      if (!titleEl && !copyEl) {
        this.textZone = null;
        return;
      }

      const hostRect = this.host.getBoundingClientRect();
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      [titleEl, copyEl].forEach((el) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return;
        minX = Math.min(minX, r.left - hostRect.left);
        minY = Math.min(minY, r.top - hostRect.top);
        maxX = Math.max(maxX, r.right - hostRect.left);
        maxY = Math.max(maxY, r.bottom - hostRect.top);
      });

      if (!Number.isFinite(minX)) {
        this.textZone = null;
        return;
      }

      const padX = Math.min(32, this.width * 0.04);
      const padY = 20;
      this.textZone = {
        cx: (minX + maxX) * 0.5,
        cy: (minY + maxY) * 0.5,
        rx: Math.max(100, (maxX - minX) * 0.5 + padX),
        ry: Math.max(70, (maxY - minY) * 0.5 + padY),
      };
    }

    /**
     * Scales particle count linearly with viewport width so linear grain density
     * along each wave crest stays consistent from 360px mobile to 3840px 4K.
     */
    computeParticleCount() {
      return Math.round(Math.max(740, Math.min(5200, this.width * 1.38)));
    }

    /**
     * Evaluates wave stream centerline Y and local ribbon spread at horizontal position x
     * using aspect-locked 1920vw coordinates (ux = x / waveWidth).
     */
    sampleStream(streamIndex, x, time) {
      const s = this.streams[streamIndex];
      const ux = x / this.waveWidth;
      const wh = this.waveHeight;
      const dir = this.direction;

      const phase1 = ux * TWO_PI * s.freq1 - dir * time * s.speed1;
      const phase2 =
        ux * TWO_PI * s.freq2 - dir * time * s.speed2 + Math.sin(time * 0.21 + streamIndex) * 0.9;
      const macroOffset =
        Math.sin(ux * TWO_PI * s.macroFreq + s.macroPhase - dir * time * 0.12) * (wh * s.macroAmp);

      const centerY =
        this.height * s.yBase +
        macroOffset +
        Math.sin(phase1) * (wh * s.amp1) +
        Math.cos(phase2) * (wh * s.amp2);

      // Ribbon pinches into denser crests and fans into softer veils along x
      const pinch =
        0.62 +
        0.58 *
          (0.5 + 0.5 * Math.sin(ux * TWO_PI * s.pinchFreq - dir * time * 0.29 + streamIndex * 1.8));
      const spreadPx = wh * s.spread * pinch;

      return { centerY, spreadPx, pinch };
    }

    /**
     * Picks stream assignment across 4 undulating ribbons + sparse ambient kolam dust.
     */
    pickStream() {
      const r = Math.random();
      if (r < 0.23) return 0; // Wave 1
      if (r < 0.50) return 1; // Wave 2
      if (r < 0.73) return 2; // Wave 3
      if (r < 0.92) return 3; // Wave 4
      return -1; // Ambient stray flour dust (8%)
    }

    /**
     * Approximate Gaussian-like sample so wave cores look powdery & dense
     * while edges feather out naturally.
     */
    sampleLaneOffset() {
      return ((Math.random() + Math.random() + Math.random()) - 1.5) * 1.15;
    }

    sampleAmbientY() {
      const u = Math.pow(Math.random(), 1.15);
      if (this.fadeMode === 'top') {
        return this.height * (0.98 - u * 0.82);
      }
      if (this.fadeMode === 'none') {
        return this.height * (0.04 + Math.random() * 0.92);
      }
      return this.height * (0.06 + u * 0.78);
    }

    createParticle(initialSpawn = true) {
      const stream = this.pickStream();
      let x;
      if (initialSpawn) {
        x = -30 + Math.random() * (this.width + 60);
      } else if (this.direction === 1) {
        x = (-25 - Math.random() * 35) * this.waveScale;
      } else {
        x = this.width + (25 + Math.random() * 35) * this.waveScale;
      }

      // Base grain size (scaled at draw time by this.grainScale for HiDPI/4K parity)
      const sizeRoll = Math.random();
      let baseSize;
      if (sizeRoll < 0.64) {
        baseSize = 0.75 + Math.random() * 0.52; // Fine dust
      } else if (sizeRoll < 0.92) {
        baseSize = 1.28 + Math.random() * 0.56; // Medium rice-flour grain
      } else {
        baseSize = 1.85 + Math.random() * 0.55; // Coarser speck
      }

      const depth = 0.55 + ((baseSize - 0.75) / 1.65) * 0.65;
      const laneOffset = this.sampleLaneOffset();

      let y;
      let baseAlpha;

      if (stream >= 0) {
        const { centerY, spreadPx } = this.sampleStream(stream, x, this.time);
        y = centerY + laneOffset * spreadPx;
        const spineProximity = Math.max(0, 1 - Math.abs(laneOffset) * 0.58);
        baseAlpha =
          (0.17 + spineProximity * 0.39) *
          (0.74 + Math.random() * 0.40) *
          this.streams[stream].alphaScale;
      } else {
        y = this.sampleAmbientY();
        baseAlpha = 0.10 + Math.random() * 0.22;
      }

      return {
        stream,
        x,
        y,
        laneOffset,
        baseSize,
        isRound: baseSize > 1.68,
        depth,
        speedMult: 0.76 + Math.random() * 0.48,
        baseAlpha: Math.min(0.64, baseAlpha),
        phase: Math.random() * TWO_PI,
        // Wave collapse & dispersion state
        dispersion: 0,
        recoveryRate: 0.42 + Math.random() * 0.42,
        vxScatter: 0,
        vyScatter: 0,
        scatterAngle: (Math.random() - 0.5) * 1.15,
        scatterPower: 0.52 + Math.random() * 1.08,
      };
    }

    populateParticles() {
      const targetCount = this.computeParticleCount();
      this.particles = new Array(targetCount);
      for (let i = 0; i < targetCount; i++) {
        this.particles[i] = this.createParticle(true);
      }
    }

    resize(forcePopulate = false) {
      const rect = this.host.getBoundingClientRect();
      const newWidth = Math.max(1, Math.round(rect.width));
      const newHeight = Math.max(1, Math.round(rect.height));
      const newDpr = Math.min(window.devicePixelRatio || 1, 2);

      const sizeChanged = newWidth !== this.width || newHeight !== this.height || newDpr !== this.dpr;
      if (!sizeChanged && !forcePopulate) {
        this.updateTextZone();
        return;
      }

      const prevWidth = this.width;
      const prevHeight = this.height;

      this.width = newWidth;
      this.height = newHeight;
      this.dpr = newDpr;

      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this.updateWaveMetrics();
      this.updateTextZone();

      if (forcePopulate || this.particles.length === 0 || prevWidth === 0 || prevHeight === 0) {
        this.populateParticles();
      } else {
        // Re-anchor existing particles cleanly to the resized viewport & adjust count
        const sx = this.width / prevWidth;
        const sy = this.height / prevHeight;
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          p.x *= sx;
          if (p.stream >= 0 && p.dispersion < 0.1) {
            const { centerY, spreadPx } = this.sampleStream(p.stream, p.x, this.time);
            p.y = centerY + p.laneOffset * spreadPx;
          } else {
            p.y *= sy;
          }
        }
        const targetCount = this.computeParticleCount();
        while (this.particles.length < targetCount) {
          this.particles.push(this.createParticle(true));
        }
        if (this.particles.length > targetCount) {
          this.particles.length = targetCount;
        }
      }

      if (this.prefersReducedMotion) {
        this.renderFrame(0);
      }
    }

    updatePointerFromClient(clientX, clientY, isImpulse = false) {
      const now = performance.now();
      if (!isImpulse && now - this.pointer.lastMoveTime < 4) return;

      const rect = this.host.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      if (this.pointer.active && !isImpulse) {
        const dt = Math.max(8, now - this.pointer.lastMoveTime) / 1000;
        const moveDist = Math.hypot(x - this.pointer.x, y - this.pointer.y);
        const instVx = (x - this.pointer.x) / dt;
        const instVy = (y - this.pointer.y) / dt;
        this.pointer.vx = this.pointer.vx * 0.42 + instVx * 0.58;
        this.pointer.vy = this.pointer.vy * 0.42 + instVy * 0.58;
        this.pointer.speed = Math.hypot(this.pointer.vx, this.pointer.vy);
        if (moveDist > 0.5) {
          const moveCharge = Math.min(1, 0.38 + this.pointer.speed / (240 * this.waveScale));
          this.pointer.energy = Math.max(this.pointer.energy, moveCharge);
        }
      } else {
        this.pointer.vx = 0;
        this.pointer.vy = 0;
        this.pointer.speed = 0;
      }

      this.pointer.prevX = this.pointer.active ? this.pointer.x : x;
      this.pointer.prevY = this.pointer.active ? this.pointer.y : y;
      this.pointer.x = x;
      this.pointer.y = y;
      this.pointer.active = true;
      this.pointer.lastMoveTime = now;

      if (isImpulse) {
        this.pointer.pulse = 1.0;
        this.pointer.energy = 1.0;
      }
    }

    clearPointer() {
      this.pointer.active = false;
      this.pointer.vx = 0;
      this.pointer.vy = 0;
      this.pointer.speed = 0;
      this.pointer.energy = 0;
    }

    bindEvents() {
      this.host.addEventListener(
        'pointerdown',
        (e) => {
          this.updatePointerFromClient(e.clientX, e.clientY, true);
        },
        { passive: true }
      );

      this.host.addEventListener(
        'pointermove',
        (e) => {
          this.updatePointerFromClient(e.clientX, e.clientY, false);
        },
        { passive: true }
      );

      this.host.addEventListener('pointerleave', () => this.clearPointer(), { passive: true });
      this.host.addEventListener('pointercancel', () => this.clearPointer(), { passive: true });
      this.host.addEventListener(
        'pointerup',
        (e) => {
          if (e.pointerType !== 'mouse') {
            this.pointer.vx = 0;
            this.pointer.vy = 0;
            this.pointer.speed = 0;
            if (this.pointer.pulse <= 0.05) {
              this.clearPointer();
            }
          }
        },
        { passive: true }
      );

      // Explicit passive touch fallback so swipe-while-scrolling on iOS/Android also disturbs waves
      this.host.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length > 0) {
            const t = e.touches[0];
            this.updatePointerFromClient(t.clientX, t.clientY, true);
          }
        },
        { passive: true }
      );

      this.host.addEventListener(
        'touchmove',
        (e) => {
          if (e.touches.length > 0) {
            const t = e.touches[0];
            this.updatePointerFromClient(t.clientX, t.clientY, false);
          }
        },
        { passive: true }
      );

      this.host.addEventListener(
        'touchend',
        () => {
          this.pointer.vx = 0;
          this.pointer.vy = 0;
          this.pointer.speed = 0;
        },
        { passive: true }
      );

      if ('ResizeObserver' in window) {
        this.resizeObserver = new ResizeObserver(() => this.resize(false));
        this.resizeObserver.observe(this.host);
      } else {
        window.addEventListener('resize', () => this.resize(false), { passive: true });
      }

      if ('IntersectionObserver' in window) {
        this.intersectionObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              this.isVisible = entry.isIntersecting;
              if (this.isVisible && !this.prefersReducedMotion) {
                this.start();
              } else if (!this.isVisible) {
                this.stop();
              }
            }
          },
          { threshold: 0 }
        );
        this.intersectionObserver.observe(this.host);
      }

      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          this.lastFrameTime = performance.now();
        }
      });

      const syncResolvedState = () => {
        const prevR = this.rgb.r;
        const prevG = this.rgb.g;
        const prevB = this.rgb.b;
        this.resolveTokenColor();
        this.resize(false);
        if (
          this.prefersReducedMotion &&
          (prevR !== this.rgb.r || prevG !== this.rgb.g || prevB !== this.rgb.b)
        ) {
          this.renderFrame(0);
        }
      };

      if (document.readyState !== 'complete') {
        window.addEventListener('load', syncResolvedState, { once: true, passive: true });
      }
      window.addEventListener('pageshow', syncResolvedState, { passive: true });

      const onMotionChange = (e) => {
        this.prefersReducedMotion = e.matches;
        if (this.prefersReducedMotion) {
          this.stop();
          this.renderFrame(0);
        } else if (this.isVisible) {
          this.start();
        }
      };
      if (typeof this.reducedMotionQuery.addEventListener === 'function') {
        this.reducedMotionQuery.addEventListener('change', onMotionChange);
      }
    }

    start() {
      if (this.rafId !== null) return;
      this.lastFrameTime = performance.now();
      const tick = (now) => {
        this.rafId = null;
        if (!this.isVisible || this.prefersReducedMotion) return;

        const rawDt = (now - this.lastFrameTime) / 1000;
        this.lastFrameTime = now;
        const dt = Math.min(0.05, Math.max(0.001, rawDt));

        this.renderFrame(dt);
        this.rafId = window.requestAnimationFrame(tick);
      };
      this.rafId = window.requestAnimationFrame(tick);
    }

    stop() {
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    closestPointOnSegment(px, py, ax, ay, bx, by) {
      const abx = bx - ax;
      const aby = by - ay;
      const lenSq = abx * abx + aby * aby;
      if (lenSq < 1) {
        return { cx: bx, cy: by };
      }
      let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      return {
        cx: ax + abx * t,
        cy: ay + aby * t,
      };
    }

    renderFrame(dt) {
      if (!this.colorResolved) {
        this.resolveTokenColor();
      }
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      if (w <= 0 || h <= 0) return;

      this.time += dt;
      const time = this.time;
      const waveScale = this.waveScale;
      const grainScale = this.grainScale;

      ctx.clearRect(0, 0, w, h);

      // Decay pointer velocity, movement energy & tap pulse smoothly when pointer pauses or lifts
      const now = performance.now();
      const idleMs = now - this.pointer.lastMoveTime;
      if (idleMs > 32) {
        const velDecay = Math.exp(-9 * dt);
        this.pointer.vx *= velDecay;
        this.pointer.vy *= velDecay;
        this.pointer.speed *= velDecay;
        this.pointer.energy = Math.max(0, this.pointer.energy - dt * 3.8);
      }
      if (this.pointer.pulse > 0) {
        this.pointer.pulse = Math.max(0, this.pointer.pulse - dt * 3.2);
      }

      const activeStrength = Math.max(this.pointer.energy, this.pointer.pulse);
      const ptrActive = activeStrength > 0.01;
      const speedNorm = Math.min(1.6, this.pointer.speed / (620 * waveScale));
      const baseRadius = (w < 600 ? 114 : 140) * Math.max(0.9, Math.min(1.6, waveScale));
      const interactRadius =
        baseRadius * (0.88 + activeStrength * 0.22 + speedNorm * 0.30 + this.pointer.pulse * 0.20);
      const interactRadiusSq = interactRadius * interactRadius;

      const pX = this.pointer.x;
      const pY = this.pointer.y;
      const prevPX = this.pointer.prevX;
      const prevPY = this.pointer.prevY;
      const maxWake = 720 * waveScale;
      const wakeVx = Math.max(-maxWake, Math.min(maxWake, this.pointer.vx));
      const wakeVy = Math.max(-maxWake, Math.min(maxWake, this.pointer.vy));
      const pulseStrength = this.pointer.pulse;

      const airDrag = Math.exp(-3.1 * dt);
      const textZone = this.textZone;

      for (let b = 0; b < ALPHA_BUCKETS; b++) {
        this.buckets[b].length = 0;
      }

      const particles = this.particles;
      const count = particles.length;
      const invWaveWidth = 1 / this.waveWidth;

      for (let i = 0; i < count; i++) {
        const p = particles[i];

        if (dt > 0) {
          // 1. Pointer / touch wave-collapse & dispersion
          if (ptrActive) {
            const { cx, cy } = this.closestPointOnSegment(p.x, p.y, prevPX, prevPY, pX, pY);
            const dx = p.x - cx;
            const dy = p.y - cy;
            const distSq = dx * dx + dy * dy;

            if (distSq < interactRadiusSq) {
              const dist = Math.sqrt(distSq) || 0.001;
              const t = 1 - dist / interactRadius;
              const smooth = t * t * (3 - 2 * t);

              const targetDispersion = Math.min(
                1,
                smooth * activeStrength * (0.88 + speedNorm * 0.45 + pulseStrength * 0.45)
              );
              if (targetDispersion > p.dispersion) {
                p.dispersion = targetDispersion;
              }

              const baseAngle = Math.atan2(dy, dx) + p.scatterAngle;
              const radialBurst =
                (145 * activeStrength + speedNorm * 215 + pulseStrength * 240) *
                waveScale *
                smooth *
                p.scatterPower;

              p.vxScatter += (Math.cos(baseAngle) * radialBurst + wakeVx * 0.36 * smooth * p.scatterPower) * dt * 4.2;
              p.vyScatter += (Math.sin(baseAngle) * radialBurst + wakeVy * 0.36 * smooth * p.scatterPower) * dt * 4.2;
            }
          }

          // 2. Base horizontal wind drift (LTR or RTL) + wave tracking vs. dispersed cloud turbulence
          const streamIdx = p.stream;
          const dir = this.direction;
          const baseWind =
            dir *
            (streamIdx >= 0 ? this.streams[streamIdx].speedPx : 28) *
            waveScale *
            p.speedMult *
            p.depth;

          let turbX = 0;
          let turbY = 0;
          if (p.dispersion > 0.02) {
            const curlAmp = 26 * waveScale * p.dispersion;
            const invScale = 0.024 / waveScale;
            turbX = Math.sin(p.y * invScale + time * 1.9 + p.phase) * curlAmp;
            turbY = Math.cos(p.x * invScale - time * 1.6 + p.phase) * curlAmp;
          }

          p.x += (baseWind + p.vxScatter + turbX) * dt;
          p.y += (p.vyScatter + turbY) * dt;

          p.vxScatter *= airDrag;
          p.vyScatter *= airDrag;

          if (streamIdx >= 0) {
            const { centerY, spreadPx } = this.sampleStream(streamIdx, p.x, time);
            const microGrain = Math.sin(time * 1.35 + p.phase) * (2.6 * waveScale);
            const targetY = centerY + p.laneOffset * spreadPx + microGrain;

            const cohesion = (1 - p.dispersion) * (1 - p.dispersion);
            const pull = Math.min(1, (4.2 * cohesion + 0.12) * dt);
            p.y += (targetY - p.y) * pull;

            if (p.dispersion > 0.22 && spreadPx > 1) {
              const currentLane = Math.max(-2.3, Math.min(2.3, (p.y - centerY) / spreadPx));
              p.laneOffset += (currentLane - p.laneOffset) * Math.min(1, dt * 1.4);
            }
          } else {
            p.y += Math.sin(time * 0.75 + p.phase + p.x * invWaveWidth * 15) * (7.5 * waveScale) * dt;
          }

          if (p.dispersion > 0) {
            p.dispersion = Math.max(0, p.dispersion - p.recoveryRate * dt);
          }

          // 3. Seamless wrap-around at downstream edge (LTR or RTL)
          const marginOut = 36 * waveScale;
          const exitedDownstream =
            dir === 1 ? p.x > w + marginOut : p.x < -marginOut;

          if (exitedDownstream) {
            p.x =
              dir === 1
                ? (-25 - Math.random() * 35) * waveScale
                : w + (25 + Math.random() * 35) * waveScale;
            p.dispersion = 0;
            p.vxScatter = 0;
            p.vyScatter = 0;
            p.laneOffset = this.sampleLaneOffset();
            if (p.stream >= 0) {
              const { centerY, spreadPx } = this.sampleStream(p.stream, p.x, time);
              p.y = centerY + p.laneOffset * spreadPx;
            } else {
              p.y = this.sampleAmbientY();
            }
          } else if (dir === 1 && p.x < -90 * waveScale) {
            p.x = -90 * waveScale;
            p.vxScatter *= 0.2;
          } else if (dir === -1 && p.x > w + 90 * waveScale) {
            p.x = w + 90 * waveScale;
            p.vxScatter *= 0.2;
          }
        }

        const pad = 5 * grainScale;
        if (p.x < -pad || p.x > w + pad || p.y < -pad || p.y > h + pad) continue;

        // 4. Non-uniform wavy edge falloff (bottom for Intro, top for Get in Touch)
        const ux = p.x * invWaveWidth;
        const edgeWave =
          0.028 * Math.sin(ux * TWO_PI * 1.35 + this.direction * time * 0.22) +
          0.018 * Math.cos(ux * TWO_PI * 2.85 - this.direction * time * 0.16);

        let alpha = p.baseAlpha;

        // Gentle organic breathing along the outer fade-side wave (Wave 4 in Intro, top wave in Get in Touch)
        if (p.stream === 3) {
          const wisp =
            0.78 + 0.22 * Math.sin(ux * TWO_PI * 1.9 - this.direction * time * 0.27 + p.phase * 0.25);
          alpha *= wisp;
        }

        if (this.fadeMode === 'top') {
          const wavyTopY = h * (0.055 + edgeWave);
          const fadeEndY = wavyTopY + h * 0.135;
          if (p.y <= wavyTopY) continue;
          if (p.y < fadeEndY) {
            const tt = 1 - (fadeEndY - p.y) / (fadeEndY - wavyTopY);
            alpha *= tt * tt;
          }
          // Allow powder to spread freely across footer; tiny 2.5% graze at very bottom viewport edge
          if (p.y > h * 0.975) {
            alpha *= Math.max(0, (h - p.y) / (h * 0.025));
          }
        } else if (this.fadeMode === 'none') {
          // Full-bleed standalone page: gentle 2.5% graze only at very top & bottom edges
          if (p.y < h * 0.025) {
            alpha *= Math.max(0, p.y / (h * 0.025));
          } else if (p.y > h * 0.975) {
            alpha *= Math.max(0, (h - p.y) / (h * 0.025));
          }
        } else {
          const wavyCutoffY = h * (0.945 + edgeWave);
          const fadeStartY = wavyCutoffY - h * 0.135;
          if (p.y >= wavyCutoffY) continue;
          if (p.y < h * 0.06) {
            alpha *= Math.max(0, p.y / (h * 0.06));
          }
          if (p.y > fadeStartY) {
            const bt = 1 - (p.y - fadeStartY) / (wavyCutoffY - fadeStartY);
            alpha *= bt * bt;
          }
        }

        const shimmer = 0.90 + 0.10 * Math.sin(time * 2.2 + p.phase);
        const scatterLift = 1 + p.dispersion * 0.18;
        alpha *= shimmer * scatterLift;

        // Soften powder directly behind intro title & copy for effortless readability
        if (textZone) {
          const ndx = (p.x - textZone.cx) / textZone.rx;
          const ndy = (p.y - textZone.cy) / textZone.ry;
          const ellipSq = ndx * ndx + ndy * ndy;
          if (ellipSq < 1) {
            const edgeFactor = ellipSq * ellipSq;
            alpha *= 0.48 + 0.52 * edgeFactor;
          }
        }

        if (alpha <= 0.012) continue;

        const bucketIdx = Math.min(
          ALPHA_BUCKETS - 1,
          Math.max(0, Math.floor((alpha / 0.64) * ALPHA_BUCKETS))
        );
        this.buckets[bucketIdx].push(p);
      }

      this.pointer.prevX = this.pointer.x;
      this.pointer.prevY = this.pointer.y;

      // 5. Batched 2D Canvas draw (at most 32 fillStyle switches per frame)
      for (let b = 0; b < ALPHA_BUCKETS; b++) {
        const list = this.buckets[b];
        const len = list.length;
        if (len === 0) continue;

        ctx.fillStyle = this.alphaStyles[b];
        ctx.beginPath();
        let hasArcs = false;

        for (let j = 0; j < len; j++) {
          const p = list[j];
          const s = p.baseSize * grainScale;
          if (p.isRound) {
            const r = s * 0.5;
            ctx.moveTo(p.x + r, p.y);
            ctx.arc(p.x, p.y, r, 0, TWO_PI);
            hasArcs = true;
          } else {
            ctx.fillRect(p.x - s * 0.5, p.y - s * 0.5, s, s);
          }
        }

        if (hasArcs) {
          ctx.fill();
        }
      }
    }
  }

  const initAllKolamCanvases = () => {
    const canvases = document.querySelectorAll('canvas[data-kolam-dust]');
    canvases.forEach((canvas) => {
      if (!canvas.__kolamDustInstance) {
        canvas.__kolamDustInstance = new KolamDust(canvas);
      }
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAllKolamCanvases);
  } else {
    initAllKolamCanvases();
  }
})();
