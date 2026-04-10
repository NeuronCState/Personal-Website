/**
 * motion.js — Full GSAP Animation System
 * Performance-optimized: deferred init, cached DOM, no scale transforms
 * HDR-aware: detects high dynamic range displays for enhanced highlights
 */

(function () {
    'use strict';

    // ── HDR detection ──
    const supportsHDR = window.matchMedia('(dynamic-range: high)').matches;
    if (supportsHDR) {
        document.documentElement.classList.add('hdr-display');
        console.log('[motion] HDR display detected - enhanced highlights enabled');
    }

    // ── Reduced motion preference ──
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
        document.querySelectorAll('.mo').forEach(el => {
            el.style.opacity = '1';
            el.style.transform = 'none';
        });
        return;
    }

    // ── GSAP check ──
    if (typeof gsap === 'undefined') {
        console.warn('[motion] GSAP not loaded, falling back');
        document.querySelectorAll('.mo').forEach(el => {
            el.style.opacity = '1';
            el.style.transform = 'none';
        });
        return;
    }

    gsap.defaults({ ease: 'power3.out', duration: 0.6 });

    // ── Deferred task scheduler ──
    const defer = window.requestIdleCallback
        ? (fn) => requestIdleCallback(fn, { timeout: 200 })
        : (fn) => setTimeout(fn, 80);

    // =========================================
    // Dark mode flag — mica tint is 100% CSS (.bg-canvas::before)
    // =========================================
    let _isDarkBg = document.body.classList.contains('dark-theme');

    function morphBlobsForPage(pageName) {
        // GPU bridge handles blob rendering (WebGPU or WebGL)
        if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
            window.NeuronGPUBridge.morphBlobsForPage(pageName);
        }
        // Static fallback: blobs are frozen, nothing to animate
    }

    // Pause/resume — delegates to GPU bridge (WebGPU or WebGL)
    window.pauseBlobBreathing = function () {
        if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
            window.NeuronGPUBridge.pause();
        }
    };
    window.resumeBlobBreathing = function () {
        if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
            window.NeuronGPUBridge.resume();
        }
    };

    // Page load: if already dark, tell GPU bridge
    if (_isDarkBg) {
        if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
            window.NeuronGPUBridge.setDarkMode(true);
        }
    }

    /**
     * Theme transition — fade blobs ↔ mica.
     * Mica ::before has CSS transition: opacity 0.8s, so it animates automatically.
     * JS only handles blob fade to keep GSAP in control of inline opacity.
     */
    window.transitionBackground = function(toDark) {
        if (toDark === _isDarkBg) return;
        _isDarkBg = toDark;

        // GPU bridge handles crossfade between blobs ↔ mica (WebGPU or WebGL)
        if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
            window.NeuronGPUBridge.setDarkMode(toDark);
        }
        // Static fallback: mica ::before CSS transition handles it automatically
    };

    // =========================================
    // Page Enter — cached DOM, no scale transforms
    // =========================================
    const pageElementCache = new Map();

    // 暴露清除缓存的方法，供动态内容页面调用
    window._invalidatePageElementCache = function (pageId) {
        const el = pageId ? document.getElementById(pageId) : null;
        if (el) pageElementCache.delete(el);
        else pageElementCache.clear();
    };

    function getPageElements(page) {
        if (pageElementCache.has(page)) return pageElementCache.get(page);

        const allMo = page.querySelectorAll('.mo');
        const titles = [], subtitles = [], descriptions = [], buttons = [];
        const cards = [], panels = [], others = [];

        allMo.forEach(el => {
            const cl = el.classList;
            if (cl.contains('hero-title') || cl.contains('section-title')) titles.push(el);
            else if (cl.contains('hero-subtitle') || cl.contains('section-subtitle')) subtitles.push(el);
            else if (cl.contains('hero-description')) descriptions.push(el);
            else if (cl.contains('hero-buttons')) buttons.push(el);
            else if (cl.contains('blog-card') || cl.contains('skill-card') || cl.contains('project-card')) cards.push(el);
            else if (cl.contains('teach-login-panel') || cl.contains('teach-toolbar') || cl.contains('teach-placeholder') || cl.contains('teach-topbar')) panels.push(el);
            else others.push(el);
        });

        const result = { allMo, titles, subtitles, descriptions, buttons, cards, panels, others };
        pageElementCache.set(page, result);
        return result;
    }

    function animatePageIn(page) {
        const { allMo, titles, subtitles, descriptions, buttons, cards, panels, others } = getPageElements(page);

        // Also include dynamically-visible panels without .mo (e.g. teach-result-panel)
        const dynamicPanels = page.querySelectorAll('.teach-result-panel');
        const visibleDynamic = [];
        dynamicPanels.forEach(el => {
            if (el.style.display !== 'none') visibleDynamic.push(el);
        });

        const allAnimatable = [...allMo, ...visibleDynamic];
        if (!allAnimatable.length) return;

        // Pre-promote GPU layers for smooth animation
        allAnimatable.forEach(el => { el.style.willChange = 'transform, opacity'; });

        // Single batch reset — opacity + y only (no scale = no matrix parsing)
        gsap.set(allAnimatable, { opacity: 0, y: 30 });

        const tl = gsap.timeline();

        // Titles — elastic bounce in (spring feel)
        if (titles.length) {
            tl.to(titles, {
                opacity: 1, y: 0,
                duration: 0.75,
                ease: 'elastic.out(1, 0.78)',
                stagger: 0.06
            }, 0);
        }

        // Subtitles — smooth slide with overshoot
        if (subtitles.length) {
            tl.to(subtitles, {
                opacity: 1, y: 0,
                duration: 0.55,
                ease: 'back.out(1.3)',
                stagger: 0.04
            }, 0.1);
        }

        // Descriptions
        if (descriptions.length) {
            tl.to(descriptions, {
                opacity: 1, y: 0,
                duration: 0.5,
                ease: 'back.out(1.1)'
            }, 0.18);
        }

        // Buttons — pop in with spring
        if (buttons.length) {
            gsap.set(buttons, { opacity: 0, y: 20, scale: 0.92 });
            tl.to(buttons, {
                opacity: 1, y: 0, scale: 1,
                duration: 0.55,
                ease: 'elastic.out(1, 0.65)',
                stagger: 0.05
            }, 0.25);
        }

        // Cards — staggered spring entrance
        if (cards.length) {
            gsap.set(cards, { opacity: 0, y: 40 });
            tl.to(cards, {
                opacity: 1, y: 0,
                duration: 0.6,
                ease: 'back.out(1.4)',
                stagger: 0.07
            }, 0.15);
        }

        // Panels (teach page) + dynamically visible panels
        const allPanels = [...panels, ...visibleDynamic];
        if (allPanels.length) {
            tl.to(allPanels, {
                opacity: 1, y: 0,
                duration: 0.45,
                ease: 'power2.out',
                stagger: 0.08
            }, 0.05);
        }

        // Other .mo elements
        if (others.length) {
            tl.to(others, {
                opacity: 1, y: 0,
                duration: 0.45,
                ease: 'power2.out',
                stagger: 0.04
            }, 0.12);
        }

        // Free GPU compositing layers after all entrance animations complete
        tl.call(() => {
            allAnimatable.forEach(el => {
                el.style.willChange = 'auto';
            });
        });

        return tl;
    }

    // =========================================
    // Page Exit — quick staggered fade-up
    // =========================================
    function animatePageOut(page) {
        return new Promise(resolve => {
            const moElements = page.querySelectorAll('.mo');
            // Include visible dynamic panels (teach-result-panel etc.)
            const dynamicEls = page.querySelectorAll('.teach-result-panel');
            const all = [...moElements];
            dynamicEls.forEach(el => {
                if (el.style.display !== 'none') all.push(el);
            });
            if (!all.length) { resolve(); return; }
            // Restore GPU layers for exit animation
            all.forEach(el => { el.style.willChange = 'transform, opacity'; });
            gsap.killTweensOf(all);
            gsap.to(all, {
                opacity: 0, y: -18,
                duration: 0.22,
                ease: 'power2.in',
                stagger: 0.018,
                overwrite: 'auto',
                onComplete: resolve
            });
        });
    }

    // =========================================
    // Page Switch — optimized GSAP orchestrated
    // =========================================
    let isTransitioning = false;
    let currentPageName = 'blog';

    window.motionSwitchPage = async function (pageName) {
        if (isTransitioning || pageName === currentPageName) return;
        isTransitioning = true;

        try {
            const currentPage = document.getElementById(`${currentPageName}-page`);
            const nextPage = document.getElementById(`${pageName}-page`);

            if (!nextPage) {
                return;
            }

            // Phase 1: Blobs begin morphing immediately (GPU composited)
            morphBlobsForPage(pageName);

            // Phase 2: Animated exit → swap → animate in
            if (currentPage) {
                // 清除旧页面缓存 — 下次切回时重新扫描（支持动态添加的 .mo 元素）
                pageElementCache.delete(currentPage);
                await animatePageOut(currentPage);
                currentPage.classList.remove('active');
            }

            document.documentElement.scrollTop = 0;
            document.body.scrollTop = 0;

            // ★ 预先隐藏动画元素，避免 nextPage.classList.add('active') 时短暂闪现
            const { allMo } = getPageElements(nextPage);
            const dynamicPanels = nextPage.querySelectorAll('.teach-result-panel');
            const visibleDynamic = [];
            dynamicPanels.forEach(el => { if (el.style.display !== 'none') visibleDynamic.push(el); });
            const allAnimatable = [...allMo, ...visibleDynamic];
            gsap.set(allAnimatable, { opacity: 0, y: 30 });

            nextPage.classList.add('active');

            // Pause CSS animations on old page, resume on new page
            pausePageAnimations(currentPage);
            resumePageAnimations(nextPage);

            // Yield one frame — let browser build render tree for new page
            // before running heavy GSAP animation setup
            await new Promise(r => requestAnimationFrame(r));

            animatePageIn(nextPage);

            currentPageName = pageName;

            // ★ 触发页面切换后钩子（Monitor 轮询、NAS 加载等）
            if (typeof window._onPageSwitch === 'function') {
                window._onPageSwitch(pageName);
            }
        } finally {
            setTimeout(() => { isTransitioning = false; }, 300);
        }
    };

    // Expose current page name and setter for external wrappers (e.g. modern.js VT)
    window._motionGetCurrentPage = () => currentPageName;
    window._motionSetCurrentPage = (name) => { currentPageName = name; };
    window._motionSetTransitioning = (v) => { isTransitioning = v; };

    // Pause / resume infinite CSS animations per page to save compositor work
    function pausePageAnimations(page) {
        if (!page) return;
        const animated = page.querySelectorAll('[style*="animation"], .uptime-dot, .detail-live-dot, .connected-bar-shimmer, .connected-icon, .quick-icon, .peak-toggle');
        animated.forEach(el => { el.style.animationPlayState = 'paused'; });
    }
    function resumePageAnimations(page) {
        if (!page) return;
        const animated = page.querySelectorAll('[style*="animationPlayState"], .uptime-dot, .detail-live-dot, .connected-bar-shimmer, .connected-icon, .quick-icon, .peak-toggle');
        animated.forEach(el => { el.style.animationPlayState = ''; });
    }

    // =========================================
    // Smooth scroll performance optimization
    // =========================================
    function optimizeScrollPerformance() {
        // Scroll-based effects are handled by Navigation class (main.js)
        // and page indicator (setupPageIndicator) with rAF throttling.
        // No additional scroll listener needed here.
    }
    
    defer(optimizeScrollPerformance);

    // ── isMobile helper (used in onReady and touch-swipe) ──
    const isMobile = () => window.innerWidth <= 768;

    // =========================================
    // Initial entrance — rich first impression
    // =========================================
    function onReady() {
        // ── Critical path: only navbar + hero entrance ──
        // Single timeline for all navbar elements (1 timeline vs 4 separate tweens)
        const navTl = gsap.timeline({ defaults: { ease: 'power3.out' } });
        navTl.from('.navbar', { y: -30, opacity: 0, duration: 0.5, clearProps: 'transform' }, 0);
        navTl.from('.logo-text', { opacity: 0, duration: 0.5 }, 0.1);

        // 移动端菜单隐藏在折叠面板中，不做入场动画，否则GSAP残留inline opacity会导致展开后看不到
        if (!isMobile()) {
            navTl.from('.nav-page-link', { opacity: 0, y: -8, duration: 0.35, stagger: 0.04, clearProps: 'all' }, 0.15);
        }
        navTl.from('.auth-btn, .theme-btn', { opacity: 0, duration: 0.35, stagger: 0.06 }, 0.2);

        // First page entrance
        const activePage = document.querySelector('.page.active');
        if (activePage) animatePageIn(activePage);

        // ── Hero 文字安全兜底：若 GSAP 动画未能完成则强制显示 ──
        setTimeout(() => {
            document.querySelectorAll('.hero-blog .hero-text .mo').forEach(el => {
                const opacity = parseFloat(getComputedStyle(el).opacity);
                if (opacity < 0.1) {
                    gsap.set(el, { opacity: 1, y: 0 });
                }
            });
        }, 2000);

        // ── Deferred: blob breathing + all non-critical setup ──
        defer(() => morphBlobsForPage('blog'));
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', onReady);
    } else {
        onReady();
    }

    // =========================================
    // Scroll-triggered reveals — GSAP + IO
    // =========================================
    function setupScrollReveals() {
        if (!('IntersectionObserver' in window)) return;

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting && !entry.target.dataset.revealed) {
                    entry.target.dataset.revealed = 'true';
                    const el = entry.target;
                    gsap.to(el, {
                        opacity: 1, y: 0,
                        duration: 0.5,
                        ease: 'power2.out'
                    });
                    observer.unobserve(el);
                }
            });
        }, { threshold: 0.12, rootMargin: '0px 0px -50px 0px' });

        document.querySelectorAll('.mo').forEach(el => observer.observe(el));

        // Re-observe after page switches — mark existing as revealed
        // to avoid double-animating elements already handled by animatePageIn
        const origSwitch = window.motionSwitchPage;
        window.motionSwitchPage = async function (pageName) {
            await origSwitch(pageName);
            // Mark all .mo in new page as revealed since animatePageIn handles them
            const page = document.getElementById(`${pageName}-page`);
            if (page) {
                page.querySelectorAll('.mo').forEach(el => {
                    el.dataset.revealed = 'true';
                });
            }
        };
    }

    defer(setupScrollReveals);

    // =========================================
    // Glass-tile glow — lightweight single-tile tracking
    // Only the hovered tile gets mouse position updates.
    // No rAF loop, no getBoundingClientRect, no Set iteration.
    // Liquid glass effect: adjacent tiles also glow when mouse is between them
    // =========================================
    let allGlassTiles = [];
    let tilesByPage = new Map();
    let tilesOutside = [];
    let lastActivePage = null;
    let cachedRects = new WeakMap();
    let rectsDirty = true;

    function setupGlassTiles() {
        const selectors = [
            '.blog-card', '.teach-login-panel', '.teach-result-panel',
            '.teach-profile-panel', '.profile-info-card',
            '.skill-card', '.project-card', '.quota-item',
            '.nas-table-wrapper', '.grades-container', '.upload-box',
            '.info-item', '.gauge-card', '.monitor-detail-card',
            '.monitor-sysinfo', '.toolbar-btn', '.contact-link',
            '.schedule-header', '.monitor-uptime-badge', '.wall-tile',
            '.schedule-table-wrapper',
            '.yiban-login-panel', '.yiban-recognize-panel',
            '.yiban-action-panel', '.yiban-log-panel', '.yiban-iframe-panel'
        ];

        allGlassTiles = Array.from(document.querySelectorAll(selectors.join(',')));
        allGlassTiles.forEach(el => { el.classList.add('glass-tile'); el._glowOn = 0; });

        // Group tiles by parent .page — only active page processed each frame
        tilesByPage = new Map();
        tilesOutside = [];
        allGlassTiles.forEach(el => {
            const page = el.closest('.page');
            if (page) {
                if (!tilesByPage.has(page)) tilesByPage.set(page, []);
                tilesByPage.get(page).push(el);
            } else {
                tilesOutside.push(el);
            }
        });

        // Invalidate cached rects on scroll / resize
        const markDirty = () => { rectsDirty = true; };
        window.addEventListener('scroll', markDirty, { passive: true, capture: true });
        window.addEventListener('resize', markDirty, { passive: true });

        // ★ 滚动节流：滚动期间暂停 glass glow 更新，减少样式重计算
        let _scrolling = false;
        let _scrollTimer = 0;
        window.addEventListener('scroll', () => {
            _scrolling = true;
            clearTimeout(_scrollTimer);
            _scrollTimer = setTimeout(() => { _scrolling = false; }, 150);
        }, { passive: true });

        let raf = 0, cx = 0, cy = 0;
        let _glowFrameSkip = 0;

        // Global mousemove handler for liquid glass effect
        // ★ 触摸设备上跳过鼠标光球效果 —— 避免无意义的样式重计算
        if (matchMedia('(pointer: coarse)').matches) return;

        document.addEventListener('mousemove', (e) => {
            cx = e.clientX; cy = e.clientY;
            if (raf) return;
            raf = requestAnimationFrame(() => {
                raf = 0;
                // Skip every other frame to halve style recalculation cost
                if (++_glowFrameSkip & 1) return;
                updateGlassTilesGlow(cx, cy);
            });
        });
    }

    // Batch-read rects (one forced layout, then pure reads)
    function refreshRects(tiles) {
        for (let i = 0; i < tiles.length; i++) {
            const r = tiles[i].getBoundingClientRect();
            cachedRects.set(tiles[i], { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height });
        }
    }

    function updateGlowForTile(el, mouseX, mouseY, threshold) {
        const rc = cachedRects.get(el);
        if (!rc) return;

        const isInside = mouseX >= rc.l && mouseX <= rc.r &&
                       mouseY >= rc.t && mouseY <= rc.b;

        let newMx, newMy, newGlow, newFill;

        if (isInside) {
            const lx = mouseX - rc.l;
            const rx = rc.r - mouseX;
            const ty = mouseY - rc.t;
            const by = rc.b - mouseY;
            const nearEdge = Math.min(lx, rx, ty, by);
            const half = Math.min(rc.w, rc.h) * 0.5;
            const ctr = half > 0 ? Math.min(nearEdge / half, 1) : 0;

            newMx = lx | 0;   // integer pixel — avoids sub-pixel churn
            newMy = ty | 0;
            newGlow = (0.65 - ctr * 0.35);
            newFill = (0.28 + ctr * 0.52);
        } else {
            const edgeDistX = mouseX < rc.l ? rc.l - mouseX
                            : mouseX > rc.r ? mouseX - rc.r : 0;
            const edgeDistY = mouseY < rc.t ? rc.t - mouseY
                            : mouseY > rc.b ? mouseY - rc.b : 0;
            const edgeDist = Math.sqrt(edgeDistX * edgeDistX + edgeDistY * edgeDistY);

            if (edgeDist < threshold) {
                const t = edgeDist / threshold;
                const easeOut = (1 - t) * (1 - t);  // quadratic — gentler approach
                newMx = (Math.max(rc.l, Math.min(mouseX, rc.r)) - rc.l) | 0;
                newMy = (Math.max(rc.t, Math.min(mouseY, rc.b)) - rc.t) | 0;
                newGlow = easeOut * 0.60;
                newFill = easeOut * 0.22;
            } else {
                // Outside threshold — turn off (write only once)
                if (el._glowOn) {
                    el.style.setProperty('--glow-opacity', '0');
                    el.style.setProperty('--fill-opacity', '0');
                    el._glowOn = 0;
                    el._lastMx = -1;
                }
                return;
            }
        }

        // Delta check — skip setProperty if values haven't meaningfully changed
        // This eliminates redundant style invalidations (the #1 perf bottleneck)
        const dMx = newMx - (el._lastMx || 0);
        const dMy = newMy - (el._lastMy || 0);
        const dGlow = Math.abs(newGlow - (el._lastGlow || 0));

        // Position must move ≥3px OR opacity must change ≥0.035 to trigger an update
        if (dMx * dMx + dMy * dMy >= 9 || dGlow >= 0.035 || !el._glowOn) {
            el.style.setProperty('--mx', newMx + 'px');
            el.style.setProperty('--my', newMy + 'px');
            el.style.setProperty('--glow-opacity', newGlow.toFixed(3));
            el.style.setProperty('--fill-opacity', newFill.toFixed(3));
            el._lastMx = newMx;
            el._lastMy = newMy;
            el._lastGlow = newGlow;
            el._glowOn = 1;
        }
    }

    function updateGlassTilesGlow(mouseX, mouseY) {
        // Skip entirely during page transitions or when tab is hidden
        // ★ 滚动期间跳过 glow 更新 —— 减少强制布局和样式重计算
        if (isTransitioning || document.hidden || _scrolling) return;

        const threshold = 280;
        const activePage = document.querySelector('.page.active');

        // Page switched — clear stale glow on old page
        if (activePage !== lastActivePage) {
            if (lastActivePage) {
                const old = tilesByPage.get(lastActivePage);
                if (old) for (let i = 0; i < old.length; i++) {
                    if (old[i]._glowOn) {
                        old[i].style.setProperty('--glow-opacity', '0');
                        old[i].style.setProperty('--fill-opacity', '0');
                        old[i]._glowOn = 0;
                    }
                }
            }
            lastActivePage = activePage;
            rectsDirty = true;
        }

        // Refresh cached rects only when layout changed
        const tiles = activePage ? tilesByPage.get(activePage) : null;
        if (rectsDirty) {
            if (tiles) refreshRects(tiles);
            if (tilesOutside.length) refreshRects(tilesOutside);
            rectsDirty = false;
        }

        if (tiles) {
            for (let i = 0; i < tiles.length; i++) {
                // AABB pre-filter — skip tiles clearly outside threshold
                const rc = cachedRects.get(tiles[i]);
                if (rc && (mouseX < rc.l - threshold || mouseX > rc.r + threshold ||
                           mouseY < rc.t - threshold || mouseY > rc.b + threshold)) {
                    if (tiles[i]._glowOn) {
                        tiles[i].style.setProperty('--glow-opacity', '0');
                        tiles[i].style.setProperty('--fill-opacity', '0');
                        tiles[i]._glowOn = 0;
                        tiles[i]._lastMx = -1;
                    }
                    continue;
                }
                updateGlowForTile(tiles[i], mouseX, mouseY, threshold);
            }
        }
        for (let i = 0; i < tilesOutside.length; i++) {
            const rc = cachedRects.get(tilesOutside[i]);
            if (rc && (mouseX < rc.l - threshold || mouseX > rc.r + threshold ||
                       mouseY < rc.t - threshold || mouseY > rc.b + threshold)) {
                if (tilesOutside[i]._glowOn) {
                    tilesOutside[i].style.setProperty('--glow-opacity', '0');
                    tilesOutside[i].style.setProperty('--fill-opacity', '0');
                    tilesOutside[i]._glowOn = 0;
                    tilesOutside[i]._lastMx = -1;
                }
                continue;
            }
            updateGlowForTile(tilesOutside[i], mouseX, mouseY, threshold);
        }
    }

    defer(setupGlassTiles);

    // Rescan DOM for newly-added tile elements (e.g. teach result content)
    const glassTileSelectors = [
        '.blog-card', '.teach-login-panel', '.teach-result-panel',
        '.teach-profile-panel', '.profile-info-card',
        '.skill-card', '.project-card', '.quota-item',
        '.nas-table-wrapper', '.grades-container', '.upload-box',
        '.info-item', '.gauge-card', '.monitor-detail-card',
        '.monitor-sysinfo', '.toolbar-btn', '.contact-link',
        '.schedule-header', '.monitor-uptime-badge', '.wall-tile',
        '.schedule-table-wrapper',
        '.yiban-login-panel', '.yiban-recognize-panel',
        '.yiban-action-panel', '.yiban-log-panel', '.yiban-iframe-panel'
    ];

    window.refreshGlassTiles = function() {
        const all = document.querySelectorAll(glassTileSelectors.join(','));
        const existing = new Set(allGlassTiles);
        let added = false;
        all.forEach(el => {
            if (!existing.has(el)) {
                el.classList.add('glass-tile');
                el._glowOn = 0;
                allGlassTiles.push(el);
                const page = el.closest('.page');
                if (page) {
                    if (!tilesByPage.has(page)) tilesByPage.set(page, []);
                    tilesByPage.get(page).push(el);
                } else {
                    tilesOutside.push(el);
                }
                added = true;
            }
        });
        if (added) rectsDirty = true;
    };

    // =========================================
    // Modal entrance — GSAP powered (optimized)
    // =========================================
    function setupModalAnimations() {
        const modal = document.getElementById('auth-modal');
        if (!modal) return;

        const content = modal.querySelector('.modal-content');

        window.toggleAuthModal = function () {
            const isOpening = !modal.classList.contains('active');

            // 终止当前正在运行的动画，防止竞态
            gsap.killTweensOf(modal);
            gsap.killTweensOf(content);
            // Kill any staggered form element animations
            const oldFormEls = content.querySelectorAll('.form-group, .btn, .modal-tabs, h2, .auth-form-hint, .auth-status');
            gsap.killTweensOf(oldFormEls);

            if (isOpening) {
                // 冻结背景光球
                if (window.pauseBlobBreathing) window.pauseBlobBreathing();

                // 先清理残留内联样式再显示
                gsap.set(modal, { clearProps: 'all' });
                gsap.set(content, { clearProps: 'all' });
                oldFormEls.forEach(el => gsap.set(el, { clearProps: 'all' }));
                modal.classList.add('active');

                // Disable CSS fallback animation — GSAP takes control
                modal.style.animation = 'none';
                content.style.animation = 'none';

                // Simplified: single timeline for better frame budget
                const tl = gsap.timeline();
                tl.fromTo(modal,
                    { opacity: 0 },
                    { opacity: 1, duration: 0.2, ease: 'power2.out' },
                    0
                );
                tl.fromTo(content,
                    { y: 20, opacity: 0 },
                    { y: 0, opacity: 1, duration: 0.3, ease: 'power2.out' },
                    0.05
                );

                // Stagger form elements — only active form, single pass
                const formEls = content.querySelectorAll('.auth-form.active .form-group, .auth-form.active .btn, .modal-tabs, .auth-form.active h2, .auth-form.active .auth-form-hint, .auth-form.active .auth-status');
                if (formEls.length) {
                    gsap.set(formEls, { opacity: 0, y: 8 });
                    tl.to(formEls, {
                        opacity: 1, y: 0,
                        duration: 0.25, ease: 'power2.out',
                        stagger: 0.03
                    }, 0.15);
                }
            } else {
                const tl = gsap.timeline({
                    onComplete: () => {
                        modal.classList.remove('active');
                        // Clear GSAP inline styles + re-enable CSS fallback animation
                        gsap.set(content, { clearProps: 'all' });
                        gsap.set(modal, { clearProps: 'all' });
                        modal.style.animation = '';
                        content.style.animation = '';
                        oldFormEls.forEach(el => gsap.set(el, { clearProps: 'all' }));
                        // 恢复背景光球
                        if (window.resumeBlobBreathing) window.resumeBlobBreathing();
                    }
                });
                tl.to(content, {
                    y: 12, opacity: 0,
                    duration: 0.18, ease: 'power2.in'
                }, 0);
                tl.to(modal, {
                    opacity: 0,
                    duration: 0.18,
                    ease: 'power2.in'
                }, 0.02);
            }
        };
    }

    // Call synchronously — defer()/requestIdleCallback may not fire reliably on mobile
    try {
        setupModalAnimations();
        window._gsapAuthModalReady = true;  // ★ 标记 GSAP 版本已就绪，pages.js 不再覆盖
    } catch (e) { console.error('[motion] setupModalAnimations failed:', e); }

    // =========================================
    // Gauge ring animation (monitor page)
    // =========================================
    function setupGaugeAnimations() {
        const gauges = document.querySelectorAll('.gauge-fill');
        if (!gauges.length) return;

        const circumference = 2 * Math.PI * 52;

        const gaugeObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting && !entry.target.dataset.animated) {
                    entry.target.dataset.animated = 'true';
                    const circle = entry.target;
                    const targetOffset = parseFloat(getComputedStyle(circle).strokeDashoffset) || circumference;
                    gsap.fromTo(circle,
                        { strokeDashoffset: circumference },
                        { strokeDashoffset: targetOffset, duration: 1.4, ease: 'power2.out', delay: 0.15 }
                    );
                    gaugeObserver.unobserve(circle);
                }
            });
        }, { threshold: 0.3 });

        gauges.forEach(g => gaugeObserver.observe(g));
    }

    defer(setupGaugeAnimations);

    // =========================================
    // Button press micro-interactions
    // (fixed: track pressed button, don't querySelectorAll on mouseup)
    // =========================================
    function setupButtonEffects() {
        const btnSelector = '.btn, .toolbar-btn, .teach-connect-btn, .auth-btn, .contact-link';
        let pressedBtn = null;

        // Use CSS class toggle instead of GSAP scale to avoid _parseTransform overhead
        document.addEventListener('mousedown', (e) => {
            const btn = e.target.closest(btnSelector);
            if (!btn) return;
            pressedBtn = btn;
            btn.classList.add('btn-pressed');
        }, { passive: true });

        document.addEventListener('mouseup', () => {
            if (pressedBtn) {
                pressedBtn.classList.remove('btn-pressed');
                pressedBtn.classList.add('btn-released');
                const ref = pressedBtn;
                // Remove the bounce class after transition completes
                setTimeout(() => ref.classList.remove('btn-released'), 400);
                pressedBtn = null;
            }
        }, { passive: true });
    }

    defer(setupButtonEffects);

    // =========================================
    // Input focus glow animation
    // Uses CSS transitions instead of GSAP to avoid input lag
    // =========================================
    function setupInputEffects() {
        // No-op: input focus glow is now handled purely via CSS
        // (.form-group input:focus already has box-shadow transition)
        // Removing GSAP from input events eliminates typing lag
    }

    defer(setupInputEffects);

    // =========================================
    // Nav link hover lift
    // =========================================
    function setupNavHover() {
        // Use CSS transitions instead of GSAP to reduce JS overhead
        // .nav-page-link already has transition support in CSS
        document.querySelectorAll('.nav-page-link').forEach(link => {
            link.classList.add('nav-hover-lift');
        });
    }

    defer(setupNavHover);

    // =========================================
    // Touch swipe navigation for mobile (v5 - Final Fix)
    // =========================================
    const pageOrder = ['blog', 'teach', 'schedule', 'wall', 'yiban', 'cloud', 'postprocess', 'monitor', 'zectrix', 'about'];

    function setupTouchSwipe() {
        let startX = 0, startY = 0;
        let dirLocked = null;     // 'h' | 'v' | null
        let dragging = false;     // 是否已经接管DOM，正在进行切页拖拽
        let isRubber = false;     // 是否处于边缘回弹状态

        // 临时状态引用
        let curPage = null;
        let nxtPage = null;
        let savedScrollY = 0;
        let dragDir = null;       // 'left' | 'right' based on initial intent
        let velocityTracker = [];

        // 配置参数
        const LOCK_THRESHOLD = 8;       // 手指移动多少像素后锁定方向
        const RUBBER_FACTOR = 0.25;     // 边缘阻尼
        const SNAP_RATIO = 0.22;        // 划过屏幕 22% 即可切换
        const VELOCITY_THRESHOLD = 0.35; // 快速滑动阈值 (px/ms)

        function shouldIgnore(e) {
            // ★ 输入框/文本域不再排除 —— 允许在其上发起横向滑动切页
            //    方向锁定机制会确保纵向滚动/输入不受影响
            // 特定内部如表格、地图等可能需要横滑的组件
            if (e.target.closest('.schedule-table-wrapper, .nas-table-wrapper, .grades-table-wrapper, .grades-container, .semester-tabs-wrapper, .schedule-container, #teach-result')) return true;
            // 模态框
            if (e.target.closest('.modal, .blog-article-overlay, #blog-editor-modal, #wall-expand-overlay, .post-modal-overlay, .auth-modal, .profile-overlay')) return true;
            // 导航菜单展开时
            if (e.target.closest('.nav-menu.active')) return true;
            return false;
        }

        function resetGlobalState() {
            // NOTE: html scroll lock is NOT released here —
            // it's released in the GSAP animation onComplete callbacks
            // to prevent a visual jump during the slide-out/revert animation.
            document.body.classList.remove('swiping-active');
            curPage = null;
            nxtPage = null;
            dragging = false; 
            isRubber = false;
            dirLocked = null;
            startX = 0;
            startY = 0;
        }

        /** Unlock the body scroll-lock set by preparePages/rubber */
        function unlockBodyScroll() {
            document.body.style.position = '';
            document.body.style.top = '';
            document.body.style.left = '';
            document.body.style.right = '';
            document.body.style.width = '';
        }

        function restorePageStyle(p, clearTransform = true) {
            if (!p) return;
            if (clearTransform) {
                p.style.transform = '';
            }
            p.style.position = '';
            p.style.top = '';
            p.style.left = '';
            p.style.width = '';
            p.style.zIndex = '';
            p.style.willChange = '';
            p.style.overflow = '';  // ★ 添加：清理 overflow
            gsap.set(p, { clearProps: 'all' });
        }

        // 准备切页 DOM 状态
        function preparePages(dx) {
            const curIdx = pageOrder.indexOf(currentPageName);
            // dx < 0 means finger moves left, content moves left, brings NEXT page
            const offset = (dx < 0) ? 1 : -1;
            const nxtIdx = curIdx + offset;

            // 越界检查 -> 触发橡皮筋
            if (nxtIdx < 0 || nxtIdx >= pageOrder.length) return false;

            const targetName = pageOrder[nxtIdx];
            const cp = document.getElementById(currentPageName + '-page');
            const np = document.getElementById(targetName + '-page');

            if (!cp || !np) return false;

            dragDir = (dx < 0) ? 'left' : 'right';
            curPage = cp;
            nxtPage = np;
            savedScrollY = window.scrollY || document.documentElement.scrollTop;

            // ★ FIX: 先冻结文档滚动，再切 fixed 定位
            //    使用 body scroll-lock（保持 html 不变）
            document.body.classList.add('swiping-active');
            document.body.style.position = 'fixed';
            document.body.style.top = `-${savedScrollY}px`;
            document.body.style.left = '0';
            document.body.style.right = '0';
            document.body.style.width = '100%';

            // 1. 冻结 Current Page
            //    ★ 关键修复：curPage 不设置 position:fixed，保持原有定位（跟随 body 偏移）
            //       只用 transform 做横滑动画，避免 fixed 定位导致的视口对齐跳变
            curPage.style.zIndex = '2';
            curPage.style.willChange = 'transform';
            // 初始位置：原地（transform:none 或已有的 transform）

            // 2. 准备 Next Page
            morphBlobsForPage(targetName); // 背景变形
            
            // 收集动画元素
            const { allMo } = getPageElements(np);
            const dynPanels = np.querySelectorAll('.teach-result-panel');
            const allAnim = [...allMo];
            dynPanels.forEach(el => { if(el.style.display !== 'none') allAnim.push(el); });
            
            // 重置动画状态
            allAnim.forEach(el => el.dataset.revealed = 'true');
            gsap.killTweensOf(allAnim);
            const entX = (dragDir === 'left') ? 40 : -40; // 简单的入场位移
            gsap.set(allAnim, { opacity: 0, x: entX });
            np._swipeAnimatable = allAnim;

            // 设置 Next Page 初始位置
            np.classList.add('active');
            // ★ 强制重置 nxtPage 的滚动位置为0（避免保留之前的滚动状态）
            np.scrollTop = 0;
            // ★ 确保清除之前可能残留的 transform（比如上次作为 curPage 被滑走时的 transform）
            gsap.set(np, { clearProps: 'transform' });
            np.style.transform = '';
            
            // ★ 关键修复：保存 nxtPage 的原始 offsetTop（navbar 下方的距离）
            const npOriginalOffsetTop = np.offsetTop;
            
            // ★ nxtPage 用 absolute 定位，top 设为原始 offsetTop 保持自然位置
            //    body 已经 fixed + top=-savedScrollY，nxtPage 用 absolute + top=offsetTop
            np.style.position = 'absolute';
            np.style.top = `${npOriginalOffsetTop}px`;  // ★ 保持原始 DOM 位置
            np.style.left = '0';
            np.style.width = '100%';
            np.style.zIndex = '3';
            np.style.overflow = 'hidden';
            np.style.willChange = 'transform';

            resumePageAnimations(np);

            const vw = window.innerWidth;
            const startXPos = (dragDir === 'left') ? vw : -vw;
            np.style.transform = `translate3d(${startXPos}px,0,0)`;
            
            return true;
        }

        // 结束逻辑
        function finishDrag(velocity, dx) {
            const vw = window.innerWidth;
            
            // 成功判定的方向必须和初始拖拽方向一致
            // dragDir='left' (finger left) means dx must be < 0
            const isDirMatch = (dragDir === 'left' && dx < 0) || (dragDir === 'right' && dx > 0);
            
            // 判定是否切换
            const shouldSwitch = dragging && isDirMatch && 
                (Math.abs(dx) > vw * SNAP_RATIO || Math.abs(velocity) > VELOCITY_THRESHOLD);

            const _cur = curPage;
            const _nxt = nxtPage;
            
            // 因为动画是异步的，必须闭包保存引用
            const _nxtNameStr = (_nxt) ? _nxt.id.replace('-page','') : '';
            const _savedScroll = savedScrollY;

            if (shouldSwitch && _cur && _nxt) {
                // ---> SWICH SUCCESS
                const nxtDestX = 0;
                const curDestX = (dragDir === 'left') ? -vw : vw;

                // 计算剩余距离的过渡时间
                const remaining = vw - Math.abs(dx);
                const safeVel = Math.max(Math.abs(velocity), 0.5); // px/ms
                const dur = Math.min(0.38, Math.max(0.18, remaining / (safeVel * 1000)));

                // 闭包捕获拖拽方向
                const _dragDir = dragDir;

                // 动画 Current
                gsap.to(_cur, {
                    x: curDestX,
                    duration: dur,
                    ease: 'power3.out',
                    onComplete: () => {
                        _cur.classList.remove('active');
                        restorePageStyle(_cur);
                        pausePageAnimations(_cur);
                    }
                });

                // 动画 Next
                gsap.to(_nxt, {
                    x: nxtDestX,
                    duration: dur,
                    ease: 'power3.out',
                    onComplete: () => {
                        restorePageStyle(_nxt);
                        
                        // ★ 先解除 body 滚动锁，再恢复正常滚动
                        unlockBodyScroll();
                        
                        // 内容入场 — 使用 modern.js 的弹性入场系统（如果可用）
                        const dir = (_dragDir === 'left') ? 'left' : 'right';
                        if (window._gsapElementEntrance) {
                            window._gsapElementEntrance(_nxt, dir);
                        } else if (_nxt._swipeAnimatable && _nxt._swipeAnimatable.length) {
                            gsap.to(_nxt._swipeAnimatable, {
                                opacity: 1, x: 0,
                                duration: 0.35, ease: 'power2.out',
                                stagger: 0.03
                            });
                        }

                        // 系统状态更新
                        currentPageName = _nxtNameStr;
                        if (window.updatePageIndicator) window.updatePageIndicator(_nxtNameStr);
                        document.querySelectorAll('.nav-page-link').forEach(link => {
                            link.classList.remove('active');
                            if (link.getAttribute('data-page') === _nxtNameStr) link.classList.add('active');
                        });

                        // ★ 触发页面切换后钩子（Monitor 轮询、NAS 加载等）
                        if (typeof window._onPageSwitch === 'function') {
                            window._onPageSwitch(_nxtNameStr);
                        }
                        
                        // 滚动归零（html 锁已在 resetGlobalState 中解除）
                        document.documentElement.scrollTop = 0;
                        document.body.scrollTop = 0;
                        
                        // 清理
                        delete _nxt._swipeAnimatable;
                    }
                });

            } else {
                // ---> REVERT / CANCEL / RUBBER BACK
                // Case A: Dragging cancelled
                if (dragging && _cur && _nxt) {
                    const nxtResetX = (dragDir === 'left') ? vw : -vw;
                    
                    gsap.to(_cur, {
                        x: 0, duration: 0.3, ease: 'power3.out',
                        onComplete: () => {
                            restorePageStyle(_cur);
                            // ★ 解除 body 锁定并恢复滚动位置
                            unlockBodyScroll();
                            window.scrollTo(0, _savedScroll);
                        }
                    });
                    
                    gsap.to(_nxt, {
                        x: nxtResetX, duration: 0.3, ease: 'power3.out',
                        onComplete: () => {
                            _nxt.classList.remove('active');
                            restorePageStyle(_nxt);
                            pausePageAnimations(_nxt);
                            // Blob revert
                            morphBlobsForPage(currentPageName);
                        }
                    });
                }
                // Case B: Pure rubber band (no nxt page)
                else if (isRubber && curPage) {
                    const _rubberScroll = _savedScroll;
                    const _rubberPage = curPage; // capture before resetGlobalState nullifies
                    gsap.to(_rubberPage, {
                        x: 0, duration: 0.4, ease: 'elastic.out(1, 0.6)',
                        onComplete: () => {
                             restorePageStyle(_rubberPage, false);
                             _rubberPage.style.transform = '';
                             // ★ 解除 body 锁定并恢复滚动
                             unlockBodyScroll();
                             window.scrollTo(0, _rubberScroll);
                        }
                    });
                }
            }
            
            // 立即清理 Flag，动画还在跑没关系，只要引用被闭包捕获了
            resetGlobalState();
            
            // 安全兜底：如果 500ms 后 body 仍被锁定，强制解锁
            // 防止 GSAP onComplete 因某种原因未触发导致页面卡死
            setTimeout(() => {
                if (document.body.style.position === 'fixed') {
                    console.warn('[motion] Safety: force-unlocking body scroll lock');
                    unlockBodyScroll();
                }
            }, 500);
        }

        // =================================================================
        //  V5 Ultimate Event Listeners (Correcting browser behavior)
        // =================================================================
        
        // 1. Touch Start
        document.addEventListener('touchstart', (e) => {
            if (!isMobile() || isTransitioning) return;
            if (shouldIgnore(e)) return;

            // 记录初始点
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            
            // 重置状态
            dirLocked = null;
            dragging = false; 
            isRubber = false;
            velocityTracker = [{x: startX, t: Date.now()}];
        }, { passive: false }); // Explicitly non-passive to allow future prevention if needed

        // 2. Touch Move (The most critical part)
        document.addEventListener('touchmove', (e) => {
            if (!isMobile() || !startX) return;

            const cx = e.touches[0].clientX;
            const cy = e.touches[0].clientY;
            const dx = cx - startX;
            const dy = cy - startY;
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);

            // A. 方向锁定逻辑
            if (!dirLocked) {
                // 只有移动超过阈值才锁定，避免过于灵敏
                if (absDx > LOCK_THRESHOLD || absDy > LOCK_THRESHOLD) {
                    if (absDx > absDy) {
                        // 水平移动 -> 判定为 Swipe
                        dirLocked = 'h';
                        // ★★★ 核心修复：立即阻止浏览器默认行为（前进后退/滚动）
                        if (e.cancelable) e.preventDefault();
                        // ★ 如果滑动起源于输入框，取消焦点以收起键盘
                        if (document.activeElement && document.activeElement.matches('input, textarea, select')) {
                            document.activeElement.blur();
                        }
                    } else {
                        // 垂直移动 -> 判定为 Scroll
                        dirLocked = 'v';
                        // 不阻止，让浏览器滚
                        return;
                    }
                } else {
                    // 未达到阈值前
                    // 为了防止浏览器在这个微小间隙里仍然触发了滚动锁定，
                    // 理论上这里如果 return，浏览器可能会接管。
                    // 但是如果这里 preventDefault，垂直像滚动会很难受。
                    // 这里的取舍：Chrome 移动端通常允许一定阈值。
                    // 保持不做处理，只等阈值。
                    return;
                }
            }

            // B. 已锁定垂直 -> 退出，啥都不干
            if (dirLocked === 'v') return;

            // C. 已锁定水平 -> 强力接管
            if (dirLocked === 'h') {
                if (e.cancelable) e.preventDefault(); // 再次确保阻止
                // swiping-active 已在 preparePages / rubber 启动时添加

                // 更新速度
                velocityTracker.push({ x: cx, t: Date.now() });
                if (velocityTracker.length > 5) velocityTracker.shift();

                // D. 状态机流转
                if (!dragging && !isRubber) {
                    // 尝试初始化拖拽
                    if (preparePages(dx)) {
                        dragging = true;
                    } else {
                        // 准备失败（无下一页）-> 启动橡皮筋
                        isRubber = true;
                        savedScrollY = window.scrollY || document.documentElement.scrollTop;
                        // 橡皮筋也需要冻结滚动
                        document.body.classList.add('swiping-active');
                        document.body.style.position = 'fixed';
                        document.body.style.top = `-${savedScrollY}px`;
                        document.body.style.left = '0';
                        document.body.style.right = '0';
                        document.body.style.width = '100%';
                        // 橡皮筋也需要 curPage 引用
                        curPage = document.getElementById(currentPageName + '-page');
                    }
                }

                // E. 执行位移更新
                if (dragging && curPage && nxtPage) {
                    const vw = window.innerWidth;
                    // 跟随手指
                    curPage.style.transform = `translate3d(${dx}px, 0, 0)`;
                    const startXPos = (dragDir === 'left') ? vw : -vw;
                    nxtPage.style.transform = `translate3d(${startXPos + dx}px, 0, 0)`;
                } else if (isRubber && curPage) {
                    // 阻尼位移
                    curPage.style.transform = `translate3d(${dx * RUBBER_FACTOR}px, 0, 0)`;
                }
            }

        }, { passive: false }); // ★★★ 必须是 false 才能 preventDefault

        // 3. Touch End / Cancel
        document.addEventListener('touchend', (e) => {
            if (!startX || dirLocked === 'v') {
                // 没开始或者垂直滚动中，直接重置
                 startX = 0; 
                 return;
            }

            const cx = e.changedTouches[0].clientX;
            const dx = cx - startX;
            
            // 计算最终速度
            let v = 0;
            if (velocityTracker.length >= 2) {
                const first = velocityTracker[0];
                const last = velocityTracker[velocityTracker.length - 1];
                const timeDiff = last.t - first.t;
                if (timeDiff > 0) v = (last.x - first.x) / timeDiff;
            }

            finishDrag(v, dx);
        }, { passive: false });

        document.addEventListener('touchcancel', (e) => {
            finishDrag(0, 0);
        }, { passive: false });
    }

    // 横向滑动切换页面动画 (from page-indicator taps on mobile)
    function swipeToPage(pageName, direction) {
        if (isTransitioning || pageName === currentPageName) return;

        // If VT-powered motionSwitchPage is available (via modern.js), delegate to it
        // This gives us VT slide + GSAP element entrance for page indicator taps too
        if (typeof window.motionSwitchPage === 'function') {
            // motionSwitchPage handles its own isTransitioning guard
            window.motionSwitchPage(pageName);
            // Update nav links
            document.querySelectorAll('.nav-page-link').forEach(link => {
                link.classList.remove('active');
                if (link.getAttribute('data-page') === pageName) link.classList.add('active');
            });
            return;
        }

        isTransitioning = true;

        // 安全超时：防止 GSAP onComplete 未触发导致卡死
        const safetyTimer = setTimeout(() => {
            if (isTransitioning) {
                console.warn('[motion] swipeToPage safety reset');
                isTransitioning = false;
            }
        }, 3000);

        const currentPage = document.getElementById(`${currentPageName}-page`);
        const nextPage = document.getElementById(`${pageName}-page`);

        if (!nextPage) {
            isTransitioning = false;
            return;
        }

        morphBlobsForPage(pageName);

        // 清除旧页面缓存（支持动态 .mo 元素）
        if (currentPage) pageElementCache.delete(currentPage);

        const slideOut = direction === 'left' ? '-100%' : '100%';
        const slideIn = direction === 'left' ? '100%' : '-100%';

        // ★ 核心：两个页面都用 position:fixed 脱离文档流
        //   这样它们在同一平面上重叠，可以平行横飞。
        //   否则 position:relative 会纵向堆叠，新页面被推到视口外。
        const scrollY = window.scrollY || document.documentElement.scrollTop;

        // 冻结当前页 — 保持用户当前看到的视觉位置（仅冻结，不做纵向移动）
        if (currentPage) {
            currentPage.style.position = 'fixed';
            currentPage.style.top = '0';  // 始终在顶部，不做纵向偏移
            currentPage.style.left = '0';
            currentPage.style.right = '0';
            currentPage.style.width = '100%';
            currentPage.style.zIndex = '2';
        }

        // 归零滚动
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;

        // 准备新页面内容
        const { allMo } = getPageElements(nextPage);
        const dynamicPanels = nextPage.querySelectorAll('.teach-result-panel');
        const visibleDynamic = [];
        dynamicPanels.forEach(el => {
            if (el.style.display !== 'none') visibleDynamic.push(el);
        });
        const allAnimatable = [...allMo, ...visibleDynamic];
        allAnimatable.forEach(el => { el.dataset.revealed = 'true'; });
        gsap.killTweensOf(allAnimatable);
        gsap.set(allAnimatable, { opacity: 0, y: 0, x: 0 });

        // 新页面也用 fixed 定位，与旧页同层
        nextPage.classList.add('active');
        resumePageAnimations(nextPage);
        nextPage.style.position = 'fixed';
        nextPage.style.top = '0';
        nextPage.style.left = '0';
        nextPage.style.right = '0';
        nextPage.style.width = '100%';
        nextPage.style.zIndex = '3';
        nextPage.style.overflow = 'hidden';
        gsap.set(nextPage, { x: slideIn });

        // 两个页面同时横飞
        const dur = 0.38;

        if (currentPage) {
            gsap.to(currentPage, {
                opacity: 0,  // 仅做横向渐退+透明度
                x: slideOut,
                duration: dur,
                ease: 'power2.inOut',
                onComplete: () => {
                    currentPage.classList.remove('active');
                    currentPage.style.cssText = '';
                    gsap.set(currentPage, { clearProps: 'all' });
                    pausePageAnimations(currentPage);
                }
            });
        }

        gsap.to(nextPage, {
            x: 0,
            duration: dur,
            ease: 'power2.inOut',
            onComplete: () => {
                // 恢复新页面正常定位
                nextPage.style.cssText = '';
                gsap.set(nextPage, { clearProps: 'all' });

                // 内容飞入 — 总时长恒定，不因元素数量变化
                if (allAnimatable.length) {
                    const enterDir = direction === 'left' ? 40 : -40;
                    const totalStagger = Math.min(allAnimatable.length * 0.02, 0.15);
                    gsap.set(allAnimatable, { opacity: 0, x: enterDir });
                    gsap.to(allAnimatable, {
                        opacity: 1, x: 0,
                        duration: 0.35,
                        ease: 'power2.out',
                        stagger: totalStagger / Math.max(allAnimatable.length - 1, 1),
                        overwrite: 'auto',
                        onComplete: () => {
                            allAnimatable.forEach(el => { el.style.willChange = 'auto'; });
                        }
                    });
                }

                currentPageName = pageName;
                if (window.updatePageIndicator) window.updatePageIndicator(pageName);
                clearTimeout(safetyTimer);
                setTimeout(() => { isTransitioning = false; }, 150);
            }
        });
    }

    // Call synchronously — critical for mobile interaction
    try { setupTouchSwipe(); } catch (e) { console.error('[motion] setupTouchSwipe failed:', e); }

    // =========================================
    // Mobile page indicator (bottom pill bar)
    // =========================================
    function setupPageIndicator() {
        if (!isMobile()) return;

        // 创建指示器 DOM
        const indicator = document.createElement('div');
        indicator.className = 'page-indicator';
        indicator.innerHTML = `
            <div class="page-indicator-track">
                ${pageOrder.map((name, i) => `
                    <div class="page-dot${name === currentPageName ? ' active' : ''}" data-page="${name}">
                        <span class="dot-glow"></span>
                    </div>
                `).join('')}
            </div>
        `;
        document.body.appendChild(indicator);

        const dots = indicator.querySelectorAll('.page-dot');

        // 点击指示点切换页面 — 使用 VT 滑动动画
        dots.forEach(dot => {
            dot.addEventListener('click', () => {
                const target = dot.dataset.page;
                if (target === currentPageName || isTransitioning) return;
                const curIdx = pageOrder.indexOf(currentPageName);
                const targetIdx = pageOrder.indexOf(target);
                const dir = targetIdx > curIdx ? 'left' : 'right';
                // 走 motionSwitchPage 默认路径（移动端使用 VT 滑动）
                window.motionSwitchPage(target);
                document.querySelectorAll('.nav-page-link').forEach(link => {
                    link.classList.remove('active');
                    if (link.getAttribute('data-page') === target) link.classList.add('active');
                });
            });
        });

        // 更新指示器 API
        window.updatePageIndicator = function (pageName) {
            dots.forEach(d => d.classList.toggle('active', d.dataset.page === pageName));
        };

        // ── 滚动隐藏/显示逻辑 ──
        let indicatorVisible = true;
        let lastScrollY = window.scrollY;
        let scrollTicking = false;

        function showIndicator() {
            if (indicatorVisible) return;
            indicatorVisible = true;
            gsap.to(indicator, {
                y: 0,
                duration: 0.5,
                ease: 'elastic.out(1, 0.65)',
                overwrite: 'auto'
            });
        }

        function hideIndicator() {
            if (!indicatorVisible) return;
            indicatorVisible = false;
            gsap.to(indicator, {
                y: 80,
                duration: 0.35,
                ease: 'power3.in',
                overwrite: 'auto'
            });
        }

        window.addEventListener('scroll', () => {
            if (scrollTicking) return;
            scrollTicking = true;
            requestAnimationFrame(() => {
                const sy = window.scrollY;
                const delta = sy - lastScrollY;
                if (delta > 8) {
                    // 向下滚动 → 隐藏
                    hideIndicator();
                } else if (delta < -5) {
                    // 向上滚动 → 显示
                    showIndicator();
                }
                lastScrollY = sy;
                scrollTicking = false;
            });
        }, { passive: true });

        // 左右滑动时也显示
        const origSwipeToPage = swipeToPage;
        // 用 event 的方式在 swipeToPage 被调用前显示
        document.addEventListener('touchmove', () => {
            if (!indicatorVisible) showIndicator();
        }, { passive: true });

        // 同步来自 pages.js 的 switchPage 调用
        const origMotionSwitch = window.motionSwitchPage;
        window.motionSwitchPage = async function (pageName, options) {
            await origMotionSwitch(pageName, options);
            if (window.updatePageIndicator) window.updatePageIndicator(pageName);
            showIndicator();
        };
    }

    // 在窗口 resize 时也检查指示器
    let indicatorSetup = false;
    function checkIndicator() {
        if (isMobile() && !indicatorSetup) {
            indicatorSetup = true;
            setupPageIndicator();
        }
    }
    checkIndicator();  // Call synchronously for mobile
    window.addEventListener('resize', () => {
        if (!indicatorSetup) checkIndicator();
        const ind = document.querySelector('.page-indicator');
        if (ind) ind.style.display = isMobile() ? '' : 'none';
    });

    console.log('[motion] GSAP animation system initialized');
})();
