(() => {
  // ../../../Personal-Website-main/frontend/js/main.js
  function smoothScroll(target) {
    try {
      const element = document.querySelector(target);
      if (element) {
        element.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      }
    } catch (_) {
    }
  }
  var Navigation = class {
    constructor() {
      this.hamburger = document.querySelector(".hamburger");
      this.navMenu = document.querySelector(".nav-menu");
      this.navLinks = document.querySelectorAll(".nav-link");
      if (this.hamburger) {
        this.init();
      }
    }
    init() {
      this.hamburger.addEventListener("click", () => {
        this.toggleMenu();
      });
      this.navLinks.forEach((link) => {
        link.addEventListener("click", (e) => {
          this.handleNavClick(e);
        });
      });
      let scrollRaf = 0;
      window.addEventListener("scroll", () => {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(() => {
          scrollRaf = 0;
          this.updateActiveNav();
        });
      }, { passive: true });
    }
    toggleMenu() {
      this.navMenu.classList.toggle("active");
      this.hamburger.classList.toggle("active");
    }
    handleNavClick(e) {
      if (e.currentTarget.hasAttribute("data-page")) {
        const page = e.currentTarget.getAttribute("data-page");
        if (this.navMenu.classList.contains("active")) {
          this.toggleMenu();
        }
        if (typeof switchPage === "function") {
          switchPage(page);
        }
        e.preventDefault();
        return;
      }
      const target = e.currentTarget.getAttribute("href");
      this.navLinks.forEach((link) => link.classList.remove("active"));
      e.currentTarget.classList.add("active");
      if (this.navMenu.classList.contains("active")) {
        this.toggleMenu();
      }
      if (target.startsWith("#")) {
        e.preventDefault();
        smoothScroll(target);
      }
    }
    updateActiveNav() {
      const sections = document.querySelectorAll("section[id]");
      const scrollY = window.scrollY;
      if (!sections.length) return;
      let activeId = null;
      for (let i = 0; i < sections.length; i++) {
        const section = sections[i];
        const sectionTop = section.offsetTop - 100;
        if (scrollY > sectionTop && scrollY <= sectionTop + section.offsetHeight) {
          activeId = section.id;
          break;
        }
      }
      if (activeId) {
        this.navLinks.forEach((link) => {
          const isActive = link.getAttribute("href") === `#${activeId}`;
          link.classList.toggle("active", isActive);
        });
      }
    }
  };
  var ContactForm = class {
    constructor() {
      this.form = document.getElementById("contactForm");
      if (this.form) {
        this.init();
      }
    }
    init() {
      this.form.addEventListener("submit", (e) => {
        this.handleSubmit(e);
      });
    }
    handleSubmit(e) {
      e.preventDefault();
      const formData = new FormData(this.form);
      const data = {
        name: this.form.querySelector('input[type="text"]').value,
        email: this.form.querySelector('input[type="email"]').value,
        message: this.form.querySelector("textarea").value
      };
      if (!this.validateForm(data)) {
        this.showMessage("\u8BF7\u586B\u5199\u6240\u6709\u5B57\u6BB5", "error");
        return;
      }
      console.log("\u8868\u5355\u6570\u636E:", data);
      this.showMessage("\u611F\u8C22\u4F60\u7684\u6D88\u606F\uFF01\u6211\u4F1A\u5C3D\u5FEB\u56DE\u590D\u3002", "success");
      this.form.reset();
    }
    validateForm(data) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!data.name || !data.email || !data.message) {
        return false;
      }
      if (!emailRegex.test(data.email)) {
        this.showMessage("\u8BF7\u8F93\u5165\u6709\u6548\u7684\u90AE\u7BB1\u5730\u5740", "error");
        return false;
      }
      return true;
    }
    showMessage(message, type) {
      let messageEl = document.getElementById("_alert-toast");
      if (!messageEl) {
        messageEl = document.createElement("div");
        messageEl.id = "_alert-toast";
        messageEl.style.cssText = "position:fixed;top:80px;right:20px;z-index:2000;min-width:300px;";
        document.body.appendChild(messageEl);
      }
      messageEl.className = `alert alert-${type}`;
      messageEl.textContent = message;
      messageEl.style.opacity = "1";
      setTimeout(() => {
        messageEl.style.transition = "opacity 0.3s ease-out";
        messageEl.style.opacity = "0";
      }, 3e3);
    }
  };
  var ThemeToggle = class {
    constructor() {
      this.prefersDark = window.matchMedia("(prefers-color-scheme: dark)");
      this.init();
    }
    init() {
      if (this.prefersDark.matches) {
        document.body.classList.add("dark-mode");
      }
      this.prefersDark.addListener(() => {
        if (this.prefersDark.matches) {
          document.body.classList.add("dark-mode");
        } else {
          document.body.classList.remove("dark-mode");
        }
      });
    }
  };
  var PerformanceOptimizer = class {
    constructor() {
      this.init();
    }
    init() {
      this.lazyLoadImages();
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          this.pauseAnimations();
        } else {
          this.resumeAnimations();
        }
      });
    }
    lazyLoadImages() {
      const images = document.querySelectorAll("img[data-src]");
      if ("IntersectionObserver" in window) {
        const imageObserver = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const img = entry.target;
              img.src = img.dataset.src;
              img.removeAttribute("data-src");
              imageObserver.unobserve(img);
            }
          });
        });
        images.forEach((img) => imageObserver.observe(img));
      }
    }
    pauseAnimations() {
      if (window.pauseBlobBreathing) window.pauseBlobBreathing();
    }
    resumeAnimations() {
      if (window.resumeBlobBreathing) window.resumeBlobBreathing();
    }
  };
  var Utils = {
    /**
     * 防抖函数 - 防止函数被频繁调用
     */
    debounce(func, wait) {
      let timeout;
      return function executedFunction(...args) {
        const later = () => {
          clearTimeout(timeout);
          func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
      };
    },
    /**
     * 节流函数 - 限制函数调用频率
     */
    throttle(func, limit) {
      let inThrottle;
      return function(...args) {
        if (!inThrottle) {
          func.apply(this, args);
          inThrottle = true;
          setTimeout(() => inThrottle = false, limit);
        }
      };
    },
    /**
     * 获取元素距离视口顶部的距离
     */
    getElementOffset(element) {
      const rect = element.getBoundingClientRect();
      return {
        top: rect.top + window.scrollY,
        left: rect.left + window.scrollX
      };
    },
    /**
     * 检查元素是否在视口中
     */
    isElementInViewport(element) {
      const rect = element.getBoundingClientRect();
      return rect.top >= 0 && rect.left >= 0 && rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) && rect.right <= (window.innerWidth || document.documentElement.clientWidth);
    },
    /**
     * 复制文本到剪贴板
     */
    copyToClipboard(text) {
      navigator.clipboard.writeText(text).then(() => {
        console.log("\u5DF2\u590D\u5236\u5230\u526A\u8D34\u677F");
      }).catch((err) => {
        console.error("\u590D\u5236\u5931\u8D25:", err);
      });
    }
  };
  var BgMusic = (() => {
    let audio = null;
    let audioContext = null;
    let analyser = null;
    let frequencyData = null;
    let isPlaying = false;
    let userEnabled = localStorage.getItem("bg_music_enabled") === "true";
    const GAP_SECONDS = 5;
    let autoPlayAttempted = false;
    function initAudioContext() {
      if (audioContext) return;
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      const source = audioContext.createMediaElementAudioSource(audio);
      source.connect(analyser);
      analyser.connect(audioContext.destination);
      frequencyData = new Uint8Array(analyser.frequencyBinCount);
    }
    function getFrequencyData() {
      if (!analyser || !frequencyData) return 0;
      analyser.getByteFrequencyData(frequencyData);
      const lowFreqBins = frequencyData.slice(0, 8);
      const avg = lowFreqBins.reduce((a, b) => a + b, 0) / lowFreqBins.length / 255;
      return Math.min(avg, 1);
    }
    function init() {
      audio = new Audio("assets/Space Walk.aac");
      audio.volume = 0.2;
      audio.preload = "auto";
      audio.crossOrigin = "anonymous";
      audio.addEventListener("ended", () => {
        if (!userEnabled) return;
        setTimeout(() => {
          if (userEnabled) {
            audio.play().catch(() => {
            });
          }
        }, GAP_SECONDS * 1e3);
      });
      audio.addEventListener("play", () => {
        updateBtnState(true);
        if (!audioContext) initAudioContext();
        if (audioContext.state === "suspended") audioContext.resume();
        setTimeout(() => window.startAudioReactive && window.startAudioReactive(), 50);
      });
      audio.addEventListener("pause", () => {
        updateBtnState(false);
        window.stopAudioReactive && window.stopAudioReactive();
      });
      const attemptAutoPlay = () => {
        if (autoPlayAttempted) return;
        autoPlayAttempted = true;
        try {
          initAudioContext();
        } catch (_) {
        }
        if (audioContext && audioContext.state === "suspended") audioContext.resume();
        if (userEnabled) {
          audio.play().catch(() => {
          });
        }
        document.removeEventListener("click", attemptAutoPlay);
        document.removeEventListener("keydown", attemptAutoPlay);
        document.removeEventListener("touchstart", attemptAutoPlay);
      };
      document.addEventListener("click", attemptAutoPlay, { once: false });
      document.addEventListener("keydown", attemptAutoPlay, { once: false });
      document.addEventListener("touchstart", attemptAutoPlay, { once: false });
      syncUI();
    }
    function toggle() {
      if (!audio) init();
      userEnabled = !userEnabled;
      localStorage.setItem("bg_music_enabled", userEnabled);
      if (userEnabled) {
        if (!audioContext) initAudioContext();
        if (audioContext.state === "suspended") audioContext.resume();
        audio.play().catch(() => {
        });
      } else {
        audio.pause();
        audio.currentTime = 0;
        updateBtnState(false);
      }
    }
    function updateBtnState(playing) {
      isPlaying = playing;
      const btn = document.querySelector(".music-btn");
      if (!btn) return;
      const iconOff = btn.querySelector(".music-icon-off");
      const iconOn = btn.querySelector(".music-icon-on");
      if (playing) {
        btn.classList.add("playing");
        if (iconOff) iconOff.style.display = "none";
        if (iconOn) iconOn.style.display = "";
      } else {
        btn.classList.remove("playing");
        if (iconOff) iconOff.style.display = "";
        if (iconOn) iconOn.style.display = "none";
      }
    }
    function syncUI() {
      updateBtnState(false);
    }
    return { init, toggle, getFrequencyData, isPlaying: () => isPlaying };
  })();
  var AudioReactive = /* @__PURE__ */ (() => {
    let intervalId = null;
    let isActive = false;
    let isSwitchingPage = false;
    const blobOuters = [];
    function init() {
      document.querySelectorAll(".bg-blob").forEach((blob) => {
        blobOuters.push(blob);
      });
      setTimeout(() => {
        const finalSwitch = window.motionSwitchPage;
        if (finalSwitch) {
          window.motionSwitchPage = async function(pageName, options) {
            const wasActive = isActive;
            if (wasActive) {
              isSwitchingPage = true;
              stop();
            }
            try {
              await finalSwitch(pageName, options);
            } finally {
              setTimeout(() => {
                isSwitchingPage = false;
                if (wasActive && BgMusic.isPlaying()) start();
              }, 100);
            }
          };
        }
      }, 500);
    }
    function start() {
      if (isActive || !BgMusic.isPlaying() || isSwitchingPage) return;
      isActive = true;
      blobOuters.forEach((b) => b.classList.add("music-reactive"));
      function animLoop() {
        if (!isActive) return;
        tick();
        intervalId = requestAnimationFrame(animLoop);
      }
      intervalId = requestAnimationFrame(animLoop);
    }
    function stop() {
      if (intervalId) {
        cancelAnimationFrame(intervalId);
        intervalId = null;
      }
      isActive = false;
      blobOuters.forEach((b) => b.classList.remove("music-reactive"));
      if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
        window.NeuronGPUBridge.setAudioLevel(0);
      }
    }
    let _lastBeat = 0;
    function tick() {
      if (!isActive) return;
      const freq = BgMusic.getFrequencyData();
      if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
        window.NeuronGPUBridge.setAudioLevel(freq);
      }
    }
    return { init, start, stop };
  })();
  document.addEventListener("DOMContentLoaded", () => {
    console.log("\u9875\u9762\u52A0\u8F7D\u5B8C\u6210\uFF0C\u521D\u59CB\u5316\u5E94\u7528...");
    const navigation = new Navigation();
    const contactForm = new ContactForm();
    const themeToggle = new ThemeToggle();
    const performanceOptimizer = new PerformanceOptimizer();
    BgMusic.init();
    AudioReactive.init();
    window.smoothScroll = smoothScroll;
    window.Utils = Utils;
    window.startAudioReactive = () => AudioReactive.start();
    window.stopAudioReactive = () => AudioReactive.stop();
  });
  window.addEventListener("load", () => {
    console.log("\u6240\u6709\u8D44\u6E90\u52A0\u8F7D\u5B8C\u6210");
  });
  window.addEventListener("error", (event) => {
    console.error("\u53D1\u751F\u9519\u8BEF:", event.message);
  });
  window.addEventListener("unhandledrejection", (event) => {
    console.error("\u672A\u5904\u7406\u7684Promise\u62D2\u7EDD:", event.reason);
  });
})();
