/**
 * 校园墙 (Campus Wall) — 沉浸式磁贴展开交互
 *
 * 设计理念：
 * • 8 个磁贴网格 — 每个代表一个板块
 * • 点击磁贴 → FLIP 动画展开为全屏面板（左侧大磁贴 + 右侧帖子列表）
 * • 帖子点击 → 滑入详情面板（评论、点赞）
 * • 所有过渡使用 GSAP + 液态玻璃风格
 */

class CampusWall {
    constructor() {
        this.api = window.API_BASE || '';
        this.categories = {
            confession: { label: '表白墙', icon: '💌', color: '#E8825D' },
            treehole:   { label: '树洞',   icon: '🌳', color: '#4A90D9' },
            help:       { label: '学业互助', icon: '📚', color: '#5CB85C' },
            market:     { label: '合租/二手', icon: '🏷️', color: '#BD7F57' },
            food:       { label: '吃吃喝喝', icon: '🍜', color: '#D9A457' },
            game:       { label: '游戏/娱乐', icon: '🎮', color: '#9380BA' },
            feedback:   { label: '吐槽/建议', icon: '💬', color: '#D9534F' },
            lost:       { label: '失物招领', icon: '🔍', color: '#6AB2C8' },
        };
        this.expandedCategory = null;
        this.postCache = {};
        this.currentPage = {};
        this.autoRefreshTimer = null;  // 自动刷新定时器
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
        this._startAutoRefresh();  // 启动自动刷新
    }

    /* FAB 按钮动画 */
    _initFab() {
        const fab = document.getElementById('wall-fab');
        if (!fab) return;
        fab.addEventListener('click', () => {
            const svg = fab.querySelector('svg');
            if (svg && typeof gsap !== 'undefined') {
                gsap.fromTo(svg, { rotation: 0, scale: 1 }, {
                    rotation: 135, scale: 0.85, duration: 0.3, ease: 'back.out(2)',
                    yoyo: true, repeat: 1
                });
            }
        });
    }

    /* 博客内容自动刷新 - 5秒刷新一次预览列表
     * 优化：页面不可见时跳过（省电+省流量） */
    _startAutoRefresh() {
        if (this.autoRefreshTimer) clearInterval(this.autoRefreshTimer);
        
        this.autoRefreshTimer = setInterval(() => {
            // 标签页不可见时跳过刷新（节省网络+CPU）
            if (document.hidden) return;
            // 校园墙页面不在当前视图时也跳过
            const wallPage = document.getElementById('wall-page');
            if (wallPage && !wallPage.classList.contains('active')) return;

            const cats = Object.keys(this.categories);
            cats.forEach(cat => {
                // 只刷新已展开的分类，避免不必要的请求
                if (this.expandedCategory === cat) {
                    this.refreshCategory(cat).catch(() => {});
                } else {
                    // 未展开的分类刷新预览
                    this._loadPreview(cat).catch(() => {});
                }
            });
        }, 5000);  // 每 5 秒刷新一次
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
        cats.forEach(cat => { this.currentPage[cat] = 1; });
        // 使用 requestIdleCallback 分批加载：浏览器空闲时执行，不阻塞用户交互
        const schedule = window.requestIdleCallback
            ? (fn) => requestIdleCallback(fn, { timeout: 800 })
            : (fn) => setTimeout(fn, 120);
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
        const preview = tile.querySelector('.wall-tile-preview');
        if (!preview) return;

        const { ok, data } = await this._request(`/posts?category=${category}&per_page=3`);
        if (!ok || !data.posts || data.posts.length === 0) {
            preview.innerHTML = '<span class="preview-empty">还没有动态 ✨</span>';
            return;
        }

        this.postCache[category] = data.posts;
        preview.innerHTML = data.posts.map(p =>
            `<span class="preview-line">${this._esc(this._truncate(p.content, 18))}</span>`
        ).join('');

        if (typeof gsap !== 'undefined') {
            gsap.fromTo(preview.children,
                { opacity: 0, x: -8 },
                { opacity: 1, x: 0, duration: 0.3, stagger: 0.06, ease: 'power2.out' }
            );
        }
    }

    /* ═══════════════════════════════════════════
       磁贴点击 → FLIP 展开
       ═══════════════════════════════════════════ */
    _bindTileClicks() {
        document.querySelectorAll('.wall-tile').forEach(tile => {
            tile.addEventListener('click', (e) => {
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

        // 锁定 body 滚动（补偿滚动条宽度防止布局跳动）
        const _sbw = window.innerWidth - document.documentElement.clientWidth;
        document.body.style.overflow = 'hidden';
        if (_sbw > 0) document.body.style.paddingRight = _sbw + 'px';

        const overlay = document.createElement('div');
        overlay.className = 'wall-expand-overlay';
        overlay.id = 'wall-expand-overlay';
        overlay.innerHTML = `
            <div class="wall-expand-panel" id="wall-expand-panel" style="--tile-color:${meta.color}">
                <div class="expand-left">
                    <button class="expand-back-btn" title="返回">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <div class="expand-hero-icon">${meta.icon}</div>
                    <h2 class="expand-title">${meta.label}</h2>
                    <p class="expand-desc">${this._getCategoryDesc(category)}</p>
                    <div class="expand-stats" id="expand-stats">
                        <div class="expand-stat-item">
                            <span class="stat-num" id="expand-post-count">—</span>
                            <span class="stat-label">条动态</span>
                        </div>
                        <div class="expand-stat-item">
                            <span class="stat-num" id="expand-like-count">—</span>
                            <span class="stat-label">点赞</span>
                        </div>
                        <div class="expand-stat-item">
                            <span class="stat-num" id="expand-view-count">—</span>
                            <span class="stat-label">浏览</span>
                        </div>
                    </div>
                    <div class="expand-heat" id="expand-heat">
                        <div class="expand-heat-header">
                            <span class="heat-label">🔥 板块热度</span>
                            <span class="heat-value" id="expand-heat-value">—</span>
                        </div>
                        <div class="expand-heat-bar">
                            <div class="expand-heat-fill" id="expand-heat-fill"></div>
                        </div>
                        <div class="expand-heat-extra">
                            <span id="expand-today-new">— 条今日新增</span>
                            <span id="expand-comment-count">— 条评论</span>
                        </div>
                    </div>
                    <button class="expand-compose-btn" onclick="campusWall.openPostModal('${category}')">
                        ✏️ 发布动态
                    </button>
                </div>
                <div class="expand-right">
                    <div class="expand-posts-header">
                        <h3>最新动态</h3>
                        <button class="expand-refresh-btn" title="刷新" onclick="campusWall.refreshCategory('${category}')">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                        </button>
                    </div>
                    <div class="expand-posts-list" id="expand-posts-list">
                        <div class="wall-loading"><div class="loader"></div> 加载中…</div>
                    </div>
                    <div class="expand-load-more" id="expand-load-more" style="display:none;">
                        <button class="expand-more-btn" onclick="campusWall.loadMorePosts('${category}')">加载更多</button>
                    </div>
                </div>
                <div class="expand-detail" id="expand-detail">
                    <div class="expand-detail-inner" id="expand-detail-inner"></div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // 事件绑定
        overlay.querySelector('.expand-back-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            this.collapseTile();
        });
        overlay.addEventListener('click', (e) => {
            // 点击 overlay 背景（面板外的任意区域）→ 直接返回一级页面
            if (e.target === overlay || !e.target.closest('.wall-expand-panel')) {
                this.collapseTile();
            }
        });

        // 点击面板内非交互空白区域 → 返回
        const panel = overlay.querySelector('.wall-expand-panel');
        panel.addEventListener('click', (e) => {
            // 忽略来自按钮、链接、输入框、帖子卡片等交互元素的点击
            const interactive = e.target.closest('button, a, input, textarea, select, .expand-post-card, .detail-panel, .expand-compose-btn, .expand-more-btn, .expand-refresh-btn');
            if (interactive) return;
            // 如果详情面板打开，先关闭详情
            const detail = document.getElementById('expand-detail');
            if (detail && detail.classList.contains('active')) {
                this.closePostDetail();
                return;
            }
            // 否则收起整个展开面板
            this.collapseTile();
        });

        this._escHandler = (e) => {
            if (e.key === 'Escape') {
                const detail = document.getElementById('expand-detail');
                if (detail && detail.classList.contains('active')) {
                    this.closePostDetail();
                } else {
                    this.collapseTile();
                }
            }
        };
        document.addEventListener('keydown', this._escHandler);

        // GSAP 展开动画 — GPU 加速，force3D
        if (typeof gsap !== 'undefined') {
            gsap.set(panel, { opacity: 0, scale: 0.96, force3D: true });
            gsap.set(overlay, { opacity: 0 });

            const tl = gsap.timeline({ defaults: { ease: 'power2.out', force3D: true } });
            tl.to(overlay, { opacity: 1, duration: 0.18 })
              .to(panel, { opacity: 1, scale: 1, duration: 0.25 }, 0.04)
              .fromTo(overlay.querySelectorAll('.expand-left, .expand-right'),
                { opacity: 0, y: 10 },
                { opacity: 1, y: 0, duration: 0.25, stagger: 0.05 }, 0.12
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

        setEl('expand-like-count', this._formatNum(data.total_likes || 0));
        setEl('expand-view-count', this._formatNum(data.total_views || 0));
        setEl('expand-today-new', `${data.today_new || 0} 条今日新增`);
        setEl('expand-comment-count', `${data.total_comments || 0} 条评论`);

        // 计算热度：综合帖子数、点赞数、浏览数、今日新增
        const posts = data.total_posts || 0;
        const likes = data.total_likes || 0;
        const views = data.total_views || 0;
        const today = data.today_new || 0;
        const heat = Math.min(100, Math.round(
            (posts * 3 + likes * 2 + views * 0.1 + today * 15)
        ));

        setEl('expand-heat-value', heat);
        const fill = document.getElementById('expand-heat-fill');
        if (fill && typeof gsap !== 'undefined') {
            gsap.fromTo(fill, { width: '0%' }, { width: heat + '%', duration: 0.8, ease: 'power2.out', delay: 0.3 });
        } else if (fill) {
            fill.style.width = heat + '%';
        }

        // 统计数字入场动画
        if (typeof gsap !== 'undefined') {
            const statsArea = document.getElementById('expand-stats');
            const heatArea = document.getElementById('expand-heat');
            if (statsArea) gsap.fromTo(statsArea, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' });
            if (heatArea) gsap.fromTo(heatArea, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4, delay: 0.15, ease: 'power2.out' });
        }
    }

    _formatNum(n) {
        if (n >= 10000) return (n / 10000).toFixed(1) + 'w';
        if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
        return String(n);
    }

    async collapseTile() {
        if (!this.expandedCategory) return;
        const overlay = document.getElementById('wall-expand-overlay');
        if (!overlay) return;

        document.body.style.overflow = '';
        document.body.style.paddingRight = '';
        if (this._escHandler) {
            document.removeEventListener('keydown', this._escHandler);
            this._escHandler = null;
        }

        if (typeof gsap !== 'undefined') {
            const panel = overlay.querySelector('.wall-expand-panel');
            gsap.killTweensOf(panel);
            gsap.killTweensOf(overlay);
            gsap.to(panel, { scale: 0.97, opacity: 0, duration: 0.18, ease: 'power2.in', force3D: true });
            gsap.to(overlay, { opacity: 0, duration: 0.18, ease: 'power2.in', onComplete: () => overlay.remove() });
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
        const list = document.getElementById('expand-posts-list');
        const moreBtn = document.getElementById('expand-load-more');
        if (!list) return;

        if (reset) {
            list.innerHTML = '<div class="wall-loading"><div class="loader"></div> 加载中…</div>';
            this.currentPage[category] = 1;
        }

        const page = this.currentPage[category];
        const { ok, data } = await this._request(`/posts?category=${category}&per_page=10&page=${page}`);
        if (!ok) {
            if (reset) list.innerHTML = '<div class="expand-empty">加载失败，请重试</div>';
            return;
        }

        const posts = data.posts || [];
        const total = data.total || 0;

        const countEl = document.getElementById('expand-post-count');
        if (countEl) countEl.textContent = total;

        if (reset) list.innerHTML = '';

        if (posts.length === 0 && reset) {
            list.innerHTML = `
                <div class="expand-empty">
                    <div class="expand-empty-icon">🌱</div>
                    <p>还没有动态</p>
                    <p class="expand-empty-sub">发布第一条，打破沉默吧！</p>
                </div>`;
            if (moreBtn) moreBtn.style.display = 'none';
            return;
        }

        posts.forEach(p => {
            const el = document.createElement('div');
            el.className = 'expand-post-card';
            const deviceTag = p.device ? `<span class="epc-device">${this._esc(p.device)}</span>` : '';
            el.innerHTML = `
                <div class="epc-glow"></div>
                <div class="epc-header">
                    ${this._avatarHtml(p.author_name, p.author_avatar, 'epc-avatar')}
                    <div class="epc-info">
                        <span class="epc-author">${this._esc(p.author_name)}${deviceTag}</span>
                        <span class="epc-time">${this._relTime(p.created_at)}</span>
                    </div>
                </div>
                <div class="epc-content">${this._esc(this._truncate(p.content, 140))}</div>
                <div class="epc-footer">
                    <span class="epc-stat">❤️ ${p.likes}</span>
                    <span class="epc-stat">💬 ${p.comment_count}</span>
                    <span class="epc-stat">👁 ${p.views}</span>
                </div>
            `;
            el.addEventListener('click', () => this.openPostDetail(p.id));
            list.appendChild(el);
        });

        if (moreBtn) moreBtn.style.display = (page * 10 < total) ? '' : 'none';

        // 帖子卡片鼠标光源
        this._bindCardGlow(list);

        if (typeof gsap !== 'undefined' && posts.length) {
            const cards = list.querySelectorAll('.expand-post-card');
            const newCards = Array.from(cards).slice(-posts.length);
            gsap.fromTo(newCards,
                { opacity: 0, y: 16, scale: 0.97 },
                { opacity: 1, y: 0, scale: 1, duration: 0.35, stagger: 0.04, ease: 'power2.out' }
            );
        }
    }

    async loadMorePosts(category) {
        this.currentPage[category] = (this.currentPage[category] || 1) + 1;
        await this._loadExpandedPosts(category, false);
    }

    async refreshCategory(category) {
        const btn = document.querySelector('.expand-refresh-btn svg');
        if (btn && typeof gsap !== 'undefined') {
            gsap.to(btn, { rotation: '+=360', duration: 0.5, ease: 'power2.inOut' });
        }
        await this._loadExpandedPosts(category, true);
    }

    /* ═══════════════════════════════════════════
       帖子详情 — 滑入面板
       ═══════════════════════════════════════════ */
    async openPostDetail(postId) {
        const detail = document.getElementById('expand-detail');
        const inner = document.getElementById('expand-detail-inner');
        if (!detail || !inner) return;

        inner.innerHTML = '<div class="wall-loading"><div class="loader"></div></div>';
        detail.classList.add('active');
        this._bindDetailSwipeBack(detail);

        if (typeof gsap !== 'undefined') {
            gsap.fromTo(detail,
                { x: '100%', opacity: 0 },
                { x: '0%', opacity: 1, duration: 0.4, ease: 'power3.out' }
            );
        }

        const { ok, data } = await this._request(`/posts/${postId}`);
        if (!ok) {
            inner.innerHTML = '<div class="expand-empty">加载失败</div>';
            return;
        }

        const p = data;
        // 判断当前用户是否是帖子作者
        const isOwner = this._isPostOwner(p.author_id);
        const detailDevice = p.device ? `<span class="detail-device">${this._esc(p.device)}</span>` : '';
        inner.innerHTML = `
            <div class="detail-panel">
                <div class="detail-top-bar">
                    <button class="detail-back-btn" onclick="campusWall.closePostDetail()">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        <span>返回列表</span>
                    </button>
                    ${isOwner ? `<button class="detail-delete-btn" onclick="campusWall.deletePost(${p.id})" title="删除此帖">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                        <span>删除</span>
                    </button>` : ''}
                </div>
                <div class="detail-meta">
                    ${this._avatarHtml(p.author_name, p.author_avatar, 'detail-avatar')}
                    <div class="detail-author-info">
                        <span class="detail-author-name">${this._esc(p.author_name)}${detailDevice}</span>
                        <span class="detail-time">${this._relTime(p.created_at)}</span>
                    </div>
                    <span class="badge badge-primary">${this.categories[p.category]?.label || p.category}</span>
                </div>
                <div class="detail-body">${this._esc(p.content)}</div>
                <div class="detail-actions">
                    <button class="detail-like-btn" id="detail-like-btn" onclick="campusWall.likePost(${p.id})">
                        <span class="like-heart">♥</span>
                        <span class="like-count">${p.likes}</span>
                    </button>
                    <span class="detail-stat-item">👁 ${p.views}</span>
                    <span class="detail-stat-item">💬 ${p.comment_count}</span>
                </div>
                <div class="detail-comments">
                    <h4>评论 (${p.comment_count})</h4>
                    <div class="detail-comments-list" id="detail-comments-list">
                        ${(p.comments || []).length === 0
                            ? '<div class="expand-empty" style="padding:1rem 0;font-size:0.85rem">暂无评论，来说两句吧</div>'
                            : (p.comments || []).map(c => this._renderComment(c)).join('')
                        }
                    </div>
                    <form class="detail-comment-form" onsubmit="campusWall.submitComment(event, ${p.id})">
                        <div class="comment-input-row">
                            <textarea id="comment-input" placeholder="写一条评论…" rows="2" required></textarea>
                            <button type="submit" class="comment-send-btn" title="发送">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                            </button>
                        </div>
                        <label class="checkbox-label">
                            <input type="checkbox" id="comment-anon"> 匿名评论
                        </label>
                    </form>
                </div>
            </div>
        `;

        if (typeof gsap !== 'undefined') {
            gsap.fromTo(inner.querySelectorAll('.detail-meta, .detail-body, .detail-actions, .detail-comments'),
                { opacity: 0, y: 12 },
                { opacity: 1, y: 0, duration: 0.3, stagger: 0.06, delay: 0.15, ease: 'power2.out' }
            );
        }
    }

    closePostDetail() {
        const detail = document.getElementById('expand-detail');
        if (!detail) return;
        if (typeof gsap !== 'undefined') {
            gsap.to(detail, {
                x: '100%', opacity: 0, duration: 0.3, ease: 'power2.in',
                onComplete: () => detail.classList.remove('active')
            });
        } else {
            detail.classList.remove('active');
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
            // only horizontal right swipe
            if (dx > 12 && Math.abs(dy) < dx * 0.6) {
                if (typeof gsap !== 'undefined') {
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
            } else if (typeof gsap !== 'undefined') {
                gsap.to(detailEl, { x: 0, duration: 0.25, ease: 'power2.out' });
            }
        };
        detailEl.addEventListener('touchstart', onStart, { passive: true });
        detailEl.addEventListener('touchmove', onMove, { passive: true });
        detailEl.addEventListener('touchend', onEnd, { passive: true });
    }

    _renderComment(c) {
        const replyInfo = c.reply_to_name
            ? `<span class="comment-reply-tag">↩ 回复 <b>${this._esc(c.reply_to_name)}</b></span>`
            : '';
        return `
            <div class="comment-card" data-comment-id="${c.id}" data-author-name="${this._esc(c.author_name)}" data-author-id="${c.author_id || ''}">
                ${this._avatarHtml(c.author_name, c.author_avatar, 'comment-avatar', `onclick="campusWall.showUserCard(${c.author_id || 0}, this)" title="查看用户信息"`)}
                <div class="comment-body-wrap">
                    <div class="comment-meta-row">
                        <span class="comment-name">${this._esc(c.author_name)}</span>
                        ${replyInfo}
                        <span class="comment-time">${this._relTime(c.created_at)}</span>
                    </div>
                    <p class="comment-text">${this._esc(c.content)}</p>
                </div>
                <button class="comment-reply-btn" title="回复" onclick="campusWall.setReplyTarget(${c.id}, '${this._esc(c.author_name).replace(/'/g, "\\'")}')">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>
                    回复
                </button>
            </div>
        `;
    }

    /* ═══════════════════════════════════════════
       点赞 & 评论 & 回复
       ═══════════════════════════════════════════ */
    _replyTarget = null; // { id, name }

    setReplyTarget(commentId, authorName) {
        this._replyTarget = { id: commentId, name: authorName };
        const input = document.getElementById('comment-input');
        if (input) {
            input.placeholder = `回复 ${authorName}…`;
            input.focus();
        }
        // 显示回复提示条
        let bar = document.getElementById('reply-context-bar');
        if (!bar) {
            const form = document.querySelector('.detail-comment-form');
            if (form) {
                bar = document.createElement('div');
                bar.id = 'reply-context-bar';
                bar.className = 'reply-context-bar';
                form.insertBefore(bar, form.firstChild);
            }
        }
        if (bar) {
            bar.innerHTML = `<span>↩ 回复 <b>${this._esc(authorName)}</b></span>
                <button class="reply-cancel-btn" onclick="campusWall.clearReplyTarget()">✕</button>`;
            bar.style.display = 'flex';
        }
    }

    clearReplyTarget() {
        this._replyTarget = null;
        const input = document.getElementById('comment-input');
        if (input) input.placeholder = '写一条评论…';
        const bar = document.getElementById('reply-context-bar');
        if (bar) bar.style.display = 'none';
    }

    async likePost(postId) {
        if (!localStorage.getItem('token')) {
            this._toast('请先登录后再点赞', 'warning');
            return;
        }
        const btn = document.getElementById('detail-like-btn');
        if (btn && btn.classList.contains('liked')) {
            this._toast('你已经点过赞了', 'info');
            return;
        }
        const { ok, status, data } = await this._request(`/posts/${postId}/like`, { method: 'POST' });
        if (ok && btn) {
            btn.querySelector('.like-count').textContent = data.likes;
            btn.classList.add('liked');
            if (typeof gsap !== 'undefined') {
                gsap.fromTo(btn, { scale: 1.25 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.35)' });
            }
        } else if (status === 409) {
            if (btn) btn.classList.add('liked');
            this._toast('你已经点过赞了', 'info');
        } else if (status === 401) {
            this._toast('请先登录后再点赞', 'warning');
        }
    }

    async submitComment(e, postId) {
        e.preventDefault();
        const input = document.getElementById('comment-input');
        const anon = document.getElementById('comment-anon');
        const content = input?.value.trim();
        if (!content) return;

        const body = { content, is_anonymous: anon?.checked || false };
        if (this._replyTarget) body.reply_to_id = this._replyTarget.id;

        const { ok, status, data } = await this._request(`/posts/${postId}/comments`, {
            method: 'POST',
            body: JSON.stringify(body),
        });

        if (status === 401) {
            this._toast('请先登录', 'warning');
            if (typeof toggleAuthModal === 'function') toggleAuthModal();
            return;
        }
        if (status === 429) {
            this._toast(data.error || '操作太频繁，请稍后', 'warning');
            return;
        }
        if (!ok) { this._toast(data.error || '评论失败', 'error'); return; }

        const list = document.getElementById('detail-comments-list');
        if (list) {
            const empty = list.querySelector('.expand-empty');
            if (empty) empty.remove();
            list.insertAdjacentHTML('beforeend', this._renderComment(data.comment));
            const last = list.lastElementChild;
            if (last && typeof gsap !== 'undefined') {
                gsap.fromTo(last, { opacity: 0, y: 10, scale: 0.95 }, { opacity: 1, y: 0, scale: 1, duration: 0.35 });
            }
            list.scrollTop = list.scrollHeight;
        }
        if (input) input.value = '';
        this.clearReplyTarget();
        this._toast('评论成功', 'success');
    }

    /* ═══════════════════════════════════════════
       发布帖子
       ═══════════════════════════════════════════ */
    openPostModal(defaultCategory) {
        const modal = document.getElementById('post-compose-modal');
        if (!modal) return;
        modal.classList.add('active');

        // 冻结背景光球
        if (window.pauseBlobBreathing) window.pauseBlobBreathing();

        // 重置状态文本
        const statusEl = document.getElementById('compose-status');
        if (statusEl) { statusEl.textContent = ''; statusEl.className = 'auth-status'; }
        // 设置自定义下拉框的值
        if (defaultCategory) {
            this._setCustomSelectValue(defaultCategory);
        } else {
            this._resetCustomSelect();
        }
        if (typeof gsap !== 'undefined') {
            const content = modal.querySelector('.modal-content');
            gsap.killTweensOf(modal);
            if (content) gsap.killTweensOf(content);
            gsap.set(modal, { opacity: 0 });
            if (content) gsap.set(content, { opacity: 0, scale: 0.9, y: 24 });
            gsap.to(modal, { opacity: 1, duration: 0.2, ease: 'power2.out', force3D: true });
            if (content) gsap.to(content, { opacity: 1, scale: 1, y: 0, duration: 0.34, ease: 'back.out(1.2)', delay: 0.03, force3D: true });
        }
    }

    closePostModal() {
        const modal = document.getElementById('post-compose-modal');
        if (!modal) return;
        if (typeof gsap !== 'undefined') {
            const content = modal.querySelector('.modal-content');
            gsap.killTweensOf(modal);
            if (content) gsap.killTweensOf(content);
            gsap.to(content, {
                opacity: 0, scale: 0.93, y: 16, duration: 0.22, ease: 'power2.in', force3D: true
            });
            gsap.to(modal, {
                opacity: 0, duration: 0.25, ease: 'power2.in', force3D: true,
                onComplete: () => {
                    modal.classList.remove('active');
                    gsap.set(modal, { clearProps: 'opacity' });
                    if (content) gsap.set(content, { clearProps: 'all' });
                    document.getElementById('post-compose-form')?.reset();
                    this._resetCustomSelect();
                    if (window.resumeBlobBreathing) window.resumeBlobBreathing();
                }
            });
        } else {
            modal.classList.remove('active');
            this._resetCustomSelect();
            if (window.resumeBlobBreathing) window.resumeBlobBreathing();
        }
    }

    _bindComposeForm() {
        const form = document.getElementById('post-compose-form');
        if (!form) return;
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const content = document.getElementById('compose-content')?.value.trim();
            const category = document.getElementById('compose-category')?.value;
            const anonymous = document.getElementById('compose-anonymous')?.checked;
            if (!content || !category) {
                const statusEl = document.getElementById('compose-status');
                if (statusEl) { statusEl.textContent = !category ? '请选择分类' : '请输入内容'; statusEl.className = 'auth-status status-warning'; }
                return;
            }

            const statusEl = document.getElementById('compose-status');
            if (statusEl) { statusEl.textContent = '发布中…'; statusEl.className = 'auth-status status-info'; }

            const { ok, status, data } = await this._request('/posts', {
                method: 'POST',
                body: JSON.stringify({ content, category, is_anonymous: anonymous }),
            });

            if (status === 401) {
                if (statusEl) { statusEl.textContent = '请先登录'; statusEl.className = 'auth-status status-error'; }
                setTimeout(() => { this.closePostModal(); if (typeof toggleAuthModal === 'function') toggleAuthModal(); }, 800);
                return;
            }
            if (status === 429) {
                if (statusEl) { statusEl.textContent = data.error || '操作太频繁，请稍后'; statusEl.className = 'auth-status status-warning'; }
                return;
            }
            if (!ok) {
                if (statusEl) { statusEl.textContent = data.error || '发布失败'; statusEl.className = 'auth-status status-error'; }
                return;
            }

            this._toast('发布成功！', 'success');
            this.closePostModal();
            // 延迟刷新避免与关闭动画重叠导致卡顿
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
        const cards = container.querySelectorAll('.expand-post-card');
        cards.forEach(card => {
            if (card._glowBound) return;
            card._glowBound = true;
            const glow = card.querySelector('.epc-glow');
            if (!glow) return;

            card.addEventListener('mousemove', (e) => {
                const rect = card.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                glow.style.setProperty('--gx', x + 'px');
                glow.style.setProperty('--gy', y + 'px');
                glow.style.opacity = '1';
            });
            card.addEventListener('mouseleave', () => {
                glow.style.opacity = '0';
            });
        });
    }

    /* ═══════════════════════════════════════════
       删除帖子
       ═══════════════════════════════════════════ */
    _isPostOwner(authorId) {
        if (!authorId) return false;
        const token = localStorage.getItem('token') || '';
        // 兼容旧 token_for_ 格式
        if (token.startsWith('token_for_')) {
            const uid = parseInt(token.split('_').pop(), 10);
            return uid === authorId;
        }
        // 新版安全 token：通过 localStorage 中缓存的 user id 判断
        const userId = parseInt(localStorage.getItem('user_id') || '0', 10);
        return userId === authorId;
    }

    async deletePost(postId) {
        const confirmed = await this._confirm('确定删除这条帖子吗？', '删除后不可恢复。');
        if (!confirmed) return;
        const { ok, data } = await this._request(`/posts/${postId}`, { method: 'DELETE' });
        if (ok) {
            this._toast('已删除', 'success');
            this.closePostDetail();
            // 刷新当前分类列表
            if (this.expandedCategory) {
                await this._loadExpandedPosts(this.expandedCategory, true);
                this._loadCategoryStats(this.expandedCategory);
            }
        } else {
            this._toast(data?.error || '删除失败', 'error');
        }
    }

    _confirm(title, message) {
        return new Promise((resolve) => {
            // 移除已有的确认框
            document.getElementById('wall-confirm-overlay')?.remove();

            const overlay = document.createElement('div');
            overlay.id = 'wall-confirm-overlay';
            overlay.className = 'wall-confirm-overlay';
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
                        <button class="wall-confirm-btn cancel">取消</button>
                        <button class="wall-confirm-btn danger">删除</button>
                    </div>
                </div>
            `;
            document.body.appendChild(overlay);

            if (typeof gsap !== 'undefined') {
                gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.2, force3D: true });
                gsap.fromTo(overlay.querySelector('.wall-confirm-panel'),
                    { opacity: 0, scale: 0.9, y: 16 },
                    { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'back.out(1.4)', delay: 0.03, force3D: true }
                );
            }

            const close = (result) => {
                if (typeof gsap !== 'undefined') {
                    gsap.to(overlay.querySelector('.wall-confirm-panel'),
                        { opacity: 0, scale: 0.92, y: 10, duration: 0.2, ease: 'power2.in', force3D: true });
                    gsap.to(overlay, { opacity: 0, duration: 0.2, force3D: true, onComplete: () => { overlay.remove(); resolve(result); } });
                } else {
                    overlay.remove();
                    resolve(result);
                }
            };

            overlay.querySelector('.cancel').addEventListener('click', () => close(false));
            overlay.querySelector('.danger').addEventListener('click', () => close(true));
            overlay.addEventListener('click', (e) => { if (e.target === overlay) close(false); });
        });
    }

    /* ═══════════════════════════════════════════
       用户信息卡片（点击评论头像）
       ═══════════════════════════════════════════ */
    async showUserCard(authorId, avatarEl) {
        if (!authorId) { this._toast('匿名用户', 'info'); return; }
        // 移除已有卡片
        document.getElementById('user-info-card-popup')?.remove();

        const card = document.createElement('div');
        card.id = 'user-info-card-popup';
        card.className = 'user-info-card-popup';
        card.innerHTML = '<div class="uic-loading">加载中…</div>';
        document.body.appendChild(card);

        // 定位到头像附近
        const rect = avatarEl.getBoundingClientRect();
        card.style.top = (rect.bottom + 8) + 'px';
        card.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 280)) + 'px';

        if (typeof gsap !== 'undefined') {
            gsap.fromTo(card, { opacity: 0, y: -6, scale: 0.95 }, { opacity: 1, y: 0, scale: 1, duration: 0.25, ease: 'back.out(1.3)', force3D: true });
        }

        // 点击外部关闭
        const closeCard = (e) => {
            if (!card.contains(e.target) && e.target !== avatarEl) {
                if (typeof gsap !== 'undefined') {
                    gsap.to(card, { opacity: 0, y: -4, duration: 0.15, onComplete: () => card.remove() });
                } else { card.remove(); }
                document.removeEventListener('click', closeCard);
            }
        };
        setTimeout(() => document.addEventListener('click', closeCard), 10);

        try {
            const res = await fetch(`${this.api}/api/auth/user/${authorId}/info`);
            const data = await res.json();
            if (!res.ok || !data.success) {
                card.innerHTML = '<div class="uic-loading">无法获取用户信息</div>';
                return;
            }
            const u = data.user;
            const initial = (u.real_name || '?').charAt(0);
            const avatarHtml = u.avatar_url
                ? `<img class="uic-avatar-img" src="${this._esc(u.avatar_url)}" alt="">`
                : `<span class="uic-avatar-letter">${initial}</span>`;
            card.innerHTML = `
                <div class="uic-header">
                    <div class="uic-avatar">${avatarHtml}</div>
                    <div class="uic-name-area">
                        <span class="uic-name">${this._esc(u.real_name || '用户')}</span>
                        <span class="uic-gender">${this._esc(u.gender || '')}</span>
                    </div>
                </div>
                ${u.bio ? `<div class="uic-bio">${this._esc(u.bio)}</div>` : ''}
                <div class="uic-stats">
                    <span>📝 ${u.post_count ?? 0} 动态</span>
                    <span>💬 ${u.comment_count ?? 0} 评论</span>
                </div>
                ${u.grade || u.major ? `<div class="uic-extra">${this._esc(u.grade || '')} ${this._esc(u.major || '')}</div>` : ''}
            `;
            if (typeof gsap !== 'undefined') {
                gsap.fromTo(card.children, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.25, stagger: 0.04 });
            }
        } catch {
            card.innerHTML = '<div class="uic-loading">网络错误</div>';
        }
    }

    /* ═══════════════════════════════════════════
       API / 工具函数
       ═══════════════════════════════════════════ */
    async _request(path, opts = {}) {
        const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
        const tk = localStorage.getItem('token');
        if (tk) headers['Authorization'] = `Bearer ${tk}`;
        try {
            const res = await fetch(`${this.api}/api/blog${path}`, { ...opts, headers });
            const data = await res.json();
            // token 失效时自动清除登录态（避免后续持续 401）
            if (res.status === 401 && tk) {
                localStorage.removeItem('token');
                localStorage.removeItem('user_logged_in');
                localStorage.removeItem('user_info');
                if (typeof updateAuthUI === 'function') updateAuthUI();
                if (typeof _stopNotifPolling === 'function') _stopNotifPolling();
            }
            return { ok: res.ok, status: res.status, data };
        } catch (e) {
            return { ok: false, status: 0, data: { error: '网络错误' } };
        }
    }

    _esc(t) { if (!t) return ''; const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
    _truncate(s, n) { return (!s) ? '' : (s.length > n ? s.slice(0, n) + '…' : s); }

    /** 渲染头像：有 avatar_url 用图片，否则显示首字母 */
    _avatarHtml(name, avatarUrl, cssClass, extraAttrs) {
        const letter = this._esc(name || '?').charAt(0);
        const attrs = extraAttrs ? ' ' + extraAttrs : '';
        if (avatarUrl) {
            return `<div class="${cssClass}"${attrs}><img src="${this._esc(avatarUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;"></div>`;
        }
        return `<div class="${cssClass}"${attrs}>${letter}</div>`;
    }

    _relTime(iso) {
        // Backend stores UTC but isoformat() omits 'Z'; append it so JS parses as UTC
        let s = iso;
        if (s && !s.endsWith('Z') && !s.includes('+') && !s.includes('-', 10)) s += 'Z';
        const d = new Date(s), diff = Math.floor((Date.now() - d) / 60000);
        if (diff < 1) return '刚刚';
        if (diff < 60) return `${diff}分钟前`;
        const h = Math.floor(diff / 60);
        if (h < 24) return `${h}小时前`;
        const days = Math.floor(h / 24);
        if (days < 7) return `${days}天前`;
        return `${d.getMonth() + 1}月${d.getDate()}日`;
    }

    _getCategoryDesc(cat) {
        const descs = {
            confession: '勇敢说出心里话，让温暖在校园传递',
            treehole:   '匿名倾诉烦恼与心事，这里倾听你',
            help:       '互帮互助，一起攻克学业难关',
            market:     '闲置转让、合租信息，便利校园生活',
            food:       '分享美食探店、食堂测评',
            game:       '组队开黑、线下面基、娱乐互动',
            feedback:   '校园吐槽、建设性建议',
            lost:       '丢了东西？捡到东西？来这里找找看',
        };
        return descs[cat] || '';
    }

    _toast(msg, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `wall-toast wall-toast-${type}`;
        toast.textContent = msg;
        document.body.appendChild(toast);
        if (typeof gsap !== 'undefined') {
            gsap.fromTo(toast,
                { opacity: 0, y: 30, scale: 0.92 },
                { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(1.5)' }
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
        const wrapper = document.getElementById('compose-category-select');
        const trigger = document.getElementById('compose-category-trigger');
        const dropdown = document.getElementById('compose-category-dropdown');
        const hidden = document.getElementById('compose-category');
        if (!wrapper || !trigger || !dropdown || !hidden) return;

        // Toggle dropdown
        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            wrapper.classList.toggle('open');
        });

        // Option click
        dropdown.querySelectorAll('.custom-select-option').forEach(opt => {
            opt.addEventListener('click', (e) => {
                e.stopPropagation();
                const value = opt.dataset.value;
                const icon = opt.querySelector('.cso-icon')?.textContent || '';
                const label = opt.textContent.trim();
                hidden.value = value;
                const textEl = trigger.querySelector('.custom-select-text');
                textEl.textContent = `${icon} ${label.replace(icon, '').trim()}`;
                textEl.classList.remove('placeholder');

                // Update selected state
                dropdown.querySelectorAll('.custom-select-option').forEach(o => o.classList.remove('selected'));
                opt.classList.add('selected');

                wrapper.classList.remove('open');
            });
        });

        // Close on outside click
        document.addEventListener('click', () => {
            wrapper.classList.remove('open');
        });

        // Prevent close when clicking inside dropdown
        wrapper.addEventListener('click', (e) => e.stopPropagation());
    }

    _setCustomSelectValue(value) {
        const wrapper = document.getElementById('compose-category-select');
        const hidden = document.getElementById('compose-category');
        const trigger = document.getElementById('compose-category-trigger');
        if (!wrapper || !hidden || !trigger) return;

        hidden.value = value;
        const opt = wrapper.querySelector(`.custom-select-option[data-value="${value}"]`);
        if (opt) {
            const icon = opt.querySelector('.cso-icon')?.textContent || '';
            const label = opt.textContent.trim();
            const textEl = trigger.querySelector('.custom-select-text');
            textEl.textContent = `${icon} ${label.replace(icon, '').trim()}`;
            textEl.classList.remove('placeholder');
            wrapper.querySelectorAll('.custom-select-option').forEach(o => o.classList.remove('selected'));
            opt.classList.add('selected');
        }
    }

    _resetCustomSelect() {
        const wrapper = document.getElementById('compose-category-select');
        const hidden = document.getElementById('compose-category');
        const trigger = document.getElementById('compose-category-trigger');
        if (!wrapper || !hidden || !trigger) return;

        hidden.value = '';
        const textEl = trigger.querySelector('.custom-select-text');
        textEl.textContent = '请选择分类';
        textEl.classList.add('placeholder');
        wrapper.querySelectorAll('.custom-select-option').forEach(o => o.classList.remove('selected'));
        wrapper.classList.remove('open');
    }
}

/* ═══════ 发表文章按钮处理 ═══════ */
function handlePublishClick() {
    const loggedIn = localStorage.getItem('user_logged_in') === 'true';
    if (!loggedIn) {
        if (typeof toggleAuthModal === 'function') toggleAuthModal();
        return;
    }
    // 判断当前页面：博客页 → 打开富文本编辑器，校园墙 → 打开简单发布框
    const blogPage = document.getElementById('blog-page');
    if (blogPage && blogPage.classList.contains('active')) {
        openBlogEditor();
    } else if (window.campusWall) {
        window.campusWall.openPostModal();
    }
}

/* ═══════ 全局初始化 ═══════ */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { window.campusWall = new CampusWall(); });
} else {
    window.campusWall = new CampusWall();
}

document.addEventListener('click', (e) => {
    if (e.target.id === 'post-compose-modal') window.campusWall?.closePostModal();
    if (e.target.id === 'blog-editor-modal') closeBlogEditor();
});


/* ═════════════════════════════════════════════
   博客富文本编辑器
   ═════════════════════════════════════════════ */

let blogEditorAttachments = [];

function openBlogEditor() {
    const modal = document.getElementById('blog-editor-modal');
    if (!modal) return;

    // 冻结背景光球动画
    if (window.pauseBlobBreathing) window.pauseBlobBreathing();

    const wrapper = modal.querySelector('.blog-editor-wrapper');

    // 终止残留动画，避免竞态
    if (typeof gsap !== 'undefined') {
        gsap.killTweensOf(modal);
        if (wrapper) gsap.killTweensOf(wrapper);
        // 先设初始不可见状态，再 display='flex'，避免闪帧
        gsap.set(modal, { opacity: 0, visibility: 'visible' });
        if (wrapper) gsap.set(wrapper, { opacity: 0, scale: 0.9, y: 28 });
    }

    modal.style.display = 'flex';

    // 批量清空
    const titleEl = document.getElementById('blog-editor-title');
    const contentEl = document.getElementById('blog-editor-content');
    const attachEl = document.getElementById('blog-editor-attachments');
    const statusEl = document.getElementById('blog-editor-status');
    const fileEl = document.getElementById('blog-file-input');
    if (titleEl)   titleEl.value = '';
    if (contentEl) contentEl.innerHTML = '';
    if (attachEl)  attachEl.innerHTML = '';
    if (statusEl)  statusEl.textContent = '';
    if (fileEl)    fileEl.value = '';
    _resetBlogEditorSelect();
    blogEditorAttachments = [];

    // GSAP 弹入动画 — force3D 开启 GPU 合成
    if (typeof gsap !== 'undefined' && wrapper) {
        gsap.to(modal, { opacity: 1, duration: 0.22, ease: 'power2.out', force3D: true });
        gsap.to(wrapper, { opacity: 1, scale: 1, y: 0, duration: 0.36, ease: 'back.out(1.2)', delay: 0.04, force3D: true });
    }
    // 聚焦标题
    setTimeout(() => titleEl?.focus(), 120);
}

function closeBlogEditor() {
    const modal = document.getElementById('blog-editor-modal');
    if (!modal) return;
    const wrapper = modal.querySelector('.blog-editor-wrapper');
    if (typeof gsap !== 'undefined' && wrapper) {
        gsap.killTweensOf(modal);
        gsap.killTweensOf(wrapper);
        gsap.to(wrapper, { opacity: 0, scale: 0.93, y: 16, duration: 0.2, ease: 'power2.in', force3D: true });
        gsap.to(modal, {
            opacity: 0, duration: 0.24, ease: 'power2.in', force3D: true,
            onComplete: () => {
                modal.style.display = 'none';
                gsap.set(wrapper, { clearProps: 'all' });
                gsap.set(modal, { clearProps: 'opacity,visibility' });
                if (window.resumeBlobBreathing) window.resumeBlobBreathing();
            }
        });
    } else {
        modal.style.display = 'none';
        if (window.resumeBlobBreathing) window.resumeBlobBreathing();
    }
}

function blogEditorCmd(cmd, value) {
    if (cmd === 'formatBlock' && value) {
        document.execCommand('formatBlock', false, `<${value}>`);
    } else {
        document.execCommand(cmd, false, value || null);
    }
    document.getElementById('blog-editor-content').focus();
}

function blogEditorInsertLink() {
    const url = prompt('输入链接地址：', 'https://');
    if (url) {
        document.execCommand('createLink', false, url);
        document.getElementById('blog-editor-content').focus();
    }
}

function blogEditorInsertImage() {
    // 先尝试上传
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
        if (!input.files.length) return;
        const file = input.files[0];
        if (file.size > 10 * 1024 * 1024) {
            showToast('图片不能超过 10MB', 'error');
            return;
        }
        const statusEl = document.getElementById('blog-editor-status');
        statusEl.textContent = '上传图片中…';
        try {
            const fd = new FormData();
            fd.append('file', file);
            const token = localStorage.getItem('token');
            const res = await fetch(`${window.API_BASE}/api/blog/upload`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: fd
            });
            const data = await res.json();
            if (data.success) {
                document.execCommand('insertImage', false, data.url);
                statusEl.textContent = '';
            } else {
                statusEl.textContent = data.error || '上传失败';
            }
        } catch (e) {
            statusEl.textContent = '上传错误: ' + e.message;
        }
    };
    input.click();
}

async function blogEditorUploadFiles(fileList) {
    const token = localStorage.getItem('token');
    const statusEl = document.getElementById('blog-editor-status');
    const attachDiv = document.getElementById('blog-editor-attachments');

    for (const file of fileList) {
        if (file.size > 10 * 1024 * 1024) {
            showToast(`${file.name} 超过 10MB 限制`, 'error');
            continue;
        }
        statusEl.textContent = `上传 ${file.name}…`;
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await fetch(`${window.API_BASE}/api/blog/upload`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: fd
            });
            const data = await res.json();
            if (data.success) {
                blogEditorAttachments.push({
                    name: data.name,
                    url: data.url,
                    size: data.size,
                    type: data.type
                });
                // 如果是图片，自动插入编辑器
                if (['jpg','jpeg','png','gif','webp','svg'].includes(data.type)) {
                    document.getElementById('blog-editor-content').focus();
                    document.execCommand('insertImage', false, data.url);
                }
                _renderAttachmentList();
                statusEl.textContent = '';
            } else {
                statusEl.textContent = data.error || '上传失败';
            }
        } catch (e) {
            statusEl.textContent = '上传错误: ' + e.message;
        }
    }
    // 清空input
    document.getElementById('blog-file-input').value = '';
}

function _renderAttachmentList() {
    const div = document.getElementById('blog-editor-attachments');
    if (!blogEditorAttachments.length) { div.innerHTML = ''; return; }
    div.innerHTML = '<div class="attach-label">附件列表</div>' +
        blogEditorAttachments.map((a, i) => `
            <div class="attach-item">
                <span class="attach-name">${_escHtml(a.name)}</span>
                <span class="attach-size">${(a.size / 1024).toFixed(1)}KB</span>
                <button class="attach-remove" onclick="removeBlogAttachment(${i})">✕</button>
            </div>
        `).join('');
}

function removeBlogAttachment(idx) {
    blogEditorAttachments.splice(idx, 1);
    _renderAttachmentList();
}

function _escHtml(t) {
    const d = document.createElement('div');
    d.textContent = t;
    return d.innerHTML;
}

async function submitBlogArticle() {
    const title = document.getElementById('blog-editor-title').value.trim();
    const category = document.getElementById('blog-editor-category').value;
    const htmlContent = document.getElementById('blog-editor-content').innerHTML.trim();
    const statusEl = document.getElementById('blog-editor-status');
    const submitBtn = document.getElementById('blog-editor-submit');

    if (!title) { showToast('请输入文章标题', 'warning'); return; }
    if (!category) { showToast('请选择文章分类', 'warning'); return; }
    if (!htmlContent || htmlContent === '<br>') { showToast('请输入文章内容', 'warning'); return; }

    submitBtn.disabled = true;
    submitBtn.textContent = '发布中…';
    statusEl.textContent = '';

    try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${window.API_BASE}/api/blog/articles`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                title,
                category,
                html_content: htmlContent,
                attachments: blogEditorAttachments
            })
        });
        const data = await res.json();
        if (res.status === 429) {
            showToast(data.error || '操作太频繁，请稍后', 'warning');
            statusEl.textContent = data.error || '操作太频繁';
        } else if (data.message && !data.error) {
            showToast('文章发布成功 🎉', 'success');
            closeBlogEditor();
            // 刷新博客列表
            loadBlogArticles();
        } else {
            statusEl.textContent = data.error || '发布失败';
            showToast(data.error || '发布失败', 'error');
        }
    } catch (e) {
        statusEl.textContent = '网络错误: ' + e.message;
        showToast('网络错误', 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = '发布文章';
    }
}

/* ═════════════════════════════════════════════
   博客编辑器 — 新增样式和性能优化功能
   ═════════════════════════════════════════════ */

// 编辑器自动保存
let blogEditorAutoSaveTimer = null;
const AUTOSAVE_INTERVAL = 30000; // 30秒
const AUTOSAVE_KEY = 'blog_editor_draft';

function _initBlogEditorAutoSave() {
    const autosaveCheckbox = document.getElementById('blog-editor-autosave');
    if (!autosaveCheckbox) return;
    
    autosaveCheckbox.addEventListener('change', (e) => {
        if (e.target.checked) {
            _startBlogEditorAutoSave();
            showToast('自动保存已启用', 'info');
        } else {
            _stopBlogEditorAutoSave();
            showToast('自动保存已关闭', 'info');
        }
    });
}

function _startBlogEditorAutoSave() {
    if (blogEditorAutoSaveTimer) clearInterval(blogEditorAutoSaveTimer);
    
    blogEditorAutoSaveTimer = setInterval(() => {
        const titleEl = document.getElementById('blog-editor-title');
        const contentEl = document.getElementById('blog-editor-content');
        const categoryEl = document.getElementById('blog-editor-category');
        
        if (titleEl || contentEl) {
            const draft = {
                title: titleEl?.value || '',
                content: contentEl?.innerHTML || '',
                category: categoryEl?.value || '',
                timestamp: Date.now()
            };
            
            try {
                localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(draft));
                const statusEl = document.getElementById('blog-editor-status');
                if (statusEl) {
                    statusEl.textContent = '✓ 已保存草稿';
                    statusEl.style.color = 'var(--green, #5cb85c)';
                    setTimeout(() => { statusEl.textContent = ''; }, 2000);
                }
            } catch (e) {
                console.warn('自动保存失败:', e);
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
        const titleEl = document.getElementById('blog-editor-title');
        const contentEl = document.getElementById('blog-editor-content');
        const categoryEl = document.getElementById('blog-editor-category');
        
        if (titleEl && data.title) titleEl.value = data.title;
        if (contentEl && data.content) contentEl.innerHTML = data.content;
        if (categoryEl && data.category) {
            categoryEl.value = data.category;
            _updateBlogEditorCategoryDisplay(data.category);
        }
        
        showToast('已恢复草稿', 'info');
    } catch (e) {
        console.warn('恢复草稿失败:', e);
    }
}

function _clearBlogEditorDraft() {
    try {
        localStorage.removeItem(AUTOSAVE_KEY);
    } catch (e) {
        console.warn('清除草稿失败:', e);
    }
}

// 编辑器样式应用
function _applyBlogEditorTheme(theme) {
    const contentEl = document.getElementById('blog-editor-content');
    if (!contentEl) return;
    
    // 移除之前的主题类
    contentEl.classList.remove('theme-default', 'theme-minimal', 'theme-colorful', 'theme-dark');
    
    // 添加新的主题类
    contentEl.classList.add(`theme-${theme}`);
    
    localStorage.setItem('blog_editor_theme', theme);
}

function _applyBlogEditorFontSize(size) {
    const contentEl = document.getElementById('blog-editor-content');
    if (!contentEl) return;
    
    const fontSizeMap = { small: '0.85rem', medium: '0.92rem', large: '1.05rem' };
    contentEl.style.fontSize = fontSizeMap[size] || fontSizeMap['medium'];
    
    localStorage.setItem('blog_editor_fontsize', size);
}

function _applyBlogEditorLineHeight(height) {
    const contentEl = document.getElementById('blog-editor-content');
    if (!contentEl) return;
    
    contentEl.style.lineHeight = height;
    localStorage.setItem('blog_editor_lineheight', height);
}

// 文本颜色选择
function blogEditorTextColor() {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#000000';
    input.onchange = () => {
        document.execCommand('foreColor', false, input.value);
        document.getElementById('blog-editor-content').focus();
    };
    input.click();
}

// 背景色选择
function blogEditorBgColor() {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#FFFF00';
    input.onchange = () => {
        document.execCommand('backColor', false, input.value);
        document.getElementById('blog-editor-content').focus();
    };
    input.click();
}

// 插入表格
function blogEditorInsertTable() {
    const rows = prompt('表格行数（1-10）:', '3');
    const cols = prompt('表格列数（1-10）:', '3');
    
    if (!rows || !cols) return;
    
    const r = Math.max(1, Math.min(10, parseInt(rows))) || 3;
    const c = Math.max(1, Math.min(10, parseInt(cols))) || 3;
    
    let tableHtml = '<table style="border-collapse: collapse; width: 100%; margin: 1rem 0; border: 1px solid #ccc;">';
    for (let i = 0; i < r; i++) {
        tableHtml += '<tr>';
        for (let j = 0; j < c; j++) {
            const tag = i === 0 ? 'th' : 'td';
            tableHtml += `<${tag} style="border: 1px solid #ccc; padding: 8px; text-align: left;">单元格</${tag}>`;
        }
        tableHtml += '</tr>';
    }
    tableHtml += '</table>';
    
    document.execCommand('insertHTML', false, tableHtml);
    document.getElementById('blog-editor-content').focus();
}

// 插入代码块
function blogEditorInsertCode() {
    const lang = prompt('代码语言（如: javascript, python, html）:', 'javascript');
    if (!lang === false) {
        const codeBlock = `<pre style="background: #f5f5f5; padding: 1rem; border-radius: 6px; overflow-x: auto; font-family: 'Courier New', monospace;"><code class="language-${lang || 'text'}">// 在此输入代码</code></pre>`;
        document.execCommand('insertHTML', false, codeBlock);
        document.getElementById('blog-editor-content').focus();
    }
}

// 内容长度提示
function _updateBlogEditorContentStats() {
    const contentEl = document.getElementById('blog-editor-content');
    const statusEl = document.getElementById('blog-editor-status');
    
    if (!contentEl || !statusEl) return;
    
    const text = contentEl.innerText;
    const charCount = text.length;
    const wordCount = text.trim().split(/\s+/).length;
    
    // 仅在字符数很多时才显示统计
    if (charCount > 1000) {
        statusEl.textContent = `📊 ${charCount} 字符 · ${wordCount} 词`;
        statusEl.style.color = 'var(--text-tertiary)';
    }
}

// 防抖处理 — 编辑时的性能优化
let _blogEditorContentDebounceTimer = null;
function _onBlogEditorContentInput() {
    clearTimeout(_blogEditorContentDebounceTimer);
    _blogEditorContentDebounceTimer = setTimeout(() => {
        _updateBlogEditorContentStats();
    }, 500);
}

// 初始化编辑器选项事件监听
function _initBlogEditorOptions() {
    const themeSelect = document.getElementById('blog-editor-theme');
    const fontsizeSelect = document.getElementById('blog-editor-fontsize');
    const lineheightSelect = document.getElementById('blog-editor-lineheight');
    const contentEl = document.getElementById('blog-editor-content');
    
    if (themeSelect) {
        themeSelect.value = localStorage.getItem('blog_editor_theme') || 'default';
        themeSelect.addEventListener('change', (e) => _applyBlogEditorTheme(e.target.value));
        _applyBlogEditorTheme(themeSelect.value);
    }
    
    if (fontsizeSelect) {
        fontsizeSelect.value = localStorage.getItem('blog_editor_fontsize') || 'medium';
        fontsizeSelect.addEventListener('change', (e) => _applyBlogEditorFontSize(e.target.value));
        _applyBlogEditorFontSize(fontsizeSelect.value);
    }
    
    if (lineheightSelect) {
        lineheightSelect.value = localStorage.getItem('blog_editor_lineheight') || '1.8';
        lineheightSelect.addEventListener('change', (e) => _applyBlogEditorLineHeight(e.target.value));
        _applyBlogEditorLineHeight(lineheightSelect.value);
    }
    
    if (contentEl) {
        contentEl.addEventListener('input', _onBlogEditorContentInput);
        contentEl.addEventListener('keydown', _onBlogEditorKeyDown);
    }
    
    _initBlogEditorAutoSave();
}

/**
 * 编辑器 Tab 缩进 / Shift+Tab 反缩进
 * 在 contenteditable 中插入 4 空格或删除行首 4 空格
 */
function _onBlogEditorKeyDown(e) {
    if (e.key !== 'Tab') return;
    e.preventDefault();

    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;

    if (!e.shiftKey) {
        // Tab → 插入 4 个空格
        document.execCommand('insertText', false, '    ');
    } else {
        // Shift+Tab → 删除光标所在行行首的 ≤4 个空格
        const range = sel.getRangeAt(0);
        const node = range.startContainer;
        if (node.nodeType !== Node.TEXT_NODE) return;
        const text = node.textContent;
        const offset = range.startOffset;

        // 找到当前行开头
        let lineStart = text.lastIndexOf('\n', offset - 1) + 1;
        const lineText = text.substring(lineStart);
        const spacesToRemove = Math.min(4, lineText.length - lineText.trimStart().length);
        if (spacesToRemove <= 0) return;

        // 删除行首空格
        node.textContent = text.substring(0, lineStart) + text.substring(lineStart + spacesToRemove);

        // 恢复光标位置
        const newOffset = Math.max(lineStart, offset - spacesToRemove);
        range.setStart(node, newOffset);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
    }
}

// 重写 openBlogEditor 以支持新功能
const _originalOpenBlogEditor = openBlogEditor;
openBlogEditor = function openBlogEditor() {
    _originalOpenBlogEditor();
    
    // 尝试恢复草稿
    setTimeout(() => {
        const autosaveCheckbox = document.getElementById('blog-editor-autosave');
        if (autosaveCheckbox && autosaveCheckbox.checked) {
            _restoreBlogEditorDraft();
        }
        
        // 初始化编辑器选项
        _initBlogEditorOptions();
    }, 100);
}

// 重写 closeBlogEditor 以清理自动保存
const _originalCloseBlogEditor = closeBlogEditor;
closeBlogEditor = function closeBlogEditor() {
    _stopBlogEditorAutoSave();
    
    // 重置编辑器为编辑模式
    const editModeBtn = document.getElementById('blog-editor-edit-mode');
    const previewModeBtn = document.getElementById('blog-editor-preview-mode');
    const contentEl = document.getElementById('blog-editor-content');
    const previewContainer = document.getElementById('blog-editor-preview-container');
    
    if (editModeBtn) editModeBtn.classList.add('active');
    if (previewModeBtn) previewModeBtn.classList.remove('active');
    if (contentEl) contentEl.classList.remove('hidden');
    if (previewContainer) previewContainer.classList.remove('active');
    
    _originalCloseBlogEditor();
}

// 编辑器模式切换
function switchBlogEditorMode(mode) {
    const editModeBtn = document.getElementById('blog-editor-edit-mode');
    const previewModeBtn = document.getElementById('blog-editor-preview-mode');
    const contentEl = document.getElementById('blog-editor-content');
    const previewContainer = document.getElementById('blog-editor-preview-container');
    const previewContent = document.getElementById('blog-editor-preview-content');
    
    if (!contentEl || !previewContainer) return;
    
    if (mode === 'edit') {
        contentEl.classList.remove('hidden');
        previewContainer.classList.remove('active');
        if (editModeBtn) editModeBtn.classList.add('active');
        if (previewModeBtn) previewModeBtn.classList.remove('active');
    } else if (mode === 'preview') {
        contentEl.classList.add('hidden');
        previewContainer.classList.add('active');
        if (editModeBtn) editModeBtn.classList.remove('active');
        if (previewModeBtn) previewModeBtn.classList.add('active');
        
        // 生成预览内容
        const title = document.getElementById('blog-editor-title').value;
        const html = contentEl.innerHTML;
        
        if (previewContent) {
            let previewHtml = '';
            if (title) {
                previewHtml += `<h2 style="margin-top: 0;">${_escHtml(title)}</h2>`;
            }
            previewHtml += html;
            previewContent.innerHTML = previewHtml;
        }
    }
}


/* ═════════════════════════════════════════════
   博客文章列表加载 & 渲染
   ═════════════════════════════════════════════ */

const BLOG_CAT_LABELS = {
    tech: '技术', life: '生活', study: '学习',
    essay: '随笔', share: '分享', other: '其他'
};

let blogCurrentPage = 1;
let blogLoading = false;
let _blogArticleCache = null;  // { data, timestamp }
const BLOG_CACHE_TTL = 60000;  // 60 second cache

async function loadBlogArticles(page) {
    page = page || 1;
    if (blogLoading) return;
    blogLoading = true;

    const listEl = document.getElementById('blog-list');
    if (!listEl) { blogLoading = false; return; }

    // Show skeleton loader for page 1
    if (page === 1) {
        listEl.innerHTML = Array.from({ length: 3 }, () =>
            `<div class="blog-card blog-skeleton" style="min-height:120px;border-radius:var(--radius-lg);background:var(--bg-glass);animation:pulse 1.2s ease-in-out infinite;"></div>`
        ).join('');
    }

    try {
        // Use cache for page 1 if fresh
        let data;
        if (page === 1 && _blogArticleCache && (Date.now() - _blogArticleCache.timestamp < BLOG_CACHE_TTL)) {
            data = _blogArticleCache.data;
        } else {
            const res = await fetch(`${window.API_BASE}/api/blog/articles?page=${page}&per_page=10`);
            data = await res.json();
            if (page === 1) _blogArticleCache = { data, timestamp: Date.now() };
        }

        if (page === 1) listEl.innerHTML = '';

        if (!data.articles || data.articles.length === 0) {
            if (page === 1) {
                listEl.innerHTML = `
                    <div class="blog-empty">
                        <p>暂无文章</p>
                        <p style="font-size:0.85rem;color:var(--text-secondary);">点击「发表文章」开始创作</p>
                    </div>`;
            }
            return;
        }

        const fragment = document.createDocumentFragment();
        data.articles.forEach(article => {
            const card = document.createElement('div');
            card.className = 'blog-card mo';
            const catLabel = BLOG_CAT_LABELS[article.category] || article.category;
            const _isoFix = (s) => (s && !s.endsWith('Z') && !s.includes('+') && !s.includes('-', 10)) ? s + 'Z' : s;
            const date = new Date(_isoFix(article.created_at)).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
            const excerpt = (article.content || '').substring(0, 120);

            card.innerHTML = `
                <div class="blog-card-header">
                    <h3>${_escHtml(article.title || '无题')}</h3>
                    <span class="blog-date">${date}</span>
                </div>
                <p class="blog-excerpt">${_escHtml(excerpt)}${excerpt.length >= 120 ? '…' : ''}</p>
                <div class="blog-card-footer">
                    <span class="blog-category">${catLabel}</span>
                    <span class="blog-author">${_escHtml(article.author_name)}</span>
                    <span class="blog-stats">${article.likes} 赞 · ${article.comment_count} 评论 · ${article.views} 浏览</span>
                </div>
            `;
            card.addEventListener('click', () => openBlogArticle(article.id));
            fragment.appendChild(card);
        });
        listEl.appendChild(fragment);

        // GSAP stagger 入场动画 — 限制动画卡片数量，避免大量 stagger 开销
        const newCards = listEl.querySelectorAll('.blog-card');
        if (typeof gsap !== 'undefined' && newCards.length) {
            const maxAnimCards = Math.min(newCards.length, 8);
            const animCards = Array.from(newCards).slice(0, maxAnimCards);
            gsap.set(newCards, { opacity: 0, y: 32 });
            // 超出动画上限的卡片直接显示
            if (newCards.length > maxAnimCards) {
                gsap.set(Array.from(newCards).slice(maxAnimCards), { opacity: 1, y: 0 });
            }
            gsap.to(animCards, {
                opacity: 1, y: 0,
                duration: 0.45, ease: 'power3.out',
                stagger: 0.05, delay: 0.08, force3D: true,
            });
        }

        blogCurrentPage = page;
        // 加载更多按钮
        if (data.current_page < data.pages) {
            const more = document.createElement('button');
            more.className = 'btn btn-secondary blog-load-more';
            more.textContent = '加载更多';
            more.onclick = () => { more.remove(); loadBlogArticles(page + 1); };
            listEl.appendChild(more);
        }
    } catch (e) {
        console.error('加载博客文章失败:', e);
        if (page === 1) listEl.innerHTML = '<p style="padding:1rem;color:var(--red);">加载失败</p>';
    } finally {
        blogLoading = false;
    }
}

/* ═══════════════════════════════════════════
   博客文章详情 — 双栏布局 + A4 排版 + 评论系统
   ═══════════════════════════════════════════ */
let _blogReplyTarget = null;

async function openBlogArticle(postId) {
    try {
        const { ok, data: article } = await campusWall._request(`/posts/${postId}`);
        if (!ok || !article.id) return;

        const catLabel = BLOG_CAT_LABELS[article.category] || article.category;
        const _isoFix = (s) => (s && !s.endsWith('Z') && !s.includes('+') && !s.includes('-', 10)) ? s + 'Z' : s;
        const date = new Date(_isoFix(article.created_at)).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });

        // 解析附件
        let attachments = [];
        try { attachments = JSON.parse(article.attachments || '[]'); } catch(e) {}

        let attachHtml = '';
        if (attachments.length) {
            attachHtml = '<div class="article-attachments"><h4>📎 附件</h4>' +
                attachments.map(a => `<a href="${a.url}" target="_blank" class="attach-link">${_escHtml(a.name)} (${(a.size/1024).toFixed(1)}KB)</a>`).join('') +
                '</div>';
        }

        // 渲染评论列表
        const comments = article.comments || [];
        const commentsHtml = comments.length === 0
            ? '<div class="blog-comments-empty">暂无评论，来说两句吧 ✨</div>'
            : comments.map(c => _renderBlogComment(c)).join('');

        // 创建文章详情弹窗（双栏布局：左文章 + 右评论）
        const overlay = document.createElement('div');
        overlay.className = 'blog-article-overlay';
        overlay.innerHTML = `
            <div class="blog-article-view">
                <div class="blog-article-main">
                    <button class="blog-article-back" onclick="_closeBlogArticle()">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        返回列表
                    </button>
                    <article class="blog-article-body">
                        <div class="blog-article-meta">
                            <span class="blog-category">${catLabel}</span>
                            <span class="blog-date">${date}</span>
                            <span class="blog-author">by ${_escHtml(article.author_name)}</span>
                        </div>
                        <h1 class="blog-article-title">${_escHtml(article.title || '无题')}</h1>
                        <div class="blog-article-paper">
                            <div class="blog-article-content">${article.html_content || article.content}</div>
                            ${attachHtml}
                        </div>
                    </article>
                </div>
                <aside class="blog-article-sidebar">
                    <div class="blog-sidebar-header">
                        <h3>💬 互动</h3>
                    </div>
                    <div class="blog-article-actions">
                        <button class="blog-like-btn" id="blog-like-btn" onclick="_blogLikePost(${article.id})">
                            <span class="like-heart">♥</span>
                            <span class="like-count">${article.likes}</span>
                        </button>
                        <span class="blog-stat-item">👁 ${article.views}</span>
                        <span class="blog-stat-item">💬 ${article.comment_count}</span>
                    </div>
                    <div class="blog-comments-section">
                        <h4>评论 (${article.comment_count})</h4>
                        <div class="blog-comments-list" id="blog-comments-list">
                            ${commentsHtml}
                        </div>
                    </div>
                    <form class="blog-comment-form" id="blog-comment-form" onsubmit="_blogSubmitComment(event, ${article.id})">
                        <div class="blog-comment-input-row">
                            <textarea id="blog-comment-input" placeholder="写一条评论…" rows="2" required></textarea>
                            <button type="submit" class="comment-send-btn" title="发送">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                            </button>
                        </div>
                        <label class="checkbox-label">
                            <input type="checkbox" id="blog-comment-anon"> 匿名评论
                        </label>
                    </form>
                </aside>
            </div>
        `;
        document.body.appendChild(overlay);

        // 冻结背景光球
        if (window.pauseBlobBreathing) window.pauseBlobBreathing();

        // 关闭：点击遮罩
        overlay.addEventListener('click', (e) => { if (e.target === overlay) _closeBlogArticle(); });
        // ESC 关闭
        overlay._escHandler = (e) => { if (e.key === 'Escape') _closeBlogArticle(); };
        document.addEventListener('keydown', overlay._escHandler);

        // GSAP 弹入动画 — 延迟到下一帧，避免 appendChild 同帧触发 Layout + 动画
        const panel = overlay.querySelector('.blog-article-view');
        if (typeof gsap !== 'undefined') {
            // 先隐藏，不触发 backdrop-filter 重绘
            overlay.style.backdropFilter = 'none';
            overlay.style.webkitBackdropFilter = 'none';
            gsap.set(overlay, { opacity: 0 });
            gsap.set(panel, { opacity: 0, scale: 0.92, y: 30 });

            requestAnimationFrame(() => {
                const tl = gsap.timeline();
                tl.to(overlay, { opacity: 1, duration: 0.22, ease: 'power2.out', force3D: true }, 0);
                tl.to(panel, {
                    opacity: 1, scale: 1, y: 0,
                    duration: 0.35, ease: 'back.out(1.15)',
                    force3D: true,
                    onComplete: () => {
                        // 动画结束后才开启 backdrop-filter，避免动画期间每帧重绘模糊
                        overlay.style.backdropFilter = '';
                        overlay.style.webkitBackdropFilter = '';
                    }
                }, 0.03);
            });
        }
    } catch (e) {
        console.error('打开文章失败:', e);
    }
}

function _closeBlogArticle() {
    const overlay = document.querySelector('.blog-article-overlay');
    if (!overlay) return;
    if (overlay._escHandler) document.removeEventListener('keydown', overlay._escHandler);
    _blogReplyTarget = null;
    const panel = overlay.querySelector('.blog-article-view');
    if (typeof gsap !== 'undefined') {
        gsap.killTweensOf(overlay);
        if (panel) gsap.killTweensOf(panel);
        // 关闭时立即去掉 backdrop-filter，避免动画期间每帧模糊重绘
        overlay.style.backdropFilter = 'none';
        overlay.style.webkitBackdropFilter = 'none';
        const tl = gsap.timeline({
            onComplete: () => {
                overlay.remove();
                if (window.resumeBlobBreathing) window.resumeBlobBreathing();
            }
        });
        tl.to(panel, { opacity: 0, scale: 0.95, y: 16, duration: 0.2, ease: 'power2.in', force3D: true }, 0);
        tl.to(overlay, { opacity: 0, duration: 0.22, ease: 'power2.in', force3D: true }, 0.02);
    } else {
        overlay.remove();
        if (window.resumeBlobBreathing) window.resumeBlobBreathing();
    }
}

function _renderBlogComment(c) {
    const esc = (t) => _escHtml(t);
    const replyInfo = c.reply_to_name
        ? `<span class="comment-reply-tag">↩ 回复 <b>${esc(c.reply_to_name)}</b></span>`
        : '';
    const avatar = (typeof campusWall !== 'undefined' && campusWall)
        ? campusWall._avatarHtml(c.author_name, c.author_avatar, 'comment-avatar', `onclick="campusWall.showUserCard(${c.author_id || 0}, this)" title="查看用户信息"`)
        : `<div class="comment-avatar">${esc(c.author_name || '?').charAt(0)}</div>`;
    const relTime = (typeof campusWall !== 'undefined' && campusWall) ? campusWall._relTime(c.created_at) : '';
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
            <button class="comment-reply-btn" title="回复" onclick="_blogSetReply(${c.id}, '${esc(c.author_name).replace(/'/g, "\\'")}')">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>
                回复
            </button>
        </div>
    `;
}

async function _blogLikePost(postId) {
    if (!localStorage.getItem('token')) {
        if (typeof campusWall !== 'undefined') campusWall._toast('请先登录后再点赞', 'warning');
        return;
    }
    const btn = document.getElementById('blog-like-btn');
    if (btn && btn.classList.contains('liked')) {
        if (typeof campusWall !== 'undefined') campusWall._toast('你已经点过赞了', 'info');
        return;
    }
    const { ok, status, data } = await campusWall._request(`/posts/${postId}/like`, { method: 'POST' });
    if (ok && btn) {
        btn.querySelector('.like-count').textContent = data.likes;
        btn.classList.add('liked');
        if (typeof gsap !== 'undefined') {
            gsap.fromTo(btn, { scale: 1.25 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.35)' });
        }
    } else if (status === 409) {
        if (btn) btn.classList.add('liked');
        if (typeof campusWall !== 'undefined') campusWall._toast('你已经点过赞了', 'info');
    } else if (status === 401) {
        if (typeof campusWall !== 'undefined') campusWall._toast('请先登录后再点赞', 'warning');
    }
}

async function _blogSubmitComment(e, postId) {
    e.preventDefault();
    const input = document.getElementById('blog-comment-input');
    const anon = document.getElementById('blog-comment-anon');
    const content = input?.value.trim();
    if (!content) return;

    const body = { content, is_anonymous: anon?.checked || false };
    if (_blogReplyTarget) body.reply_to_id = _blogReplyTarget.id;

    const { ok, status, data } = await campusWall._request(`/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify(body),
    });

    if (status === 401) {
        campusWall._toast('请先登录', 'warning');
        if (typeof toggleAuthModal === 'function') toggleAuthModal();
        return;
    }
    if (status === 429) {
        campusWall._toast(data.error || '操作太频繁', 'warning');
        return;
    }
    if (!ok) { campusWall._toast(data.error || '评论失败', 'error'); return; }

    const list = document.getElementById('blog-comments-list');
    if (list) {
        const empty = list.querySelector('.blog-comments-empty');
        if (empty) empty.remove();
        list.insertAdjacentHTML('beforeend', _renderBlogComment(data.comment));
        const last = list.lastElementChild;
        if (last && typeof gsap !== 'undefined') {
            gsap.fromTo(last, { opacity: 0, y: 10, scale: 0.95 }, { opacity: 1, y: 0, scale: 1, duration: 0.35 });
        }
        list.scrollTop = list.scrollHeight;
    }
    // 更新评论数
    const countH4 = document.querySelector('.blog-comments-section h4');
    if (countH4) {
        const m = countH4.textContent.match(/\d+/);
        const n = m ? parseInt(m[0]) + 1 : 1;
        countH4.textContent = `评论 (${n})`;
    }
    if (input) input.value = '';
    _blogClearReply();
    campusWall._toast('评论成功', 'success');
}

function _blogSetReply(commentId, authorName) {
    _blogReplyTarget = { id: commentId, name: authorName };
    const input = document.getElementById('blog-comment-input');
    if (input) { input.placeholder = `回复 ${authorName}…`; input.focus(); }
    let bar = document.getElementById('blog-reply-context-bar');
    if (!bar) {
        const form = document.getElementById('blog-comment-form');
        if (form) {
            bar = document.createElement('div');
            bar.id = 'blog-reply-context-bar';
            bar.className = 'reply-context-bar';
            form.insertBefore(bar, form.firstChild);
        }
    }
    if (bar) {
        bar.innerHTML = `<span>↩ 回复 <b>${_escHtml(authorName)}</b></span>
            <button class="reply-cancel-btn" onclick="_blogClearReply()">✕</button>`;
        bar.style.display = 'flex';
    }
}

function _blogClearReply() {
    _blogReplyTarget = null;
    const input = document.getElementById('blog-comment-input');
    if (input) input.placeholder = '写一条评论…';
    const bar = document.getElementById('blog-reply-context-bar');
    if (bar) bar.style.display = 'none';
}

/* ═════════════════════════════════════════════
   博客编辑器 — 自定义分类下拉框
   ═════════════════════════════════════════════ */
function _initBlogEditorSelect() {
    const wrapper  = document.getElementById('blog-editor-category-select');
    const trigger  = document.getElementById('blog-editor-category-trigger');
    const dropdown = document.getElementById('blog-editor-category-dropdown');
    const hidden   = document.getElementById('blog-editor-category');
    if (!wrapper || !trigger || !dropdown || !hidden) return;

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        wrapper.classList.toggle('open');
    });

    dropdown.querySelectorAll('.custom-select-option').forEach(opt => {
        opt.addEventListener('click', (e) => {
            e.stopPropagation();
            const value = opt.dataset.value;
            const icon  = opt.querySelector('.cso-icon')?.textContent || '';
            const label = opt.textContent.trim();
            hidden.value = value;
            const textEl = trigger.querySelector('.custom-select-text');
            textEl.textContent = `${icon} ${label.replace(icon, '').trim()}`;
            textEl.classList.remove('placeholder');
            dropdown.querySelectorAll('.custom-select-option').forEach(o => o.classList.remove('selected'));
            opt.classList.add('selected');
            wrapper.classList.remove('open');
        });
    });

    document.addEventListener('click', () => wrapper.classList.remove('open'));
    wrapper.addEventListener('click', (e) => e.stopPropagation());
}

function _resetBlogEditorSelect() {
    const wrapper  = document.getElementById('blog-editor-category-select');
    const hidden   = document.getElementById('blog-editor-category');
    const trigger  = document.getElementById('blog-editor-category-trigger');
    if (!wrapper || !hidden || !trigger) return;
    hidden.value = '';
    const textEl = trigger.querySelector('.custom-select-text');
    if (textEl) { textEl.textContent = '选择分类'; textEl.classList.add('placeholder'); }
    wrapper.querySelectorAll('.custom-select-option').forEach(o => o.classList.remove('selected'));
    wrapper.classList.remove('open');
}

// 初始化时加载博客文章 & 自定义下拉框
document.addEventListener('DOMContentLoaded', () => {
    _initBlogEditorSelect();
    // Load immediately — no artificial delay
    loadBlogArticles();
    _initFeedback();
});


/* ═══════════════════════════════════════════
   提交反馈
   ═══════════════════════════════════════════ */

let _feedbackCooldownTimer = null;

function handleFeedbackClick() {
    const loggedIn = localStorage.getItem('user_logged_in') === 'true';
    if (!loggedIn) {
        showToast('请先登录后再提交反馈', 'warning');
        if (typeof toggleAuthModal === 'function') toggleAuthModal();
        return;
    }
    openFeedbackModal();
}

function openFeedbackModal() {
    const modal = document.getElementById('feedback-modal');
    if (!modal) return;
    const content = modal.querySelector('.modal-content');

    // 终止残留动画
    if (typeof gsap !== 'undefined') {
        gsap.killTweensOf(modal);
        if (content) gsap.killTweensOf(content);
        gsap.set(modal, { opacity: 0 });
        if (content) gsap.set(content, { opacity: 0, scale: 0.9, y: 24 });
    }

    modal.style.display = 'flex';

    // 重置表单
    const ta = document.getElementById('feedback-content');
    if (ta) { ta.value = ''; }
    const cc = document.getElementById('feedback-char-current');
    if (cc) cc.textContent = '0';
    const st = document.getElementById('feedback-submit-status');
    if (st) { st.textContent = ''; st.className = 'auth-status'; }

    // GSAP 弹入动画
    if (typeof gsap !== 'undefined') {
        gsap.to(modal, { opacity: 1, duration: 0.22, ease: 'power2.out', force3D: true });
        if (content) gsap.to(content, { opacity: 1, scale: 1, y: 0, duration: 0.34, ease: 'back.out(1.2)', delay: 0.03, force3D: true });
    }

    // 获取当前状态
    _fetchFeedbackStatus();
}

function closeFeedbackModal() {
    const modal = document.getElementById('feedback-modal');
    if (!modal) return;
    const content = modal.querySelector('.modal-content');
    if (typeof gsap !== 'undefined') {
        gsap.killTweensOf(modal);
        if (content) gsap.killTweensOf(content);
        if (content) gsap.to(content, { opacity: 0, scale: 0.93, y: 16, duration: 0.2, ease: 'power2.in', force3D: true });
        gsap.to(modal, {
            opacity: 0, duration: 0.24, ease: 'power2.in', force3D: true,
            onComplete: () => {
                modal.style.display = 'none';
                gsap.set(modal, { clearProps: 'opacity' });
                if (content) gsap.set(content, { clearProps: 'all' });
            }
        });
    } else {
        modal.style.display = 'none';
    }
    if (_feedbackCooldownTimer) { clearInterval(_feedbackCooldownTimer); _feedbackCooldownTimer = null; }
}

async function _fetchFeedbackStatus() {
    const token = localStorage.getItem('token');
    if (!token) return;
    const info = document.getElementById('feedback-status-info');
    try {
        const res = await fetch('/api/blog/feedback/status', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return;
        const data = await res.json();
        if (info) info.textContent = `已提交 ${data.count} / ${data.max} 条`;
        // 如果有冷却中，启动倒计时
        if (data.cooldown > 0) {
            _startCooldownBtn(data.cooldown);
        } else {
            _enableFeedbackBtn();
        }
    } catch (_) { /* 静默 */ }
}

function _startCooldownBtn(seconds) {
    const btn = document.getElementById('feedback-submit-btn');
    if (!btn) return;
    btn.disabled = true;
    let remaining = Math.ceil(seconds);
    btn.textContent = `请等待 ${remaining}s`;
    if (_feedbackCooldownTimer) clearInterval(_feedbackCooldownTimer);
    _feedbackCooldownTimer = setInterval(() => {
        remaining--;
        if (remaining <= 0) {
            clearInterval(_feedbackCooldownTimer);
            _feedbackCooldownTimer = null;
            _enableFeedbackBtn();
        } else {
            btn.textContent = `请等待 ${remaining}s`;
        }
    }, 1000);
}

function _enableFeedbackBtn() {
    const btn = document.getElementById('feedback-submit-btn');
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = '提交反馈';
}

function _initFeedback() {
    // 字数统计
    const ta = document.getElementById('feedback-content');
    const cc = document.getElementById('feedback-char-current');
    if (ta && cc) {
        ta.addEventListener('input', () => { cc.textContent = ta.value.length; });
    }
    // 表单提交
    const form = document.getElementById('feedback-form');
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const content = (document.getElementById('feedback-content')?.value || '').trim();
            if (!content) { showToast('请输入反馈内容', 'warning'); return; }

            const token = localStorage.getItem('token');
            if (!token) { showToast('请先登录', 'warning'); return; }

            const btn = document.getElementById('feedback-submit-btn');
            if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }
            const st = document.getElementById('feedback-submit-status');

            try {
                const res = await fetch('/api/blog/feedback', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({ content })
                });
                const data = await res.json();
                if (res.ok) {
                    showToast(data.message || '反馈已提交 🎉', 'success');
                    if (st) { st.textContent = data.message; st.className = 'auth-status success'; }
                    // 清空输入
                    const ta2 = document.getElementById('feedback-content');
                    if (ta2) ta2.value = '';
                    if (cc) cc.textContent = '0';
                    // 启动冷却
                    _startCooldownBtn(60);
                    // 更新状态
                    _fetchFeedbackStatus();
                } else {
                    showToast(data.error || '提交失败', 'warning');
                    if (st) { st.textContent = data.error; st.className = 'auth-status error'; }
                    if (data.cooldown) {
                        _startCooldownBtn(data.cooldown);
                    } else {
                        _enableFeedbackBtn();
                    }
                }
            } catch (err) {
                showToast('网络错误', 'error');
                _enableFeedbackBtn();
            }
        });
    }

    // 点击遮罩关闭
    const modal = document.getElementById('feedback-modal');
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeFeedbackModal();
        });
    }
}
