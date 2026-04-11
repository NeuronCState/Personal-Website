(() => {
  // ../../../Personal-Website-main/frontend/js/pages.js
  window.API_BASE = (() => {
    const h = location.hostname;
    if (h === "localhost" || h === "127.0.0.1") return "http://localhost:8000";
    return "";
  })();
  function showToast(msg, type = "info") {
    const toast = document.createElement("div");
    toast.className = `wall-toast wall-toast-${type}`;
    toast.textContent = msg;
    document.body.appendChild(toast);
    if (typeof gsap !== "undefined") {
      gsap.fromTo(
        toast,
        { opacity: 0, y: 30, scale: 0.92 },
        { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: "back.out(1.5)" }
      );
      gsap.to(toast, { opacity: 0, y: -20, delay: 2.5, duration: 0.3, onComplete: () => toast.remove() });
    } else {
      toast.style.opacity = "1";
      setTimeout(() => toast.remove(), 3e3);
    }
  }
  window.showToast = showToast;
  function updateAuthUI() {
    const loggedIn = localStorage.getItem("user_logged_in") === "true";
    const name = localStorage.getItem("user_name") || "";
    const btns = document.querySelectorAll(".auth-btn");
    btns.forEach((btn) => {
      if (loggedIn && name) {
        btn.textContent = name;
        btn.classList.add("logged-in");
        btn.onclick = () => showUserMenu(btn);
      } else {
        btn.textContent = "\u767B\u5F55";
        btn.classList.remove("logged-in");
        btn.onclick = () => toggleAuthModal();
      }
    });
  }
  function showUserMenu(anchorBtn) {
    const existing = document.getElementById("user-menu-popup");
    if (existing) {
      existing.remove();
      return;
    }
    const menu = document.createElement("div");
    menu.id = "user-menu-popup";
    menu.className = "user-menu-popup";
    menu.innerHTML = `
        <div class="user-menu-header">
            <span class="user-menu-name">${localStorage.getItem("user_name") || "\u7528\u6237"}</span>
            <span class="user-menu-id">${localStorage.getItem("user_student_id") || ""}</span>
        </div>
        <div class="user-menu-divider"></div>
        <button class="user-menu-item" onclick="openNotificationPanel()">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
            \u901A\u77E5
            <span class="notif-badge-inline" id="notif-badge-menu" style="display:none">0</span>
        </button>
        <button class="user-menu-item" onclick="openProfilePanel()">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
            \u4E2A\u4EBA\u8D44\u6599
        </button>
        <button class="user-menu-item user-menu-logout" onclick="handleLogout()">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
            \u9000\u51FA\u767B\u5F55
        </button>
    `;
    document.body.appendChild(menu);
    _updateMenuNotifBadge();
    const isMobile = window.innerWidth <= 768;
    const useCSSAnchor = !isMobile && CSS.supports && CSS.supports("anchor-name: --a");
    if (!useCSSAnchor) {
      const rect = anchorBtn.getBoundingClientRect();
      menu.style.top = rect.bottom + 8 + "px";
      menu.style.right = Math.max(8, window.innerWidth - rect.right) + "px";
    }
    if (typeof gsap !== "undefined") {
      gsap.fromTo(menu, { opacity: 0, y: -8, scale: 0.95 }, { opacity: 1, y: 0, scale: 1, duration: 0.25, ease: "power2.out", force3D: true });
    }
    setTimeout(() => {
      document.addEventListener("click", function closeMenu(e) {
        if (!menu.contains(e.target) && e.target !== anchorBtn) {
          if (typeof gsap !== "undefined") {
            gsap.to(menu, { opacity: 0, y: -8, duration: 0.2, force3D: true, onComplete: () => menu.remove() });
          } else {
            menu.remove();
          }
          document.removeEventListener("click", closeMenu);
        }
      });
    }, 10);
  }
  var _notifPollTimer = null;
  var _lastNotifCount = 0;
  function _updateMenuNotifBadge() {
    const token = localStorage.getItem("token");
    if (!token) return;
    fetch(`${API_BASE}/api/notifications/unread-count`, {
      headers: { "Authorization": `Bearer ${token}` }
    }).then((r) => {
      if (r.status === 401) {
        _stopNotifPolling();
        localStorage.removeItem("token");
        localStorage.removeItem("user_logged_in");
        localStorage.removeItem("user_info");
        if (typeof updateAuthUI === "function") updateAuthUI();
        return null;
      }
      return r.json();
    }).then((d) => {
      if (!d) return;
      const count = d.unread_count || 0;
      if (count > _lastNotifCount && count > 0) {
        _playNotifSound();
        if (Notification && Notification.permission === "granted") {
          new Notification("\u{1F514} \u6709\u65B0\u56DE\u590D\u901A\u77E5\uFF01", {
            body: `\u4F60\u6709 ${count} \u6761\u672A\u8BFB\u56DE\u590D\u901A\u77E5`,
            icon: "/assets/logo-icon.svg",
            tag: "campus-wall-reply",
            requireInteraction: false
          });
        }
        _flashPageTitle("\u{1F4AC} \u6709\u65B0\u56DE\u590D");
      }
      _lastNotifCount = count;
      const badge = document.getElementById("notif-badge-menu");
      if (badge) {
        badge.textContent = count;
        badge.style.display = count > 0 ? "" : "none";
      }
      document.querySelectorAll(".auth-btn").forEach((btn) => {
        let dot = btn.querySelector(".notif-dot");
        if (count > 0) {
          if (!dot) {
            dot = document.createElement("span");
            dot.className = "notif-dot";
            btn.appendChild(dot);
          }
        } else if (dot) {
          dot.remove();
        }
      });
    }).catch(() => {
    });
  }
  function _playNotifSound() {
    try {
      const audioData = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAAB9AAACABAAZGF0YQIAAAAAAA==";
      const audio = new Audio(audioData);
      audio.volume = 0.5;
      audio.play().catch(() => {
      });
    } catch (e) {
    }
  }
  function _flashPageTitle(msg) {
    const origTitle = document.title;
    let isFlashing = false;
    const flashInterval = setInterval(() => {
      if (!isFlashing) {
        document.title = msg;
        isFlashing = true;
      } else {
        document.title = origTitle;
        isFlashing = false;
      }
    }, 1e3);
    setTimeout(() => {
      clearInterval(flashInterval);
      document.title = origTitle;
    }, 6e3);
  }
  function _startNotifPolling() {
    if (_notifPollTimer) return;
    if (!localStorage.getItem("token")) return;
    _updateMenuNotifBadge();
    _notifPollTimer = setInterval(_updateMenuNotifBadge, 1e4);
  }
  function _stopNotifPolling() {
    if (_notifPollTimer) {
      clearInterval(_notifPollTimer);
      _notifPollTimer = null;
    }
  }
  function _closeNotifPanel() {
    const overlay = document.getElementById("notif-overlay");
    if (!overlay) return;
    if (typeof gsap !== "undefined") {
      const p = overlay.querySelector(".notif-panel");
      gsap.killTweensOf(overlay);
      if (p) gsap.killTweensOf(p);
      gsap.to(p, { opacity: 0, y: -12, scale: 0.95, duration: 0.2, ease: "power2.in", force3D: true });
      gsap.to(overlay, { opacity: 0, duration: 0.2, force3D: true, onComplete: () => overlay.remove() });
    } else {
      overlay.remove();
    }
  }
  window._closeNotifPanel = _closeNotifPanel;
  document.addEventListener("DOMContentLoaded", async () => {
    updateAuthUI();
    const token = localStorage.getItem("token");
    if (localStorage.getItem("user_logged_in") === "true" && token) {
      try {
        const r = await fetch(`${window.API_BASE || ""}/api/auth/me`, {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (r.status === 401) {
          localStorage.removeItem("token");
          localStorage.removeItem("user_logged_in");
          localStorage.removeItem("user_name");
          localStorage.removeItem("user_student_id");
          localStorage.removeItem("user_id");
          updateAuthUI();
          showToast("\u767B\u5F55\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55", "warning");
        } else {
          _startNotifPolling();
          if (Notification && Notification.permission === "default") {
            Notification.requestPermission().catch(() => {
            });
          }
        }
      } catch {
      }
    } else if (localStorage.getItem("user_logged_in") === "true" && !token) {
      localStorage.removeItem("user_logged_in");
      localStorage.removeItem("user_name");
      localStorage.removeItem("user_student_id");
      updateAuthUI();
    }
  });
  function switchPage(pageName) {
    const navMenu = document.querySelector(".nav-menu");
    const hamburger = document.querySelector(".hamburger");
    if (navMenu && navMenu.classList.contains("active")) {
      navMenu.style.transition = "none";
      navMenu.classList.remove("active");
      if (hamburger) hamburger.classList.remove("active");
      requestAnimationFrame(() => {
        navMenu.style.transition = "";
      });
    }
    const navLinks = document.querySelectorAll(".nav-page-link");
    navLinks.forEach((link) => link.classList.remove("active"));
    const activeLink = document.querySelector(`[data-page="${pageName}"]`);
    if (activeLink) {
      activeLink.classList.add("active");
    }
    if (typeof window.motionSwitchPage === "function") {
      window.motionSwitchPage(pageName, { forceGSAP: true });
    } else {
      const pages = document.querySelectorAll(".page");
      pages.forEach((page) => page.classList.remove("active"));
      const targetPage = document.getElementById(`${pageName}-page`);
      if (targetPage) targetPage.classList.add("active");
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    if (pageName === "cloud" && typeof nasLoadFiles === "function") {
      nasLoadFiles();
    }
    if (pageName === "monitor") {
      if (typeof window._monitorStart === "function") window._monitorStart();
    } else {
      if (typeof window._monitorStop === "function") window._monitorStop();
    }
    if (pageName === "yiban") {
      const iframe = document.getElementById("yiban-iframe");
      if (iframe && !iframe.getAttribute("src")) {
        iframe.src = "/yooc/login?_reset=1";
      }
    }
    const wallFab = document.getElementById("wall-fab");
    if (wallFab) {
      wallFab.style.display = pageName === "wall" ? "flex" : "none";
    }
  }
  window._onPageSwitch = function(pageName) {
    if (pageName === "cloud" && typeof nasLoadFiles === "function") {
      nasLoadFiles();
    }
    if (pageName === "monitor") {
      if (typeof window._monitorStart === "function") window._monitorStart();
    } else {
      if (typeof window._monitorStop === "function") window._monitorStop();
    }
    if (pageName === "yiban") {
      const iframe = document.getElementById("yiban-iframe");
      if (iframe && !iframe.getAttribute("src")) {
        iframe.src = "/yooc/login?_reset=1";
      }
    }
    const wallFab = document.getElementById("wall-fab");
    if (wallFab) {
      wallFab.style.display = pageName === "wall" ? "flex" : "none";
    }
  };
  document.querySelectorAll(".nav-page-link").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const pageName = e.currentTarget.getAttribute("data-page");
      switchPage(pageName);
    });
  });
  if (typeof window.toggleAuthModal !== "function" || !window._gsapAuthModalReady) {
    window.toggleAuthModal = function toggleAuthModal2() {
      const modal = document.getElementById("auth-modal");
      if (!modal) return;
      const content = modal.querySelector(".modal-content");
      const isOpening = !modal.classList.contains("active");
      if (typeof gsap !== "undefined") {
        gsap.killTweensOf(modal);
        if (content) gsap.killTweensOf(content);
        if (isOpening) {
          if (window.pauseBlobBreathing) window.pauseBlobBreathing();
          gsap.set(modal, { clearProps: "all" });
          if (content) gsap.set(content, { clearProps: "all" });
          modal.classList.add("active");
          modal.style.animation = "none";
          if (content) content.style.animation = "none";
          gsap.fromTo(modal, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "power2.out" });
          if (content) gsap.fromTo(content, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: "power2.out", delay: 0.05 });
        } else {
          const tl = gsap.timeline({
            onComplete: () => {
              modal.classList.remove("active");
              if (content) gsap.set(content, { clearProps: "all" });
              gsap.set(modal, { clearProps: "all" });
              modal.style.animation = "";
              if (content) content.style.animation = "";
              if (window.resumeBlobBreathing) window.resumeBlobBreathing();
            }
          });
          if (content) tl.to(content, { y: 12, opacity: 0, duration: 0.18, ease: "power2.in" }, 0);
          tl.to(modal, { opacity: 0, duration: 0.18, ease: "power2.in" }, 0.02);
        }
        return;
      }
      if (isOpening) {
        if (content) {
          content.style.opacity = "";
          content.style.transform = "";
        }
        modal.style.opacity = "";
        modal.classList.add("active");
      } else {
        modal.classList.remove("active");
        if (content) {
          content.style.opacity = "";
          content.style.transform = "";
        }
        modal.style.opacity = "";
      }
    };
  }
  window.addEventListener("click", (e) => {
    const modal = document.getElementById("auth-modal");
    if (e.target === modal && modal.classList.contains("active")) {
      toggleAuthModal();
    }
  });
  var teachSessionActive = false;
  function updateTeachStatus(online, text) {
    const statusEl = document.getElementById("teach-status");
    if (!statusEl) return;
    statusEl.className = "teach-status " + (online ? "teach-status-online" : "teach-status-offline");
    const textEl = statusEl.querySelector(".status-text");
    if (textEl) textEl.textContent = text || (online ? "\u5DF2\u8FDE\u63A5" : "\u672A\u8FDE\u63A5");
  }
  function hidePlaceholder() {
    const ph = document.getElementById("teach-placeholder");
    if (ph) ph.style.display = "none";
  }
  function _showTeachResult(resultDiv) {
    if (!resultDiv) return;
    if (resultDiv.style.display === "block" && resultDiv._shown) return;
    resultDiv.style.display = "block";
    resultDiv._shown = true;
    if (typeof gsap !== "undefined") {
      gsap.fromTo(
        resultDiv,
        { opacity: 0, y: 18, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: "power2.out", clearProps: "transform" }
      );
    }
  }
  function _hideTeachResult(resultDiv) {
    if (!resultDiv) return;
    resultDiv._shown = false;
    if (typeof gsap !== "undefined" && resultDiv.style.display !== "none" && resultDiv.style.display !== "") {
      gsap.to(resultDiv, {
        opacity: 0,
        y: 12,
        duration: 0.25,
        ease: "power2.in",
        onComplete: () => {
          resultDiv.style.display = "none";
          gsap.set(resultDiv, { clearProps: "all" });
        }
      });
    } else {
      resultDiv.style.display = "none";
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    const teachForm = document.getElementById("teach-form");
    if (teachForm) {
      teachForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const studentId = document.getElementById("student-id").value;
        const webvpnPassword = document.getElementById("webvpn-password").value;
        const teachPassword = document.getElementById("teach-password").value;
        const rememberPassword = document.getElementById("remember-password").checked;
        if (!studentId || !webvpnPassword || !teachPassword) {
          showToast("\u8BF7\u586B\u5199\u6240\u6709\u5FC5\u586B\u9879", "warning");
          return;
        }
        connectToTeachSystem(studentId, webvpnPassword, teachPassword);
      });
    }
  });
  var teachSessionToken = null;
  var teachSessionStudentId = null;
  async function connectToTeachSystem(studentId, webvpnPassword, teachPassword) {
    const resultDiv = document.getElementById("teach-result");
    const content = document.getElementById("result-content");
    hidePlaceholder();
    content.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">\u6B63\u5728\u8FDE\u63A5 WebVPN \u548C\u6559\u52A1\u7CFB\u7EDF\uFF0C\u8BF7\u7A0D\u5019...</p>';
    _showTeachResult(resultDiv);
    updateTeachStatus(false, "\u8FDE\u63A5\u4E2D...");
    try {
      const response = await fetch(`${window.API_BASE}/api/teach/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: studentId,
          webvpn_password: webvpnPassword,
          teach_password: teachPassword
        })
      });
      const data = await response.json();
      if (!data.success) {
        updateTeachStatus(false, "\u8FDE\u63A5\u5931\u8D25");
        let debugHtml = `
                <div class="query-error">
                    <p style="font-size: 1.05rem; margin-bottom: 0.5rem; font-weight: 600;">\u8FDE\u63A5\u5931\u8D25</p>
                    <p style="color: var(--red); margin-bottom: 0.8rem;"><strong>${escapeHtml(data.message)}</strong></p>
            `;
        if (data.debug_logs && Array.isArray(data.debug_logs)) {
          debugHtml += `<details style="margin-top: 0.5rem;"><summary style="cursor:pointer; font-size:0.82rem; color:var(--text-secondary);">\u67E5\u770B\u8C03\u8BD5\u65E5\u5FD7</summary>`;
          debugHtml += `<div style="background: var(--bg-color); border-left: 3px solid var(--red); padding: 0.8rem; border-radius: 4px; margin-top: 0.5rem; max-height: 300px; overflow-y: auto; font-size: 0.78rem; font-family: monospace; line-height: 1.5;">`;
          data.debug_logs.forEach((log) => {
            let logColor = "inherit";
            if (log.includes("\u2713") || log.includes("\u6210\u529F")) logColor = "#2e7d32";
            if (log.includes("\u274C") || log.includes("\u5931\u8D25")) logColor = "#d32f2f";
            if (log.includes("\u9A8C\u8BC1\u7801")) logColor = "#1976d2";
            debugHtml += `<div style="color: ${logColor};">${escapeHtml(log)}</div>`;
          });
          debugHtml += `</div></details>`;
        }
        debugHtml += `</div>`;
        content.innerHTML = debugHtml;
        return;
      }
      teachSessionToken = data.session_token;
      teachSessionStudentId = studentId;
      teachSessionActive = true;
      updateTeachStatus(true, `${studentId} \u5DF2\u8FDE\u63A5`);
      const loginBody = document.getElementById("teach-login-body");
      const toggleIcon = document.getElementById("login-toggle-icon");
      if (loginBody && !loginBody.classList.contains("collapsed")) {
        loginBody.classList.add("collapsed");
        if (toggleIcon) toggleIcon.classList.add("collapsed");
      }
      let successHtml = `
            <div class="query-success">
                <p style="font-size: 1rem; margin-bottom: 0.3rem; font-weight: 600; color: var(--green);">\u8FDE\u63A5\u6210\u529F</p>
                <p style="font-size: 0.9rem; color: var(--text-secondary);">
                    \u5B66\u53F7 ${escapeHtml(studentId)}${data.student_name ? " \xB7 " + escapeHtml(data.student_name) : ""} \u2014 \u70B9\u51FB\u4E0A\u65B9\u6309\u94AE\u5F00\u59CB\u67E5\u8BE2
                </p>
        `;
      if (data.debug_logs && Array.isArray(data.debug_logs)) {
        successHtml += `<details style="margin-top: 0.5rem;"><summary style="cursor:pointer; font-size:0.8rem; color:var(--text-secondary);">\u8FDE\u63A5\u65E5\u5FD7</summary>`;
        successHtml += `<div style="background: var(--bg-color); border-left: 3px solid var(--green); padding: 0.6rem; border-radius: 4px; margin-top: 0.4rem; max-height: 200px; overflow-y: auto; font-size: 0.76rem; font-family: monospace; line-height: 1.4;">`;
        data.debug_logs.forEach((log) => {
          let logColor = "inherit";
          if (log.includes("\u2713") || log.includes("\u6210\u529F")) logColor = "#2e7d32";
          if (log.includes("\u274C") || log.includes("\u5931\u8D25")) logColor = "#d32f2f";
          successHtml += `<div style="color: ${logColor};">${escapeHtml(log)}</div>`;
        });
        successHtml += `</div></details>`;
      }
      successHtml += `</div>`;
      content.innerHTML = successHtml;
    } catch (error) {
      console.error("\u8FDE\u63A5\u9519\u8BEF:", error);
      updateTeachStatus(false, "\u8FDE\u63A5\u9519\u8BEF");
      content.innerHTML = `
            <div class="query-error">
                <p style="font-size: 1rem; font-weight: 600;">\u53D1\u751F\u9519\u8BEF</p>
                <p style="font-size: 0.88rem;">${escapeHtml(error.message)}</p>
                <p style="font-size: 0.82rem; color: var(--text-secondary); margin-top: 0.5rem;">
                    \u8BF7\u786E\u4FDD\u540E\u7AEF\u670D\u52A1\u6B63\u5728\u8FD0\u884C
                </p>
            </div>
        `;
      teachSessionActive = false;
    }
  }
  function escapeHtml(text) {
    if (text == null) return "";
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };
    return String(text).replace(/[&<>"']/g, (m) => map[m]);
  }
  function confirmDisconnect() {
    teachSessionToken = null;
    teachSessionStudentId = null;
    teachSessionActive = false;
    updateTeachStatus(false, "\u672A\u8FDE\u63A5");
    const connectedBar = document.getElementById("teach-connected-bar");
    const formWrapper = document.getElementById("teach-login-form-wrapper");
    if (connectedBar) connectedBar.style.display = "none";
    if (formWrapper) formWrapper.style.display = "";
    const resultDiv = document.getElementById("teach-result");
    const content = document.getElementById("result-content");
    _hideTeachResult(resultDiv);
    if (content) content.innerHTML = "";
    showToast("\u5DF2\u65AD\u5F00\u8FDE\u63A5\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55", "info");
  }
  window.confirmDisconnect = confirmDisconnect;
  function updateQuickLoginVisibility() {
    const hasTeachInfo = !!localStorage.getItem("token");
    const quickBtn = document.getElementById("quick-login-btn");
    const disabledDiv = document.getElementById("quick-login-disabled");
    if (hasTeachInfo) {
      if (quickBtn) quickBtn.style.display = "";
      if (disabledDiv) disabledDiv.style.display = "none";
    } else {
      if (quickBtn) quickBtn.style.display = "none";
      if (disabledDiv) disabledDiv.style.display = "";
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    updateQuickLoginVisibility();
  });
  document.addEventListener("click", () => {
    document.querySelectorAll(".custom-select.active").forEach((s) => {
      s.classList.remove("active");
    });
  });
  var loginForm = document.getElementById("login-form");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const studentId = document.getElementById("login-student-id").value.trim();
      const teachPassword = document.getElementById("login-password").value;
      const statusEl = document.getElementById("login-status");
      if (!studentId || !teachPassword) {
        if (statusEl) {
          statusEl.textContent = "\u8BF7\u8F93\u5165\u5B66\u53F7\u548C\u6559\u52A1\u5BC6\u7801";
          statusEl.className = "auth-status status-error";
        }
        showToast("\u8BF7\u8F93\u5165\u5B66\u53F7\u548C\u6559\u52A1\u5BC6\u7801", "warning");
        return;
      }
      const btn = loginForm.querySelector(".btn");
      const origText = btn ? btn.textContent : "\u767B\u5F55";
      if (btn) {
        btn.textContent = "\u767B\u5F55\u4E2D\u2026";
        btn.disabled = true;
      }
      if (statusEl) {
        statusEl.textContent = "\u6B63\u5728\u9A8C\u8BC1\u2026";
        statusEl.className = "auth-status status-info";
      }
      try {
        const API = window.API_BASE || "";
        const response = await fetch(`${API}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ student_id: studentId, teach_password: teachPassword })
        });
        const data = await response.json();
        if (data.success) {
          localStorage.setItem("user_student_id", studentId);
          localStorage.setItem("user_name", data.name || studentId);
          localStorage.setItem("user_logged_in", "true");
          if (data.token) localStorage.setItem("token", data.token);
          if (data.user && data.user.id) localStorage.setItem("user_id", data.user.id);
          if (statusEl) {
            statusEl.textContent = "\u767B\u5F55\u6210\u529F \u2713";
            statusEl.className = "auth-status status-success";
          }
          setTimeout(() => {
            toggleAuthModal();
            if (statusEl) {
              statusEl.textContent = "";
              statusEl.className = "auth-status";
            }
            updateAuthUI();
            updateQuickLoginVisibility();
            _startNotifPolling();
            showToast(`\u6B22\u8FCE\u56DE\u6765\uFF0C${data.name || studentId} \u{1F389}`, "success");
          }, 600);
        } else {
          if (statusEl) {
            statusEl.textContent = data.message || "\u767B\u5F55\u5931\u8D25";
            statusEl.className = "auth-status status-error";
          }
          showToast(data.message || "\u767B\u5F55\u5931\u8D25", "error");
        }
      } catch (err) {
        console.error("\u767B\u5F55\u9519\u8BEF:", err);
        if (statusEl) {
          statusEl.textContent = "\u7F51\u7EDC\u9519\u8BEF\uFF0C\u8BF7\u786E\u4FDD\u540E\u7AEF\u670D\u52A1\u8FD0\u884C\u4E2D";
          statusEl.className = "auth-status status-error";
        }
        showToast("\u7F51\u7EDC\u9519\u8BEF\uFF0C\u8BF7\u786E\u4FDD\u540E\u7AEF\u670D\u52A1\u8FD0\u884C\u4E2D", "error");
      } finally {
        if (btn) {
          btn.textContent = origText;
          btn.disabled = false;
        }
      }
    });
  }
  var registerForm = document.getElementById("register-form");
  if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const studentId = document.getElementById("register-student-id").value.trim();
      const webvpnPassword = document.getElementById("register-webvpn-password").value;
      const teachPassword = document.getElementById("register-teach-password").value;
      const statusEl = document.getElementById("register-status");
      if (!studentId || !webvpnPassword || !teachPassword) {
        if (statusEl) {
          statusEl.textContent = "\u8BF7\u586B\u5199\u6240\u6709\u5B57\u6BB5";
          statusEl.className = "auth-status status-error";
        }
        return;
      }
      const btn = registerForm.querySelector(".btn");
      const origText = btn ? btn.textContent : "\u9A8C\u8BC1\u5E76\u6CE8\u518C";
      if (btn) {
        btn.textContent = "\u9A8C\u8BC1\u4E2D\u2026";
        btn.disabled = true;
      }
      if (statusEl) {
        statusEl.textContent = "\u6B63\u5728\u901A\u8FC7\u6559\u52A1\u7CFB\u7EDF\u9A8C\u8BC1\u8EAB\u4EFD\uFF0C\u8BF7\u7A0D\u5019\u2026";
        statusEl.className = "auth-status status-info";
      }
      try {
        const API = window.API_BASE || "";
        const response = await fetch(`${API}/api/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            student_id: studentId,
            webvpn_password: webvpnPassword,
            teach_password: teachPassword
          })
        });
        const data = await response.json();
        if (data.success) {
          localStorage.setItem("user_student_id", studentId);
          localStorage.setItem("user_name", data.name || studentId);
          localStorage.setItem("user_logged_in", "true");
          if (data.token) localStorage.setItem("token", data.token);
          if (data.user && data.user.id) localStorage.setItem("user_id", data.user.id);
          sessionStorage.setItem("teach_student_id", studentId);
          sessionStorage.setItem("teach_webvpn_password", webvpnPassword);
          sessionStorage.setItem("teach_password", teachPassword);
          if (statusEl) {
            statusEl.textContent = `\u6CE8\u518C\u6210\u529F\uFF01\u6B22\u8FCE ${data.name || studentId}`;
            statusEl.className = "auth-status status-success";
          }
          setTimeout(() => {
            toggleAuthModal();
            if (statusEl) {
              statusEl.textContent = "";
              statusEl.className = "auth-status";
            }
            updateAuthUI();
            updateQuickLoginVisibility();
            showToast(`\u6CE8\u518C\u6210\u529F\uFF0C\u6B22\u8FCE ${data.name || studentId} \u2728`, "success");
          }, 1e3);
        } else {
          if (statusEl) {
            statusEl.textContent = data.message || "\u6CE8\u518C\u5931\u8D25";
            statusEl.className = "auth-status status-error";
          }
          showToast(data.message || "\u6CE8\u518C\u5931\u8D25", "error");
        }
      } catch (err) {
        console.error("\u6CE8\u518C\u9519\u8BEF:", err);
        if (statusEl) {
          statusEl.textContent = "\u7F51\u7EDC\u9519\u8BEF";
          statusEl.className = "auth-status status-error";
        }
        showToast("\u7F51\u7EDC\u9519\u8BEF\uFF0C\u8BF7\u786E\u4FDD\u540E\u7AEF\u670D\u52A1\u8FD0\u884C\u4E2D", "error");
      } finally {
        if (btn) {
          btn.textContent = origText;
          btn.disabled = false;
        }
      }
    });
  }
  document.querySelectorAll(".nav-link").forEach((link) => {
    link.addEventListener("click", () => {
      const navMenu = document.querySelector(".nav-menu");
      const hamburger = document.querySelector(".hamburger");
      if (navMenu) navMenu.classList.remove("active");
      if (hamburger) hamburger.classList.remove("active");
    });
  });
  var fileInput = document.getElementById("file-input");
  if (fileInput) {
    fileInput.addEventListener("change", (e) => {
      const files = e.target.files;
      if (files.length > 0) {
        console.log("\u6587\u4EF6\u4E0A\u4F20:", files);
        showToast(`\u5DF2\u9009\u62E9 ${files.length} \u4E2A\u6587\u4EF6\uFF0C\u529F\u80FD\u5F00\u53D1\u4E2D`, "info");
      }
    });
  }
  var uploadBox = document.querySelector(".upload-box");
  if (uploadBox) {
    uploadBox.addEventListener("dragover", (e) => {
      e.preventDefault();
      uploadBox.style.borderColor = "var(--accent)";
      uploadBox.style.background = "var(--accent-bg)";
    });
    uploadBox.addEventListener("dragleave", (e) => {
      e.preventDefault();
      uploadBox.style.borderColor = "";
      uploadBox.style.background = "";
    });
    uploadBox.addEventListener("drop", (e) => {
      e.preventDefault();
      uploadBox.style.borderColor = "";
      uploadBox.style.background = "";
      const files = e.dataTransfer.files;
      console.log("\u62D6\u62FD\u4E0A\u4F20:", files);
      showToast(`\u62D6\u62FD ${files.length} \u4E2A\u6587\u4EF6\uFF0C\u529F\u80FD\u5F00\u53D1\u4E2D`, "info");
    });
  }
  function initializeTheme() {
    const savedTheme = localStorage.getItem("theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = savedTheme ? savedTheme === "dark" : prefersDark;
    if (isDark) {
      document.body.classList.add("dark-theme");
      updateThemeButton(true);
    } else {
      document.body.classList.remove("dark-theme");
      updateThemeButton(false);
    }
    if (typeof window.transitionBackground === "function") {
      window.transitionBackground(isDark);
    }
  }
  function updateThemeButton(isDark) {
    const themeBtn = document.querySelector(".theme-btn");
    if (themeBtn) {
      const lightIcon = themeBtn.querySelector(".theme-icon-light");
      const darkIcon = themeBtn.querySelector(".theme-icon-dark");
      if (lightIcon && darkIcon) {
        lightIcon.style.display = isDark ? "none" : "inline";
        darkIcon.style.display = isDark ? "inline" : "none";
      }
      themeBtn.title = isDark ? "\u5207\u6362\u4E3A\u6D45\u8272\u4E3B\u9898" : "\u5207\u6362\u4E3A\u6DF1\u8272\u4E3B\u9898";
    }
  }
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (!localStorage.getItem("theme")) {
      if (e.matches) {
        document.body.classList.add("dark-theme");
        updateThemeButton(true);
      } else {
        document.body.classList.remove("dark-theme");
        updateThemeButton(false);
      }
    }
  });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeTheme);
  } else {
    initializeTheme();
  }
  function yibanRecognizeCodes() {
    const textarea = document.getElementById("yiban-recognize-input");
    const resultDiv = document.getElementById("yiban-recognize-result");
    const codesSpan = document.getElementById("yiban-recognized-codes");
    if (!textarea || !resultDiv || !codesSpan) return;
    const text = textarea.value.trim();
    if (!text) {
      showToast("\u8BF7\u5148\u7C98\u8D34\u5305\u542B\u9080\u8BF7\u7801\u7684\u6587\u672C", "warning");
      return;
    }
    const codes = [];
    const pattern = /优课课群[：:]\s*([A-Z0-9]{8})/g;
    let m;
    while ((m = pattern.exec(text)) !== null) {
      if (!codes.includes(m[1])) codes.push(m[1]);
    }
    if (codes.length === 0) {
      showToast("\u672A\u8BC6\u522B\u5230\u8BFE\u7FA4\u7801\uFF08\u683C\u5F0F\uFF1A\u4F18\u8BFE\u8BFE\u7FA4\uFF1AXXXXXXXX\uFF09", "warning");
      resultDiv.style.display = "none";
      return;
    }
    codesSpan.innerHTML = codes.map(
      (code) => `<span class="recognize-code-tag" onclick="yibanFillCode('${code}')" title="\u70B9\u51FB\u586B\u5165\u9080\u8BF7\u7801">${code}</span>`
    ).join("");
    resultDiv.style.display = "";
    yibanFillCode(codes[0]);
    showToast(`\u6210\u529F\u8BC6\u522B ${codes.length} \u4E2A\u9080\u8BF7\u7801`, "success");
  }
  function yibanFillCode(code) {
    const input = document.getElementById("yiban-invite-code");
    if (input) {
      input.value = code;
      input.focus();
      input.style.borderColor = "var(--green)";
      input.style.boxShadow = "0 0 0 3px rgba(92, 184, 92, 0.2)";
      setTimeout(() => {
        input.style.borderColor = "";
        input.style.boxShadow = "";
      }, 1500);
    }
    showToast(`\u5DF2\u586B\u5165\u9080\u8BF7\u7801: ${code}`, "success");
  }
  document.addEventListener("DOMContentLoaded", () => {
    const textarea = document.getElementById("yiban-recognize-input");
    if (textarea) {
      textarea.addEventListener("input", () => {
        if (textarea.value.length > 10) yibanRecognizeCodes();
      });
    }
    fetch("/yooc/_clear", { credentials: "same-origin" }).catch(() => {
    });
    _yibanClearProxyCookies();
    const iframe = document.getElementById("yiban-iframe");
    if (iframe) iframe.removeAttribute("src");
    _yibanInitPinchZoom();
  });
  function _yibanClearProxyCookies() {
    const cookies = document.cookie.split(";");
    for (const c of cookies) {
      const name = c.split("=")[0].trim();
      if (!name) continue;
      for (const path of ["/yooc", "/yooc/", "/"]) {
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=${path}`;
      }
    }
  }
  var _yibanZoomScale = 1;
  function _yibanApplyZoom() {
    const iframe = document.getElementById("yiban-iframe");
    const label = document.getElementById("yiban-zoom-label");
    if (iframe) {
      iframe.style.transform = `scale(${_yibanZoomScale})`;
      iframe.style.width = 100 / _yibanZoomScale + "%";
      iframe.style.height = 100 / _yibanZoomScale + "%";
    }
    if (label) label.textContent = Math.round(_yibanZoomScale * 100) + "%";
  }
  function _yibanInitPinchZoom() {
    const wrapper = document.getElementById("yiban-iframe-wrapper");
    if (!wrapper) return;
    let startDist = 0;
    let startScale = 1;
    let overlay = wrapper.querySelector(".yiban-pinch-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "yiban-pinch-overlay";
      overlay.style.cssText = "position:absolute;top:0;left:0;width:100%;height:100%;z-index:10;touch-action:none;pointer-events:none;";
      wrapper.appendChild(overlay);
    }
    function getDist(t) {
      const dx = t[0].clientX - t[1].clientX;
      const dy = t[0].clientY - t[1].clientY;
      return Math.sqrt(dx * dx + dy * dy);
    }
    wrapper.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        startDist = getDist(e.touches);
        startScale = _yibanZoomScale;
        overlay.style.pointerEvents = "auto";
      }
    }, { passive: false });
    wrapper.addEventListener("touchmove", (e) => {
      if (e.touches.length === 2 && startDist > 0) {
        e.preventDefault();
        const dist = getDist(e.touches);
        const ratio = dist / startDist;
        _yibanZoomScale = Math.max(0.4, Math.min(3, startScale * ratio));
        _yibanApplyZoom();
      }
    }, { passive: false });
    wrapper.addEventListener("touchend", (e) => {
      if (e.touches.length < 2) {
        startDist = 0;
        overlay.style.pointerEvents = "none";
      }
    });
  }
  (function initMonitor() {
    const CIRCUMFERENCE = 2 * Math.PI * 52;
    const API = "";
    function setGauge(id, pct) {
      const el = document.getElementById(id);
      if (!el) return;
      const clamped = Math.max(0, Math.min(100, pct));
      const offset = CIRCUMFERENCE * (1 - clamped / 100);
      el.style.strokeDasharray = CIRCUMFERENCE;
      el.style.strokeDashoffset = offset;
      el.classList.remove("tier-low", "tier-mid", "tier-high", "tier-crit");
      if (clamped < 40) el.classList.add("tier-low");
      else if (clamped < 65) el.classList.add("tier-mid");
      else if (clamped < 85) el.classList.add("tier-high");
      else el.classList.add("tier-crit");
    }
    function setText(id, text) {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    }
    const sparkData = [];
    const SPARK_MAX = 40;
    let sparkCanvas = null;
    let sparkCtx = null;
    function initSparkline() {
      sparkCanvas = document.getElementById("net-sparkline");
      if (!sparkCanvas) return;
      sparkCtx = sparkCanvas.getContext("2d");
      const rect = sparkCanvas.parentElement.getBoundingClientRect();
      sparkCanvas.width = rect.width * (window.devicePixelRatio || 1);
      sparkCanvas.height = rect.height * (window.devicePixelRatio || 1);
      sparkCtx.scale(window.devicePixelRatio || 1, window.devicePixelRatio || 1);
    }
    function pushSparkValue(val) {
      sparkData.push(val);
      if (sparkData.length > SPARK_MAX) sparkData.shift();
    }
    function drawSparkline() {
      if (!sparkCtx || !sparkCanvas) return;
      const w = sparkCanvas.width / (window.devicePixelRatio || 1);
      const h = sparkCanvas.height / (window.devicePixelRatio || 1);
      sparkCtx.clearRect(0, 0, w, h);
      if (sparkData.length < 2) return;
      const max = Math.max(...sparkData, 1);
      const step = w / (SPARK_MAX - 1);
      sparkCtx.beginPath();
      sparkCtx.moveTo(0, h);
      sparkData.forEach((v, i) => {
        const x = i * step;
        const y = h - v / max * (h - 4);
        if (i === 0) sparkCtx.lineTo(x, y);
        else sparkCtx.lineTo(x, y);
      });
      sparkCtx.lineTo((sparkData.length - 1) * step, h);
      sparkCtx.closePath();
      const isDark = document.body.classList.contains("dark-theme");
      const grad = sparkCtx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, isDark ? "rgba(74,144,217,0.25)" : "rgba(74,144,217,0.18)");
      grad.addColorStop(1, "rgba(74,144,217,0.02)");
      sparkCtx.fillStyle = grad;
      sparkCtx.fill();
      sparkCtx.beginPath();
      sparkData.forEach((v, i) => {
        const x = i * step;
        const y = h - v / max * (h - 4);
        i === 0 ? sparkCtx.moveTo(x, y) : sparkCtx.lineTo(x, y);
      });
      sparkCtx.strokeStyle = isDark ? "rgba(74,144,217,0.7)" : "rgba(74,144,217,0.55)";
      sparkCtx.lineWidth = 1.5;
      sparkCtx.stroke();
    }
    function fmtBytes(b) {
      if (b < 1024) return b + " B";
      if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " KB";
      if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + " MB";
      return (b / (1024 * 1024 * 1024)).toFixed(1) + " GB";
    }
    let sysInfoLoaded = false;
    let _lastProcHash = "";
    let _lastGaugeVals = {};
    function _mHash(arr) {
      const s = JSON.stringify(arr);
      let h = 0;
      for (let i = 0; i < s.length; i++) h = (h << 5) - h + s.charCodeAt(i) | 0;
      return h.toString(36);
    }
    function setGaugeIfChanged(id, pct) {
      if (_lastGaugeVals[id] !== pct) {
        _lastGaugeVals[id] = pct;
        setGauge(id, pct);
      }
    }
    function setTextIfChanged(id, text) {
      const el = document.getElementById(id);
      if (el && el.textContent !== String(text)) el.textContent = text;
    }
    function _setGaugeCounter(id, value) {
      const el = document.getElementById(id);
      if (!el) return;
      const strVal = String(value);
      if (el._lastCounterVal === strVal) return;
      el._lastCounterVal = strVal;
      if (window._animateCounterValue) {
        window._animateCounterValue(el, value);
      } else {
        el.textContent = strVal;
      }
    }
    async function refreshData() {
      try {
        const res = await fetch(`${API}/api/system/stats`, { cache: "no-store" });
        if (!res.ok) throw new Error("API error");
        const d = await res.json();
        if (!sysInfoLoaded || d.sys_model) {
          setText("sys-model", d.sys_model || "\u672A\u77E5");
          setText("sys-chip", d.sys_chip || "\u672A\u77E5");
          setText("sys-memory", d.sys_memory || "\u672A\u77E5");
          setText("sys-os", d.sys_os || "\u672A\u77E5");
          sysInfoLoaded = true;
        }
        const uptimeEl = document.querySelector(".uptime-text");
        if (uptimeEl && d.uptime_text && uptimeEl.textContent !== d.uptime_text) {
          uptimeEl.textContent = d.uptime_text;
        }
        const cpu = Math.round(d.cpu_pct || 0);
        const mem = Math.round(d.mem_pct || 0);
        const disk = Math.round(d.disk_pct || 0);
        setGaugeIfChanged("gauge-cpu", cpu);
        setGaugeIfChanged("gauge-mem", mem);
        setGaugeIfChanged("gauge-disk", disk);
        const gpuPct = d.gpu_pct;
        if (gpuPct !== null && gpuPct !== void 0) {
          setGaugeIfChanged("gauge-gpu", Math.round(gpuPct));
          _setGaugeCounter("gauge-gpu-val", Math.round(gpuPct));
          const gpuMemInfo = d.gpu_mem_used_fmt && d.gpu_mem_total_fmt ? `${d.gpu_mem_used_fmt} / ${d.gpu_mem_total_fmt}` : d.gpu_name || "GPU";
          setTextIfChanged("gauge-gpu-sub", gpuMemInfo);
        } else {
          setGaugeIfChanged("gauge-gpu", 0);
          _setGaugeCounter("gauge-gpu-val", "--");
          setTextIfChanged("gauge-gpu-sub", d.gpu_name || "\u4E0D\u53EF\u7528");
        }
        _setGaugeCounter("gauge-cpu-val", cpu);
        _setGaugeCounter("gauge-mem-val", mem);
        _setGaugeCounter("gauge-disk-val", disk);
        setTextIfChanged("gauge-cpu-sub", `${d.cpu_count_physical || "?"}\u6838 / ${d.cpu_count_logical || "?"}\u7EBF\u7A0B`);
        setTextIfChanged("gauge-mem-sub", `${d.mem_used_fmt || "?"} / ${d.mem_total_fmt || "?"}`);
        setTextIfChanged("gauge-disk-sub", `${d.disk_used_fmt || "?"} / ${d.disk_total_fmt || "?"}`);
        setTextIfChanged("net-up-speed", d.net_up_speed_fmt || "-- B/s");
        setTextIfChanged("net-down-speed", d.net_down_speed_fmt || "-- B/s");
        setTextIfChanged("net-up-total", d.net_sent_total_fmt || "--");
        setTextIfChanged("net-down-total", d.net_recv_total_fmt || "--");
        pushSparkValue(d.net_down_speed || 0);
        drawSparkline();
        const cpuTemp = d.cpu_temp;
        if (cpuTemp !== null && cpuTemp !== void 0) {
          setTextIfChanged("temp-cpu", cpuTemp + "\xB0C");
          const cpuBar = document.getElementById("temp-cpu-bar");
          if (cpuBar) cpuBar.style.width = Math.min(cpuTemp, 100) + "%";
        } else {
          setTextIfChanged("temp-cpu", "N/A");
        }
        setTextIfChanged("temp-ssd", "N/A");
        const procBody = document.getElementById("process-list-body");
        if (procBody && d.processes && d.processes.length > 0) {
          const procHash = _mHash(d.processes);
          if (procHash !== _lastProcHash) {
            _lastProcHash = procHash;
            procBody.innerHTML = d.processes.map((p) => `
                        <div class="process-item">
                            <span class="proc-name">${p.name}</span>
                            <span class="proc-cpu">${(p.cpu || 0).toFixed(1)}%</span>
                            <span class="proc-mem">${fmtBytes(p.mem || 0)}</span>
                        </div>
                    `).join("");
          }
        }
      } catch (err) {
        console.warn("[Monitor] \u83B7\u53D6\u7CFB\u7EDF\u6570\u636E\u5931\u8D25:", err.message);
      }
    }
    let _monitorTimer = null;
    function startMonitor() {
      if (_monitorTimer) return;
      initSparkline();
      refreshData();
      _monitorTimer = setInterval(refreshData, 3e3);
    }
    function stopMonitor() {
      if (_monitorTimer) {
        clearInterval(_monitorTimer);
        _monitorTimer = null;
      }
    }
    window._monitorStart = startMonitor;
    window._monitorStop = stopMonitor;
    const monitorPage = document.getElementById("monitor-page");
    if (monitorPage && monitorPage.classList.contains("active")) {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", startMonitor);
      } else {
        startMonitor();
      }
    }
  })();
  console.log("[OK] \u9875\u9762\u7BA1\u7406\u811A\u672C\u52A0\u8F7D\u6210\u529F");
  console.log("[OK] \u4E3B\u9898\u7CFB\u7EDF\u5DF2\u521D\u59CB\u5316");
  var nasCurrentView = "personal";
  async function nasLoadFiles() {
    const token = localStorage.getItem("token");
    if (!token) {
      document.getElementById("files-list").innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);padding:2rem;">\u8BF7\u5148\u767B\u5F55\u540E\u67E5\u770B\u6587\u4EF6</td></tr>';
      return;
    }
    const API = window.API_BASE || "";
    try {
      const res = await fetch(`${API}/api/nas/files?view=${nasCurrentView}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.message || "\u52A0\u8F7D\u5931\u8D25", "error");
        return;
      }
      const q = data.quota;
      const pFill = document.getElementById("quota-personal-fill");
      const pText = document.getElementById("quota-personal-text");
      const sFill = document.getElementById("quota-shared-fill");
      const sText = document.getElementById("quota-shared-text");
      if (pFill) pFill.style.width = q.personal_pct + "%";
      if (pText) pText.textContent = `${q.personal_used_fmt} / ${q.personal_limit_fmt}`;
      if (sFill) sFill.style.width = q.shared_pct + "%";
      if (sText) sText.textContent = `${q.shared_used_fmt} / ${q.shared_limit_fmt}`;
      const tbody = document.getElementById("files-list");
      const fileList = data.files || [];
      if (!fileList.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);padding:2rem;">${nasCurrentView === "personal" ? "\u4E2A\u4EBA\u7A7A\u95F4\u6682\u65E0\u6587\u4EF6" : "\u5171\u4EAB\u7A7A\u95F4\u6682\u65E0\u6587\u4EF6"}</td></tr>`;
        return;
      }
      tbody.innerHTML = fileList.map((f) => {
        const date = f.uploaded_at ? new Date(f.uploaded_at).toLocaleDateString("zh-CN") : "-";
        const shareBadge = f.shared ? '<span class="share-badge shared">\u5DF2\u5171\u4EAB</span>' : '<span class="share-badge private">\u79C1\u6709</span>';
        const shareBtn = nasCurrentView === "personal" ? `<button class="file-btn share" onclick="nasToggleShare('${_escAttr(f.file_key)}')">${f.shared ? "\u53D6\u6D88\u5171\u4EAB" : "\u5171\u4EAB"}</button>` : f.file_key && f.file_key.startsWith("shared/") ? `<button class="file-btn share" onclick="nasToggleShare('${_escAttr(f.file_key)}')">\u53D6\u56DE</button>` : "";
        return `<tr>
                <td><div class="file-name"><span class="file-icon">${_esc(f.icon)}</span><span class="file-name-text" title="${_escAttr(f.name)}">${_esc(f.name)}</span></div></td>
                <td><span class="uploader-name">${_esc(f.uploader)}</span></td>
                <td><span class="file-size">${_esc(f.size)}</span></td>
                <td><span class="file-date">${date}</span></td>
                <td>${shareBadge}</td>
                <td><div class="file-actions">
                    <button class="file-btn" onclick="nasDownload('${_escAttr(f.file_key)}')">\u4E0B\u8F7D</button>
                    <button class="file-btn rename" onclick="nasRename('${_escAttr(f.file_key)}', '${_escAttr(f.name)}')">\u91CD\u547D\u540D</button>
                    ${shareBtn}
                    <button class="file-btn delete" onclick="nasDelete('${_escAttr(f.file_key)}')">\u5220\u9664</button>
                </div></td>
            </tr>`;
      }).join("");
    } catch (e) {
      console.error("NAS load error:", e);
      showToast("NAS \u52A0\u8F7D\u5931\u8D25\uFF0C\u8BF7\u786E\u4FDD\u540E\u7AEF\u8FD0\u884C\u4E2D", "error");
    }
  }
  function _esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function _escAttr(s) {
    return String(s || "").replace(/'/g, "\\'").replace(/"/g, "&quot;");
  }
  async function nasUploadFile() {
    const input = document.getElementById("file-input");
    const file = input.files[0];
    if (!file) return;
    const token = localStorage.getItem("token");
    if (!token) {
      showToast("\u8BF7\u5148\u767B\u5F55", "warning");
      return;
    }
    const isShared = document.getElementById("upload-shared").checked;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("shared", isShared ? "true" : "false");
    const API = window.API_BASE || "";
    try {
      showToast("\u6B63\u5728\u4E0A\u4F20\u2026", "info");
      const res = await fetch(`${API}/api/nas/upload`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        showToast(`\u4E0A\u4F20\u6210\u529F\uFF1A${data.file.name}`, "success");
        input.value = "";
        nasLoadFiles();
      } else {
        showToast(data.message || "\u4E0A\u4F20\u5931\u8D25", "error");
      }
    } catch (e) {
      console.error("Upload error:", e);
      showToast("\u4E0A\u4F20\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC", "error");
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    const zone = document.getElementById("upload-drop-zone");
    if (!zone) return;
    ["dragenter", "dragover"].forEach((ev) => {
      zone.addEventListener(ev, (e) => {
        e.preventDefault();
        zone.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      zone.addEventListener(ev, (e) => {
        e.preventDefault();
        zone.classList.remove("drag-over");
      });
    });
    zone.addEventListener("drop", (e) => {
      const file = e.dataTransfer.files[0];
      if (!file) return;
      const input = document.getElementById("file-input");
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      nasUploadFile();
    });
  });
  window.addEventListener("hashchange", () => {
    if (location.hash === "#cloud" && typeof nasLoadFiles === "function") nasLoadFiles();
  });
})();
