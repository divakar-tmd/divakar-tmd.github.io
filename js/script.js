/**
 * Divakar TMD Portfolio — Shared Script
 * Vanilla JS interactions
 */

// Unlock CSS :active pseudo-class on iOS Safari
document.addEventListener('touchstart', () => { }, { passive: true });

document.addEventListener('DOMContentLoaded', () => {
  // =========================================================================
  // 0. SCROLL-TRIGGERED SECTION SURFACE TRANSITIONS
  // =========================================================================
  const surfaceSections = Array.from(document.querySelectorAll('[data-surface]'));
  const introSection = document.querySelector('.intro-section');
  if (surfaceSections.length > 0) {
    const SURFACE_TOKEN_MAP = {
      primary: 'var(--color-surface-primary)',
      secondary: 'var(--color-surface-secondary)',
      tertiary: 'var(--color-surface-tertiary)',
      'inverse-primary': 'var(--color-surface-inverse-primary)',
    };
    const TRIGGER_VIEWPORT_RATIO = 0.65;
    const SURFACE_TRANSITION_MS = 800;
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let activeSurface = null;
    let isIntroFadeActive = false;
    let introFadeRemoveTimer = null;

    const setIntroFade = (enabled) => {
      if (!introSection || enabled === isIntroFadeActive) return;
      isIntroFadeActive = enabled;
      introSection.classList.toggle('intro-section--bottom-fade', enabled);
    };

    const syncIntroBottomFade = () => {
      if (!introSection) return;
      const scrollY = window.scrollY || window.pageYOffset || 0;

      if (scrollY <= 0) {
        clearTimeout(introFadeRemoveTimer);
        introFadeRemoveTimer = null;
        setIntroFade(false);
        return;
      }

      if (activeSurface === 'secondary') {
        clearTimeout(introFadeRemoveTimer);
        introFadeRemoveTimer = null;
        setIntroFade(true);
        return;
      }

      // Hold the bottom gradient until the 0.8s background transition completes
      // so the bottom edge stays black instead of flashing gray mid-transition.
      if (isIntroFadeActive && !introFadeRemoveTimer) {
        if (reducedMotionQuery.matches) {
          setIntroFade(false);
        } else {
          introFadeRemoveTimer = setTimeout(() => {
            introFadeRemoveTimer = null;
            if (activeSurface !== 'secondary') {
              setIntroFade(false);
            }
          }, SURFACE_TRANSITION_MS);
        }
      }
    };

    const applySurface = (surfaceKey) => {
      const cssVar = SURFACE_TOKEN_MAP[surfaceKey];
      if (!cssVar || surfaceKey === activeSurface) return;
      activeSurface = surfaceKey;
      document.documentElement.style.setProperty('--section-bg', cssVar);
      syncIntroBottomFade();
    };

    const resolveActiveSurface = () => {
      const triggerY = (window.innerHeight || 1) * TRIGGER_VIEWPORT_RATIO;

      for (const section of surfaceSections) {
        const rect = section.getBoundingClientRect();
        if (rect.top <= triggerY && rect.bottom >= triggerY) {
          applySurface(section.dataset.surface);
          return;
        }
      }

      const firstRect = surfaceSections[0].getBoundingClientRect();
      if (firstRect.top > triggerY) {
        applySurface(surfaceSections[0].dataset.surface);
      } else {
        applySurface(surfaceSections[surfaceSections.length - 1].dataset.surface);
      }
    };

    resolveActiveSurface();
    syncIntroBottomFade();

    if ('IntersectionObserver' in window) {
      const topMarginPct = -(TRIGGER_VIEWPORT_RATIO * 100 - 1);
      const bottomMarginPct = -(100 - TRIGGER_VIEWPORT_RATIO * 100 - 1);
      const surfaceObserver = new IntersectionObserver(resolveActiveSurface, {
        rootMargin: `${topMarginPct}% 0px ${bottomMarginPct}% 0px`,
        threshold: 0,
      });

      surfaceSections.forEach((section) => surfaceObserver.observe(section));
    }

    window.addEventListener('scroll', syncIntroBottomFade, { passive: true });
    window.addEventListener('resize', resolveActiveSurface, { passive: true });
    window.addEventListener('pageshow', () => {
      resolveActiveSurface();
      syncIntroBottomFade();
    }, { passive: true });
  }

  // =========================================================================
  // 1. HERO SCROLL-SCRUBBED IMAGE SEQUENCE (index.html)
  // =========================================================================
  const heroSection = document.getElementById('hero-section');
  const heroCanvas = document.getElementById('hero-canvas');

  if (heroSection && heroCanvas) {
    const ctx = heroCanvas.getContext('2d');
    if (ctx) {
      const TOTAL_FRAMES = 96;
      const FRAME_AT_UNPIN = 70;
      const STATIC_REDUCED_FRAME = 48;
      // Set < 1 (e.g. 0.18) to enable Option B frame damping instead of 1:1 scroll lock
      const LERP_FACTOR = 1;
      const getFramePath = (index) =>
        `assets/animations/sequence1/frame-${String(index).padStart(2, '0')}.webp`;

      const frames = new Array(TOTAL_FRAMES);
      const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      let currentFrame = 0;
      let lastDrawnIndex = -1;
      let needsRedraw = true;
      let rafId = 0;
      let preloadedAll = false;

      const getTargetFrame = () => {
        const vh = window.innerHeight || 1;
        const rect = heroSection.getBoundingClientRect();
        const sectionHeight = rect.height || vh;
        const scrolled = 0.5 * vh - rect.top;
        const unpinScrollDistance = Math.max(sectionHeight - 0.5 * vh, 1);
        const totalScrubDistance = unpinScrollDistance * ((TOTAL_FRAMES - 1) / FRAME_AT_UNPIN);
        const progress = Math.min(Math.max(scrolled / totalScrubDistance, 0), 1);
        return Math.round(progress * (TOTAL_FRAMES - 1));
      };

      const isFrameReady = (index) => {
        const img = frames[index];
        return Boolean(img && img.complete && img.naturalWidth > 0);
      };

      const findBestLoadedFrame = (desiredIndex) => {
        if (isFrameReady(desiredIndex)) return desiredIndex;
        for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
          const prev = desiredIndex - offset;
          if (prev >= 0 && isFrameReady(prev)) return prev;
          const next = desiredIndex + offset;
          if (next < TOTAL_FRAMES && isFrameReady(next)) return next;
        }
        return -1;
      };

      const resizeCanvas = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.round(heroCanvas.clientWidth * dpr));
        const height = Math.max(1, Math.round(heroCanvas.clientHeight * dpr));
        if (heroCanvas.width !== width || heroCanvas.height !== height) {
          heroCanvas.width = width;
          heroCanvas.height = height;
          needsRedraw = true;
        }
      };

      const drawFrame = (index) => {
        const img = frames[index];
        if (!img || !img.complete || !img.naturalWidth) return;

        const cw = heroCanvas.width;
        const ch = heroCanvas.height;
        ctx.clearRect(0, 0, cw, ch);

        const imgAspect = img.naturalWidth / img.naturalHeight;
        const drawWidth = cw;
        const drawHeight = drawWidth / imgAspect;

        const dx = 0;
        const dy = (ch - drawHeight) / 2;
        ctx.drawImage(img, dx, dy, drawWidth, drawHeight);
      };

      const scheduleRender = () => {
        if (!rafId) {
          rafId = window.requestAnimationFrame(renderTick);
        }
      };

      const loadFrame = (index) => {
        if (frames[index]) return;
        const img = new Image();
        img.decoding = 'async';
        frames[index] = img;

        const onReady = () => {
          const desired = reducedMotionQuery.matches
            ? STATIC_REDUCED_FRAME
            : Math.round(currentFrame);
          if (lastDrawnIndex !== desired || index === desired) {
            needsRedraw = true;
            scheduleRender();
          }
        };

        img.addEventListener('load', () => {
          if (typeof img.decode === 'function') {
            img.decode().then(onReady, onReady);
          } else {
            onReady();
          }
        });
        img.src = getFramePath(index);
      };

      const preloadSequence = () => {
        if (preloadedAll) return;
        preloadedAll = true;
        for (let i = 0; i < TOTAL_FRAMES; i++) {
          loadFrame(i);
        }
      };

      function renderTick() {
        rafId = 0;

        if (reducedMotionQuery.matches) {
          loadFrame(STATIC_REDUCED_FRAME);
          if (
            isFrameReady(STATIC_REDUCED_FRAME) &&
            (needsRedraw || lastDrawnIndex !== STATIC_REDUCED_FRAME)
          ) {
            drawFrame(STATIC_REDUCED_FRAME);
            lastDrawnIndex = STATIC_REDUCED_FRAME;
            needsRedraw = false;
          }
          return;
        }

        const targetFrame = getTargetFrame();
        if (LERP_FACTOR >= 1) {
          currentFrame = targetFrame;
        } else {
          const delta = targetFrame - currentFrame;
          if (Math.abs(delta) < 0.05) {
            currentFrame = targetFrame;
          } else {
            currentFrame += delta * LERP_FACTOR;
            scheduleRender();
          }
        }

        const displayIndex = Math.round(currentFrame);
        const bestIndex = findBestLoadedFrame(displayIndex);
        if (bestIndex !== -1 && (needsRedraw || bestIndex !== lastDrawnIndex)) {
          drawFrame(bestIndex);
          lastDrawnIndex = bestIndex;
          needsRedraw = false;
        }
      }

      resizeCanvas();

      if (reducedMotionQuery.matches) {
        loadFrame(STATIC_REDUCED_FRAME);
        scheduleRender();
      } else {
        const initialTarget = getTargetFrame();
        currentFrame = initialTarget;
        loadFrame(0);
        if (initialTarget !== 0) {
          loadFrame(initialTarget);
        }
        preloadSequence();
        scheduleRender();
      }

      window.addEventListener(
        'scroll',
        () => {
          if (!reducedMotionQuery.matches) {
            scheduleRender();
          }
        },
        { passive: true }
      );

      window.addEventListener(
        'resize',
        () => {
          resizeCanvas();
          scheduleRender();
        },
        { passive: true }
      );

      reducedMotionQuery.addEventListener('change', (event) => {
        needsRedraw = true;
        if (event.matches) {
          loadFrame(STATIC_REDUCED_FRAME);
        } else {
          currentFrame = getTargetFrame();
          preloadSequence();
        }
        scheduleRender();
      });
    }
  }

  // =========================================================================
  // 2. GET IN TOUCH SECTION — SCROLL SURFACE TRANSITION & COPY EMAIL
  // =========================================================================
  const getInTouchSection = document.querySelector('.get-in-touch-section');
  if (getInTouchSection) {
    const GET_IN_TOUCH_TRANSITION_MS = 500;
    const SECTION_TRIGGER_RATIO = 0.58;
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let isSecondarySurface = false;
    let isTopFadeActive = false;
    let topFadeRemoveTimer = null;

    const setTopFade = (enabled) => {
      if (enabled === isTopFadeActive) return;
      isTopFadeActive = enabled;
      getInTouchSection.classList.toggle('get-in-touch-section--top-fade', enabled);
    };

    const syncTopFade = (transitionedToPrimary = false) => {
      const sectionRect = getInTouchSection.getBoundingClientRect();

      if (sectionRect.top <= 1) {
        clearTimeout(topFadeRemoveTimer);
        topFadeRemoveTimer = null;
        setTopFade(false);
        return;
      }

      if (isSecondarySurface) {
        clearTimeout(topFadeRemoveTimer);
        topFadeRemoveTimer = null;
        setTopFade(true);
        return;
      }

      if (transitionedToPrimary && !reducedMotionQuery.matches) {
        setTopFade(true);
      }

      // Hold the top gradient until the 0.5s background transition completes
      // so the top edge stays black instead of showing a seam mid-transition.
      if (isTopFadeActive && !topFadeRemoveTimer) {
        if (reducedMotionQuery.matches) {
          setTopFade(false);
        } else {
          topFadeRemoveTimer = setTimeout(() => {
            topFadeRemoveTimer = null;
            if (!isSecondarySurface) {
              setTopFade(false);
            }
          }, GET_IN_TOUCH_TRANSITION_MS);
        }
      }
    };

    const syncGetInTouchSurface = () => {
      const rect = getInTouchSection.getBoundingClientRect();
      const triggerY = rect.top + rect.height * SECTION_TRIGGER_RATIO;
      const shouldBeSecondary = triggerY <= (window.innerHeight || 1);
      const transitionedToPrimary = isSecondarySurface && !shouldBeSecondary;

      if (shouldBeSecondary !== isSecondarySurface) {
        isSecondarySurface = shouldBeSecondary;
        getInTouchSection.classList.toggle(
          'get-in-touch-section--surface-secondary',
          shouldBeSecondary
        );
      }

      syncTopFade(transitionedToPrimary);
    };

    syncGetInTouchSurface();
    window.addEventListener('scroll', syncGetInTouchSurface, { passive: true });
    window.addEventListener('resize', syncGetInTouchSurface, { passive: true });
    window.addEventListener('pageshow', syncGetInTouchSurface, { passive: true });
  }

  const copyEmailBtn = document.getElementById('copy-email-btn');
  if (copyEmailBtn) {
    let copyTimeout;
    copyEmailBtn.addEventListener('click', () => {
      const email = 'divakarthangaraj@gmail.com';
      navigator.clipboard.writeText(email).then(() => {
        const textSpan = document.getElementById('copy-email-text');
        const iconUse = document.querySelector('#copy-email-icon use');

        if (textSpan && iconUse) {
          // Switch to copied state and hold inverted appearance
          textSpan.textContent = 'Copied!';
          iconUse.setAttribute('href', '#icon-cus003');
          copyEmailBtn.classList.add('btn--copied');

          // Clear any pending revert timer
          clearTimeout(copyTimeout);

          // Revert after 2 seconds
          copyTimeout = setTimeout(() => {
            textSpan.textContent = 'Copy Email';
            iconUse.setAttribute('href', '#icon-cus002');
            copyEmailBtn.classList.remove('btn--copied');
          }, 2000);
        }
      });
    });
  }

  // =========================================================================
  // 3. CAROUSEL TILE NAVIGATION & SNAP SYNC (.carousel-tile)
  // =========================================================================
  const carousels = document.querySelectorAll('.carousel-tile');

  carousels.forEach((carousel) => {
    const track = carousel.querySelector('.carousel-tile__track');
    const prevBtn = carousel.querySelector('.carousel-tile__nav-btn--prev, [data-carousel-prev]');
    const nextBtn = carousel.querySelector('.carousel-tile__nav-btn--next, [data-carousel-next]');

    if (!track) return;

    const getTiles = () => Array.from(track.querySelectorAll('.lab-tile, .project-tile'));
    const getTrackPadLeft = () => parseFloat(window.getComputedStyle(track).paddingLeft) || 0;

    // Sync disabled state of Left / Right buttons at start and end boundaries
    const updateNavState = () => {
      const scrollLeft = Math.round(track.scrollLeft);
      const maxScroll = Math.round(track.scrollWidth - track.clientWidth);
      const isAtStart = scrollLeft <= 2;
      const isAtEnd = maxScroll <= 2 || scrollLeft >= maxScroll - 2;

      if (prevBtn) {
        prevBtn.disabled = isAtStart;
        prevBtn.setAttribute('aria-disabled', String(isAtStart));
      }
      if (nextBtn) {
        nextBtn.disabled = isAtEnd;
        nextBtn.setAttribute('aria-disabled', String(isAtEnd));
      }
    };

    // Snap to previous lab-tile regardless of mixed tile widths
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        const tiles = getTiles();
        const padLeft = getTrackPadLeft();
        const currentScroll = track.scrollLeft;
        let targetOffset = 0;

        for (let i = tiles.length - 1; i >= 0; i--) {
          const snapOffset = Math.max(0, tiles[i].offsetLeft - padLeft);
          if (snapOffset < currentScroll - 4) {
            targetOffset = snapOffset;
            break;
          }
        }

        track.scrollTo({
          left: targetOffset,
          behavior: 'smooth',
        });
      });
    }

    // Snap to next lab-tile regardless of mixed tile widths
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const tiles = getTiles();
        const padLeft = getTrackPadLeft();
        const currentScroll = track.scrollLeft;
        const maxScroll = track.scrollWidth - track.clientWidth;
        let targetOffset = maxScroll;

        for (let i = 0; i < tiles.length; i++) {
          const snapOffset = Math.max(0, tiles[i].offsetLeft - padLeft);
          if (snapOffset > currentScroll + 4) {
            targetOffset = Math.min(snapOffset, maxScroll);
            break;
          }
        }

        track.scrollTo({
          left: targetOffset,
          behavior: 'smooth',
        });
      });
    }

    // Mouse click-and-drag scrolling (Option B: directional / flick snap on release)
    let isPointerDown = false;
    let isDragging = false;
    let startX = 0;
    let startScrollLeft = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocityX = 0;
    let suppressClick = false;
    const DRAG_THRESHOLD = 5;
    const SNAP_DISTANCE_THRESHOLD = 60;
    const FLICK_VELOCITY_THRESHOLD = 0.35; // px per ms

    track.addEventListener('dragstart', (e) => {
      e.preventDefault();
    });

    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      isPointerDown = true;
      isDragging = false;
      suppressClick = false;
      startX = e.clientX;
      lastX = e.clientX;
      lastTime = performance.now();
      velocityX = 0;
      startScrollLeft = track.scrollLeft;
    });

    track.addEventListener('pointermove', (e) => {
      if (!isPointerDown) return;
      const deltaX = e.clientX - startX;

      if (!isDragging && Math.abs(deltaX) > DRAG_THRESHOLD) {
        isDragging = true;
        suppressClick = true;
        track.classList.add('is-dragging');
        track.setPointerCapture(e.pointerId);
      }

      if (isDragging) {
        const now = performance.now();
        const dt = now - lastTime;
        if (dt > 0) {
          velocityX = (e.clientX - lastX) / dt;
          lastX = e.clientX;
          lastTime = now;
        }
        track.scrollLeft = startScrollLeft - deltaX;
      }
    });

    const endDrag = (e) => {
      if (!isPointerDown) return;
      isPointerDown = false;

      if (isDragging) {
        isDragging = false;
        if (track.hasPointerCapture(e.pointerId)) {
          track.releasePointerCapture(e.pointerId);
        }

        const tiles = getTiles();
        const padLeft = getTrackPadLeft();
        const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
        const currentScroll = track.scrollLeft;
        const scrollDelta = currentScroll - startScrollLeft;
        const isFlick = Math.abs(velocityX) >= FLICK_VELOCITY_THRESHOLD;
        const passedDistance = Math.abs(scrollDelta) >= SNAP_DISTANCE_THRESHOLD;

        let targetOffset = currentScroll;

        if ((passedDistance || isFlick) && scrollDelta > 0) {
          // Dragged left (scrolling forward) → snap to next tile
          targetOffset = maxScroll;
          for (let i = 0; i < tiles.length; i++) {
            const snapOffset = Math.min(Math.max(0, tiles[i].offsetLeft - padLeft), maxScroll);
            if (snapOffset > currentScroll + 4) {
              targetOffset = snapOffset;
              break;
            }
          }
        } else if ((passedDistance || isFlick) && scrollDelta < 0) {
          // Dragged right (scrolling backward) → snap to previous tile
          targetOffset = 0;
          for (let i = tiles.length - 1; i >= 0; i--) {
            const snapOffset = Math.min(Math.max(0, tiles[i].offsetLeft - padLeft), maxScroll);
            if (snapOffset < currentScroll - 4) {
              targetOffset = snapOffset;
              break;
            }
          }
        } else {
          // Small, slow drag → snap to nearest tile
          let minDistance = Infinity;
          for (const tile of tiles) {
            const snapOffset = Math.min(Math.max(0, tile.offsetLeft - padLeft), maxScroll);
            const distance = Math.abs(snapOffset - currentScroll);
            if (distance < minDistance) {
              minDistance = distance;
              targetOffset = snapOffset;
            }
          }
        }

        track.classList.remove('is-dragging');
        track.scrollTo({
          left: targetOffset,
          behavior: 'smooth',
        });

        setTimeout(() => {
          suppressClick = false;
        }, 0);
      }
    };

    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    track.addEventListener('lostpointercapture', endDrag);

    track.addEventListener(
      'click',
      (e) => {
        if (suppressClick) {
          e.preventDefault();
          e.stopPropagation();
          suppressClick = false;
        }
      },
      true
    );

    track.addEventListener('scroll', updateNavState, { passive: true });
    window.addEventListener('resize', updateNavState, { passive: true });

    // Initial boundary check
    updateNavState();
  });
});
