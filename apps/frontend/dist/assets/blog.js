(() => {
  // ../../../Personal-Website-main/frontend/js/blog.js
  var CampusWall = class {
    constructor() {
      this.api = window.API_BASE || "";
      this.categories = {
        confession: { label: "\u8868\u767D\u5899", icon: "\u{1F48C}", color: "#E8825D" },
        treehole: { label: "\u6811\u6D1E", icon: "\u{1F333}", color: "#4A90D9" },
        help: { label: "\u5B66\u4E1A\u4E92\u52A9", icon: "\u{1F4DA}", color: "#5CB85C" },
        market: { label: "\u5408\u79DF/\u4E8C\u624B", icon: "\u{1F3F7}\uFE0F", color: "#BD7F57" },
        food: { label: "\u5403\u5403\u559D\u559D", icon: "\u{1F35C}", color: "#D9A457" },
        game: { label: "\u6E38\u620F/\u5A31\u4E50", icon: "\u{1F3AE}", color: "#9380BA" },
        feedback: { label: "\u5410\u69FD/\u5EFA\u8BAE", icon: "\u{1F4AC}", color: "#D9534F" },
        lost: { label: "\u5931\u7269\u62DB\u9886", icon: "\u{1F50D}", color: "#6AB2C8" }
      };
      this.expandedCategory = null;
      this.postCache = {};
      this.currentPage = {};
      this.autoRefreshTimer = null;
      this.init();
    }
    /* ═══════════════════════════════════════════
       初始化
       ═══════════════════════════════════════════ */
    init() {
      this._bindTileClicks();
      this._bindComposeForm();
      this._initCustomSelect();
      this._preloadPreviews();
      this._initFab();
      this._startAutoRefresh();
    }
    /* FAB 按钮动画 */
    _initFab() {
      const fab = document.getElementById("wall-fab");
      if (!fab) return;
      fab.addEventListener("click", () => {
        const svg = fab.querySelector("svg");
        if (svg && typeof gsap !== "undefined") {
          gsap.fromTo(svg, { rotation: 0, scale: 1 }, {
            rotation: 135,
            scale: 0.85,
            duration: 0.3,
            ease: "back.out(2)",
            yoyo: true,
            repeat: 1
          });
        }
      });
    }
    /* 博客内容自动刷新 - 5秒刷新一次预览列表
     * 优化：页面不可见时跳过（省电+省流量） */
    _startAutoRefresh() {
      if (this.autoRefreshTimer) clearInterval(this.autoRefreshTimer);
      this.autoRefreshTimer = setInterval(() => {
        if (document.hidden) return;
        const wallPage = document.getElementById("wall-page");
        if (wallPage && !wallPage.classList.contains("active")) return;
        const cats = Object.keys(this.categories);
        cats.forEach((cat) => {
          if (this.expandedCategory === cat) {
            this.refreshCategory(cat).catch(() => {
            });
          } else {
            this._loadPreview(cat).catch(() => {
            });
          }
        });
      }, 5e3);
    }
    /* 停止自动刷新 */
    _stopAutoRefresh() {
      if (this.autoRefreshTimer) {
        clearInterval(this.autoRefreshTimer);
        this.autoRefreshTimer = null;
      }
    }
    _preloadPreviews() {
      const cats = Object.keys(this.categories);
      cats.forEach((cat) => {
        this.currentPage[cat] = 1;
      });
      const schedule = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 800 }) : (fn) => setTimeout(fn, 120);
      const batch = 3;
      let idx = 0;
      const loadBatch = () => {
        const end = Math.min(idx + batch, cats.length);
        for (let i = idx; i < end; i++) this._loadPreview(cats[i]);
        idx = end;
        if (idx < cats.length) schedule(loadBatch);
      };
      loadBatch();
    }
    async _loadPreview(category) {
      const tile = document.querySelector(`.wall-tile[data-category="${category}"]`);
      if (!tile) return;
      const preview = tile.querySelector(".wall-tile-preview");
      if (!preview) return;
      const { ok, data } = await this._request(`/posts?category=${category}&per_page=3`);
      if (!ok || !data.posts || data.posts.length === 0) {
        preview.innerHTML = '<span class="preview-empty">\u8FD8\u6CA1\u6709\u52A8\u6001 \u2728</span>';
        return;
      }
      this.postCache[category] = data.posts;
      preview.innerHTML = data.posts.map(
        (p) => `<span class="preview-line">${this._esc(this._truncate(p.content, 18))}</span>`
      ).join("");
      if (typeof gsap !== "undefined") {
        gsap.fromTo(
          preview.children,
          { opacity: 0, x: -8 },
          { opacity: 1, x: 0, duration: 0.3, stagger: 0.06, ease: "power2.out" }
        );
      }
    }
    /* ═══════════════════════════════════════════
       磁贴点击 → FLIP 展开
       ═══════════════════════════════════════════ */
    _bindTileClicks() {
      document.querySelectorAll(".wall-tile").forEach((tile) => {
        tile.addEventListener("click", (e) => {
          if (this.expandedCategory) return;
          const cat = tile.dataset.category;
          if (cat) this.expandTile(cat, tile);
        });
      });
    }
    async expandTile(category, tileEl) {
      if (this.expandedCategory) return;
      this.expandedCategory = category;
      const meta = this.categories[category];
      const rect = tileEl.getBoundingClientRect();
      const _sbw = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = "hidden";
      if (_sbw > 0) document.body.style.paddingRight = _sbw + "px";
      const overlay = document.createElement("div");
      overlay.className = "wall-expand-overlay";
      overlay.id = "wall-expand-overlay";
      overlay.innerHTML = `
            <div class="wall-expand-panel" id="wall-expand-panel" style="--tile-color:${meta.color}">
                <div class="expand-left">
                    <button class="expand-back-btn" title="\u8FD4\u56DE">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <div class="expand-hero-icon">${meta.icon}</div>
                    <h2 class="expand-title">${meta.label}</h2>
                    <p class="expand-desc">${this._getCategoryDesc(category)}</p>
                    <div class="expand-stats" id="expand-stats">
                        <div class="expand-stat-item">
                            <span class="stat-num" id="expand-post-count">\u2014</span>
                            <span class="stat-label">\u6761\u52A8\u6001</span>
                        </div>
                        <div class="expand-stat-item">
                            <span class="stat-num" id="expand-like-count">\u2014</span>
                            <span class="stat-label">\u70B9\u8D5E</span>
                        </div>
                        <div class="expand-stat-item">
                            <span class="stat-num" id="expand-view-count">\u2014</span>
                            <span class="stat-label">\u6D4F\u89C8</span>
                        </div>
                    </div>
                    <div class="expand-heat" id="expand-heat">
                        <div class="expand-heat-header">
                            <span class="heat-label">\u{1F525} \u677F\u5757\u70ED\u5EA6</span>
                            <span class="heat-value" id="expand-heat-value">\u2014</span>
                        </div>
                        <div class="expand-heat-bar">
                            <div class="expand-heat-fill" id="expand-heat-fill"></div>
                        </div>
                        <div class="expand-heat-extra">
                            <span id="expand-today-new">\u2014 \u6761\u4ECA\u65E5\u65B0\u589E</span>
                            <span id="expand-comment-count">\u2014 \u6761\u8BC4\u8BBA</span>
                        </div>
                    </div>
                    <button class="expand-compose-btn" onclick="campusWall.openPostModal('${category}')">
                        \u270F\uFE0F \u53D1\u5E03\u52A8\u6001
                    </button>
                </div>
                <div class="expand-right">
                    <div class="expand-posts-header">
                        <h3>\u6700\u65B0\u52A8\u6001</h3>
                        <button class="expand-refresh-btn" title="\u5237\u65B0" onclick="campusWall.refreshCategory('${category}')">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                        </button>
                    </div>
                    <div class="expand-posts-list" id="expand-posts-list">
                        <div class="wall-loading"><div class="loader"></div> \u52A0\u8F7D\u4E2D\u2026</div>
                    </div>
                    <div class="expand-load-more" id="expand-load-more" style="display:none;">
                        <button class="expand-more-btn" onclick="campusWall.loadMorePosts('${category}')">\u52A0\u8F7D\u66F4\u591A</button>
                    </div>
                </div>
                <div class="expand-detail" id="expand-detail">
                    <div class="expand-detail-inner" id="expand-detail-inner"></div>
                </div>
            </div>
        `;
      document.body.appendChild(overlay);
      overlay.querySelector(".expand-back-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        this.collapseTile();
      });
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay || !e.target.closest(".wall-expand-panel")) {
          this.collapseTile();
        }
      });
      const panel = overlay.querySelector(".wall-expand-panel");
      panel.addEventListener("click", (e) => {
        const interactive = e.target.closest("button, a, input, textarea, select, .expand-post-card, .detail-panel, .expand-compose-btn, .expand-more-btn, .expand-refresh-btn");
        if (interactive) return;
        const detail = document.getElementById("expand-detail");
        if (detail && detail.classList.contains("active")) {
          this.closePostDetail();
          return;
        }
        this.collapseTile();
      });
      this._escHandler = (e) => {
        if (e.key === "Escape") {
          const detail = document.getElementById("expand-detail");
          if (detail && detail.classList.contains("active")) {
            this.closePostDetail();
          } else {
            this.collapseTile();
          }
        }
      };
      document.addEventListener("keydown", this._escHandler);
      if (typeof gsap !== "undefined") {
        gsap.set(panel, { opacity: 0, scale: 0.96, force3D: true });
        gsap.set(overlay, { opacity: 0 });
        const tl = gsap.timeline({ defaults: { ease: "power2.out", force3D: true } });
        tl.to(overlay, { opacity: 1, duration: 0.18 }).to(panel, { opacity: 1, scale: 1, duration: 0.25 }, 0.04).fromTo(
          overlay.querySelectorAll(".expand-left, .expand-right"),
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.25, stagger: 0.05 },
          0.12
        );
      }
      this.currentPage[category] = 1;
      await this._loadExpandedPosts(category, true);
      this._loadCategoryStats(category);
    }
    /* ═══════════════════════════════════════════
       展开面板 — 板块统计数据
       ═══════════════════════════════════════════ */
    async _loadCategoryStats(category) {
      const { ok, data } = await this._request(`/categories/${category}/stats`);
      if (!ok) return;
      const setEl = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
      };
      setEl("expand-like-count", this._formatNum(data.total_likes || 0));
      setEl("expand-view-count", this._formatNum(data.total_views || 0));
      setEl("expand-today-new", `${data.today_new || 0} \u6761\u4ECA\u65E5\u65B0\u589E`);
      setEl("expand-comment-count", `${data.total_comments || 0} \u6761\u8BC4\u8BBA`);
      const posts = data.total_posts || 0;
      const likes = data.total_likes || 0;
      const views = data.total_views || 0;
      const today = data.today_new || 0;
      const heat = Math.min(100, Math.round(
        posts * 3 + likes * 2 + views * 0.1 + today * 15
      ));
      setEl("expand-heat-value", heat);
      const fill = document.getElementById("expand-heat-fill");
      if (fill && typeof gsap !== "undefined") {
        gsap.fromTo(fill, { width: "0%" }, { width: heat + "%", duration: 0.8, ease: "power2.out", delay: 0.3 });
      } else if (fill) {
        fill.style.width = heat + "%";
      }
      if (typeof gsap !== "undefined") {
        const statsArea = document.getElementById("expand-stats");
        const heatArea = document.getElementById("expand-heat");
        if (statsArea) gsap.fromTo(statsArea, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4, ease: "power2.out" });
        if (heatArea) gsap.fromTo(heatArea, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4, delay: 0.15, ease: "power2.out" });
      }
    }
    _formatNum(n) {
      if (n >= 1e4) return (n / 1e4).toFixed(1) + "w";
      if (n >= 1e3) return (n / 1e3).toFixed(1) + "k";
      return String(n);
    }
    async collapseTile() {
      if (!this.expandedCategory) return;
      const overlay = document.getElementById("wall-expand-overlay");
      if (!overlay) return;
      document.body.style.overflow = "";
      document.body.style.paddingRight = "";
      if (this._escHandler) {
        document.removeEventListener("keydown", this._escHandler);
        this._escHandler = null;
      }
      if (typeof gsap !== "undefined") {
        const panel = overlay.querySelector(".wall-expand-panel");
        gsap.killTweensOf(panel);
        gsap.killTweensOf(overlay);
        gsap.to(panel, { scale: 0.97, opacity: 0, duration: 0.18, ease: "power2.in", force3D: true });
        gsap.to(overlay, { opacity: 0, duration: 0.18, ease: "power2.in", onComplete: () => overlay.remove() });
      } else {
        overlay.remove();
      }
      const cat = this.expandedCategory;
      this.expandedCategory = null;
      this._loadPreview(cat);
    }
    /* ═══════════════════════════════════════════
       展开面板 — 帖子列表
       ═══════════════════════════════════════════ */
    async _loadExpandedPosts(category, reset = false) {
      const list = document.getElementById("expand-posts-list");
      const moreBtn = document.getElementById("expand-load-more");
      if (!list) return;
      if (reset) {
        list.innerHTML = '<div class="wall-loading"><div class="loader"></div> \u52A0\u8F7D\u4E2D\u2026</div>';
        this.currentPage[category] = 1;
      }
      const page = this.currentPage[category];
      const { ok, data } = await this._request(`/posts?category=${category}&per_page=10&page=${page}`);
      if (!ok) {
        if (reset) list.innerHTML = '<div class="expand-empty">\u52A0\u8F7D\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5</div>';
        return;
      }
      const posts = data.posts || [];
      const total = data.total || 0;
      const countEl = document.getElementById("expand-post-count");
      if (countEl) countEl.textContent = total;
      if (reset) list.innerHTML = "";
      if (posts.length === 0 && reset) {
        list.innerHTML = `
                <div class="expand-empty">
                    <div class="expand-empty-icon">\u{1F331}</div>
                    <p>\u8FD8\u6CA1\u6709\u52A8\u6001</p>
                    <p class="expand-empty-sub">\u53D1\u5E03\u7B2C\u4E00\u6761\uFF0C\u6253\u7834\u6C89\u9ED8\u5427\uFF01</p>
                </div>`;
        if (moreBtn) moreBtn.style.display = "none";
        return;
      }
      posts.forEach((p) => {
        const el = document.createElement("div");
        el.className = "expand-post-card";
        const deviceTag = p.device ? `<span class="epc-device">${this._esc(p.device)}</span>` : "";
        el.innerHTML = `
                <div class="epc-glow"></div>
                <div class="epc-header">
                    ${this._avatarHtml(p.author_name, p.author_avatar, "epc-avatar")}
                    <div class="epc-info">
                        <span class="epc-author">${this._esc(p.author_name)}${deviceTag}</span>
                        <span class="epc-time">${this._relTime(p.created_at)}</span>
                    </div>
                </div>
                <div class="epc-content">${this._esc(this._truncate(p.content, 140))}</div>
                <div class="epc-footer">
                    <span class="epc-stat">\u2764\uFE0F ${p.likes}</span>
                    <span class="epc-stat">\u{1F4AC} ${p.comment_count}</span>
                    <span class="epc-stat">\u{1F441} ${p.views}</span>
                </div>
            `;
        el.addEventListener("click", () => this.openPostDetail(p.id));
        list.appendChild(el);
      });
      if (moreBtn) moreBtn.style.display = page * 10 < total ? "" : "none";
      this._bindCardGlow(list);
      if (typeof gsap !== "undefined" && posts.length) {
        const cards = list.querySelectorAll(".expand-post-card");
        const newCards = Array.from(cards).slice(-posts.length);
        gsap.fromTo(
          newCards,
          { opacity: 0, y: 16, scale: 0.97 },
          { opacity: 1, y: 0, scale: 1, duration: 0.35, stagger: 0.04, ease: "power2.out" }
        );
      }
    }
    async loadMorePosts(category) {
      this.currentPage[category] = (this.currentPage[category] || 1) + 1;
      await this._loadExpandedPosts(category, false);
    }
    async refreshCategory(category) {
      const btn = document.querySelector(".expand-refresh-btn svg");
      if (btn && typeof gsap !== "undefined") {
        gsap.to(btn, { rotation: "+=360", duration: 0.5, ease: "power2.inOut" });
      }
      await this._loadExpandedPosts(category, true);
    }
    /* ═══════════════════════════════════════════
       帖子详情 — 滑入面板
       ═══════════════════════════════════════════ */
    async openPostDetail(postId) {
      const detail = document.getElementById("expand-detail");
      const inner = document.getElementById("expand-detail-inner");
      if (!detail || !inner) return;
      inner.innerHTML = '<div class="wall-loading"><div class="loader"></div></div>';
      detail.classList.add("active");
      this._bindDetailSwipeBack(detail);
      if (typeof gsap !== "undefined") {
        gsap.fromTo(
          detail,
          { x: "100%", opacity: 0 },
          { x: "0%", opacity: 1, duration: 0.4, ease: "power3.out" }
        );
      }
      const { ok, data } = await this._request(`/posts/${postId}`);
      if (!ok) {
        inner.innerHTML = '<div class="expand-empty">\u52A0\u8F7D\u5931\u8D25</div>';
        return;
      }
      const p = data;
      const isOwner = this._isPostOwner(p.author_id);
      const detailDevice = p.device ? `<span class="detail-device">${this._esc(p.device)}</span>` : "";
      inner.innerHTML = `
            <div class="detail-panel">
                <div class="detail-top-bar">
                    <button class="detail-back-btn" onclick="campusWall.closePostDetail()">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        <span>\u8FD4\u56DE\u5217\u8868</span>
                    </button>
                    ${isOwner ? `<button class="detail-delete-btn" onclick="campusWall.deletePost(${p.id})" title="\u5220\u9664\u6B64\u5E16">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                        <span>\u5220\u9664</span>
                    </button>` : ""}
                </div>
                <div class="detail-meta">
                    ${this._avatarHtml(p.author_name, p.author_avatar, "detail-avatar")}
                    <div class="detail-author-info">
                        <span class="detail-author-name">${this._esc(p.author_name)}${detailDevice}</span>
                        <span class="detail-time">${this._relTime(p.created_at)}</span>
                    </div>
                    <span class="badge badge-primary">${this.categories[p.category]?.label || p.category}</span>
                </div>
                <div class="detail-body">${this._esc(p.content)}</div>
                <div class="detail-actions">
                    <button class="detail-like-btn" id="detail-like-btn" onclick="campusWall.likePost(${p.id})">
                        <span class="like-heart">\u2665</span>
                        <span class="like-count">${p.likes}</span>
                    </button>
                    <span class="detail-stat-item">\u{1F441} ${p.views}</span>
                    <span class="detail-stat-item">\u{1F4AC} ${p.comment_count}</span>
                </div>
                <div class="detail-comments">
                    <h4>\u8BC4\u8BBA (${p.comment_count})</h4>
                    <div class="detail-comments-list" id="detail-comments-list">
                        ${(p.comments || []).length === 0 ? '<div class="expand-empty" style="padding:1rem 0;font-size:0.85rem">\u6682\u65E0\u8BC4\u8BBA\uFF0C\u6765\u8BF4\u4E24\u53E5\u5427</div>' : (p.comments || []).map((c) => this._renderComment(c)).join("")}
                    </div>
                    <form class="detail-comment-form" onsubmit="campusWall.submitComment(event, ${p.id})">
                        <div class="comment-input-row">
                            <textarea id="comment-input" placeholder="\u5199\u4E00\u6761\u8BC4\u8BBA\u2026" rows="2" required></textarea>
                            <button type="submit" class="comment-send-btn" title="\u53D1\u9001">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                            </button>
                        </div>
                        <label class="checkbox-label">
                            <input type="checkbox" id="comment-anon"> \u533F\u540D\u8BC4\u8BBA
                        </label>
                    </form>
                </div>
            </div>
        `;
      if (typeof gsap !== "undefined") {
        gsap.fromTo(
          inner.querySelectorAll(".detail-meta, .detail-body, .detail-actions, .detail-comments"),
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.3, stagger: 0.06, delay: 0.15, ease: "power2.out" }
        );
      }
    }
    closePostDetail() {
      const detail = document.getElementById("expand-detail");
      if (!detail) return;
      if (typeof gsap !== "undefined") {
        gsap.to(detail, {
          x: "100%",
          opacity: 0,
          duration: 0.3,
          ease: "power2.in",
          onComplete: () => detail.classList.remove("active")
        });
      } else {
        detail.classList.remove("active");
      }
    }
    /* 移动端右滑返回 — 在详情面板上右滑关闭 */
    _bindDetailSwipeBack(detailEl) {
      if (detailEl._swipeBound) return;
      detailEl._swipeBound = true;
      let sx = 0, sy = 0, tracking = false;
      const onStart = (e) => {
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        tracking = true;
      };
      const onMove = (e) => {
        if (!tracking) return;
        const dx = e.touches[0].clientX - sx;
        const dy = e.touches[0].clientY - sy;
        if (dx > 12 && Math.abs(dy) < dx * 0.6) {
          if (typeof gsap !== "undefined") {
            gsap.set(detailEl, { x: Math.max(0, dx - 12) });
          }
        }
      };
      const onEnd = (e) => {
        if (!tracking) return;
        tracking = false;
        const dx = (e.changedTouches[0]?.clientX || 0) - sx;
        if (dx > 80) {
          this.closePostDetail();
        } else if (typeof gsap !== "undefined") {
          gsap.to(detailEl, { x: 0, duration: 0.25, ease: "power2.out" });
        }
      };
      detailEl.addEventListener("touchstart", onStart, { passive: true });
      detailEl.addEventListener("touchmove", onMove, { passive: true });
      detailEl.addEventListener("touchend", onEnd, { passive: true });
    }
    _renderComment(c) {
      const replyInfo = c.reply_to_name ? `<span class="comment-reply-tag">\u21A9 \u56DE\u590D <b>${this._esc(c.reply_to_name)}</b></span>` : "";
      return `
            <div class="comment-card" data-comment-id="${c.id}" data-author-name="${this._esc(c.author_name)}" data-author-id="${c.author_id || ""}">
                ${this._avatarHtml(c.author_name, c.author_avatar, "comment-avatar", `onclick="campusWall.showUserCard(${c.author_id || 0}, this)" title="\u67E5\u770B\u7528\u6237\u4FE1\u606F"`)}
                <div class="comment-body-wrap">
                    <div class="comment-meta-row">
                        <span class="comment-name">${this._esc(c.author_name)}</span>
                        ${replyInfo}
                        <span class="comment-time">${this._relTime(c.created_at)}</span>
                    </div>
                    <p class="comment-text">${this._esc(c.content)}</p>
                </div>
                <button class="comment-reply-btn" title="\u56DE\u590D" onclick="campusWall.setReplyTarget(${c.id}, '${this._esc(c.author_name).replace(/'/g, "\\'")}')">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>
                    \u56DE\u590D
                </button>
            </div>
        `;
    }
    /* ═══════════════════════════════════════════
       点赞 & 评论 & 回复
       ═══════════════════════════════════════════ */
    _replyTarget = null;
    // { id, name }
    setReplyTarget(commentId, authorName) {
      this._replyTarget = { id: commentId, name: authorName };
      const input = document.getElementById("comment-input");
      if (input) {
        input.placeholder = `\u56DE\u590D ${authorName}\u2026`;
        input.focus();
      }
      let bar = document.getElementById("reply-context-bar");
      if (!bar) {
        const form = document.querySelector(".detail-comment-form");
        if (form) {
          bar = document.createElement("div");
          bar.id = "reply-context-bar";
          bar.className = "reply-context-bar";
          form.insertBefore(bar, form.firstChild);
        }
      }
      if (bar) {
        bar.innerHTML = `<span>\u21A9 \u56DE\u590D <b>${this._esc(authorName)}</b></span>
                <button class="reply-cancel-btn" onclick="campusWall.clearReplyTarget()">\u2715</button>`;
        bar.style.display = "flex";
      }
    }
    clearReplyTarget() {
      this._replyTarget = null;
      const input = document.getElementById("comment-input");
      if (input) input.placeholder = "\u5199\u4E00\u6761\u8BC4\u8BBA\u2026";
      const bar = document.getElementById("reply-context-bar");
      if (bar) bar.style.display = "none";
    }
    async likePost(postId) {
      if (!localStorage.getItem("token")) {
        this._toast("\u8BF7\u5148\u767B\u5F55\u540E\u518D\u70B9\u8D5E", "warning");
        return;
      }
      const btn = document.getElementById("detail-like-btn");
      if (btn && btn.classList.contains("liked")) {
        this._toast("\u4F60\u5DF2\u7ECF\u70B9\u8FC7\u8D5E\u4E86", "info");
        return;
      }
      const { ok, status, data } = await this._request(`/posts/${postId}/like`, { method: "POST" });
      if (ok && btn) {
        btn.querySelector(".like-count").textContent = data.likes;
        btn.classList.add("liked");
        if (typeof gsap !== "undefined") {
          gsap.fromTo(btn, { scale: 1.25 }, { scale: 1, duration: 0.5, ease: "elastic.out(1, 0.35)" });
        }
      } else if (status === 409) {
        if (btn) btn.classList.add("liked");
        this._toast("\u4F60\u5DF2\u7ECF\u70B9\u8FC7\u8D5E\u4E86", "info");
      } else if (status === 401) {
        this._toast("\u8BF7\u5148\u767B\u5F55\u540E\u518D\u70B9\u8D5E", "warning");
      }
    }
    async submitComment(e, postId) {
      e.preventDefault();
      const input = document.getElementById("comment-input");
      const anon = document.getElementById("comment-anon");
      const content = input?.value.trim();
      if (!content) return;
      const body = { content, is_anonymous: anon?.checked || false };
      if (this._replyTarget) body.reply_to_id = this._replyTarget.id;
      const { ok, status, data } = await this._request(`/posts/${postId}/comments`, {
        method: "POST",
        body: JSON.stringify(body)
      });
      if (status === 401) {
        this._toast("\u8BF7\u5148\u767B\u5F55", "warning");
        if (typeof toggleAuthModal === "function") toggleAuthModal();
        return;
      }
      if (status === 429) {
        this._toast(data.error || "\u64CD\u4F5C\u592A\u9891\u7E41\uFF0C\u8BF7\u7A0D\u540E", "warning");
        return;
      }
      if (!ok) {
        this._toast(data.error || "\u8BC4\u8BBA\u5931\u8D25", "error");
        return;
      }
      const list = document.getElementById("detail-comments-list");
      if (list) {
        const empty = list.querySelector(".expand-empty");
        if (empty) empty.remove();
        list.insertAdjacentHTML("beforeend", this._renderComment(data.comment));
        const last = list.lastElementChild;
        if (last && typeof gsap !== "undefined") {
          gsap.fromTo(last, { opacity: 0, y: 10, scale: 0.95 }, { opacity: 1, y: 0, scale: 1, duration: 0.35 });
        }
        list.scrollTop = list.scrollHeight;
      }
      if (input) input.value = "";
      this.clearReplyTarget();
      this._toast("\u8BC4\u8BBA\u6210\u529F", "success");
    }
    /* ═══════════════════════════════════════════
       发布帖子
       ═══════════════════════════════════════════ */
    openPostModal(defaultCategory) {
      const modal = document.getElementById("post-compose-modal");
      if (!modal) return;
      modal.classList.add("active");
      if (window.pauseBlobBreathing) window.pauseBlobBreathing();
      const statusEl = document.getElementById("compose-status");
      if (statusEl) {
        statusEl.textContent = "";
        statusEl.className = "auth-status";
      }
      if (defaultCategory) {
        this._setCustomSelectValue(defaultCategory);
      } else {
        this._resetCustomSelect();
      }
      if (typeof gsap !== "undefined") {
        const content = modal.querySelector(".modal-content");
        gsap.killTweensOf(modal);
        if (content) gsap.killTweensOf(content);
        gsap.set(modal, { opacity: 0 });
        if (content) gsap.set(content, { opacity: 0, scale: 0.9, y: 24 });
        gsap.to(modal, { opacity: 1, duration: 0.2, ease: "power2.out", force3D: true });
        if (content) gsap.to(content, { opacity: 1, scale: 1, y: 0, duration: 0.34, ease: "back.out(1.2)", delay: 0.03, force3D: true });
      }
    }
    closePostModal() {
      const modal = document.getElementById("post-compose-modal");
      if (!modal) return;
      if (typeof gsap !== "undefined") {
        const content = modal.querySelector(".modal-content");
        gsap.killTweensOf(modal);
        if (content) gsap.killTweensOf(content);
        gsap.to(content, {
          opacity: 0,
          scale: 0.93,
          y: 16,
          duration: 0.22,
          ease: "power2.in",
          force3D: true
        });
        gsap.to(modal, {
          opacity: 0,
          duration: 0.25,
          ease: "power2.in",
          force3D: true,
          onComplete: () => {
            modal.classList.remove("active");
            gsap.set(modal, { clearProps: "opacity" });
            if (content) gsap.set(content, { clearProps: "all" });
            document.getElementById("post-compose-form")?.reset();
            this._resetCustomSelect();
            if (window.resumeBlobBreathing) window.resumeBlobBreathing();
          }
        });
      } else {
        modal.classList.remove("active");
        this._resetCustomSelect();
        if (window.resumeBlobBreathing) window.resumeBlobBreathing();
      }
    }
    _bindComposeForm() {
      const form = document.getElementById("post-compose-form");
      if (!form) return;
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const content = document.getElementById("compose-content")?.value.trim();
        const category = document.getElementById("compose-category")?.value;
        const anonymous = document.getElementById("compose-anonymous")?.checked;
        if (!content || !category) {
          const statusEl2 = document.getElementById("compose-status");
          if (statusEl2) {
            statusEl2.textContent = !category ? "\u8BF7\u9009\u62E9\u5206\u7C7B" : "\u8BF7\u8F93\u5165\u5185\u5BB9";
            statusEl2.className = "auth-status status-warning";
          }
          return;
        }
        const statusEl = document.getElementById("compose-status");
        if (statusEl) {
          statusEl.textContent = "\u53D1\u5E03\u4E2D\u2026";
          statusEl.className = "auth-status status-info";
        }
        const { ok, status, data } = await this._request("/posts", {
          method: "POST",
          body: JSON.stringify({ content, category, is_anonymous: anonymous })
        });
        if (status === 401) {
          if (statusEl) {
            statusEl.textContent = "\u8BF7\u5148\u767B\u5F55";
            statusEl.className = "auth-status status-error";
          }
          setTimeout(() => {
            this.closePostModal();
            if (typeof toggleAuthModal === "function") toggleAuthModal();
          }, 800);
          return;
        }
        if (status === 429) {
          if (statusEl) {
            statusEl.textContent = data.error || "\u64CD\u4F5C\u592A\u9891\u7E41\uFF0C\u8BF7\u7A0D\u540E";
            statusEl.className = "auth-status status-warning";
          }
          return;
        }
        if (!ok) {
          if (statusEl) {
            statusEl.textContent = data.error || "\u53D1\u5E03\u5931\u8D25";
            statusEl.className = "auth-status status-error";
          }
          return;
        }
        this._toast("\u53D1\u5E03\u6210\u529F\uFF01", "success");
        this.closePostModal();
        requestAnimationFrame(() => {
          setTimeout(() => {
            if (this.expandedCategory === category) this.refreshCategory(category);
            this._loadPreview(category);
          }, 230);
        });
      });
    }
    /* ═══════════════════════════════════════════
       帖子卡片鼠标光源
       ═══════════════════════════════════════════ */
    _bindCardGlow(container) {
      const cards = container.querySelectorAll(".expand-post-card");
      cards.forEach((card) => {
        if (card._glowBound) return;
        card._glowBound = true;
        const glow = card.querySelector(".epc-glow");
        if (!glow) return;
        card.addEventListener("mousemove", (e) => {
          const rect = card.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          glow.style.setProperty("--gx", x + "px");
          glow.style.setProperty("--gy", y + "px");
          glow.style.opacity = "1";
        });
        card.addEventListener("mouseleave", () => {
          glow.style.opacity = "0";
        });
      });
    }
    /* ═══════════════════════════════════════════
       删除帖子
       ═══════════════════════════════════════════ */
    _isPostOwner(authorId) {
      if (!authorId) return false;
      const token = localStorage.getItem("token") || "";
      if (token.startsWith("token_for_")) {
        const uid = parseInt(token.split("_").pop(), 10);
        return uid === authorId;
      }
      const userId = parseInt(localStorage.getItem("user_id") || "0", 10);
      return userId === authorId;
    }
    async deletePost(postId) {
      const confirmed = await this._confirm("\u786E\u5B9A\u5220\u9664\u8FD9\u6761\u5E16\u5B50\u5417\uFF1F", "\u5220\u9664\u540E\u4E0D\u53EF\u6062\u590D\u3002");
      if (!confirmed) return;
      const { ok, data } = await this._request(`/posts/${postId}`, { method: "DELETE" });
      if (ok) {
        this._toast("\u5DF2\u5220\u9664", "success");
        this.closePostDetail();
        if (this.expandedCategory) {
          await this._loadExpandedPosts(this.expandedCategory, true);
          this._loadCategoryStats(this.expandedCategory);
        }
      } else {
        this._toast(data?.error || "\u5220\u9664\u5931\u8D25", "error");
      }
    }
    _confirm(title, message) {
      return new Promise((resolve) => {
        document.getElementById("wall-confirm-overlay")?.remove();
        const overlay = document.createElement("div");
        overlay.id = "wall-confirm-overlay";
        overlay.className = "wall-confirm-overlay";
        overlay.innerHTML = `
                <div class="wall-confirm-panel">
                    <div class="wall-confirm-icon">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                        </svg>
                    </div>
                    <h3 class="wall-confirm-title">${title}</h3>
                    <p class="wall-confirm-msg">${message}</p>
                    <div class="wall-confirm-actions">
                        <button class="wall-confirm-btn cancel">\u53D6\u6D88</button>
                        <button class="wall-confirm-btn danger">\u5220\u9664</button>
                    </div>
                </div>
            `;
        document.body.appendChild(overlay);
        if (typeof gsap !== "undefined") {
          gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.2, force3D: true });
          gsap.fromTo(
            overlay.querySelector(".wall-confirm-panel"),
            { opacity: 0, scale: 0.9, y: 16 },
            { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: "back.out(1.4)", delay: 0.03, force3D: true }
          );
        }
        const close = (result) => {
          if (typeof gsap !== "undefined") {
            gsap.to(
              overlay.querySelector(".wall-confirm-panel"),
              { opacity: 0, scale: 0.92, y: 10, duration: 0.2, ease: "power2.in", force3D: true }
            );
            gsap.to(overlay, { opacity: 0, duration: 0.2, force3D: true, onComplete: () => {
              overlay.remove();
              resolve(result);
            } });
          } else {
            overlay.remove();
            resolve(result);
          }
        };
        overlay.querySelector(".cancel").addEventListener("click", () => close(false));
        overlay.querySelector(".danger").addEventListener("click", () => close(true));
        overlay.addEventListener("click", (e) => {
          if (e.target === overlay) close(false);
        });
      });
    }
    /* ═══════════════════════════════════════════
       用户信息卡片（点击评论头像）
       ═══════════════════════════════════════════ */
    async showUserCard(authorId, avatarEl) {
      if (!authorId) {
        this._toast("\u533F\u540D\u7528\u6237", "info");
        return;
      }
      document.getElementById("user-info-card-popup")?.remove();
      const card = document.createElement("div");
      card.id = "user-info-card-popup";
      card.className = "user-info-card-popup";
      card.innerHTML = '<div class="uic-loading">\u52A0\u8F7D\u4E2D\u2026</div>';
      document.body.appendChild(card);
      const rect = avatarEl.getBoundingClientRect();
      card.style.top = rect.bottom + 8 + "px";
      card.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 280)) + "px";
      if (typeof gsap !== "undefined") {
        gsap.fromTo(card, { opacity: 0, y: -6, scale: 0.95 }, { opacity: 1, y: 0, scale: 1, duration: 0.25, ease: "back.out(1.3)", force3D: true });
      }
      const closeCard = (e) => {
        if (!card.contains(e.target) && e.target !== avatarEl) {
          if (typeof gsap !== "undefined") {
            gsap.to(card, { opacity: 0, y: -4, duration: 0.15, onComplete: () => card.remove() });
          } else {
            card.remove();
          }
          document.removeEventListener("click", closeCard);
        }
      };
      setTimeout(() => document.addEventListener("click", closeCard), 10);
      try {
        const res = await fetch(`${this.api}/api/auth/user/${authorId}/info`);
        const data = await res.json();
        if (!res.ok || !data.success) {
          card.innerHTML = '<div class="uic-loading">\u65E0\u6CD5\u83B7\u53D6\u7528\u6237\u4FE1\u606F</div>';
          return;
        }
        const u = data.user;
        const initial = (u.real_name || "?").charAt(0);
        const avatarHtml = u.avatar_url ? `<img class="uic-avatar-img" src="${this._esc(u.avatar_url)}" alt="">` : `<span class="uic-avatar-letter">${initial}</span>`;
        card.innerHTML = `
                <div class="uic-header">
                    <div class="uic-avatar">${avatarHtml}</div>
                    <div class="uic-name-area">
                        <span class="uic-name">${this._esc(u.real_name || "\u7528\u6237")}</span>
                        <span class="uic-gender">${this._esc(u.gender || "")}</span>
                    </div>
                </div>
                ${u.bio ? `<div class="uic-bio">${this._esc(u.bio)}</div>` : ""}
                <div class="uic-stats">
                    <span>\u{1F4DD} ${u.post_count ?? 0} \u52A8\u6001</span>
                    <span>\u{1F4AC} ${u.comment_count ?? 0} \u8BC4\u8BBA</span>
                </div>
                ${u.grade || u.major ? `<div class="uic-extra">${this._esc(u.grade || "")} ${this._esc(u.major || "")}</div>` : ""}
            `;
        if (typeof gsap !== "undefined") {
          gsap.fromTo(card.children, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.25, stagger: 0.04 });
        }
      } catch {
        card.innerHTML = '<div class="uic-loading">\u7F51\u7EDC\u9519\u8BEF</div>';
      }
    }
    /* ═══════════════════════════════════════════
       API / 工具函数
       ═══════════════════════════════════════════ */
    async _request(path, opts = {}) {
      const headers = { "Content-Type": "application/json", ...opts.headers || {} };
      const tk = localStorage.getItem("token");
      if (tk) headers["Authorization"] = `Bearer ${tk}`;
      try {
        const res = await fetch(`${this.api}/api/blog${path}`, { ...opts, headers });
        const data = await res.json();
        if (res.status === 401 && tk) {
          localStorage.removeItem("token");
          localStorage.removeItem("user_logged_in");
          localStorage.removeItem("user_info");
          if (typeof updateAuthUI === "function") updateAuthUI();
          if (typeof _stopNotifPolling === "function") _stopNotifPolling();
        }
        return { ok: res.ok, status: res.status, data };
      } catch (e) {
        return { ok: false, status: 0, data: { error: "\u7F51\u7EDC\u9519\u8BEF" } };
      }
    }
    _esc(t) {
      if (!t) return "";
      const d = document.createElement("div");
      d.textContent = t;
      return d.innerHTML;
    }
    _truncate(s, n) {
      return !s ? "" : s.length > n ? s.slice(0, n) + "\u2026" : s;
    }
    /** 渲染头像：有 avatar_url 用图片，否则显示首字母 */
    _avatarHtml(name, avatarUrl, cssClass, extraAttrs) {
      const letter = this._esc(name || "?").charAt(0);
      const attrs = extraAttrs ? " " + extraAttrs : "";
      if (avatarUrl) {
        return `<div class="${cssClass}"${attrs}><img src="${this._esc(avatarUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;"></div>`;
      }
      return `<div class="${cssClass}"${attrs}>${letter}</div>`;
    }
    _relTime(iso) {
      let s = iso;
      if (s && !s.endsWith("Z") && !s.includes("+") && !s.includes("-", 10)) s += "Z";
      const d = new Date(s), diff = Math.floor((Date.now() - d) / 6e4);
      if (diff < 1) return "\u521A\u521A";
      if (diff < 60) return `${diff}\u5206\u949F\u524D`;
      const h = Math.floor(diff / 60);
      if (h < 24) return `${h}\u5C0F\u65F6\u524D`;
      const days = Math.floor(h / 24);
      if (days < 7) return `${days}\u5929\u524D`;
      return `${d.getMonth() + 1}\u6708${d.getDate()}\u65E5`;
    }
    _getCategoryDesc(cat) {
      const descs = {
        confession: "\u52C7\u6562\u8BF4\u51FA\u5FC3\u91CC\u8BDD\uFF0C\u8BA9\u6E29\u6696\u5728\u6821\u56ED\u4F20\u9012",
        treehole: "\u533F\u540D\u503E\u8BC9\u70E6\u607C\u4E0E\u5FC3\u4E8B\uFF0C\u8FD9\u91CC\u503E\u542C\u4F60",
        help: "\u4E92\u5E2E\u4E92\u52A9\uFF0C\u4E00\u8D77\u653B\u514B\u5B66\u4E1A\u96BE\u5173",
        market: "\u95F2\u7F6E\u8F6C\u8BA9\u3001\u5408\u79DF\u4FE1\u606F\uFF0C\u4FBF\u5229\u6821\u56ED\u751F\u6D3B",
        food: "\u5206\u4EAB\u7F8E\u98DF\u63A2\u5E97\u3001\u98DF\u5802\u6D4B\u8BC4",
        game: "\u7EC4\u961F\u5F00\u9ED1\u3001\u7EBF\u4E0B\u9762\u57FA\u3001\u5A31\u4E50\u4E92\u52A8",
        feedback: "\u6821\u56ED\u5410\u69FD\u3001\u5EFA\u8BBE\u6027\u5EFA\u8BAE",
        lost: "\u4E22\u4E86\u4E1C\u897F\uFF1F\u6361\u5230\u4E1C\u897F\uFF1F\u6765\u8FD9\u91CC\u627E\u627E\u770B"
      };
      return descs[cat] || "";
    }
    _toast(msg, type = "info") {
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
        gsap.to(toast, { opacity: 0, y: -20, delay: 2.2, duration: 0.3, onComplete: () => toast.remove() });
      } else {
        setTimeout(() => toast.remove(), 2800);
      }
    }
    /* ═══════════════════════════════════════════
       自定义分类下拉框
       ═══════════════════════════════════════════ */
    _initCustomSelect() {
      const wrapper = document.getElementById("compose-category-select");
      const trigger = document.getElementById("compose-category-trigger");
      const dropdown = document.getElementById("compose-category-dropdown");
      const hidden = document.getElementById("compose-category");
      if (!wrapper || !trigger || !dropdown || !hidden) return;
      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        wrapper.classList.toggle("open");
      });
      dropdown.querySelectorAll(".custom-select-option").forEach((opt) => {
        opt.addEventListener("click", (e) => {
          e.stopPropagation();
          const value = opt.dataset.value;
          const icon = opt.querySelector(".cso-icon")?.textContent || "";
          const label = opt.textContent.trim();
          hidden.value = value;
          const textEl = trigger.querySelector(".custom-select-text");
          textEl.textContent = `${icon} ${label.replace(icon, "").trim()}`;
          textEl.classList.remove("placeholder");
          dropdown.querySelectorAll(".custom-select-option").forEach((o) => o.classList.remove("selected"));
          opt.classList.add("selected");
          wrapper.classList.remove("open");
        });
      });
      document.addEventListener("click", () => {
        wrapper.classList.remove("open");
      });
      wrapper.addEventListener("click", (e) => e.stopPropagation());
    }
    _setCustomSelectValue(value) {
      const wrapper = document.getElementById("compose-category-select");
      const hidden = document.getElementById("compose-category");
      const trigger = document.getElementById("compose-category-trigger");
      if (!wrapper || !hidden || !trigger) return;
      hidden.value = value;
      const opt = wrapper.querySelector(`.custom-select-option[data-value="${value}"]`);
      if (opt) {
        const icon = opt.querySelector(".cso-icon")?.textContent || "";
        const label = opt.textContent.trim();
        const textEl = trigger.querySelector(".custom-select-text");
        textEl.textContent = `${icon} ${label.replace(icon, "").trim()}`;
        textEl.classList.remove("placeholder");
        wrapper.querySelectorAll(".custom-select-option").forEach((o) => o.classList.remove("selected"));
        opt.classList.add("selected");
      }
    }
    _resetCustomSelect() {
      const wrapper = document.getElementById("compose-category-select");
      const hidden = document.getElementById("compose-category");
      const trigger = document.getElementById("compose-category-trigger");
      if (!wrapper || !hidden || !trigger) return;
      hidden.value = "";
      const textEl = trigger.querySelector(".custom-select-text");
      textEl.textContent = "\u8BF7\u9009\u62E9\u5206\u7C7B";
      textEl.classList.add("placeholder");
      wrapper.querySelectorAll(".custom-select-option").forEach((o) => o.classList.remove("selected"));
      wrapper.classList.remove("open");
    }
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      window.campusWall = new CampusWall();
    });
  } else {
    window.campusWall = new CampusWall();
  }
  document.addEventListener("click", (e) => {
    if (e.target.id === "post-compose-modal") window.campusWall?.closePostModal();
    if (e.target.id === "blog-editor-modal") closeBlogEditor();
  });
  var blogEditorAttachments = [];
  function openBlogEditor() {
    const modal = document.getElementById("blog-editor-modal");
    if (!modal) return;
    if (window.pauseBlobBreathing) window.pauseBlobBreathing();
    const wrapper = modal.querySelector(".blog-editor-wrapper");
    if (typeof gsap !== "undefined") {
      gsap.killTweensOf(modal);
      if (wrapper) gsap.killTweensOf(wrapper);
      gsap.set(modal, { opacity: 0, visibility: "visible" });
      if (wrapper) gsap.set(wrapper, { opacity: 0, scale: 0.9, y: 28 });
    }
    modal.style.display = "flex";
    const titleEl = document.getElementById("blog-editor-title");
    const contentEl = document.getElementById("blog-editor-content");
    const attachEl = document.getElementById("blog-editor-attachments");
    const statusEl = document.getElementById("blog-editor-status");
    const fileEl = document.getElementById("blog-file-input");
    if (titleEl) titleEl.value = "";
    if (contentEl) contentEl.innerHTML = "";
    if (attachEl) attachEl.innerHTML = "";
    if (statusEl) statusEl.textContent = "";
    if (fileEl) fileEl.value = "";
    _resetBlogEditorSelect();
    blogEditorAttachments = [];
    if (typeof gsap !== "undefined" && wrapper) {
      gsap.to(modal, { opacity: 1, duration: 0.22, ease: "power2.out", force3D: true });
      gsap.to(wrapper, { opacity: 1, scale: 1, y: 0, duration: 0.36, ease: "back.out(1.2)", delay: 0.04, force3D: true });
    }
    setTimeout(() => titleEl?.focus(), 120);
  }
  function closeBlogEditor() {
    const modal = document.getElementById("blog-editor-modal");
    if (!modal) return;
    const wrapper = modal.querySelector(".blog-editor-wrapper");
    if (typeof gsap !== "undefined" && wrapper) {
      gsap.killTweensOf(modal);
      gsap.killTweensOf(wrapper);
      gsap.to(wrapper, { opacity: 0, scale: 0.93, y: 16, duration: 0.2, ease: "power2.in", force3D: true });
      gsap.to(modal, {
        opacity: 0,
        duration: 0.24,
        ease: "power2.in",
        force3D: true,
        onComplete: () => {
          modal.style.display = "none";
          gsap.set(wrapper, { clearProps: "all" });
          gsap.set(modal, { clearProps: "opacity,visibility" });
          if (window.resumeBlobBreathing) window.resumeBlobBreathing();
        }
      });
    } else {
      modal.style.display = "none";
      if (window.resumeBlobBreathing) window.resumeBlobBreathing();
    }
  }
  function _escHtml(t) {
    const d = document.createElement("div");
    d.textContent = t;
    return d.innerHTML;
  }
  var blogEditorAutoSaveTimer = null;
  var AUTOSAVE_INTERVAL = 3e4;
  var AUTOSAVE_KEY = "blog_editor_draft";
  function _initBlogEditorAutoSave() {
    const autosaveCheckbox = document.getElementById("blog-editor-autosave");
    if (!autosaveCheckbox) return;
    autosaveCheckbox.addEventListener("change", (e) => {
      if (e.target.checked) {
        _startBlogEditorAutoSave();
        showToast("\u81EA\u52A8\u4FDD\u5B58\u5DF2\u542F\u7528", "info");
      } else {
        _stopBlogEditorAutoSave();
        showToast("\u81EA\u52A8\u4FDD\u5B58\u5DF2\u5173\u95ED", "info");
      }
    });
  }
  function _startBlogEditorAutoSave() {
    if (blogEditorAutoSaveTimer) clearInterval(blogEditorAutoSaveTimer);
    blogEditorAutoSaveTimer = setInterval(() => {
      const titleEl = document.getElementById("blog-editor-title");
      const contentEl = document.getElementById("blog-editor-content");
      const categoryEl = document.getElementById("blog-editor-category");
      if (titleEl || contentEl) {
        const draft = {
          title: titleEl?.value || "",
          content: contentEl?.innerHTML || "",
          category: categoryEl?.value || "",
          timestamp: Date.now()
        };
        try {
          localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(draft));
          const statusEl = document.getElementById("blog-editor-status");
          if (statusEl) {
            statusEl.textContent = "\u2713 \u5DF2\u4FDD\u5B58\u8349\u7A3F";
            statusEl.style.color = "var(--green, #5cb85c)";
            setTimeout(() => {
              statusEl.textContent = "";
            }, 2e3);
          }
        } catch (e) {
          console.warn("\u81EA\u52A8\u4FDD\u5B58\u5931\u8D25:", e);
        }
      }
    }, AUTOSAVE_INTERVAL);
  }
  function _stopBlogEditorAutoSave() {
    if (blogEditorAutoSaveTimer) {
      clearInterval(blogEditorAutoSaveTimer);
      blogEditorAutoSaveTimer = null;
    }
  }
  function _restoreBlogEditorDraft() {
    try {
      const draft = localStorage.getItem(AUTOSAVE_KEY);
      if (!draft) return;
      const data = JSON.parse(draft);
      const titleEl = document.getElementById("blog-editor-title");
      const contentEl = document.getElementById("blog-editor-content");
      const categoryEl = document.getElementById("blog-editor-category");
      if (titleEl && data.title) titleEl.value = data.title;
      if (contentEl && data.content) contentEl.innerHTML = data.content;
      if (categoryEl && data.category) {
        categoryEl.value = data.category;
        _updateBlogEditorCategoryDisplay(data.category);
      }
      showToast("\u5DF2\u6062\u590D\u8349\u7A3F", "info");
    } catch (e) {
      console.warn("\u6062\u590D\u8349\u7A3F\u5931\u8D25:", e);
    }
  }
  function _applyBlogEditorTheme(theme) {
    const contentEl = document.getElementById("blog-editor-content");
    if (!contentEl) return;
    contentEl.classList.remove("theme-default", "theme-minimal", "theme-colorful", "theme-dark");
    contentEl.classList.add(`theme-${theme}`);
    localStorage.setItem("blog_editor_theme", theme);
  }
  function _applyBlogEditorFontSize(size) {
    const contentEl = document.getElementById("blog-editor-content");
    if (!contentEl) return;
    const fontSizeMap = { small: "0.85rem", medium: "0.92rem", large: "1.05rem" };
    contentEl.style.fontSize = fontSizeMap[size] || fontSizeMap["medium"];
    localStorage.setItem("blog_editor_fontsize", size);
  }
  function _applyBlogEditorLineHeight(height) {
    const contentEl = document.getElementById("blog-editor-content");
    if (!contentEl) return;
    contentEl.style.lineHeight = height;
    localStorage.setItem("blog_editor_lineheight", height);
  }
  function _updateBlogEditorContentStats() {
    const contentEl = document.getElementById("blog-editor-content");
    const statusEl = document.getElementById("blog-editor-status");
    if (!contentEl || !statusEl) return;
    const text = contentEl.innerText;
    const charCount = text.length;
    const wordCount = text.trim().split(/\s+/).length;
    if (charCount > 1e3) {
      statusEl.textContent = `\u{1F4CA} ${charCount} \u5B57\u7B26 \xB7 ${wordCount} \u8BCD`;
      statusEl.style.color = "var(--text-tertiary)";
    }
  }
  var _blogEditorContentDebounceTimer = null;
  function _onBlogEditorContentInput() {
    clearTimeout(_blogEditorContentDebounceTimer);
    _blogEditorContentDebounceTimer = setTimeout(() => {
      _updateBlogEditorContentStats();
    }, 500);
  }
  function _initBlogEditorOptions() {
    const themeSelect = document.getElementById("blog-editor-theme");
    const fontsizeSelect = document.getElementById("blog-editor-fontsize");
    const lineheightSelect = document.getElementById("blog-editor-lineheight");
    const contentEl = document.getElementById("blog-editor-content");
    if (themeSelect) {
      themeSelect.value = localStorage.getItem("blog_editor_theme") || "default";
      themeSelect.addEventListener("change", (e) => _applyBlogEditorTheme(e.target.value));
      _applyBlogEditorTheme(themeSelect.value);
    }
    if (fontsizeSelect) {
      fontsizeSelect.value = localStorage.getItem("blog_editor_fontsize") || "medium";
      fontsizeSelect.addEventListener("change", (e) => _applyBlogEditorFontSize(e.target.value));
      _applyBlogEditorFontSize(fontsizeSelect.value);
    }
    if (lineheightSelect) {
      lineheightSelect.value = localStorage.getItem("blog_editor_lineheight") || "1.8";
      lineheightSelect.addEventListener("change", (e) => _applyBlogEditorLineHeight(e.target.value));
      _applyBlogEditorLineHeight(lineheightSelect.value);
    }
    if (contentEl) {
      contentEl.addEventListener("input", _onBlogEditorContentInput);
      contentEl.addEventListener("keydown", _onBlogEditorKeyDown);
    }
    _initBlogEditorAutoSave();
  }
  function _onBlogEditorKeyDown(e) {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    if (!e.shiftKey) {
      document.execCommand("insertText", false, "    ");
    } else {
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType !== Node.TEXT_NODE) return;
      const text = node.textContent;
      const offset = range.startOffset;
      let lineStart = text.lastIndexOf("\n", offset - 1) + 1;
      const lineText = text.substring(lineStart);
      const spacesToRemove = Math.min(4, lineText.length - lineText.trimStart().length);
      if (spacesToRemove <= 0) return;
      node.textContent = text.substring(0, lineStart) + text.substring(lineStart + spacesToRemove);
      const newOffset = Math.max(lineStart, offset - spacesToRemove);
      range.setStart(node, newOffset);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }
  var _originalOpenBlogEditor = openBlogEditor;
  openBlogEditor = function openBlogEditor2() {
    _originalOpenBlogEditor();
    setTimeout(() => {
      const autosaveCheckbox = document.getElementById("blog-editor-autosave");
      if (autosaveCheckbox && autosaveCheckbox.checked) {
        _restoreBlogEditorDraft();
      }
      _initBlogEditorOptions();
    }, 100);
  };
  var _originalCloseBlogEditor = closeBlogEditor;
  closeBlogEditor = function closeBlogEditor2() {
    _stopBlogEditorAutoSave();
    const editModeBtn = document.getElementById("blog-editor-edit-mode");
    const previewModeBtn = document.getElementById("blog-editor-preview-mode");
    const contentEl = document.getElementById("blog-editor-content");
    const previewContainer = document.getElementById("blog-editor-preview-container");
    if (editModeBtn) editModeBtn.classList.add("active");
    if (previewModeBtn) previewModeBtn.classList.remove("active");
    if (contentEl) contentEl.classList.remove("hidden");
    if (previewContainer) previewContainer.classList.remove("active");
    _originalCloseBlogEditor();
  };
  var BLOG_CAT_LABELS = {
    tech: "\u6280\u672F",
    life: "\u751F\u6D3B",
    study: "\u5B66\u4E60",
    essay: "\u968F\u7B14",
    share: "\u5206\u4EAB",
    other: "\u5176\u4ED6"
  };
  var blogCurrentPage = 1;
  var blogLoading = false;
  var _blogArticleCache = null;
  var BLOG_CACHE_TTL = 6e4;
  async function loadBlogArticles(page) {
    page = page || 1;
    if (blogLoading) return;
    blogLoading = true;
    const listEl = document.getElementById("blog-list");
    if (!listEl) {
      blogLoading = false;
      return;
    }
    if (page === 1) {
      listEl.innerHTML = Array.from(
        { length: 3 },
        () => `<div class="blog-card blog-skeleton" style="min-height:120px;border-radius:var(--radius-lg);background:var(--bg-glass);animation:pulse 1.2s ease-in-out infinite;"></div>`
      ).join("");
    }
    try {
      let data;
      if (page === 1 && _blogArticleCache && Date.now() - _blogArticleCache.timestamp < BLOG_CACHE_TTL) {
        data = _blogArticleCache.data;
      } else {
        const res = await fetch(`${window.API_BASE}/api/blog/articles?page=${page}&per_page=10`);
        data = await res.json();
        if (page === 1) _blogArticleCache = { data, timestamp: Date.now() };
      }
      if (page === 1) listEl.innerHTML = "";
      if (!data.articles || data.articles.length === 0) {
        if (page === 1) {
          listEl.innerHTML = `
                    <div class="blog-empty">
                        <p>\u6682\u65E0\u6587\u7AE0</p>
                        <p style="font-size:0.85rem;color:var(--text-secondary);">\u70B9\u51FB\u300C\u53D1\u8868\u6587\u7AE0\u300D\u5F00\u59CB\u521B\u4F5C</p>
                    </div>`;
        }
        return;
      }
      const fragment = document.createDocumentFragment();
      data.articles.forEach((article) => {
        const card = document.createElement("div");
        card.className = "blog-card mo";
        const catLabel = BLOG_CAT_LABELS[article.category] || article.category;
        const _isoFix = (s) => s && !s.endsWith("Z") && !s.includes("+") && !s.includes("-", 10) ? s + "Z" : s;
        const date = new Date(_isoFix(article.created_at)).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
        const excerpt = (article.content || "").substring(0, 120);
        card.innerHTML = `
                <div class="blog-card-header">
                    <h3>${_escHtml(article.title || "\u65E0\u9898")}</h3>
                    <span class="blog-date">${date}</span>
                </div>
                <p class="blog-excerpt">${_escHtml(excerpt)}${excerpt.length >= 120 ? "\u2026" : ""}</p>
                <div class="blog-card-footer">
                    <span class="blog-category">${catLabel}</span>
                    <span class="blog-author">${_escHtml(article.author_name)}</span>
                    <span class="blog-stats">${article.likes} \u8D5E \xB7 ${article.comment_count} \u8BC4\u8BBA \xB7 ${article.views} \u6D4F\u89C8</span>
                </div>
            `;
        card.addEventListener("click", () => openBlogArticle(article.id));
        fragment.appendChild(card);
      });
      listEl.appendChild(fragment);
      const newCards = listEl.querySelectorAll(".blog-card");
      if (typeof gsap !== "undefined" && newCards.length) {
        const maxAnimCards = Math.min(newCards.length, 8);
        const animCards = Array.from(newCards).slice(0, maxAnimCards);
        gsap.set(newCards, { opacity: 0, y: 32 });
        if (newCards.length > maxAnimCards) {
          gsap.set(Array.from(newCards).slice(maxAnimCards), { opacity: 1, y: 0 });
        }
        gsap.to(animCards, {
          opacity: 1,
          y: 0,
          duration: 0.45,
          ease: "power3.out",
          stagger: 0.05,
          delay: 0.08,
          force3D: true
        });
      }
      blogCurrentPage = page;
      if (data.current_page < data.pages) {
        const more = document.createElement("button");
        more.className = "btn btn-secondary blog-load-more";
        more.textContent = "\u52A0\u8F7D\u66F4\u591A";
        more.onclick = () => {
          more.remove();
          loadBlogArticles(page + 1);
        };
        listEl.appendChild(more);
      }
    } catch (e) {
      console.error("\u52A0\u8F7D\u535A\u5BA2\u6587\u7AE0\u5931\u8D25:", e);
      if (page === 1) listEl.innerHTML = '<p style="padding:1rem;color:var(--red);">\u52A0\u8F7D\u5931\u8D25</p>';
    } finally {
      blogLoading = false;
    }
  }
  var _blogReplyTarget = null;
  async function openBlogArticle(postId) {
    try {
      const { ok, data: article } = await campusWall._request(`/posts/${postId}`);
      if (!ok || !article.id) return;
      const catLabel = BLOG_CAT_LABELS[article.category] || article.category;
      const _isoFix = (s) => s && !s.endsWith("Z") && !s.includes("+") && !s.includes("-", 10) ? s + "Z" : s;
      const date = new Date(_isoFix(article.created_at)).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
      let attachments = [];
      try {
        attachments = JSON.parse(article.attachments || "[]");
      } catch (e) {
      }
      let attachHtml = "";
      if (attachments.length) {
        attachHtml = '<div class="article-attachments"><h4>\u{1F4CE} \u9644\u4EF6</h4>' + attachments.map((a) => `<a href="${a.url}" target="_blank" class="attach-link">${_escHtml(a.name)} (${(a.size / 1024).toFixed(1)}KB)</a>`).join("") + "</div>";
      }
      const comments = article.comments || [];
      const commentsHtml = comments.length === 0 ? '<div class="blog-comments-empty">\u6682\u65E0\u8BC4\u8BBA\uFF0C\u6765\u8BF4\u4E24\u53E5\u5427 \u2728</div>' : comments.map((c) => _renderBlogComment(c)).join("");
      const overlay = document.createElement("div");
      overlay.className = "blog-article-overlay";
      overlay.innerHTML = `
            <div class="blog-article-view">
                <div class="blog-article-main">
                    <button class="blog-article-back" onclick="_closeBlogArticle()">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        \u8FD4\u56DE\u5217\u8868
                    </button>
                    <article class="blog-article-body">
                        <div class="blog-article-meta">
                            <span class="blog-category">${catLabel}</span>
                            <span class="blog-date">${date}</span>
                            <span class="blog-author">by ${_escHtml(article.author_name)}</span>
                        </div>
                        <h1 class="blog-article-title">${_escHtml(article.title || "\u65E0\u9898")}</h1>
                        <div class="blog-article-paper">
                            <div class="blog-article-content">${article.html_content || article.content}</div>
                            ${attachHtml}
                        </div>
                    </article>
                </div>
                <aside class="blog-article-sidebar">
                    <div class="blog-sidebar-header">
                        <h3>\u{1F4AC} \u4E92\u52A8</h3>
                    </div>
                    <div class="blog-article-actions">
                        <button class="blog-like-btn" id="blog-like-btn" onclick="_blogLikePost(${article.id})">
                            <span class="like-heart">\u2665</span>
                            <span class="like-count">${article.likes}</span>
                        </button>
                        <span class="blog-stat-item">\u{1F441} ${article.views}</span>
                        <span class="blog-stat-item">\u{1F4AC} ${article.comment_count}</span>
                    </div>
                    <div class="blog-comments-section">
                        <h4>\u8BC4\u8BBA (${article.comment_count})</h4>
                        <div class="blog-comments-list" id="blog-comments-list">
                            ${commentsHtml}
                        </div>
                    </div>
                    <form class="blog-comment-form" id="blog-comment-form" onsubmit="_blogSubmitComment(event, ${article.id})">
                        <div class="blog-comment-input-row">
                            <textarea id="blog-comment-input" placeholder="\u5199\u4E00\u6761\u8BC4\u8BBA\u2026" rows="2" required></textarea>
                            <button type="submit" class="comment-send-btn" title="\u53D1\u9001">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                            </button>
                        </div>
                        <label class="checkbox-label">
                            <input type="checkbox" id="blog-comment-anon"> \u533F\u540D\u8BC4\u8BBA
                        </label>
                    </form>
                </aside>
            </div>
        `;
      document.body.appendChild(overlay);
      if (window.pauseBlobBreathing) window.pauseBlobBreathing();
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) _closeBlogArticle();
      });
      overlay._escHandler = (e) => {
        if (e.key === "Escape") _closeBlogArticle();
      };
      document.addEventListener("keydown", overlay._escHandler);
      const panel = overlay.querySelector(".blog-article-view");
      if (typeof gsap !== "undefined") {
        overlay.style.backdropFilter = "none";
        overlay.style.webkitBackdropFilter = "none";
        gsap.set(overlay, { opacity: 0 });
        gsap.set(panel, { opacity: 0, scale: 0.92, y: 30 });
        requestAnimationFrame(() => {
          const tl = gsap.timeline();
          tl.to(overlay, { opacity: 1, duration: 0.22, ease: "power2.out", force3D: true }, 0);
          tl.to(panel, {
            opacity: 1,
            scale: 1,
            y: 0,
            duration: 0.35,
            ease: "back.out(1.15)",
            force3D: true,
            onComplete: () => {
              overlay.style.backdropFilter = "";
              overlay.style.webkitBackdropFilter = "";
            }
          }, 0.03);
        });
      }
    } catch (e) {
      console.error("\u6253\u5F00\u6587\u7AE0\u5931\u8D25:", e);
    }
  }
  function _closeBlogArticle() {
    const overlay = document.querySelector(".blog-article-overlay");
    if (!overlay) return;
    if (overlay._escHandler) document.removeEventListener("keydown", overlay._escHandler);
    _blogReplyTarget = null;
    const panel = overlay.querySelector(".blog-article-view");
    if (typeof gsap !== "undefined") {
      gsap.killTweensOf(overlay);
      if (panel) gsap.killTweensOf(panel);
      overlay.style.backdropFilter = "none";
      overlay.style.webkitBackdropFilter = "none";
      const tl = gsap.timeline({
        onComplete: () => {
          overlay.remove();
          if (window.resumeBlobBreathing) window.resumeBlobBreathing();
        }
      });
      tl.to(panel, { opacity: 0, scale: 0.95, y: 16, duration: 0.2, ease: "power2.in", force3D: true }, 0);
      tl.to(overlay, { opacity: 0, duration: 0.22, ease: "power2.in", force3D: true }, 0.02);
    } else {
      overlay.remove();
      if (window.resumeBlobBreathing) window.resumeBlobBreathing();
    }
  }
  function _renderBlogComment(c) {
    const esc = (t) => _escHtml(t);
    const replyInfo = c.reply_to_name ? `<span class="comment-reply-tag">\u21A9 \u56DE\u590D <b>${esc(c.reply_to_name)}</b></span>` : "";
    const avatar = typeof campusWall !== "undefined" && campusWall ? campusWall._avatarHtml(c.author_name, c.author_avatar, "comment-avatar", `onclick="campusWall.showUserCard(${c.author_id || 0}, this)" title="\u67E5\u770B\u7528\u6237\u4FE1\u606F"`) : `<div class="comment-avatar">${esc(c.author_name || "?").charAt(0)}</div>`;
    const relTime = typeof campusWall !== "undefined" && campusWall ? campusWall._relTime(c.created_at) : "";
    return `
        <div class="comment-card blog-comment-card" data-comment-id="${c.id}">
            ${avatar}
            <div class="comment-body-wrap">
                <div class="comment-meta-row">
                    <span class="comment-name">${esc(c.author_name)}</span>
                    ${replyInfo}
                    <span class="comment-time">${relTime}</span>
                </div>
                <p class="comment-text">${esc(c.content)}</p>
            </div>
            <button class="comment-reply-btn" title="\u56DE\u590D" onclick="_blogSetReply(${c.id}, '${esc(c.author_name).replace(/'/g, "\\'")}')">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>
                \u56DE\u590D
            </button>
        </div>
    `;
  }
  function _initBlogEditorSelect() {
    const wrapper = document.getElementById("blog-editor-category-select");
    const trigger = document.getElementById("blog-editor-category-trigger");
    const dropdown = document.getElementById("blog-editor-category-dropdown");
    const hidden = document.getElementById("blog-editor-category");
    if (!wrapper || !trigger || !dropdown || !hidden) return;
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      wrapper.classList.toggle("open");
    });
    dropdown.querySelectorAll(".custom-select-option").forEach((opt) => {
      opt.addEventListener("click", (e) => {
        e.stopPropagation();
        const value = opt.dataset.value;
        const icon = opt.querySelector(".cso-icon")?.textContent || "";
        const label = opt.textContent.trim();
        hidden.value = value;
        const textEl = trigger.querySelector(".custom-select-text");
        textEl.textContent = `${icon} ${label.replace(icon, "").trim()}`;
        textEl.classList.remove("placeholder");
        dropdown.querySelectorAll(".custom-select-option").forEach((o) => o.classList.remove("selected"));
        opt.classList.add("selected");
        wrapper.classList.remove("open");
      });
    });
    document.addEventListener("click", () => wrapper.classList.remove("open"));
    wrapper.addEventListener("click", (e) => e.stopPropagation());
  }
  function _resetBlogEditorSelect() {
    const wrapper = document.getElementById("blog-editor-category-select");
    const hidden = document.getElementById("blog-editor-category");
    const trigger = document.getElementById("blog-editor-category-trigger");
    if (!wrapper || !hidden || !trigger) return;
    hidden.value = "";
    const textEl = trigger.querySelector(".custom-select-text");
    if (textEl) {
      textEl.textContent = "\u9009\u62E9\u5206\u7C7B";
      textEl.classList.add("placeholder");
    }
    wrapper.querySelectorAll(".custom-select-option").forEach((o) => o.classList.remove("selected"));
    wrapper.classList.remove("open");
  }
  document.addEventListener("DOMContentLoaded", () => {
    _initBlogEditorSelect();
    loadBlogArticles();
    _initFeedback();
  });
  var _feedbackCooldownTimer = null;
  function closeFeedbackModal() {
    const modal = document.getElementById("feedback-modal");
    if (!modal) return;
    const content = modal.querySelector(".modal-content");
    if (typeof gsap !== "undefined") {
      gsap.killTweensOf(modal);
      if (content) gsap.killTweensOf(content);
      if (content) gsap.to(content, { opacity: 0, scale: 0.93, y: 16, duration: 0.2, ease: "power2.in", force3D: true });
      gsap.to(modal, {
        opacity: 0,
        duration: 0.24,
        ease: "power2.in",
        force3D: true,
        onComplete: () => {
          modal.style.display = "none";
          gsap.set(modal, { clearProps: "opacity" });
          if (content) gsap.set(content, { clearProps: "all" });
        }
      });
    } else {
      modal.style.display = "none";
    }
    if (_feedbackCooldownTimer) {
      clearInterval(_feedbackCooldownTimer);
      _feedbackCooldownTimer = null;
    }
  }
  async function _fetchFeedbackStatus() {
    const token = localStorage.getItem("token");
    if (!token) return;
    const info = document.getElementById("feedback-status-info");
    try {
      const res = await fetch("/api/blog/feedback/status", {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (info) info.textContent = `\u5DF2\u63D0\u4EA4 ${data.count} / ${data.max} \u6761`;
      if (data.cooldown > 0) {
        _startCooldownBtn(data.cooldown);
      } else {
        _enableFeedbackBtn();
      }
    } catch (_) {
    }
  }
  function _startCooldownBtn(seconds) {
    const btn = document.getElementById("feedback-submit-btn");
    if (!btn) return;
    btn.disabled = true;
    let remaining = Math.ceil(seconds);
    btn.textContent = `\u8BF7\u7B49\u5F85 ${remaining}s`;
    if (_feedbackCooldownTimer) clearInterval(_feedbackCooldownTimer);
    _feedbackCooldownTimer = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        clearInterval(_feedbackCooldownTimer);
        _feedbackCooldownTimer = null;
        _enableFeedbackBtn();
      } else {
        btn.textContent = `\u8BF7\u7B49\u5F85 ${remaining}s`;
      }
    }, 1e3);
  }
  function _enableFeedbackBtn() {
    const btn = document.getElementById("feedback-submit-btn");
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = "\u63D0\u4EA4\u53CD\u9988";
  }
  function _initFeedback() {
    const ta = document.getElementById("feedback-content");
    const cc = document.getElementById("feedback-char-current");
    if (ta && cc) {
      ta.addEventListener("input", () => {
        cc.textContent = ta.value.length;
      });
    }
    const form = document.getElementById("feedback-form");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const content = (document.getElementById("feedback-content")?.value || "").trim();
        if (!content) {
          showToast("\u8BF7\u8F93\u5165\u53CD\u9988\u5185\u5BB9", "warning");
          return;
        }
        const token = localStorage.getItem("token");
        if (!token) {
          showToast("\u8BF7\u5148\u767B\u5F55", "warning");
          return;
        }
        const btn = document.getElementById("feedback-submit-btn");
        if (btn) {
          btn.disabled = true;
          btn.textContent = "\u63D0\u4EA4\u4E2D\u2026";
        }
        const st = document.getElementById("feedback-submit-status");
        try {
          const res = await fetch("/api/blog/feedback", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({ content })
          });
          const data = await res.json();
          if (res.ok) {
            showToast(data.message || "\u53CD\u9988\u5DF2\u63D0\u4EA4 \u{1F389}", "success");
            if (st) {
              st.textContent = data.message;
              st.className = "auth-status success";
            }
            const ta2 = document.getElementById("feedback-content");
            if (ta2) ta2.value = "";
            if (cc) cc.textContent = "0";
            _startCooldownBtn(60);
            _fetchFeedbackStatus();
          } else {
            showToast(data.error || "\u63D0\u4EA4\u5931\u8D25", "warning");
            if (st) {
              st.textContent = data.error;
              st.className = "auth-status error";
            }
            if (data.cooldown) {
              _startCooldownBtn(data.cooldown);
            } else {
              _enableFeedbackBtn();
            }
          }
        } catch (err) {
          showToast("\u7F51\u7EDC\u9519\u8BEF", "error");
          _enableFeedbackBtn();
        }
      });
    }
    const modal = document.getElementById("feedback-modal");
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeFeedbackModal();
      });
    }
  }
})();
