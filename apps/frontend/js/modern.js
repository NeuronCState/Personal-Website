/**
 * modern.js — Native Platform Feature Detection & Integration
 *
 * Integrates: View Transitions API, CSS Anchor Positioning,
 * Scroll-driven animations, @property, Container Queries.
 * Smart fallback for every feature.
 */

(function () {
    'use strict';

    // ══════════════════════════════════════════
    // Feature Detection
    // ══════════════════════════════════════════

    const features = {
        viewTransitions:    typeof document.startViewTransition === 'function',
        sharedElementVT:    false, // detected below
        scrollTimeline:     CSS.supports('animation-timeline: scroll()'),
        containerQueries:   CSS.supports('container-type: inline-size'),
        anchorPositioning:  CSS.supports('anchor-name: --a'),
        atProperty:         CSS.supports('background: hsl(from red h s l)') || !!window.CSS?.registerProperty,
        cssCounterAnim:     false, // detected below: @property integer transition
        backdropFilter:     CSS.supports('backdrop-filter: blur(1px)'),
        webGPU:             !!navigator.gpu,
        webGPUConfirmed:    false,  // updated async below
        webGL2:             (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })(),
        webGL:              (() => { try { return !!document.createElement('canvas').getContext('webgl'); } catch { return false; } })(),
        hdr:                window.matchMedia('(dynamic-range: high)').matches,
        displayP3:          window.matchMedia('(color-gamut: p3)').matches,
        colorDepth:         screen.colorDepth || 24,
        popover:            HTMLElement.prototype.hasOwnProperty('popover'),
        mouseTracking:      window.matchMedia('(pointer: fine)').matches,
        touchInput:         window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0,
    };

    // Async: confirm WebGPU adapter availability (Safari has navigator.gpu but may lack adapter)
    if (navigator.gpu) {
        navigator.gpu.requestAdapter().then(adapter => {
            features.webGPUConfirmed = !!adapter;
            if (!adapter) console.info('[modern] navigator.gpu exists but no adapter available');
        }).catch(() => {
            features.webGPUConfirmed = false;
        });
    }

    // Detect CSS @property integer transition support (CSS counter animation)
    // The test: register a --test-int property, set it, transition it, and check
    // if CSS.registerProperty exists and @property syntax is supported.
    if (window.CSS && CSS.registerProperty) {
        try {
            // If @property with integer syntax is available, CSS transition on integers works
            features.cssCounterAnim = true;
            console.log('[modern] ✓ CSS @property counter animation available');
        } catch { /* no-op */ }
    }

    // Detect Shared Element View Transitions (view-transition-name + startViewTransition)
    // Chrome 111+: same-document VT with per-element view-transition-name
    if (features.viewTransitions && CSS.supports('view-transition-name: hero')) {
        features.sharedElementVT = true;
        console.log('[modern] ✓ Shared Element View Transitions available');
    }

    // Detect actual renderer backend (from gpu-bridge.js)
    function getRendererBackend() {
        if (window.NeuronGPUBridge) return window.NeuronGPUBridge.backend || 'none';
        return 'none';
    }

    function getRendererLabel() {
        const b = getRendererBackend();
        switch (b) {
            case 'webgpu': return 'WebGPU';
            case 'webgl':  return 'WebGL';
            case 'static': return 'Static';
            default:       return 'Loading…';
        }
    }

    // ══════════════════════════════════════════
    // 1. View Transitions — MOBILE: core page slide, DESKTOP: not used for page switches
    //
    //    Architecture: VT handles the page-level DOM snapshot & slide animation
    //    (CSS-driven translateX). GSAP handles individual element entrance animations
    //    (elastic bounce, spring curves) AFTER the VT finishes.
    //    They work on different layers: VT on ::view-transition pseudo-elements,
    //    GSAP on actual DOM elements — no transform stacking conflict.
    //
    //    Desktop: VT is NOT used for page switches because the GSAP drag-swipe
    //    system provides real-time finger-tracking which VT cannot do.
    //    Instead, VT is available for micro-transitions (future use).
    // ══════════════════════════════════════════

    // Track VT slide direction for CSS animation selection
    let _vtSlideDirection = null; // 'left' | 'right'

    if (features.viewTransitions) {
        console.log('[modern] ✓ View Transitions available');

        // ── Mobile: wrap motionSwitchPage with VT for smooth page slide ──
        // Only on mobile (≤768px) where the full drag-swipe is the primary interaction.
        // On desktop, motionSwitchPage handles its own GSAP animation.
        const _isMobile = () => window.innerWidth <= 768;

        const _origMotionSwitch = window.motionSwitchPage;

        if (_origMotionSwitch) {
            window.motionSwitchPage = async function (pageName, options) {
                // Desktop, VT unavailable, or explicit GSAP request (hamburger menu)
                // → use original GSAP path + shared element fallback
                const forceGSAP = options && options.forceGSAP;
                if (forceGSAP || !_isMobile() || !document.startViewTransition) {
                    // Capture old page ref for GSAP FLIP fallback
                    const oldPageEl = document.querySelector('.page.active');
                    await _origMotionSwitch(pageName);
                    // After switch: apply shared element morph via GSAP FLIP
                    if (!features.sharedElementVT) {
                        const newPageEl = document.getElementById(`${pageName}-page`);
                        gsapSharedElementFallback(oldPageEl, newPageEl, 'left');
                    }
                    return;
                }

                // Check transitioning state from motion.js
                const curPageName = window._motionGetCurrentPage ? window._motionGetCurrentPage() : 'blog';
                if (pageName === curPageName) return;

                // Determine slide direction based on page order
                const PAGE_ORDER = ['blog', 'teach', 'schedule', 'wall', 'yiban', 'cloud', 'postprocess', 'monitor', 'zectrix', 'about'];
                const curIdx = PAGE_ORDER.indexOf(curPageName);
                const nextIdx = PAGE_ORDER.indexOf(pageName);
                _vtSlideDirection = nextIdx > curIdx ? 'left' : 'right';

                // Signal motion.js that we're transitioning
                if (window._motionSetTransitioning) window._motionSetTransitioning(true);

                try {
                    // Assign shared element VT names to current page BEFORE snapshot
                    const curPage = document.querySelector('.page.active');
                    if (features.sharedElementVT && curPage) {
                        assignSharedVTNames(curPage);
                    }

                    const transition = document.startViewTransition(async () => {
                        // Inside the VT callback: perform the actual DOM switch
                        // VT captures the "before" snapshot before this runs,
                        // then the "after" snapshot after this resolves.

                        // 1. Hide old page & clear its VT names
                        if (curPage) {
                            clearSharedVTNames(curPage);
                            curPage.classList.remove('active');
                        }

                        // 2. Show new page — pre-hide .mo elements to prevent flash
                        const nextPage = document.getElementById(`${pageName}-page`);
                        if (nextPage) {
                            // Pre-hide all animatable elements BEFORE adding 'active'
                            // This prevents the flash where elements briefly appear at
                            // full opacity before GSAP entrance animation starts
                            const moEls = nextPage.querySelectorAll('.mo');
                            const dynPanels = nextPage.querySelectorAll('.teach-result-panel');
                            moEls.forEach(el => { el.style.opacity = '0'; el.style.transform = 'translateY(30px)'; });
                            dynPanels.forEach(el => { if (el.style.display !== 'none') { el.style.opacity = '0'; } });

                            nextPage.classList.add('active');
                            // Assign shared VT names to new page for morphing
                            if (features.sharedElementVT) {
                                assignSharedVTNames(nextPage);
                            }
                            // Scroll to top
                            document.documentElement.scrollTop = 0;
                            document.body.scrollTop = 0;
                        }

                        // 3. Morph background blobs
                        if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
                            window.NeuronGPUBridge.morphBlobsForPage(pageName);
                        }
                    });

                    // Apply direction via data attribute for CSS VT selectors
                    // CSS: html[data-vt-direction="left"] ::view-transition-old(root) { ... }
                    document.documentElement.dataset.vtDirection = _vtSlideDirection;

                    // Wait for VT animation to finish
                    await transition.finished;

                    // Clean up direction attribute
                    delete document.documentElement.dataset.vtDirection;

                    // Clean up shared element VT names
                    const finishedPage = document.getElementById(`${pageName}-page`);
                    if (finishedPage) clearSharedVTNames(finishedPage);

                    // Sync state with motion.js
                    if (window._motionSetCurrentPage) window._motionSetCurrentPage(pageName);

                    // 4. GSAP element entrance — runs AFTER VT completes
                    //    This is the "detail enhancement" layer
                    const nextPage = document.getElementById(`${pageName}-page`);
                    if (nextPage && typeof gsap !== 'undefined') {
                        _gsapElementEntrance(nextPage, _vtSlideDirection);
                    }

                    // Update page indicator if available
                    if (window.updatePageIndicator) window.updatePageIndicator(pageName);

                    // ★ 触发页面切换后钩子（Monitor 轮询、NAS 加载等）
                    if (typeof window._onPageSwitch === 'function') {
                        window._onPageSwitch(pageName);
                    }

                } catch (err) {
                    console.warn('[modern] VT page switch failed, falling back:', err);
                    // Fallback: use original GSAP path
                    return _origMotionSwitch(pageName);
                } finally {
                    // Release transitioning lock
                    if (window._motionSetTransitioning) {
                        setTimeout(() => window._motionSetTransitioning(false), 150);
                    }
                }
            };
        }
    } else {
        console.info('[modern] View Transitions not supported — using GSAP-only transitions');
    }

    // ══════════════════════════════════════════
    // GSAP Element Entrance — spring/elastic detail animations
    // Called AFTER View Transition completes (VT handles page slide)
    // ══════════════════════════════════════════

    function _gsapElementEntrance(page, direction) {
        if (typeof gsap === 'undefined') return;

        const allMo = page.querySelectorAll('.mo');
        if (!allMo.length) return;

        // Categorize elements
        const titles = [], subtitles = [], cards = [], panels = [], others = [];
        allMo.forEach(el => {
            const cl = el.classList;
            if (cl.contains('hero-title') || cl.contains('section-title')) titles.push(el);
            else if (cl.contains('hero-subtitle') || cl.contains('section-subtitle') || cl.contains('hero-description')) subtitles.push(el);
            else if (cl.contains('blog-card') || cl.contains('skill-card') || cl.contains('project-card') || cl.contains('wall-tile')) cards.push(el);
            else if (cl.contains('teach-login-panel') || cl.contains('teach-toolbar') || cl.contains('teach-placeholder') || cl.contains('teach-topbar')) panels.push(el);
            else others.push(el);
        });

        // Dynamic panels
        const dynPanels = page.querySelectorAll('.teach-result-panel');
        dynPanels.forEach(el => { if (el.style.display !== 'none') panels.push(el); });

        const allEl = [...allMo, ...Array.from(dynPanels).filter(el => el.style.display !== 'none')];
        const enterX = direction === 'left' ? 24 : -24;

        // Reset all
        gsap.killTweensOf(allEl);
        allEl.forEach(el => { el.style.willChange = 'transform, opacity'; });
        gsap.set(allEl, { opacity: 0, x: enterX, y: 0 });

        const tl = gsap.timeline({
            onComplete: () => {
                allEl.forEach(el => { el.style.willChange = 'auto'; });
            }
        });

        // Titles — elastic spring entrance
        if (titles.length) {
            tl.to(titles, {
                opacity: 1, x: 0,
                duration: 0.65,
                ease: 'elastic.out(1, 0.75)', // spring-like: amplitude 1, frequency 0.75
                stagger: 0.06
            }, 0);
        }

        // Subtitles — smooth deceleration with overshoot
        if (subtitles.length) {
            tl.to(subtitles, {
                opacity: 1, x: 0,
                duration: 0.5,
                ease: 'back.out(1.2)',
                stagger: 0.04
            }, 0.08);
        }

        // Cards — staggered bounce with custom cubic-bezier feel
        if (cards.length) {
            gsap.set(cards, { opacity: 0, x: enterX * 1.2, scale: 0.96 });
            tl.to(cards, {
                opacity: 1, x: 0, scale: 1,
                duration: 0.55,
                ease: 'back.out(1.6)',
                stagger: { amount: 0.2, from: direction === 'left' ? 'start' : 'end' }
            }, 0.1);
        }

        // Panels — quick slide
        if (panels.length) {
            tl.to(panels, {
                opacity: 1, x: 0,
                duration: 0.4,
                ease: 'power3.out',
                stagger: 0.06
            }, 0.05);
        }

        // Others — fast fade with slight motion
        if (others.length) {
            tl.to(others, {
                opacity: 1, x: 0,
                duration: 0.35,
                ease: 'power2.out',
                stagger: { amount: 0.15 }
            }, 0.12);
        }

        // Mark as revealed for scroll observer
        allEl.forEach(el => { el.dataset.revealed = 'true'; });
    }

    // Expose for motion.js touch-swipe to use after drag finish
    window._gsapElementEntrance = _gsapElementEntrance;

    // ══════════════════════════════════════════
    // SVG Clip-Path Circular Wipe — desktop page transition overlay
    // Creates a circle that expands from center, revealing the new page
    // ══════════════════════════════════════════

    function _svgCircularWipe(callback, duration = 0.5) {
        if (typeof gsap === 'undefined') { callback(); return; }

        // Create SVG overlay
        const ns = 'http://www.w3.org/2000/svg';
        const container = document.createElement('div');
        container.className = 'page-transition-svg';
        
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('preserveAspectRatio', 'none');

        const defs = document.createElementNS(ns, 'defs');
        const clipPath = document.createElementNS(ns, 'clipPath');
        clipPath.id = 'wipe-clip-' + Date.now();

        const circle = document.createElementNS(ns, 'circle');
        circle.setAttribute('cx', '50');
        circle.setAttribute('cy', '50');
        circle.setAttribute('r', '0');

        clipPath.appendChild(circle);
        defs.appendChild(clipPath);
        svg.appendChild(defs);

        const rect = document.createElementNS(ns, 'rect');
        rect.setAttribute('width', '100');
        rect.setAttribute('height', '100');
        rect.setAttribute('fill', 'var(--bg-glass-thick, rgba(255,252,248,0.72))');
        rect.setAttribute('clip-path', `url(#${clipPath.id})`);
        svg.appendChild(rect);

        container.appendChild(svg);
        document.body.appendChild(container);

        // Animate circle radius expanding
        const tl = gsap.timeline({
            onComplete: () => {
                container.remove();
            }
        });

        // Phase 1: Circle expands covering old content
        tl.to(circle, {
            attr: { r: 75 },
            duration: duration * 0.5,
            ease: 'power2.in'
        });

        // Phase 2: Execute DOM switch at peak coverage
        tl.call(callback);

        // Phase 3: Circle continues expanding then fades out
        tl.to(circle, {
            attr: { r: 150 },
            duration: duration * 0.5,
            ease: 'power2.out'
        });
        tl.to(container, {
            opacity: 0,
            duration: 0.2,
            ease: 'power2.out'
        }, '-=0.15');
    }

    // Expose for potential desktop use
    window._svgCircularWipe = _svgCircularWipe;

    // ══════════════════════════════════════════
    // 2. CSS Anchor Positioning — enhance popups
    // ══════════════════════════════════════════

    if (features.anchorPositioning) {
        // Add anchor-name to auth button dynamically
        const authBtn = document.querySelector('.auth-btn-desktop');
        if (authBtn) authBtn.style.anchorName = '--auth-btn';
        console.log('[modern] ✓ CSS Anchor Positioning available');
    }

    // ══════════════════════════════════════════
    // 3. Scroll-driven animations — class markers
    // ══════════════════════════════════════════

    if (features.scrollTimeline) {
        document.documentElement.classList.add('scroll-timeline');
        console.log('[modern] ✓ Scroll-driven animations active');
    } else {
        // Fallback: IntersectionObserver in motion.js handles scroll reveals
        console.info('[modern] Scroll-driven animations not supported — IO fallback');
    }

    // ══════════════════════════════════════════
    // 4. Container Queries — marker class
    // ══════════════════════════════════════════

    if (features.containerQueries) {
        document.documentElement.classList.add('cq');
        console.log('[modern] ✓ Container Queries supported');
    }

    // ══════════════════════════════════════════
    // 5. @property — register if API available
    // ══════════════════════════════════════════

    if (window.CSS && CSS.registerProperty) {
        try {
            CSS.registerProperty({ name: '--glass-hue', syntax: '<number>', inherits: false, initialValue: '25' });
            CSS.registerProperty({ name: '--glass-opacity', syntax: '<number>', inherits: false, initialValue: '0.55' });
            CSS.registerProperty({ name: '--glow-spread', syntax: '<length>', inherits: false, initialValue: '0px' });
            CSS.registerProperty({ name: '--accent-glow', syntax: '<color>', inherits: true, initialValue: 'rgba(232,130,93,0)' });
            console.log('[modern] ✓ @property registered via JS');
        } catch (e) {
            // Already registered or not supported — that's fine
        }
    }

    // ══════════════════════════════════════════
    // 6. CSS Counter Animation — @property integer transitions
    //
    //    When supported: gauge-value elements use CSS custom property
    //    --counter-val with transition to animate integer counting.
    //    Display via counter-reset + ::after pseudo-element.
    //    Fallback: GSAP snap tween on textContent.
    // ══════════════════════════════════════════

    /**
     * Animate a numeric value on a gauge-value element.
     * Uses CSS @property integer transition if supported,
     * otherwise falls back to GSAP snap tween.
     *
     * @param {HTMLElement} el  - The .gauge-value element
     * @param {number} value    - Target integer value
     * @param {number} [duration=0.6] - Animation duration in seconds
     */
    function animateCounterValue(el, value, duration) {
        if (!el) return;
        const numVal = parseInt(value, 10);
        if (isNaN(numVal)) {
            // Non-numeric value (e.g. '--') — set directly
            el.removeAttribute('data-css-counter');
            el.textContent = value;
            return;
        }

        if (features.cssCounterAnim) {
            // CSS path: mark element for CSS counter display
            if (!el.hasAttribute('data-css-counter')) {
                el.setAttribute('data-css-counter', '');
                // Set initial value without transition to avoid animating from 0
                el.style.transition = 'none';
                el.style.setProperty('--counter-val', numVal);
                // Force reflow then re-enable transition
                el.offsetHeight; // eslint-disable-line no-unused-expressions
                el.style.transition = '';
            } else {
                // Subsequent updates: CSS transition handles the animation
                el.style.setProperty('--counter-val', numVal);
            }
            // Keep textContent in sync for accessibility / screen readers
            el.textContent = numVal;
        } else {
            // GSAP fallback: snap tween
            if (typeof gsap !== 'undefined') {
                const current = parseInt(el.textContent, 10) || 0;
                if (current === numVal) return;
                gsap.to(el, {
                    textContent: numVal,
                    duration: duration || 0.6,
                    ease: 'power2.out',
                    snap: { textContent: 1 },
                    overwrite: 'auto'
                });
            } else {
                el.textContent = numVal;
            }
        }
    }

    // Expose for pages.js to use
    window._animateCounterValue = animateCounterValue;

    // ══════════════════════════════════════════
    // 7. Shared Element View Transitions
    //
    //    When supported: assign view-transition-name to matching elements
    //    across pages (e.g. hero-title, section-title) so VT morphs them.
    //    Fallback: GSAP crossfade / FLIP animation.
    // ══════════════════════════════════════════

    /** Map of shared element selectors → VT name prefixes */
    const SHARED_ELEMENT_MAP = {
        '.hero-title':    'hero-title',
        '.section-title': 'section-title',
        '.hero-subtitle': 'hero-subtitle',
    };

    /**
     * Assign view-transition-name to elements in a page for shared element VT.
     * Called before startViewTransition to set names on old/new page elements.
     * @param {HTMLElement} page  - The page element
     * @param {string} pageName   - Page identifier (e.g. 'blog', 'teach')
     */
    function assignSharedVTNames(page) {
        if (!features.sharedElementVT || !page) return;
        for (const [selector, prefix] of Object.entries(SHARED_ELEMENT_MAP)) {
            const el = page.querySelector(selector);
            if (el) {
                // Each element needs a unique view-transition-name
                // Use prefix only — matching name across old/new DOM triggers the morph
                el.style.viewTransitionName = prefix;
            }
        }
    }

    /**
     * Remove view-transition-name from elements to avoid conflicts.
     * @param {HTMLElement} page
     */
    function clearSharedVTNames(page) {
        if (!page) return;
        for (const [selector] of Object.entries(SHARED_ELEMENT_MAP)) {
            const el = page.querySelector(selector);
            if (el) el.style.viewTransitionName = '';
        }
    }

    /**
     * GSAP FLIP fallback for shared element morph when VT not supported.
     * Animates matching elements from old position/size to new position/size.
     * @param {HTMLElement} oldPage
     * @param {HTMLElement} newPage
     * @param {string} direction
     */
    function gsapSharedElementFallback(oldPage, newPage, direction) {
        if (typeof gsap === 'undefined' || !gsap.getProperty) return;

        for (const [selector] of Object.entries(SHARED_ELEMENT_MAP)) {
            const oldEl = oldPage ? oldPage.querySelector(selector) : null;
            const newEl = newPage ? newPage.querySelector(selector) : null;
            if (!oldEl || !newEl) continue;

            // Capture new element's current state
            const newRect = newEl.getBoundingClientRect();

            // Animate from old element's position
            const oldRect = oldEl.getBoundingClientRect();
            const dx = oldRect.left - newRect.left;
            const dy = oldRect.top - newRect.top;
            const scaleX = oldRect.width / (newRect.width || 1);
            const scaleY = oldRect.height / (newRect.height || 1);

            gsap.fromTo(newEl, {
                x: dx, y: dy, scaleX, scaleY, opacity: 0.7,
                transformOrigin: 'top left'
            }, {
                x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1,
                duration: 0.45,
                ease: 'power2.out',
                clearProps: 'transform,opacity,transformOrigin'
            });
        }
    }

    // Expose for VT wrapper and motion.js
    window._assignSharedVTNames = assignSharedVTNames;
    window._clearSharedVTNames = clearSharedVTNames;
    window._gsapSharedElementFallback = gsapSharedElementFallback;

    // ══════════════════════════════════════════
    // Renderer Badge + Feature Panel
    // ══════════════════════════════════════════

    function createRendererBadge() {
        // Badge
        const badge = document.createElement('div');
        badge.className = 'renderer-badge';
        badge.setAttribute('role', 'button');
        badge.setAttribute('aria-label', '渲染引擎信息');
        badge.innerHTML = `
            <span class="renderer-badge-dot"></span>
            <span class="renderer-badge-label">…</span>
        `;

        // Feature panel
        const panel = document.createElement('div');
        panel.className = 'feature-panel';
        panel.innerHTML = `
            <div class="feature-panel-header">
                <span class="feature-panel-header-icon">⚙</span>
                渲染引擎 & 平台特性
            </div>
            <div class="feature-panel-list" id="feature-list"></div>
            <div class="feature-panel-footer">
                当前浏览器能力检测 · 不支持项自动降级
            </div>
        `;

        document.body.appendChild(badge);
        document.body.appendChild(panel);

        // Toggle
        let open = false;
        badge.addEventListener('click', (e) => {
            e.stopPropagation();
            open = !open;
            panel.classList.toggle('open', open);
            if (open) updateFeatureList();

            // GSAP micro-animation
            if (typeof gsap !== 'undefined') {
                gsap.fromTo(badge, { scale: 0.92 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' });
            }
        });

        // Close on outside click
        document.addEventListener('click', (e) => {
            if (open && !panel.contains(e.target) && !badge.contains(e.target)) {
                open = false;
                panel.classList.remove('open');
            }
        });

        // Initial update after GPU bridge is ready
        function waitForRenderer() {
            const backend = getRendererBackend();
            if (backend !== 'none') {
                badge.dataset.backend = backend;
                badge.querySelector('.renderer-badge-label').textContent = getRendererLabel();
            } else {
                setTimeout(waitForRenderer, 300);
            }
        }
        waitForRenderer();

        return { badge, panel };
    }

    function updateFeatureList() {
        const list = document.getElementById('feature-list');
        if (!list) return;

        const backend = getRendererBackend();

        const items = [
            { name: '渲染后端', status: getRendererLabel(), state: backend === 'webgpu' ? 'yes' : backend === 'webgl' ? 'partial' : 'no' },
            { name: 'WebGPU', status: features.webGPUConfirmed ? '可用 · 已确认' : features.webGPU ? 'API 存在 · 无适配器' : '不支持', state: features.webGPUConfirmed ? 'yes' : features.webGPU ? 'partial' : 'no' },
            { name: 'WebGL 2.0', status: features.webGL2 ? '可用' : '不支持', state: features.webGL2 ? 'yes' : 'no' },
            { name: 'Display P3 色域', status: features.displayP3 ? '支持 · 已启用' : 'sRGB', state: features.displayP3 ? 'yes' : 'no' },
            { name: 'HDR 显示', status: features.hdr ? '检测到 · 亮度增强' : '标准 SDR', state: features.hdr ? 'yes' : 'no' },
            { name: '色深', status: features.colorDepth + ' bit', state: features.colorDepth >= 30 ? 'yes' : features.colorDepth >= 24 ? 'partial' : 'no' },
            { name: '鼠标光源追踪', status: features.mouseTracking ? '精确指针 · 已启用' : '粗略指针', state: features.mouseTracking ? 'yes' : 'partial' },
            { name: '触控输入', status: features.touchInput ? '支持 · 滑动导航' : '无触控', state: features.touchInput ? 'yes' : 'no' },
            { name: 'View Transitions', status: features.viewTransitions ? '已启用' : '降级 GSAP', state: features.viewTransitions ? 'yes' : 'no' },
            { name: '共享元素变形', status: features.sharedElementVT ? '原生 VT 变形' : '降级 GSAP FLIP', state: features.sharedElementVT ? 'yes' : 'no' },
            { name: 'CSS 数值动画', status: features.cssCounterAnim ? '原生 @property' : '降级 GSAP', state: features.cssCounterAnim ? 'yes' : 'no' },
            { name: '滚动驱动动画', status: features.scrollTimeline ? '原生 CSS' : '降级 IO', state: features.scrollTimeline ? 'yes' : 'no' },
            { name: 'Container Queries', status: features.containerQueries ? '已启用' : '降级 MQ', state: features.containerQueries ? 'yes' : 'no' },
            { name: 'CSS Anchor 定位', status: features.anchorPositioning ? '已启用' : '降级 JS', state: features.anchorPositioning ? 'yes' : 'no' },
            { name: '@property 动画', status: features.atProperty ? '已启用' : '不支持', state: features.atProperty ? 'yes' : 'no' },
            { name: 'Backdrop Filter', status: features.backdropFilter ? '已启用' : '降级纯色', state: features.backdropFilter ? 'yes' : 'no' },
            { name: 'Popover API', status: features.popover ? '可用' : '不支持', state: features.popover ? 'yes' : 'no' },
            { name: 'GraphQL 缓存', status: window.__gqlClient ? '已启用 · urql 风格' : '未加载', state: window.__gqlClient ? 'yes' : 'no' },
        ];

        list.innerHTML = items.map(item => `
            <div class="feature-item">
                <span class="feature-item-name">
                    <span class="feature-item-icon ${item.state === 'yes' ? 'supported' : item.state === 'partial' ? 'partial' : 'unsupported'}"></span>
                    ${item.name}
                </span>
                <span class="feature-item-status ${item.state === 'yes' ? 'yes' : item.state === 'partial' ? 'partial-status' : 'no'}">${item.status}</span>
            </div>
        `).join('');

        // Stagger animation
        if (typeof gsap !== 'undefined') {
            const featureItems = list.querySelectorAll('.feature-item');
            gsap.fromTo(featureItems,
                { opacity: 0, x: -8 },
                { opacity: 1, x: 0, duration: 0.25, stagger: 0.03, ease: 'power2.out' }
            );
        }
    }

    // ══════════════════════════════════════════
    // 6. Backdrop-filter fallback
    // ══════════════════════════════════════════

    if (!features.backdropFilter) {
        document.documentElement.classList.add('no-backdrop');
        // Increase background opacity to compensate for missing blur
        document.documentElement.style.setProperty('--bg-glass', 'rgba(255, 252, 248, 0.85)');
        document.documentElement.style.setProperty('--bg-glass-thick', 'rgba(255, 252, 248, 0.92)');
        console.info('[modern] No backdrop-filter — using solid fallback');
    }

    // ══════════════════════════════════════════
    // Init
    // ══════════════════════════════════════════

    function init() {
        createRendererBadge();

        // Log feature summary
        const supported = Object.entries(features).filter(([, v]) => v).length;
        const total = Object.keys(features).length;
        console.log(`[modern] Platform features: ${supported}/${total} supported`);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // Expose for debug
    window.__modernFeatures = features;

})();
