(() => {
  // ../../../Personal-Website-main/frontend/js/motion.js
  (function() {
    "use strict";
    const supportsHDR = window.matchMedia("(dynamic-range: high)").matches;
    if (supportsHDR) {
      document.documentElement.classList.add("hdr-display");
      console.log("[motion] HDR display detected - enhanced highlights enabled");
    }
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      document.querySelectorAll(".mo").forEach((el) => {
        el.style.opacity = "1";
        el.style.transform = "none";
      });
      return;
    }
    if (typeof gsap === "undefined") {
      console.warn("[motion] GSAP not loaded, falling back");
      document.querySelectorAll(".mo").forEach((el) => {
        el.style.opacity = "1";
        el.style.transform = "none";
      });
      return;
    }
    gsap.defaults({ ease: "power3.out", duration: 0.6 });
    const defer = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 200 }) : (fn) => setTimeout(fn, 80);
    let _isDarkBg = document.body.classList.contains("dark-theme");
    function morphBlobsForPage(pageName) {
      if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
        window.NeuronGPUBridge.morphBlobsForPage(pageName);
      }
    }
    window.pauseBlobBreathing = function() {
      if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
        window.NeuronGPUBridge.pause();
      }
    };
    window.resumeBlobBreathing = function() {
      if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
        window.NeuronGPUBridge.resume();
      }
    };
    if (_isDarkBg) {
      if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
        window.NeuronGPUBridge.setDarkMode(true);
      }
    }
    window.transitionBackground = function(toDark) {
      if (toDark === _isDarkBg) return;
      _isDarkBg = toDark;
      if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
        window.NeuronGPUBridge.setDarkMode(toDark);
      }
    };
    const pageElementCache = /* @__PURE__ */ new Map();
    window._invalidatePageElementCache = function(pageId) {
      const el = pageId ? document.getElementById(pageId) : null;
      if (el) pageElementCache.delete(el);
      else pageElementCache.clear();
    };
    function getPageElements(page) {
      if (pageElementCache.has(page)) return pageElementCache.get(page);
      const allMo = page.querySelectorAll(".mo");
      const titles = [], subtitles = [], descriptions = [], buttons = [];
      const cards = [], panels = [], others = [];
      allMo.forEach((el) => {
        const cl = el.classList;
        if (cl.contains("hero-title") || cl.contains("section-title")) titles.push(el);
        else if (cl.contains("hero-subtitle") || cl.contains("section-subtitle")) subtitles.push(el);
        else if (cl.contains("hero-description")) descriptions.push(el);
        else if (cl.contains("hero-buttons")) buttons.push(el);
        else if (cl.contains("blog-card") || cl.contains("skill-card") || cl.contains("project-card")) cards.push(el);
        else if (cl.contains("teach-login-panel") || cl.contains("teach-toolbar") || cl.contains("teach-placeholder") || cl.contains("teach-topbar")) panels.push(el);
        else others.push(el);
      });
      const result = { allMo, titles, subtitles, descriptions, buttons, cards, panels, others };
      pageElementCache.set(page, result);
      return result;
    }
    function animatePageIn(page) {
      const { allMo, titles, subtitles, descriptions, buttons, cards, panels, others } = getPageElements(page);
      const dynamicPanels = page.querySelectorAll(".teach-result-panel");
      const visibleDynamic = [];
      dynamicPanels.forEach((el) => {
        if (el.style.display !== "none") visibleDynamic.push(el);
      });
      const allAnimatable = [...allMo, ...visibleDynamic];
      if (!allAnimatable.length) return;
      allAnimatable.forEach((el) => {
        el.style.willChange = "transform, opacity";
      });
      gsap.set(allAnimatable, { opacity: 0, y: 30 });
      const tl = gsap.timeline();
      if (titles.length) {
        tl.to(titles, {
          opacity: 1,
          y: 0,
          duration: 0.75,
          ease: "elastic.out(1, 0.78)",
          stagger: 0.06
        }, 0);
      }
      if (subtitles.length) {
        tl.to(subtitles, {
          opacity: 1,
          y: 0,
          duration: 0.55,
          ease: "back.out(1.3)",
          stagger: 0.04
        }, 0.1);
      }
      if (descriptions.length) {
        tl.to(descriptions, {
          opacity: 1,
          y: 0,
          duration: 0.5,
          ease: "back.out(1.1)"
        }, 0.18);
      }
      if (buttons.length) {
        gsap.set(buttons, { opacity: 0, y: 20, scale: 0.92 });
        tl.to(buttons, {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.55,
          ease: "elastic.out(1, 0.65)",
          stagger: 0.05
        }, 0.25);
      }
      if (cards.length) {
        gsap.set(cards, { opacity: 0, y: 40 });
        tl.to(cards, {
          opacity: 1,
          y: 0,
          duration: 0.6,
          ease: "back.out(1.4)",
          stagger: 0.07
        }, 0.15);
      }
      const allPanels = [...panels, ...visibleDynamic];
      if (allPanels.length) {
        tl.to(allPanels, {
          opacity: 1,
          y: 0,
          duration: 0.45,
          ease: "power2.out",
          stagger: 0.08
        }, 0.05);
      }
      if (others.length) {
        tl.to(others, {
          opacity: 1,
          y: 0,
          duration: 0.45,
          ease: "power2.out",
          stagger: 0.04
        }, 0.12);
      }
      tl.call(() => {
        allAnimatable.forEach((el) => {
          el.style.willChange = "auto";
        });
      });
      return tl;
    }
    function animatePageOut(page) {
      return new Promise((resolve) => {
        const moElements = page.querySelectorAll(".mo");
        const dynamicEls = page.querySelectorAll(".teach-result-panel");
        const all = [...moElements];
        dynamicEls.forEach((el) => {
          if (el.style.display !== "none") all.push(el);
        });
        if (!all.length) {
          resolve();
          return;
        }
        all.forEach((el) => {
          el.style.willChange = "transform, opacity";
        });
        gsap.killTweensOf(all);
        gsap.to(all, {
          opacity: 0,
          y: -18,
          duration: 0.22,
          ease: "power2.in",
          stagger: 0.018,
          overwrite: "auto",
          onComplete: resolve
        });
      });
    }
    let isTransitioning = false;
    let currentPageName = "blog";
    window.motionSwitchPage = async function(pageName) {
      if (isTransitioning || pageName === currentPageName) return;
      isTransitioning = true;
      try {
        const currentPage = document.getElementById(`${currentPageName}-page`);
        const nextPage = document.getElementById(`${pageName}-page`);
        if (!nextPage) {
          return;
        }
        morphBlobsForPage(pageName);
        if (currentPage) {
          pageElementCache.delete(currentPage);
          await animatePageOut(currentPage);
          currentPage.classList.remove("active");
        }
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        const { allMo } = getPageElements(nextPage);
        const dynamicPanels = nextPage.querySelectorAll(".teach-result-panel");
        const visibleDynamic = [];
        dynamicPanels.forEach((el) => {
          if (el.style.display !== "none") visibleDynamic.push(el);
        });
        const allAnimatable = [...allMo, ...visibleDynamic];
        gsap.set(allAnimatable, { opacity: 0, y: 30 });
        nextPage.classList.add("active");
        pausePageAnimations(currentPage);
        resumePageAnimations(nextPage);
        await new Promise((r) => requestAnimationFrame(r));
        animatePageIn(nextPage);
        currentPageName = pageName;
        if (typeof window._onPageSwitch === "function") {
          window._onPageSwitch(pageName);
        }
      } finally {
        setTimeout(() => {
          isTransitioning = false;
        }, 300);
      }
    };
    window._motionGetCurrentPage = () => currentPageName;
    window._motionSetCurrentPage = (name) => {
      currentPageName = name;
    };
    window._motionSetTransitioning = (v) => {
      isTransitioning = v;
    };
    function pausePageAnimations(page) {
      if (!page) return;
      const animated = page.querySelectorAll('[style*="animation"], .uptime-dot, .detail-live-dot, .connected-bar-shimmer, .connected-icon, .quick-icon, .peak-toggle');
      animated.forEach((el) => {
        el.style.animationPlayState = "paused";
      });
    }
    function resumePageAnimations(page) {
      if (!page) return;
      const animated = page.querySelectorAll('[style*="animationPlayState"], .uptime-dot, .detail-live-dot, .connected-bar-shimmer, .connected-icon, .quick-icon, .peak-toggle');
      animated.forEach((el) => {
        el.style.animationPlayState = "";
      });
    }
    function optimizeScrollPerformance() {
    }
    defer(optimizeScrollPerformance);
    const isMobile = () => window.innerWidth <= 768;
    function onReady() {
      const navTl = gsap.timeline({ defaults: { ease: "power3.out" } });
      navTl.from(".navbar", { y: -30, opacity: 0, duration: 0.5, clearProps: "transform" }, 0);
      navTl.from(".logo-text", { opacity: 0, duration: 0.5 }, 0.1);
      if (!isMobile()) {
        navTl.from(".nav-page-link", { opacity: 0, y: -8, duration: 0.35, stagger: 0.04, clearProps: "all" }, 0.15);
      }
      navTl.from(".auth-btn, .theme-btn", { opacity: 0, duration: 0.35, stagger: 0.06 }, 0.2);
      const activePage = document.querySelector(".page.active");
      if (activePage) animatePageIn(activePage);
      setTimeout(() => {
        document.querySelectorAll(".hero-blog .hero-text .mo").forEach((el) => {
          const opacity = parseFloat(getComputedStyle(el).opacity);
          if (opacity < 0.1) {
            gsap.set(el, { opacity: 1, y: 0 });
          }
        });
      }, 2e3);
      defer(() => morphBlobsForPage("blog"));
    }
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", onReady);
    } else {
      onReady();
    }
    function setupScrollReveals() {
      if (!("IntersectionObserver" in window)) return;
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !entry.target.dataset.revealed) {
            entry.target.dataset.revealed = "true";
            const el = entry.target;
            gsap.to(el, {
              opacity: 1,
              y: 0,
              duration: 0.5,
              ease: "power2.out"
            });
            observer.unobserve(el);
          }
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -50px 0px" });
      document.querySelectorAll(".mo").forEach((el) => observer.observe(el));
      const origSwitch = window.motionSwitchPage;
      window.motionSwitchPage = async function(pageName) {
        await origSwitch(pageName);
        const page = document.getElementById(`${pageName}-page`);
        if (page) {
          page.querySelectorAll(".mo").forEach((el) => {
            el.dataset.revealed = "true";
          });
        }
      };
    }
    defer(setupScrollReveals);
    let allGlassTiles = [];
    let tilesByPage = /* @__PURE__ */ new Map();
    let tilesOutside = [];
    let lastActivePage = null;
    let cachedRects = /* @__PURE__ */ new WeakMap();
    let rectsDirty = true;
    function setupGlassTiles() {
      const selectors = [
        ".blog-card",
        ".teach-login-panel",
        ".teach-result-panel",
        ".teach-profile-panel",
        ".profile-info-card",
        ".skill-card",
        ".project-card",
        ".quota-item",
        ".nas-table-wrapper",
        ".grades-container",
        ".upload-box",
        ".info-item",
        ".gauge-card",
        ".monitor-detail-card",
        ".monitor-sysinfo",
        ".toolbar-btn",
        ".contact-link",
        ".schedule-header",
        ".monitor-uptime-badge",
        ".wall-tile",
        ".schedule-table-wrapper",
        ".yiban-login-panel",
        ".yiban-recognize-panel",
        ".yiban-action-panel",
        ".yiban-log-panel",
        ".yiban-iframe-panel"
      ];
      allGlassTiles = Array.from(document.querySelectorAll(selectors.join(",")));
      allGlassTiles.forEach((el) => {
        el.classList.add("glass-tile");
        el._glowOn = 0;
      });
      tilesByPage = /* @__PURE__ */ new Map();
      tilesOutside = [];
      allGlassTiles.forEach((el) => {
        const page = el.closest(".page");
        if (page) {
          if (!tilesByPage.has(page)) tilesByPage.set(page, []);
          tilesByPage.get(page).push(el);
        } else {
          tilesOutside.push(el);
        }
      });
      const markDirty = () => {
        rectsDirty = true;
      };
      window.addEventListener("scroll", markDirty, { passive: true, capture: true });
      window.addEventListener("resize", markDirty, { passive: true });
      let _scrolling2 = false;
      let _scrollTimer = 0;
      window.addEventListener("scroll", () => {
        _scrolling2 = true;
        clearTimeout(_scrollTimer);
        _scrollTimer = setTimeout(() => {
          _scrolling2 = false;
        }, 150);
      }, { passive: true });
      let raf = 0, cx = 0, cy = 0;
      let _glowFrameSkip = 0;
      if (matchMedia("(pointer: coarse)").matches) return;
      document.addEventListener("mousemove", (e) => {
        cx = e.clientX;
        cy = e.clientY;
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (++_glowFrameSkip & 1) return;
          updateGlassTilesGlow(cx, cy);
        });
      });
    }
    function refreshRects(tiles) {
      for (let i = 0; i < tiles.length; i++) {
        const r = tiles[i].getBoundingClientRect();
        cachedRects.set(tiles[i], { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height });
      }
    }
    function updateGlowForTile(el, mouseX, mouseY, threshold) {
      const rc = cachedRects.get(el);
      if (!rc) return;
      const isInside = mouseX >= rc.l && mouseX <= rc.r && mouseY >= rc.t && mouseY <= rc.b;
      let newMx, newMy, newGlow, newFill;
      if (isInside) {
        const lx = mouseX - rc.l;
        const rx = rc.r - mouseX;
        const ty = mouseY - rc.t;
        const by = rc.b - mouseY;
        const nearEdge = Math.min(lx, rx, ty, by);
        const half = Math.min(rc.w, rc.h) * 0.5;
        const ctr = half > 0 ? Math.min(nearEdge / half, 1) : 0;
        newMx = lx | 0;
        newMy = ty | 0;
        newGlow = 0.65 - ctr * 0.35;
        newFill = 0.28 + ctr * 0.52;
      } else {
        const edgeDistX = mouseX < rc.l ? rc.l - mouseX : mouseX > rc.r ? mouseX - rc.r : 0;
        const edgeDistY = mouseY < rc.t ? rc.t - mouseY : mouseY > rc.b ? mouseY - rc.b : 0;
        const edgeDist = Math.sqrt(edgeDistX * edgeDistX + edgeDistY * edgeDistY);
        if (edgeDist < threshold) {
          const t = edgeDist / threshold;
          const easeOut = (1 - t) * (1 - t);
          newMx = Math.max(rc.l, Math.min(mouseX, rc.r)) - rc.l | 0;
          newMy = Math.max(rc.t, Math.min(mouseY, rc.b)) - rc.t | 0;
          newGlow = easeOut * 0.6;
          newFill = easeOut * 0.22;
        } else {
          if (el._glowOn) {
            el.style.setProperty("--glow-opacity", "0");
            el.style.setProperty("--fill-opacity", "0");
            el._glowOn = 0;
            el._lastMx = -1;
          }
          return;
        }
      }
      const dMx = newMx - (el._lastMx || 0);
      const dMy = newMy - (el._lastMy || 0);
      const dGlow = Math.abs(newGlow - (el._lastGlow || 0));
      if (dMx * dMx + dMy * dMy >= 9 || dGlow >= 0.035 || !el._glowOn) {
        el.style.setProperty("--mx", newMx + "px");
        el.style.setProperty("--my", newMy + "px");
        el.style.setProperty("--glow-opacity", newGlow.toFixed(3));
        el.style.setProperty("--fill-opacity", newFill.toFixed(3));
        el._lastMx = newMx;
        el._lastMy = newMy;
        el._lastGlow = newGlow;
        el._glowOn = 1;
      }
    }
    function updateGlassTilesGlow(mouseX, mouseY) {
      if (isTransitioning || document.hidden || _scrolling) return;
      const threshold = 280;
      const activePage = document.querySelector(".page.active");
      if (activePage !== lastActivePage) {
        if (lastActivePage) {
          const old = tilesByPage.get(lastActivePage);
          if (old) for (let i = 0; i < old.length; i++) {
            if (old[i]._glowOn) {
              old[i].style.setProperty("--glow-opacity", "0");
              old[i].style.setProperty("--fill-opacity", "0");
              old[i]._glowOn = 0;
            }
          }
        }
        lastActivePage = activePage;
        rectsDirty = true;
      }
      const tiles = activePage ? tilesByPage.get(activePage) : null;
      if (rectsDirty) {
        if (tiles) refreshRects(tiles);
        if (tilesOutside.length) refreshRects(tilesOutside);
        rectsDirty = false;
      }
      if (tiles) {
        for (let i = 0; i < tiles.length; i++) {
          const rc = cachedRects.get(tiles[i]);
          if (rc && (mouseX < rc.l - threshold || mouseX > rc.r + threshold || mouseY < rc.t - threshold || mouseY > rc.b + threshold)) {
            if (tiles[i]._glowOn) {
              tiles[i].style.setProperty("--glow-opacity", "0");
              tiles[i].style.setProperty("--fill-opacity", "0");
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
        if (rc && (mouseX < rc.l - threshold || mouseX > rc.r + threshold || mouseY < rc.t - threshold || mouseY > rc.b + threshold)) {
          if (tilesOutside[i]._glowOn) {
            tilesOutside[i].style.setProperty("--glow-opacity", "0");
            tilesOutside[i].style.setProperty("--fill-opacity", "0");
            tilesOutside[i]._glowOn = 0;
            tilesOutside[i]._lastMx = -1;
          }
          continue;
        }
        updateGlowForTile(tilesOutside[i], mouseX, mouseY, threshold);
      }
    }
    defer(setupGlassTiles);
    const glassTileSelectors = [
      ".blog-card",
      ".teach-login-panel",
      ".teach-result-panel",
      ".teach-profile-panel",
      ".profile-info-card",
      ".skill-card",
      ".project-card",
      ".quota-item",
      ".nas-table-wrapper",
      ".grades-container",
      ".upload-box",
      ".info-item",
      ".gauge-card",
      ".monitor-detail-card",
      ".monitor-sysinfo",
      ".toolbar-btn",
      ".contact-link",
      ".schedule-header",
      ".monitor-uptime-badge",
      ".wall-tile",
      ".schedule-table-wrapper",
      ".yiban-login-panel",
      ".yiban-recognize-panel",
      ".yiban-action-panel",
      ".yiban-log-panel",
      ".yiban-iframe-panel"
    ];
    window.refreshGlassTiles = function() {
      const all = document.querySelectorAll(glassTileSelectors.join(","));
      const existing = new Set(allGlassTiles);
      let added = false;
      all.forEach((el) => {
        if (!existing.has(el)) {
          el.classList.add("glass-tile");
          el._glowOn = 0;
          allGlassTiles.push(el);
          const page = el.closest(".page");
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
    function setupModalAnimations() {
      const modal = document.getElementById("auth-modal");
      if (!modal) return;
      const content = modal.querySelector(".modal-content");
      window.toggleAuthModal = function() {
        const isOpening = !modal.classList.contains("active");
        gsap.killTweensOf(modal);
        gsap.killTweensOf(content);
        const oldFormEls = content.querySelectorAll(".form-group, .btn, .modal-tabs, h2, .auth-form-hint, .auth-status");
        gsap.killTweensOf(oldFormEls);
        if (isOpening) {
          if (window.pauseBlobBreathing) window.pauseBlobBreathing();
          gsap.set(modal, { clearProps: "all" });
          gsap.set(content, { clearProps: "all" });
          oldFormEls.forEach((el) => gsap.set(el, { clearProps: "all" }));
          modal.classList.add("active");
          modal.style.animation = "none";
          content.style.animation = "none";
          const tl = gsap.timeline();
          tl.fromTo(
            modal,
            { opacity: 0 },
            { opacity: 1, duration: 0.2, ease: "power2.out" },
            0
          );
          tl.fromTo(
            content,
            { y: 20, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.3, ease: "power2.out" },
            0.05
          );
          const formEls = content.querySelectorAll(".auth-form.active .form-group, .auth-form.active .btn, .modal-tabs, .auth-form.active h2, .auth-form.active .auth-form-hint, .auth-form.active .auth-status");
          if (formEls.length) {
            gsap.set(formEls, { opacity: 0, y: 8 });
            tl.to(formEls, {
              opacity: 1,
              y: 0,
              duration: 0.25,
              ease: "power2.out",
              stagger: 0.03
            }, 0.15);
          }
        } else {
          const tl = gsap.timeline({
            onComplete: () => {
              modal.classList.remove("active");
              gsap.set(content, { clearProps: "all" });
              gsap.set(modal, { clearProps: "all" });
              modal.style.animation = "";
              content.style.animation = "";
              oldFormEls.forEach((el) => gsap.set(el, { clearProps: "all" }));
              if (window.resumeBlobBreathing) window.resumeBlobBreathing();
            }
          });
          tl.to(content, {
            y: 12,
            opacity: 0,
            duration: 0.18,
            ease: "power2.in"
          }, 0);
          tl.to(modal, {
            opacity: 0,
            duration: 0.18,
            ease: "power2.in"
          }, 0.02);
        }
      };
    }
    try {
      setupModalAnimations();
      window._gsapAuthModalReady = true;
    } catch (e) {
      console.error("[motion] setupModalAnimations failed:", e);
    }
    function setupGaugeAnimations() {
      const gauges = document.querySelectorAll(".gauge-fill");
      if (!gauges.length) return;
      const circumference = 2 * Math.PI * 52;
      const gaugeObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !entry.target.dataset.animated) {
            entry.target.dataset.animated = "true";
            const circle = entry.target;
            const targetOffset = parseFloat(getComputedStyle(circle).strokeDashoffset) || circumference;
            gsap.fromTo(
              circle,
              { strokeDashoffset: circumference },
              { strokeDashoffset: targetOffset, duration: 1.4, ease: "power2.out", delay: 0.15 }
            );
            gaugeObserver.unobserve(circle);
          }
        });
      }, { threshold: 0.3 });
      gauges.forEach((g) => gaugeObserver.observe(g));
    }
    defer(setupGaugeAnimations);
    function setupButtonEffects() {
      const btnSelector = ".btn, .toolbar-btn, .teach-connect-btn, .auth-btn, .contact-link";
      let pressedBtn = null;
      document.addEventListener("mousedown", (e) => {
        const btn = e.target.closest(btnSelector);
        if (!btn) return;
        pressedBtn = btn;
        btn.classList.add("btn-pressed");
      }, { passive: true });
      document.addEventListener("mouseup", () => {
        if (pressedBtn) {
          pressedBtn.classList.remove("btn-pressed");
          pressedBtn.classList.add("btn-released");
          const ref = pressedBtn;
          setTimeout(() => ref.classList.remove("btn-released"), 400);
          pressedBtn = null;
        }
      }, { passive: true });
    }
    defer(setupButtonEffects);
    function setupInputEffects() {
    }
    defer(setupInputEffects);
    function setupNavHover() {
      document.querySelectorAll(".nav-page-link").forEach((link) => {
        link.classList.add("nav-hover-lift");
      });
    }
    defer(setupNavHover);
    const pageOrder = ["wall", "blog", "teach", "yiban", "cloud", "monitor", "about"];
    function setupTouchSwipe() {
      let startX = 0, startY = 0;
      let dirLocked = null;
      let dragging = false;
      let isRubber = false;
      let curPage = null;
      let nxtPage = null;
      let savedScrollY = 0;
      let dragDir = null;
      let velocityTracker = [];
      const LOCK_THRESHOLD = 8;
      const RUBBER_FACTOR = 0.25;
      const SNAP_RATIO = 0.22;
      const VELOCITY_THRESHOLD = 0.35;
      function shouldIgnore(e) {
        if (e.target.closest(".schedule-table-wrapper, .nas-table-wrapper, .grades-table-wrapper, .grades-container, .semester-tabs-wrapper, .schedule-container, #teach-result")) return true;
        if (e.target.closest(".modal, .blog-article-overlay, #blog-editor-modal, #wall-expand-overlay, .post-modal-overlay, .auth-modal, .profile-overlay")) return true;
        if (e.target.closest(".nav-menu.active")) return true;
        return false;
      }
      function resetGlobalState() {
        document.body.classList.remove("swiping-active");
        curPage = null;
        nxtPage = null;
        dragging = false;
        isRubber = false;
        dirLocked = null;
        startX = 0;
        startY = 0;
      }
      function unlockBodyScroll() {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.left = "";
        document.body.style.right = "";
        document.body.style.width = "";
      }
      function restorePageStyle(p, clearTransform = true) {
        if (!p) return;
        if (clearTransform) {
          p.style.transform = "";
        }
        p.style.position = "";
        p.style.top = "";
        p.style.left = "";
        p.style.width = "";
        p.style.zIndex = "";
        p.style.willChange = "";
        p.style.overflow = "";
        gsap.set(p, { clearProps: "all" });
      }
      function preparePages(dx) {
        const curIdx = pageOrder.indexOf(currentPageName);
        const offset = dx < 0 ? 1 : -1;
        const nxtIdx = curIdx + offset;
        if (nxtIdx < 0 || nxtIdx >= pageOrder.length) return false;
        const targetName = pageOrder[nxtIdx];
        const cp = document.getElementById(currentPageName + "-page");
        const np = document.getElementById(targetName + "-page");
        if (!cp || !np) return false;
        dragDir = dx < 0 ? "left" : "right";
        curPage = cp;
        nxtPage = np;
        savedScrollY = window.scrollY || document.documentElement.scrollTop;
        document.body.classList.add("swiping-active");
        document.body.style.position = "fixed";
        document.body.style.top = `-${savedScrollY}px`;
        document.body.style.left = "0";
        document.body.style.right = "0";
        document.body.style.width = "100%";
        curPage.style.zIndex = "2";
        curPage.style.willChange = "transform";
        morphBlobsForPage(targetName);
        const { allMo } = getPageElements(np);
        const dynPanels = np.querySelectorAll(".teach-result-panel");
        const allAnim = [...allMo];
        dynPanels.forEach((el) => {
          if (el.style.display !== "none") allAnim.push(el);
        });
        allAnim.forEach((el) => el.dataset.revealed = "true");
        gsap.killTweensOf(allAnim);
        const entX = dragDir === "left" ? 40 : -40;
        gsap.set(allAnim, { opacity: 0, x: entX });
        np._swipeAnimatable = allAnim;
        np.classList.add("active");
        np.scrollTop = 0;
        gsap.set(np, { clearProps: "transform" });
        np.style.transform = "";
        const npOriginalOffsetTop = np.offsetTop;
        np.style.position = "absolute";
        np.style.top = `${npOriginalOffsetTop}px`;
        np.style.left = "0";
        np.style.width = "100%";
        np.style.zIndex = "3";
        np.style.overflow = "hidden";
        np.style.willChange = "transform";
        resumePageAnimations(np);
        const vw = window.innerWidth;
        const startXPos = dragDir === "left" ? vw : -vw;
        np.style.transform = `translate3d(${startXPos}px,0,0)`;
        return true;
      }
      function finishDrag(velocity, dx) {
        const vw = window.innerWidth;
        const isDirMatch = dragDir === "left" && dx < 0 || dragDir === "right" && dx > 0;
        const shouldSwitch = dragging && isDirMatch && (Math.abs(dx) > vw * SNAP_RATIO || Math.abs(velocity) > VELOCITY_THRESHOLD);
        const _cur = curPage;
        const _nxt = nxtPage;
        const _nxtNameStr = _nxt ? _nxt.id.replace("-page", "") : "";
        const _savedScroll = savedScrollY;
        if (shouldSwitch && _cur && _nxt) {
          const nxtDestX = 0;
          const curDestX = dragDir === "left" ? -vw : vw;
          const remaining = vw - Math.abs(dx);
          const safeVel = Math.max(Math.abs(velocity), 0.5);
          const dur = Math.min(0.38, Math.max(0.18, remaining / (safeVel * 1e3)));
          const _dragDir = dragDir;
          gsap.to(_cur, {
            x: curDestX,
            duration: dur,
            ease: "power3.out",
            onComplete: () => {
              _cur.classList.remove("active");
              restorePageStyle(_cur);
              pausePageAnimations(_cur);
            }
          });
          gsap.to(_nxt, {
            x: nxtDestX,
            duration: dur,
            ease: "power3.out",
            onComplete: () => {
              restorePageStyle(_nxt);
              unlockBodyScroll();
              const dir = _dragDir === "left" ? "left" : "right";
              if (window._gsapElementEntrance) {
                window._gsapElementEntrance(_nxt, dir);
              } else if (_nxt._swipeAnimatable && _nxt._swipeAnimatable.length) {
                gsap.to(_nxt._swipeAnimatable, {
                  opacity: 1,
                  x: 0,
                  duration: 0.35,
                  ease: "power2.out",
                  stagger: 0.03
                });
              }
              currentPageName = _nxtNameStr;
              if (window.updatePageIndicator) window.updatePageIndicator(_nxtNameStr);
              document.querySelectorAll(".nav-page-link").forEach((link) => {
                link.classList.remove("active");
                if (link.getAttribute("data-page") === _nxtNameStr) link.classList.add("active");
              });
              if (typeof window._onPageSwitch === "function") {
                window._onPageSwitch(_nxtNameStr);
              }
              document.documentElement.scrollTop = 0;
              document.body.scrollTop = 0;
              delete _nxt._swipeAnimatable;
            }
          });
        } else {
          if (dragging && _cur && _nxt) {
            const nxtResetX = dragDir === "left" ? vw : -vw;
            gsap.to(_cur, {
              x: 0,
              duration: 0.3,
              ease: "power3.out",
              onComplete: () => {
                restorePageStyle(_cur);
                unlockBodyScroll();
                window.scrollTo(0, _savedScroll);
              }
            });
            gsap.to(_nxt, {
              x: nxtResetX,
              duration: 0.3,
              ease: "power3.out",
              onComplete: () => {
                _nxt.classList.remove("active");
                restorePageStyle(_nxt);
                pausePageAnimations(_nxt);
                morphBlobsForPage(currentPageName);
              }
            });
          } else if (isRubber && curPage) {
            const _rubberScroll = _savedScroll;
            const _rubberPage = curPage;
            gsap.to(_rubberPage, {
              x: 0,
              duration: 0.4,
              ease: "elastic.out(1, 0.6)",
              onComplete: () => {
                restorePageStyle(_rubberPage, false);
                _rubberPage.style.transform = "";
                unlockBodyScroll();
                window.scrollTo(0, _rubberScroll);
              }
            });
          }
        }
        resetGlobalState();
        setTimeout(() => {
          if (document.body.style.position === "fixed") {
            console.warn("[motion] Safety: force-unlocking body scroll lock");
            unlockBodyScroll();
          }
        }, 500);
      }
      document.addEventListener("touchstart", (e) => {
        if (!isMobile() || isTransitioning) return;
        if (shouldIgnore(e)) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        dirLocked = null;
        dragging = false;
        isRubber = false;
        velocityTracker = [{ x: startX, t: Date.now() }];
      }, { passive: false });
      document.addEventListener("touchmove", (e) => {
        if (!isMobile() || !startX) return;
        const cx = e.touches[0].clientX;
        const cy = e.touches[0].clientY;
        const dx = cx - startX;
        const dy = cy - startY;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        if (!dirLocked) {
          if (absDx > LOCK_THRESHOLD || absDy > LOCK_THRESHOLD) {
            if (absDx > absDy) {
              dirLocked = "h";
              if (e.cancelable) e.preventDefault();
              if (document.activeElement && document.activeElement.matches("input, textarea, select")) {
                document.activeElement.blur();
              }
            } else {
              dirLocked = "v";
              return;
            }
          } else {
            return;
          }
        }
        if (dirLocked === "v") return;
        if (dirLocked === "h") {
          if (e.cancelable) e.preventDefault();
          velocityTracker.push({ x: cx, t: Date.now() });
          if (velocityTracker.length > 5) velocityTracker.shift();
          if (!dragging && !isRubber) {
            if (preparePages(dx)) {
              dragging = true;
            } else {
              isRubber = true;
              savedScrollY = window.scrollY || document.documentElement.scrollTop;
              document.body.classList.add("swiping-active");
              document.body.style.position = "fixed";
              document.body.style.top = `-${savedScrollY}px`;
              document.body.style.left = "0";
              document.body.style.right = "0";
              document.body.style.width = "100%";
              curPage = document.getElementById(currentPageName + "-page");
            }
          }
          if (dragging && curPage && nxtPage) {
            const vw = window.innerWidth;
            curPage.style.transform = `translate3d(${dx}px, 0, 0)`;
            const startXPos = dragDir === "left" ? vw : -vw;
            nxtPage.style.transform = `translate3d(${startXPos + dx}px, 0, 0)`;
          } else if (isRubber && curPage) {
            curPage.style.transform = `translate3d(${dx * RUBBER_FACTOR}px, 0, 0)`;
          }
        }
      }, { passive: false });
      document.addEventListener("touchend", (e) => {
        if (!startX || dirLocked === "v") {
          startX = 0;
          return;
        }
        const cx = e.changedTouches[0].clientX;
        const dx = cx - startX;
        let v = 0;
        if (velocityTracker.length >= 2) {
          const first = velocityTracker[0];
          const last = velocityTracker[velocityTracker.length - 1];
          const timeDiff = last.t - first.t;
          if (timeDiff > 0) v = (last.x - first.x) / timeDiff;
        }
        finishDrag(v, dx);
      }, { passive: false });
      document.addEventListener("touchcancel", (e) => {
        finishDrag(0, 0);
      }, { passive: false });
    }
    function swipeToPage(pageName, direction) {
      if (isTransitioning || pageName === currentPageName) return;
      if (typeof window.motionSwitchPage === "function") {
        window.motionSwitchPage(pageName);
        document.querySelectorAll(".nav-page-link").forEach((link) => {
          link.classList.remove("active");
          if (link.getAttribute("data-page") === pageName) link.classList.add("active");
        });
        return;
      }
      isTransitioning = true;
      const safetyTimer = setTimeout(() => {
        if (isTransitioning) {
          console.warn("[motion] swipeToPage safety reset");
          isTransitioning = false;
        }
      }, 3e3);
      const currentPage = document.getElementById(`${currentPageName}-page`);
      const nextPage = document.getElementById(`${pageName}-page`);
      if (!nextPage) {
        isTransitioning = false;
        return;
      }
      morphBlobsForPage(pageName);
      if (currentPage) pageElementCache.delete(currentPage);
      const slideOut = direction === "left" ? "-100%" : "100%";
      const slideIn = direction === "left" ? "100%" : "-100%";
      const scrollY = window.scrollY || document.documentElement.scrollTop;
      if (currentPage) {
        currentPage.style.position = "fixed";
        currentPage.style.top = "0";
        currentPage.style.left = "0";
        currentPage.style.right = "0";
        currentPage.style.width = "100%";
        currentPage.style.zIndex = "2";
      }
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      const { allMo } = getPageElements(nextPage);
      const dynamicPanels = nextPage.querySelectorAll(".teach-result-panel");
      const visibleDynamic = [];
      dynamicPanels.forEach((el) => {
        if (el.style.display !== "none") visibleDynamic.push(el);
      });
      const allAnimatable = [...allMo, ...visibleDynamic];
      allAnimatable.forEach((el) => {
        el.dataset.revealed = "true";
      });
      gsap.killTweensOf(allAnimatable);
      gsap.set(allAnimatable, { opacity: 0, y: 0, x: 0 });
      nextPage.classList.add("active");
      resumePageAnimations(nextPage);
      nextPage.style.position = "fixed";
      nextPage.style.top = "0";
      nextPage.style.left = "0";
      nextPage.style.right = "0";
      nextPage.style.width = "100%";
      nextPage.style.zIndex = "3";
      nextPage.style.overflow = "hidden";
      gsap.set(nextPage, { x: slideIn });
      const dur = 0.38;
      if (currentPage) {
        gsap.to(currentPage, {
          opacity: 0,
          // 仅做横向渐退+透明度
          x: slideOut,
          duration: dur,
          ease: "power2.inOut",
          onComplete: () => {
            currentPage.classList.remove("active");
            currentPage.style.cssText = "";
            gsap.set(currentPage, { clearProps: "all" });
            pausePageAnimations(currentPage);
          }
        });
      }
      gsap.to(nextPage, {
        x: 0,
        duration: dur,
        ease: "power2.inOut",
        onComplete: () => {
          nextPage.style.cssText = "";
          gsap.set(nextPage, { clearProps: "all" });
          if (allAnimatable.length) {
            const enterDir = direction === "left" ? 40 : -40;
            const totalStagger = Math.min(allAnimatable.length * 0.02, 0.15);
            gsap.set(allAnimatable, { opacity: 0, x: enterDir });
            gsap.to(allAnimatable, {
              opacity: 1,
              x: 0,
              duration: 0.35,
              ease: "power2.out",
              stagger: totalStagger / Math.max(allAnimatable.length - 1, 1),
              overwrite: "auto",
              onComplete: () => {
                allAnimatable.forEach((el) => {
                  el.style.willChange = "auto";
                });
              }
            });
          }
          currentPageName = pageName;
          if (window.updatePageIndicator) window.updatePageIndicator(pageName);
          clearTimeout(safetyTimer);
          setTimeout(() => {
            isTransitioning = false;
          }, 150);
        }
      });
    }
    try {
      setupTouchSwipe();
    } catch (e) {
      console.error("[motion] setupTouchSwipe failed:", e);
    }
    function setupPageIndicator() {
      if (!isMobile()) return;
      const indicator = document.createElement("div");
      indicator.className = "page-indicator";
      indicator.innerHTML = `
            <div class="page-indicator-track">
                ${pageOrder.map((name, i) => `
                    <div class="page-dot${name === currentPageName ? " active" : ""}" data-page="${name}">
                        <span class="dot-glow"></span>
                    </div>
                `).join("")}
            </div>
        `;
      document.body.appendChild(indicator);
      const dots = indicator.querySelectorAll(".page-dot");
      dots.forEach((dot) => {
        dot.addEventListener("click", () => {
          const target = dot.dataset.page;
          if (target === currentPageName || isTransitioning) return;
          const curIdx = pageOrder.indexOf(currentPageName);
          const targetIdx = pageOrder.indexOf(target);
          const dir = targetIdx > curIdx ? "left" : "right";
          window.motionSwitchPage(target);
          document.querySelectorAll(".nav-page-link").forEach((link) => {
            link.classList.remove("active");
            if (link.getAttribute("data-page") === target) link.classList.add("active");
          });
        });
      });
      window.updatePageIndicator = function(pageName) {
        dots.forEach((d) => d.classList.toggle("active", d.dataset.page === pageName));
      };
      let indicatorVisible = true;
      let lastScrollY = window.scrollY;
      let scrollTicking = false;
      function showIndicator() {
        if (indicatorVisible) return;
        indicatorVisible = true;
        gsap.to(indicator, {
          y: 0,
          duration: 0.5,
          ease: "elastic.out(1, 0.65)",
          overwrite: "auto"
        });
      }
      function hideIndicator() {
        if (!indicatorVisible) return;
        indicatorVisible = false;
        gsap.to(indicator, {
          y: 80,
          duration: 0.35,
          ease: "power3.in",
          overwrite: "auto"
        });
      }
      window.addEventListener("scroll", () => {
        if (scrollTicking) return;
        scrollTicking = true;
        requestAnimationFrame(() => {
          const sy = window.scrollY;
          const delta = sy - lastScrollY;
          if (delta > 8) {
            hideIndicator();
          } else if (delta < -5) {
            showIndicator();
          }
          lastScrollY = sy;
          scrollTicking = false;
        });
      }, { passive: true });
      const origSwipeToPage = swipeToPage;
      document.addEventListener("touchmove", () => {
        if (!indicatorVisible) showIndicator();
      }, { passive: true });
      const origMotionSwitch = window.motionSwitchPage;
      window.motionSwitchPage = async function(pageName, options) {
        await origMotionSwitch(pageName, options);
        if (window.updatePageIndicator) window.updatePageIndicator(pageName);
        showIndicator();
      };
    }
    let indicatorSetup = false;
    function checkIndicator() {
      if (isMobile() && !indicatorSetup) {
        indicatorSetup = true;
        setupPageIndicator();
      }
    }
    checkIndicator();
    window.addEventListener("resize", () => {
      if (!indicatorSetup) checkIndicator();
      const ind = document.querySelector(".page-indicator");
      if (ind) ind.style.display = isMobile() ? "" : "none";
    });
    console.log("[motion] GSAP animation system initialized");
  })();
})();
