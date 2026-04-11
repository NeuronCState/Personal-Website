(() => {
  // ../../../Personal-Website-main/frontend/js/modern.js
  (function() {
    "use strict";
    const features = {
      viewTransitions: typeof document.startViewTransition === "function",
      sharedElementVT: false,
      // detected below
      scrollTimeline: CSS.supports("animation-timeline: scroll()"),
      containerQueries: CSS.supports("container-type: inline-size"),
      anchorPositioning: CSS.supports("anchor-name: --a"),
      atProperty: CSS.supports("background: hsl(from red h s l)") || !!window.CSS?.registerProperty,
      cssCounterAnim: false,
      // detected below: @property integer transition
      backdropFilter: CSS.supports("backdrop-filter: blur(1px)"),
      webGPU: !!navigator.gpu,
      webGPUConfirmed: false,
      // updated async below
      webGL2: (() => {
        try {
          return !!document.createElement("canvas").getContext("webgl2");
        } catch {
          return false;
        }
      })(),
      webGL: (() => {
        try {
          return !!document.createElement("canvas").getContext("webgl");
        } catch {
          return false;
        }
      })(),
      hdr: window.matchMedia("(dynamic-range: high)").matches,
      displayP3: window.matchMedia("(color-gamut: p3)").matches,
      colorDepth: screen.colorDepth || 24,
      popover: HTMLElement.prototype.hasOwnProperty("popover"),
      mouseTracking: window.matchMedia("(pointer: fine)").matches,
      touchInput: window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0
    };
    if (navigator.gpu) {
      navigator.gpu.requestAdapter().then((adapter) => {
        features.webGPUConfirmed = !!adapter;
        if (!adapter) console.info("[modern] navigator.gpu exists but no adapter available");
      }).catch(() => {
        features.webGPUConfirmed = false;
      });
    }
    if (window.CSS && CSS.registerProperty) {
      try {
        features.cssCounterAnim = true;
        console.log("[modern] \u2713 CSS @property counter animation available");
      } catch {
      }
    }
    if (features.viewTransitions && CSS.supports("view-transition-name: hero")) {
      features.sharedElementVT = true;
      console.log("[modern] \u2713 Shared Element View Transitions available");
    }
    function getRendererBackend() {
      if (window.NeuronGPUBridge) return window.NeuronGPUBridge.backend || "none";
      return "none";
    }
    function getRendererLabel() {
      const b = getRendererBackend();
      switch (b) {
        case "webgpu":
          return "WebGPU";
        case "webgl":
          return "WebGL";
        case "static":
          return "Static";
        default:
          return "Loading\u2026";
      }
    }
    let _vtSlideDirection = null;
    if (features.viewTransitions) {
      console.log("[modern] \u2713 View Transitions available");
      const _isMobile = () => window.innerWidth <= 768;
      const _origMotionSwitch = window.motionSwitchPage;
      if (_origMotionSwitch) {
        window.motionSwitchPage = async function(pageName, options) {
          const forceGSAP = options && options.forceGSAP;
          if (forceGSAP || !_isMobile() || !document.startViewTransition) {
            const oldPageEl = document.querySelector(".page.active");
            await _origMotionSwitch(pageName);
            if (!features.sharedElementVT) {
              const newPageEl = document.getElementById(`${pageName}-page`);
              gsapSharedElementFallback(oldPageEl, newPageEl, "left");
            }
            return;
          }
          const curPageName = window._motionGetCurrentPage ? window._motionGetCurrentPage() : "blog";
          if (pageName === curPageName) return;
          const PAGE_ORDER = ["wall", "blog", "teach", "yiban", "cloud", "monitor", "about"];
          const curIdx = PAGE_ORDER.indexOf(curPageName);
          const nextIdx = PAGE_ORDER.indexOf(pageName);
          _vtSlideDirection = nextIdx > curIdx ? "left" : "right";
          if (window._motionSetTransitioning) window._motionSetTransitioning(true);
          try {
            const curPage = document.querySelector(".page.active");
            if (features.sharedElementVT && curPage) {
              assignSharedVTNames(curPage);
            }
            const transition = document.startViewTransition(async () => {
              if (curPage) {
                clearSharedVTNames(curPage);
                curPage.classList.remove("active");
              }
              const nextPage2 = document.getElementById(`${pageName}-page`);
              if (nextPage2) {
                const moEls = nextPage2.querySelectorAll(".mo");
                const dynPanels = nextPage2.querySelectorAll(".teach-result-panel");
                moEls.forEach((el) => {
                  el.style.opacity = "0";
                  el.style.transform = "translateY(30px)";
                });
                dynPanels.forEach((el) => {
                  if (el.style.display !== "none") {
                    el.style.opacity = "0";
                  }
                });
                nextPage2.classList.add("active");
                if (features.sharedElementVT) {
                  assignSharedVTNames(nextPage2);
                }
                document.documentElement.scrollTop = 0;
                document.body.scrollTop = 0;
              }
              if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
                window.NeuronGPUBridge.morphBlobsForPage(pageName);
              }
            });
            document.documentElement.dataset.vtDirection = _vtSlideDirection;
            await transition.finished;
            delete document.documentElement.dataset.vtDirection;
            const finishedPage = document.getElementById(`${pageName}-page`);
            if (finishedPage) clearSharedVTNames(finishedPage);
            if (window._motionSetCurrentPage) window._motionSetCurrentPage(pageName);
            const nextPage = document.getElementById(`${pageName}-page`);
            if (nextPage && typeof gsap !== "undefined") {
              _gsapElementEntrance(nextPage, _vtSlideDirection);
            }
            if (window.updatePageIndicator) window.updatePageIndicator(pageName);
            if (typeof window._onPageSwitch === "function") {
              window._onPageSwitch(pageName);
            }
          } catch (err) {
            console.warn("[modern] VT page switch failed, falling back:", err);
            return _origMotionSwitch(pageName);
          } finally {
            if (window._motionSetTransitioning) {
              setTimeout(() => window._motionSetTransitioning(false), 150);
            }
          }
        };
      }
    } else {
      console.info("[modern] View Transitions not supported \u2014 using GSAP-only transitions");
    }
    function _gsapElementEntrance(page, direction) {
      if (typeof gsap === "undefined") return;
      const allMo = page.querySelectorAll(".mo");
      if (!allMo.length) return;
      const titles = [], subtitles = [], cards = [], panels = [], others = [];
      allMo.forEach((el) => {
        const cl = el.classList;
        if (cl.contains("hero-title") || cl.contains("section-title")) titles.push(el);
        else if (cl.contains("hero-subtitle") || cl.contains("section-subtitle") || cl.contains("hero-description")) subtitles.push(el);
        else if (cl.contains("blog-card") || cl.contains("skill-card") || cl.contains("project-card") || cl.contains("wall-tile")) cards.push(el);
        else if (cl.contains("teach-login-panel") || cl.contains("teach-toolbar") || cl.contains("teach-placeholder") || cl.contains("teach-topbar")) panels.push(el);
        else others.push(el);
      });
      const dynPanels = page.querySelectorAll(".teach-result-panel");
      dynPanels.forEach((el) => {
        if (el.style.display !== "none") panels.push(el);
      });
      const allEl = [...allMo, ...Array.from(dynPanels).filter((el) => el.style.display !== "none")];
      const enterX = direction === "left" ? 24 : -24;
      gsap.killTweensOf(allEl);
      allEl.forEach((el) => {
        el.style.willChange = "transform, opacity";
      });
      gsap.set(allEl, { opacity: 0, x: enterX, y: 0 });
      const tl = gsap.timeline({
        onComplete: () => {
          allEl.forEach((el) => {
            el.style.willChange = "auto";
          });
        }
      });
      if (titles.length) {
        tl.to(titles, {
          opacity: 1,
          x: 0,
          duration: 0.65,
          ease: "elastic.out(1, 0.75)",
          // spring-like: amplitude 1, frequency 0.75
          stagger: 0.06
        }, 0);
      }
      if (subtitles.length) {
        tl.to(subtitles, {
          opacity: 1,
          x: 0,
          duration: 0.5,
          ease: "back.out(1.2)",
          stagger: 0.04
        }, 0.08);
      }
      if (cards.length) {
        gsap.set(cards, { opacity: 0, x: enterX * 1.2, scale: 0.96 });
        tl.to(cards, {
          opacity: 1,
          x: 0,
          scale: 1,
          duration: 0.55,
          ease: "back.out(1.6)",
          stagger: { amount: 0.2, from: direction === "left" ? "start" : "end" }
        }, 0.1);
      }
      if (panels.length) {
        tl.to(panels, {
          opacity: 1,
          x: 0,
          duration: 0.4,
          ease: "power3.out",
          stagger: 0.06
        }, 0.05);
      }
      if (others.length) {
        tl.to(others, {
          opacity: 1,
          x: 0,
          duration: 0.35,
          ease: "power2.out",
          stagger: { amount: 0.15 }
        }, 0.12);
      }
      allEl.forEach((el) => {
        el.dataset.revealed = "true";
      });
    }
    window._gsapElementEntrance = _gsapElementEntrance;
    function _svgCircularWipe(callback, duration = 0.5) {
      if (typeof gsap === "undefined") {
        callback();
        return;
      }
      const ns = "http://www.w3.org/2000/svg";
      const container = document.createElement("div");
      container.className = "page-transition-svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 100 100");
      svg.setAttribute("preserveAspectRatio", "none");
      const defs = document.createElementNS(ns, "defs");
      const clipPath = document.createElementNS(ns, "clipPath");
      clipPath.id = "wipe-clip-" + Date.now();
      const circle = document.createElementNS(ns, "circle");
      circle.setAttribute("cx", "50");
      circle.setAttribute("cy", "50");
      circle.setAttribute("r", "0");
      clipPath.appendChild(circle);
      defs.appendChild(clipPath);
      svg.appendChild(defs);
      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("width", "100");
      rect.setAttribute("height", "100");
      rect.setAttribute("fill", "var(--bg-glass-thick, rgba(255,252,248,0.72))");
      rect.setAttribute("clip-path", `url(#${clipPath.id})`);
      svg.appendChild(rect);
      container.appendChild(svg);
      document.body.appendChild(container);
      const tl = gsap.timeline({
        onComplete: () => {
          container.remove();
        }
      });
      tl.to(circle, {
        attr: { r: 75 },
        duration: duration * 0.5,
        ease: "power2.in"
      });
      tl.call(callback);
      tl.to(circle, {
        attr: { r: 150 },
        duration: duration * 0.5,
        ease: "power2.out"
      });
      tl.to(container, {
        opacity: 0,
        duration: 0.2,
        ease: "power2.out"
      }, "-=0.15");
    }
    window._svgCircularWipe = _svgCircularWipe;
    if (features.anchorPositioning) {
      const authBtn = document.querySelector(".auth-btn-desktop");
      if (authBtn) authBtn.style.anchorName = "--auth-btn";
      console.log("[modern] \u2713 CSS Anchor Positioning available");
    }
    if (features.scrollTimeline) {
      document.documentElement.classList.add("scroll-timeline");
      console.log("[modern] \u2713 Scroll-driven animations active");
    } else {
      console.info("[modern] Scroll-driven animations not supported \u2014 IO fallback");
    }
    if (features.containerQueries) {
      document.documentElement.classList.add("cq");
      console.log("[modern] \u2713 Container Queries supported");
    }
    if (window.CSS && CSS.registerProperty) {
      try {
        CSS.registerProperty({ name: "--glass-hue", syntax: "<number>", inherits: false, initialValue: "25" });
        CSS.registerProperty({ name: "--glass-opacity", syntax: "<number>", inherits: false, initialValue: "0.55" });
        CSS.registerProperty({ name: "--glow-spread", syntax: "<length>", inherits: false, initialValue: "0px" });
        CSS.registerProperty({ name: "--accent-glow", syntax: "<color>", inherits: true, initialValue: "rgba(232,130,93,0)" });
        console.log("[modern] \u2713 @property registered via JS");
      } catch (e) {
      }
    }
    function animateCounterValue(el, value, duration) {
      if (!el) return;
      const numVal = parseInt(value, 10);
      if (isNaN(numVal)) {
        el.removeAttribute("data-css-counter");
        el.textContent = value;
        return;
      }
      if (features.cssCounterAnim) {
        if (!el.hasAttribute("data-css-counter")) {
          el.setAttribute("data-css-counter", "");
          el.style.transition = "none";
          el.style.setProperty("--counter-val", numVal);
          el.offsetHeight;
          el.style.transition = "";
        } else {
          el.style.setProperty("--counter-val", numVal);
        }
        el.textContent = numVal;
      } else {
        if (typeof gsap !== "undefined") {
          const current = parseInt(el.textContent, 10) || 0;
          if (current === numVal) return;
          gsap.to(el, {
            textContent: numVal,
            duration: duration || 0.6,
            ease: "power2.out",
            snap: { textContent: 1 },
            overwrite: "auto"
          });
        } else {
          el.textContent = numVal;
        }
      }
    }
    window._animateCounterValue = animateCounterValue;
    const SHARED_ELEMENT_MAP = {
      ".hero-title": "hero-title",
      ".section-title": "section-title",
      ".hero-subtitle": "hero-subtitle"
    };
    function assignSharedVTNames(page) {
      if (!features.sharedElementVT || !page) return;
      for (const [selector, prefix] of Object.entries(SHARED_ELEMENT_MAP)) {
        const el = page.querySelector(selector);
        if (el) {
          el.style.viewTransitionName = prefix;
        }
      }
    }
    function clearSharedVTNames(page) {
      if (!page) return;
      for (const [selector] of Object.entries(SHARED_ELEMENT_MAP)) {
        const el = page.querySelector(selector);
        if (el) el.style.viewTransitionName = "";
      }
    }
    function gsapSharedElementFallback(oldPage, newPage, direction) {
      if (typeof gsap === "undefined" || !gsap.getProperty) return;
      for (const [selector] of Object.entries(SHARED_ELEMENT_MAP)) {
        const oldEl = oldPage ? oldPage.querySelector(selector) : null;
        const newEl = newPage ? newPage.querySelector(selector) : null;
        if (!oldEl || !newEl) continue;
        const newRect = newEl.getBoundingClientRect();
        const oldRect = oldEl.getBoundingClientRect();
        const dx = oldRect.left - newRect.left;
        const dy = oldRect.top - newRect.top;
        const scaleX = oldRect.width / (newRect.width || 1);
        const scaleY = oldRect.height / (newRect.height || 1);
        gsap.fromTo(newEl, {
          x: dx,
          y: dy,
          scaleX,
          scaleY,
          opacity: 0.7,
          transformOrigin: "top left"
        }, {
          x: 0,
          y: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          duration: 0.45,
          ease: "power2.out",
          clearProps: "transform,opacity,transformOrigin"
        });
      }
    }
    window._assignSharedVTNames = assignSharedVTNames;
    window._clearSharedVTNames = clearSharedVTNames;
    window._gsapSharedElementFallback = gsapSharedElementFallback;
    function createRendererBadge() {
      const badge = document.createElement("div");
      badge.className = "renderer-badge";
      badge.setAttribute("role", "button");
      badge.setAttribute("aria-label", "\u6E32\u67D3\u5F15\u64CE\u4FE1\u606F");
      badge.innerHTML = `
            <span class="renderer-badge-dot"></span>
            <span class="renderer-badge-label">\u2026</span>
        `;
      const panel = document.createElement("div");
      panel.className = "feature-panel";
      panel.innerHTML = `
            <div class="feature-panel-header">
                <span class="feature-panel-header-icon">\u2699</span>
                \u6E32\u67D3\u5F15\u64CE & \u5E73\u53F0\u7279\u6027
            </div>
            <div class="feature-panel-list" id="feature-list"></div>
            <div class="feature-panel-footer">
                \u5F53\u524D\u6D4F\u89C8\u5668\u80FD\u529B\u68C0\u6D4B \xB7 \u4E0D\u652F\u6301\u9879\u81EA\u52A8\u964D\u7EA7
            </div>
        `;
      document.body.appendChild(badge);
      document.body.appendChild(panel);
      let open = false;
      badge.addEventListener("click", (e) => {
        e.stopPropagation();
        open = !open;
        panel.classList.toggle("open", open);
        if (open) updateFeatureList();
        if (typeof gsap !== "undefined") {
          gsap.fromTo(badge, { scale: 0.92 }, { scale: 1, duration: 0.3, ease: "back.out(2)" });
        }
      });
      document.addEventListener("click", (e) => {
        if (open && !panel.contains(e.target) && !badge.contains(e.target)) {
          open = false;
          panel.classList.remove("open");
        }
      });
      function waitForRenderer() {
        const backend = getRendererBackend();
        if (backend !== "none") {
          badge.dataset.backend = backend;
          badge.querySelector(".renderer-badge-label").textContent = getRendererLabel();
        } else {
          setTimeout(waitForRenderer, 300);
        }
      }
      waitForRenderer();
      return { badge, panel };
    }
    function updateFeatureList() {
      const list = document.getElementById("feature-list");
      if (!list) return;
      const backend = getRendererBackend();
      const items = [
        { name: "\u6E32\u67D3\u540E\u7AEF", status: getRendererLabel(), state: backend === "webgpu" ? "yes" : backend === "webgl" ? "partial" : "no" },
        { name: "WebGPU", status: features.webGPUConfirmed ? "\u53EF\u7528 \xB7 \u5DF2\u786E\u8BA4" : features.webGPU ? "API \u5B58\u5728 \xB7 \u65E0\u9002\u914D\u5668" : "\u4E0D\u652F\u6301", state: features.webGPUConfirmed ? "yes" : features.webGPU ? "partial" : "no" },
        { name: "WebGL 2.0", status: features.webGL2 ? "\u53EF\u7528" : "\u4E0D\u652F\u6301", state: features.webGL2 ? "yes" : "no" },
        { name: "Display P3 \u8272\u57DF", status: features.displayP3 ? "\u652F\u6301 \xB7 \u5DF2\u542F\u7528" : "sRGB", state: features.displayP3 ? "yes" : "no" },
        { name: "HDR \u663E\u793A", status: features.hdr ? "\u68C0\u6D4B\u5230 \xB7 \u4EAE\u5EA6\u589E\u5F3A" : "\u6807\u51C6 SDR", state: features.hdr ? "yes" : "no" },
        { name: "\u8272\u6DF1", status: features.colorDepth + " bit", state: features.colorDepth >= 30 ? "yes" : features.colorDepth >= 24 ? "partial" : "no" },
        { name: "\u9F20\u6807\u5149\u6E90\u8FFD\u8E2A", status: features.mouseTracking ? "\u7CBE\u786E\u6307\u9488 \xB7 \u5DF2\u542F\u7528" : "\u7C97\u7565\u6307\u9488", state: features.mouseTracking ? "yes" : "partial" },
        { name: "\u89E6\u63A7\u8F93\u5165", status: features.touchInput ? "\u652F\u6301 \xB7 \u6ED1\u52A8\u5BFC\u822A" : "\u65E0\u89E6\u63A7", state: features.touchInput ? "yes" : "no" },
        { name: "View Transitions", status: features.viewTransitions ? "\u5DF2\u542F\u7528" : "\u964D\u7EA7 GSAP", state: features.viewTransitions ? "yes" : "no" },
        { name: "\u5171\u4EAB\u5143\u7D20\u53D8\u5F62", status: features.sharedElementVT ? "\u539F\u751F VT \u53D8\u5F62" : "\u964D\u7EA7 GSAP FLIP", state: features.sharedElementVT ? "yes" : "no" },
        { name: "CSS \u6570\u503C\u52A8\u753B", status: features.cssCounterAnim ? "\u539F\u751F @property" : "\u964D\u7EA7 GSAP", state: features.cssCounterAnim ? "yes" : "no" },
        { name: "\u6EDA\u52A8\u9A71\u52A8\u52A8\u753B", status: features.scrollTimeline ? "\u539F\u751F CSS" : "\u964D\u7EA7 IO", state: features.scrollTimeline ? "yes" : "no" },
        { name: "Container Queries", status: features.containerQueries ? "\u5DF2\u542F\u7528" : "\u964D\u7EA7 MQ", state: features.containerQueries ? "yes" : "no" },
        { name: "CSS Anchor \u5B9A\u4F4D", status: features.anchorPositioning ? "\u5DF2\u542F\u7528" : "\u964D\u7EA7 JS", state: features.anchorPositioning ? "yes" : "no" },
        { name: "@property \u52A8\u753B", status: features.atProperty ? "\u5DF2\u542F\u7528" : "\u4E0D\u652F\u6301", state: features.atProperty ? "yes" : "no" },
        { name: "Backdrop Filter", status: features.backdropFilter ? "\u5DF2\u542F\u7528" : "\u964D\u7EA7\u7EAF\u8272", state: features.backdropFilter ? "yes" : "no" },
        { name: "Popover API", status: features.popover ? "\u53EF\u7528" : "\u4E0D\u652F\u6301", state: features.popover ? "yes" : "no" },
        { name: "GraphQL \u7F13\u5B58", status: window.__gqlClient ? "\u5DF2\u542F\u7528 \xB7 urql \u98CE\u683C" : "\u672A\u52A0\u8F7D", state: window.__gqlClient ? "yes" : "no" }
      ];
      list.innerHTML = items.map((item) => `
            <div class="feature-item">
                <span class="feature-item-name">
                    <span class="feature-item-icon ${item.state === "yes" ? "supported" : item.state === "partial" ? "partial" : "unsupported"}"></span>
                    ${item.name}
                </span>
                <span class="feature-item-status ${item.state === "yes" ? "yes" : item.state === "partial" ? "partial-status" : "no"}">${item.status}</span>
            </div>
        `).join("");
      if (typeof gsap !== "undefined") {
        const featureItems = list.querySelectorAll(".feature-item");
        gsap.fromTo(
          featureItems,
          { opacity: 0, x: -8 },
          { opacity: 1, x: 0, duration: 0.25, stagger: 0.03, ease: "power2.out" }
        );
      }
    }
    if (!features.backdropFilter) {
      document.documentElement.classList.add("no-backdrop");
      document.documentElement.style.setProperty("--bg-glass", "rgba(255, 252, 248, 0.85)");
      document.documentElement.style.setProperty("--bg-glass-thick", "rgba(255, 252, 248, 0.92)");
      console.info("[modern] No backdrop-filter \u2014 using solid fallback");
    }
    function init() {
      createRendererBadge();
      const supported = Object.entries(features).filter(([, v]) => v).length;
      const total = Object.keys(features).length;
      console.log(`[modern] Platform features: ${supported}/${total} supported`);
    }
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
    window.__modernFeatures = features;
  })();
})();
