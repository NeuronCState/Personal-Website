(function(){
    // ── Emergency scroll fix: clear overflow on BOTH html and body ──
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
    // Remove stuck swiping-active class which forces overflow:hidden!important
    document.body.classList.remove('swiping-active');
    // ── Scroll diagnostic: log who is blocking body scroll ──
    (function(){
        setInterval(function() {
            var cso = getComputedStyle(document.body).overflow;
            var csoh = getComputedStyle(document.documentElement).overflow;
            var csbb = document.body.style.overflow;
            if (cso === 'hidden' || csoh === 'hidden') {
                console.log('[ScrollBlock] body overflow:', cso, '| html overflow:', csoh, '| body.style.overflow:', csbb, '| swiping-active:', document.body.classList.contains('swiping-active'), '| active overlay:', document.querySelector('.profile-panel-overlay'), document.querySelector('.wall-expand-overlay'), document.querySelector('.blog-article-overlay'));
            }
        }, 2000);
        // After 3s, dump scroll info to console
        setTimeout(function() {
            var body = document.body;
            var html = document.documentElement;
            console.log('[ScrollInfo] HTML:' + getComputedStyle(html).overflow + ' BODY:' + getComputedStyle(body).overflow + ' style:' + body.style.overflow + ' swiping:' + document.body.classList.contains('swiping-active') + ' PAGE:' + getComputedStyle(document.querySelector('.page.active')).overflow + ' CONTAINER:' + getComputedStyle(document.querySelector('.pages-container')).overflow);
            console.log('[ScrollInfo] BODY.scrollHeight:' + body.scrollHeight + ' clientHeight:' + body.clientHeight + ' innerHeight:' + window.innerHeight + ' DOC.scrollHeight:' + html.scrollHeight);
        }, 3000);
    })();
    // ── Glass tile scroll state (var for hoisting across all scopes) ──
    var _scrolling = false;
/**
 * 多页面应用管理脚本
 * 功能：页面切换、模态框管理、表单处理
 */

// ========================================
// API 基地址 — 自动判断环境
// ========================================
window.API_BASE = (() => {
    const h = location.hostname;
    if (h === 'localhost' || h === '127.0.0.1') return 'http://localhost:8000';
    // 局域网 / 生产环境：用相对路径，由 Go 或 nginx 直接服务
    return '';
})();

// ========================================
// 全局 Toast 通知（替代 alert）
// ========================================
function showToast(msg, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `wall-toast wall-toast-${type}`;
    toast.textContent = msg;
    document.body.appendChild(toast);
    if (typeof gsap !== 'undefined') {
        gsap.fromTo(toast,
            { opacity: 0, y: 30, scale: 0.92 },
            { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(1.5)' }
        );
        gsap.to(toast, { opacity: 0, y: -20, delay: 2.5, duration: 0.3, onComplete: () => toast.remove() });
    } else {
        toast.style.opacity = '1';
        setTimeout(() => toast.remove(), 3000);
    }
}
window.showToast = showToast;

// ========================================
// 登录状态 UI 更新
// ========================================
function updateAuthUI() {
    const loggedIn = localStorage.getItem('user_logged_in') === 'true';
    const name = localStorage.getItem('user_name') || '';
    const btns = document.querySelectorAll('.auth-btn');
    btns.forEach(btn => {
        if (loggedIn && name) {
            btn.textContent = name;
            btn.classList.add('logged-in');
            btn.onclick = () => showUserMenu(btn);
        } else {
            btn.textContent = '登录';
            btn.classList.remove('logged-in');
            btn.onclick = () => toggleAuthModal();
        }
    });
}

function showUserMenu(anchorBtn) {
    // 如果已有菜单则移除
    const existing = document.getElementById('user-menu-popup');
    if (existing) { existing.remove(); return; }

    const menu = document.createElement('div');
    menu.id = 'user-menu-popup';
    menu.className = 'user-menu-popup';
    menu.innerHTML = `
        <div class="user-menu-header">
            <span class="user-menu-name">${localStorage.getItem('user_name') || '用户'}</span>
            <span class="user-menu-id">${localStorage.getItem('user_student_id') || ''}</span>
        </div>
        <div class="user-menu-divider"></div>
        <button class="user-menu-item" onclick="openNotificationPanel()">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
            通知
            <span class="notif-badge-inline" id="notif-badge-menu" style="display:none">0</span>
        </button>
        <button class="user-menu-item" onclick="openProfilePanel()">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
            个人资料
        </button>
        <button class="user-menu-item user-menu-logout" onclick="handleLogout()">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
            退出登录
        </button>
    `;
    document.body.appendChild(menu);

    // 更新通知数
    _updateMenuNotifBadge();

    // 定位 — 移动端强制 JS 定位（CSS Anchor Positioning 移动浏览器支持差）
    const isMobile = window.innerWidth <= 768;
    const useCSSAnchor = !isMobile && CSS.supports && CSS.supports('anchor-name: --a');
    if (!useCSSAnchor) {
        const rect = anchorBtn.getBoundingClientRect();
        menu.style.top = (rect.bottom + 8) + 'px';
        menu.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
    }

    if (typeof gsap !== 'undefined') {
        gsap.fromTo(menu, { opacity: 0, y: -8, scale: 0.95 }, { opacity: 1, y: 0, scale: 1, duration: 0.25, ease: 'power2.out', force3D: true });
    }

    // 点击外部关闭
    setTimeout(() => {
        document.addEventListener('click', function closeMenu(e) {
            if (!menu.contains(e.target) && e.target !== anchorBtn) {
                if (typeof gsap !== 'undefined') {
                    gsap.to(menu, { opacity: 0, y: -8, duration: 0.2, force3D: true, onComplete: () => menu.remove() });
                } else {
                    menu.remove();
                }
                document.removeEventListener('click', closeMenu);
            }
        });
    }, 10);
}

function handleLogout() {
    localStorage.removeItem('user_logged_in');
    localStorage.removeItem('user_name');
    localStorage.removeItem('user_student_id');
    localStorage.removeItem('token');
    updateAuthUI();
    updateQuickLoginVisibility();
    _stopNotifPolling();
    const menu = document.getElementById('user-menu-popup');
    if (menu) menu.remove();
    showToast('已退出登录', 'info');
}

// ========================================
// 通知系统
// ========================================
let _notifPollTimer = null;
let _lastNotifCount = 0;  // 追踪上一次的通知计数

function _updateMenuNotifBadge() {
    const token = localStorage.getItem('token');
    if (!token) return;
    fetch(`${API_BASE}/api/notifications/unread-count`, {
        headers: { 'Authorization': `Bearer ${token}` }
    }).then(r => {
        if (r.status === 401) {
            // token 失效（如服务器重启）→ 停止轮询、清除登录态
            _stopNotifPolling();
            localStorage.removeItem('token');
            localStorage.removeItem('user_logged_in');
            localStorage.removeItem('user_info');
            if (typeof updateAuthUI === 'function') updateAuthUI();
            return null;
        }
        return r.json();
    }).then(d => {
        if (!d) return;
        const count = d.unread_count || 0;
        
        // 有新通知时：播放提示音 + 浏览器通知
        if (count > _lastNotifCount && count > 0) {
            // 播放提示音
            _playNotifSound();
            // 浏览器通知
            if (Notification && Notification.permission === 'granted') {
                new Notification('🔔 有新回复通知！', {
                    body: `你有 ${count} 条未读回复通知`,
                    icon: '/assets/logo-icon.svg',
                    tag: 'campus-wall-reply',
                    requireInteraction: false,
                });
            }
            // 标题闪烁
            _flashPageTitle('💬 有新回复');
        }
        _lastNotifCount = count;
        
        // 菜单内的小标签
        const badge = document.getElementById('notif-badge-menu');
        if (badge) { badge.textContent = count; badge.style.display = count > 0 ? '' : 'none'; }
        // 头像上的小红点
        document.querySelectorAll('.auth-btn').forEach(btn => {
            let dot = btn.querySelector('.notif-dot');
            if (count > 0) {
                if (!dot) { dot = document.createElement('span'); dot.className = 'notif-dot'; btn.appendChild(dot); }
            } else if (dot) { dot.remove(); }
        });
    }).catch(() => {});
}

/* 播放通知提示音 */
function _playNotifSound() {
    try {
        const audioData = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAAB9AAACABAAZGF0YQIAAAAAAA==';
        const audio = new Audio(audioData);
        audio.volume = 0.5;
        audio.play().catch(() => {});
    } catch (e) {}
}

/* 标题闪烁 */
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
    }, 1000);
    setTimeout(() => {
        clearInterval(flashInterval);
        document.title = origTitle;
    }, 6000);  // 闪烁 6 秒后恢复
}

function _startNotifPolling() {
    if (_notifPollTimer) return;
    if (!localStorage.getItem('token')) return; // 无 token 不轮询
    _updateMenuNotifBadge();
    _notifPollTimer = setInterval(_updateMenuNotifBadge, 10000); // 每 10s 检查一次（改进：更快响应）
}

function _stopNotifPolling() {
    if (_notifPollTimer) { clearInterval(_notifPollTimer); _notifPollTimer = null; }
}

function _closeNotifPanel() {
    const overlay = document.getElementById('notif-overlay');
    if (!overlay) return;
    if (typeof gsap !== 'undefined') {
        const p = overlay.querySelector('.notif-panel');
        gsap.killTweensOf(overlay);
        if (p) gsap.killTweensOf(p);
        if (p) gsap.to(p, { opacity: 0, y: -12, scale: 0.95, duration: 0.2, ease: 'power2.in', force3D: true });
        gsap.to(overlay, { opacity: 0, duration: 0.2, force3D: true, onComplete: () => overlay.remove() });
    } else { overlay.remove(); }
}
window._closeNotifPanel = _closeNotifPanel;

function openNotificationPanel() {
    const menu = document.getElementById('user-menu-popup');
    if (menu) menu.remove();

    const exist = document.getElementById('notif-overlay');
    if (exist) { exist.remove(); return; }

    const overlay = document.createElement('div');
    overlay.id = 'notif-overlay';
    overlay.className = 'notif-overlay';
    overlay.innerHTML = `
        <div class="notif-panel">
            <div class="notif-header">
                <h3>🔔 通知</h3>
                <div class="notif-actions">
                    <button class="notif-readall-btn" onclick="_markAllRead()">全部已读</button>
                    <button class="notif-close-btn" onclick="_closeNotifPanel()">✕</button>
                </div>
            </div>
            <div class="notif-list" id="notif-list">
                <div style="padding:2rem;text-align:center;color:var(--text-secondary)">加载中…</div>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    overlay.addEventListener('click', e => {
        if (e.target === overlay) {
            if (typeof gsap !== 'undefined') {
                const p = overlay.querySelector('.notif-panel');
                gsap.killTweensOf(overlay);
                if (p) gsap.killTweensOf(p);
                if (p) gsap.to(p, { opacity: 0, y: -12, scale: 0.95, duration: 0.2, ease: 'power2.in', force3D: true });
                gsap.to(overlay, { opacity: 0, duration: 0.2, force3D: true, onComplete: () => overlay.remove() });
            } else { overlay.remove(); }
        }
    });

    if (typeof gsap !== 'undefined') {
        const panel = overlay.querySelector('.notif-panel');
        if (panel) {
            gsap.set(panel, { force3D: true });
            gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power2.out', force3D: true });
            gsap.fromTo(panel,
                { opacity: 0, y: -20, scale: 0.92 },
                { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(1.4)', delay: 0.05, force3D: true }
            );
        }
    }

    _loadNotifications();
}

async function _loadNotifications() {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
        const res = await fetch(`${API_BASE}/api/notifications`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        const list = document.getElementById('notif-list');
        if (!list) return;

        const notifs = data.notifications || [];
        if (!notifs.length) {
            list.innerHTML = '<div style="padding:2rem;text-align:center;color:var(--text-secondary)">暂无通知</div>';
            return;
        }

        list.innerHTML = notifs.map(n => {
            const timeStr = _notifRelTime(n.created_at);
            const unread = !n.is_read ? 'notif-unread' : '';
            return `
                <div class="notif-item ${unread}" data-notif-id="${n.id}" data-post-id="${n.post_id}" onclick="_handleNotifClick(${n.id}, ${n.post_id})">
                    <div class="notif-item-icon">💬</div>
                    <div class="notif-item-body">
                        <div class="notif-item-text"><b>${_escHtml(n.source_user_name)}</b> 回复了你</div>
                        <div class="notif-item-preview">${_escHtml(n.content)}</div>
                        <div class="notif-item-time">${timeStr}</div>
                    </div>
                    ${!n.is_read ? '<div class="notif-item-dot"></div>' : ''}
                </div>
            `;
        }).join('');
    } catch { }
}

function _escHtml(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function _notifRelTime(iso) {
    const d = new Date(iso);
    const now = Date.now();
    const diff = (now - d.getTime()) / 1000;
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff/60) + '分钟前';
    if (diff < 86400) return Math.floor(diff/3600) + '小时前';
    return Math.floor(diff/86400) + '天前';
}

async function _handleNotifClick(notifId, postId) {
    // 标为已读
    const token = localStorage.getItem('token');
    if (token) {
        fetch(`${API_BASE}/api/notifications/read`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ id: notifId })
        }).catch(() => {});
    }
    // 关闭面板
    const overlay = document.getElementById('notif-overlay');
    if (overlay) overlay.remove();
    // 导航到校园墙页面
    if (postId) {
        const wallLink = document.querySelector('[data-page="wall"]');
        if (wallLink) wallLink.click();
        showToast(`正在前往帖子 #${postId}`, 'info');
    }
    _updateMenuNotifBadge();
}

async function _markAllRead() {
    const token = localStorage.getItem('token');
    if (!token) return;
    await fetch(`${API_BASE}/api/notifications/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({})
    }).catch(() => {});
    // 更新 UI
    document.querySelectorAll('.notif-item.notif-unread').forEach(el => {
        el.classList.remove('notif-unread');
        const dot = el.querySelector('.notif-item-dot');
        if (dot) dot.remove();
    });
    _updateMenuNotifBadge();
    showToast('已全部标为已读', 'success');
}

// ========================================
// 个人资料面板
// ========================================
function openProfilePanel() {
    // 关闭用户菜单
    const menu = document.getElementById('user-menu-popup');
    if (menu) menu.remove();

    // 如果已有面板则移除
    const exist = document.getElementById('profile-overlay');
    if (exist) { exist.remove(); return; }

    const overlay = document.createElement('div');
    overlay.id = 'profile-overlay';
    overlay.className = 'profile-overlay';
    overlay.innerHTML = `
        <div class="profile-panel" id="profile-panel">
            <div class="profile-panel-header">
                <h2>个人资料</h2>
                <button class="profile-close-btn" onclick="closeProfilePanel()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>
            <div class="profile-panel-body">
                <div class="profile-avatar-section">
                    <div class="profile-avatar" id="profile-avatar">
                        <span class="profile-avatar-letter" id="profile-avatar-letter">U</span>
                        <img class="profile-avatar-img" id="profile-avatar-img" style="display:none" alt="头像">
                    </div>
                    <label class="profile-avatar-upload" for="profile-avatar-input">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                        更换头像
                    </label>
                    <input type="file" id="profile-avatar-input" accept="image/*" style="display:none" onchange="handleAvatarUpload(this)">
                </div>

                <form id="profile-form" class="profile-form" onsubmit="handleProfileSave(event)">
                    <div class="profile-field">
                        <label>学号</label>
                        <input type="text" id="pf-username" disabled>
                    </div>
                    <div class="profile-field">
                        <label>昵称</label>
                        <input type="text" id="pf-nickname" placeholder="设置你的昵称" maxlength="20">
                    </div>
                    <div class="profile-field">
                        <label>个性签名</label>
                        <textarea id="pf-bio" placeholder="写点什么介绍自己..." maxlength="200" rows="2"></textarea>
                    </div>
                    <div class="profile-field">
                        <label>联系方式</label>
                        <input type="text" id="pf-contact" placeholder="QQ / 微信 / 手机号" maxlength="50">
                    </div>
                    <div class="profile-field">
                        <label>性别</label>
                        <select id="pf-gender">
                            <option value="未设定">未设定</option>
                            <option value="男">男</option>
                            <option value="女">女</option>
                            <option value="沃尔玛购物袋">沃尔玛购物袋</option>
                            <option value="武装直升机">武装直升机</option>
                            <option value="曼巴">曼巴</option>
                        </select>
                    </div>
                    <div class="profile-actions">
                        <button type="submit" class="btn btn-primary profile-save-btn">保存修改</button>
                        <span class="profile-status" id="profile-status"></span>
                    </div>
                </form>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    const _sbw = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (_sbw > 0) document.body.style.paddingRight = _sbw + 'px';

    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeProfilePanel();
    });

    if (typeof gsap !== 'undefined') {
        gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.25, force3D: true });
        var profilePanel = overlay.querySelector('.profile-panel');
        if (profilePanel) {
            gsap.fromTo(profilePanel,
                { opacity: 0, scale: 0.92, y: 20 },
                { opacity: 1, scale: 1, y: 0, duration: 0.4, ease: 'back.out(1.3)', force3D: true }
            );
        }
    }

    // 加载资料
    loadProfileData();
}

function closeProfilePanel() {
    const overlay = document.getElementById('profile-overlay');
    if (!overlay) return;
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
    if (typeof gsap !== 'undefined') {
        const panel = overlay.querySelector('.profile-panel');
        gsap.killTweensOf(overlay);
        if (panel) gsap.killTweensOf(panel);
        if (panel) gsap.to(panel, { opacity: 0, scale: 0.92, y: 15, duration: 0.25, ease: 'power2.in', force3D: true });
        gsap.to(overlay, { opacity: 0, duration: 0.25, force3D: true, onComplete: () => overlay.remove() });
    } else {
        overlay.remove();
    }
}

async function loadProfileData() {
    const API = window.API_BASE || '';
    const token = localStorage.getItem('token');
    if (!token) return;

    try {
        const res = await fetch(`${API}/api/auth/profile`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.status === 401) {
            // token 失效 → 清登录态、关面板
            localStorage.removeItem('token');
            localStorage.removeItem('user_logged_in');
            localStorage.removeItem('user_info');
            _stopNotifPolling();
            if (typeof updateAuthUI === 'function') updateAuthUI();
            closeProfilePanel();
            showToast('登录已过期，请重新登录', 'warning');
            return;
        }
        const data = await res.json();
        if (!data.success) return;

        const p = data.profile;
        const letter = document.getElementById('profile-avatar-letter');
        const img = document.getElementById('profile-avatar-img');
        if (p.avatar_url) {
            img.src = p.avatar_url;
            img.style.display = 'block';
            if (letter) letter.style.display = 'none';
        } else {
            if (letter) letter.textContent = (p.nickname || p.real_name || 'U').charAt(0);
        }

        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
        setVal('pf-username', p.username);
        setVal('pf-nickname', p.nickname || p.real_name);
        setVal('pf-bio', p.bio);
        setVal('pf-contact', p.contact);
        // 性别下拉框
        const genderEl = document.getElementById('pf-gender');
        if (genderEl) genderEl.value = p.gender || '未设定';
    } catch (e) {
        console.error('加载资料失败:', e);
    }
}

async function handleProfileSave(e) {
    e.preventDefault();
    const API = window.API_BASE || '';
    const token = localStorage.getItem('token');
    const statusEl = document.getElementById('profile-status');

    const body = {
        nickname: document.getElementById('pf-nickname')?.value.trim(),
        bio: document.getElementById('pf-bio')?.value.trim(),
        contact: document.getElementById('pf-contact')?.value.trim(),
        gender: document.getElementById('pf-gender')?.value || '未设定',
    };

    if (statusEl) { statusEl.textContent = '保存中…'; statusEl.className = 'profile-status status-info'; }

    try {
        const res = await fetch(`${API}/api/auth/profile`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify(body),
        });
        const data = await res.json();
        if (data.success) {
            if (statusEl) { statusEl.textContent = '已保存 ✓'; statusEl.className = 'profile-status status-success'; }
            if (data.name) {
                localStorage.setItem('user_name', data.name);
                updateAuthUI();
            }
            showToast('资料已更新', 'success');
        } else {
            if (statusEl) { statusEl.textContent = data.message || '保存失败'; statusEl.className = 'profile-status status-error'; }
        }
    } catch (e) {
        if (statusEl) { statusEl.textContent = '网络错误'; statusEl.className = 'profile-status status-error'; }
    }
}

async function handleAvatarUpload(input) {
    const file = input.files[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
        showToast('图片大小不能超过 5MB', 'warning');
        return;
    }

    const API = window.API_BASE || '';
    const token = localStorage.getItem('token');
    const formData = new FormData();
    formData.append('avatar', file);

    try {
        const res = await fetch(`${API}/api/auth/avatar`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData,
        });
        const data = await res.json();
        if (data.success) {
            const img = document.getElementById('profile-avatar-img');
            const letter = document.getElementById('profile-avatar-letter');
            if (img) { img.src = data.avatar_url + '?t=' + Date.now(); img.style.display = 'block'; }
            if (letter) letter.style.display = 'none';
            showToast('头像已更新', 'success');
        } else {
            showToast(data.message || '上传失败', 'error');
        }
    } catch (e) {
        showToast('上传失败', 'error');
    }
}

// 页面加载时检查登录状态
document.addEventListener('DOMContentLoaded', async () => {
    updateAuthUI();
    // 已登录用户：验证 token 是否仍有效（服务器可能已重启）
    const token = localStorage.getItem('token');
    if (localStorage.getItem('user_logged_in') === 'true' && token) {
        try {
            const r = await fetch(`${window.API_BASE || ''}/api/auth/me`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (r.status === 401) {
                // token 失效 → 清除登录态
                localStorage.removeItem('token');
                localStorage.removeItem('user_logged_in');
                localStorage.removeItem('user_name');
                localStorage.removeItem('user_student_id');
                localStorage.removeItem('user_id');
                updateAuthUI();
                showToast('登录已过期，请重新登录', 'warning');
            } else {
                // token 有效 → 启动通知轮询
                _startNotifPolling();
                if (Notification && Notification.permission === 'default') {
                    Notification.requestPermission().catch(() => {});
                }
            }
        } catch {
            // 后端未运行，保留本地登录态不做处理
        }
    } else if (localStorage.getItem('user_logged_in') === 'true' && !token) {
        // 有 user_logged_in 但没有 token（旧版遗留）→ 清除
        localStorage.removeItem('user_logged_in');
        localStorage.removeItem('user_name');
        localStorage.removeItem('user_student_id');
        updateAuthUI();
    }
});

// ========================================
// 主页博客列表 — 动态加载最新帖子
// ========================================
const BLOG_CATEGORY_MAP = {
    confession: '表白墙', treehole: '树洞', help: '学业互助',
    market: '合租/二手', food: '吃吃喝喝', game: '游戏/娱乐',
    feedback: '吐槽/建议', lost: '失物招领',
};

/* loadBlogCards 已移除 —— 博客文章由 blog.js 中的 loadBlogArticles() 统一加载 */
function _escHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// ========================================
// 页面切换功能
// ========================================

function switchPage(pageName) {
    // ★ 移动端：关闭底部导航浮窗（参考 webarchive）
    if (typeof _closeAllSubMenus === 'function') _closeAllSubMenus();

    // ★ 移动端：立即关闭汉堡菜单（跳过 CSS transition 避免和页面切换动画打架）
    const navMenu = document.querySelector('.nav-menu');
    const hamburger = document.querySelector('.hamburger');
    if (navMenu && navMenu.classList.contains('active')) {
        // 临时禁用 transition 实现瞬间关闭
        navMenu.style.transition = 'none';
        navMenu.classList.remove('active');
        if (hamburger) hamburger.classList.remove('active');
        // 下一帧恢复 transition（让后续菜单打开仍有动画）
        requestAnimationFrame(() => { navMenu.style.transition = ''; });
    }

    // 更新导航栏状态
    const navLinks = document.querySelectorAll('.nav-page-link');
    navLinks.forEach(link => link.classList.remove('active'));

    const activeLink = document.querySelector(`[data-page="${pageName}"]`);
    if (activeLink) {
        activeLink.classList.add('active');
    }

    // Use GSAP motion system if available, otherwise fallback
    // forceGSAP: hamburger menu taps should use desktop-style GSAP animation,
    // not the mobile VT slide (VT slide is for finger swipe only)
    if (typeof window.motionSwitchPage === 'function') {
        window.motionSwitchPage(pageName, { forceGSAP: true });
    } else {
        // Fallback: instant switch
        const pages = document.querySelectorAll('.page');
        pages.forEach(page => page.classList.remove('active'));
        const targetPage = document.getElementById(`${pageName}-page`);
        if (targetPage) targetPage.classList.add('active');
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
    }

    // NAS 页面自动加载文件列表
    if (pageName === 'cloud' && typeof nasLoadFiles === 'function') {
        nasLoadFiles();
    }

    // Monitor: start/stop polling based on visibility
    if (pageName === 'monitor') {
        if (typeof window._monitorStart === 'function') window._monitorStart();
    } else {
        if (typeof window._monitorStop === 'function') window._monitorStop();
    }

    // Yiban: lazy-load iframe only when page is first visited
    if (pageName === 'yiban') {
        const iframe = document.getElementById('yiban-iframe');
        if (iframe && !iframe.getAttribute('src')) {
            iframe.src = '/yooc/login?_reset=1';
        }
    }

    // Wall FAB: 仅在校园墙页面显示 +号 悬浮按钮
    const wallFab = document.getElementById('wall-fab');
    if (wallFab) {
        wallFab.style.display = (pageName === 'wall') ? 'flex' : 'none';
    }
}

// ★ 页面切换后钩子 — 供 motion.js 的滑动/GSAP 切页调用
// switchPage 内部已含相同逻辑，此处仅供非 switchPage 路径（如手势滑动）触发
window._onPageSwitch = function (pageName) {
    // ★ 安全保护：确保切换页面时 body 可滚动（防止 overlay 未正确关闭导致 overflow:hidden 残留）
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
    // 关闭移动端底部浮窗（参考 webarchive Wt=null 逻辑）
    if (typeof _closeAllSubMenus === 'function') _closeAllSubMenus();

    // NAS
    if (pageName === 'cloud' && typeof nasLoadFiles === 'function') {
        nasLoadFiles();
    }
    // Monitor 轮询
    if (pageName === 'monitor') {
        if (typeof window._monitorStart === 'function') window._monitorStart();
    } else {
        if (typeof window._monitorStop === 'function') window._monitorStop();
    }
    // Yiban iframe 懒加载
    if (pageName === 'yiban') {
        const iframe = document.getElementById('yiban-iframe');
        if (iframe && !iframe.getAttribute('src')) {
            iframe.src = '/yooc/login?_reset=1';
        }
    }
    // Wall FAB
    const wallFab = document.getElementById('wall-fab');
    if (wallFab) {
        wallFab.style.display = (pageName === 'wall') ? 'flex' : 'none';
    }
};

// 导航链接点击事件
document.querySelectorAll('.nav-page-link').forEach(link => {
    link.addEventListener('click', (e) => {
        e.preventDefault();
        const pageName = e.currentTarget.getAttribute('data-page');
        switchPage(pageName);
    });
});

// ========================================
// 移动端底部导航 - 参考 webarchive main-CYrBZde_.js
// ========================================

let _activeGroup = null;

// 通用关闭函数（供多处调用）
const _closeAllSubMenus = () => {
    document.querySelectorAll('.mobile-sub-menu.open').forEach(m => {
        m.classList.remove('open');
        m.style.position = '';
        m.style.bottom = '';
        m.style.left = '';
    });
    _activeGroup = null;
};

// 触发器点击：展开/收起子菜单
document.querySelectorAll('.mobile-group-trigger').forEach(trigger => {
    trigger.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const group = trigger.getAttribute('data-group');
        const subMenu = trigger.parentElement.querySelector(`.mobile-sub-menu[data-group="${group}"]`);
        if (!subMenu) return;

        if (_activeGroup === group) {
            _closeAllSubMenus();
            return;
        }

        _closeAllSubMenus();

        // JS 手动定位（参考 webarchive）
        const nav = trigger.closest('.mobile-bottom-nav');
        if (nav) {
            const navRect = nav.getBoundingClientRect();
            const triggerRect = trigger.getBoundingClientRect();
            subMenu.style.position = 'fixed';
            subMenu.style.bottom = (window.innerHeight - navRect.top + 8) + 'px';
            subMenu.style.left = (triggerRect.left + triggerRect.width / 2) + 'px';
        }
        subMenu.classList.add('open');
        _activeGroup = group;
    });
});

// 子菜单链接点击：关闭菜单后再切页
document.querySelectorAll('.mobile-sub-link').forEach(link => {
    link.addEventListener('click', () => {
        _closeAllSubMenus();
    });
});

// 点击空白处关闭（outside click）
document.addEventListener('click', (e) => {
    if (_activeGroup && !e.target.closest('.mobile-sub-menu') && !e.target.closest('.mobile-group-trigger')) {
        _closeAllSubMenus();
    }
});

// ========================================
// 底部导航页面切换（capture phase — 确保切页前先关闭菜单）
// ========================================
document.addEventListener('click', (e) => {
    const navLink = e.target.closest('.mobile-bottom-nav .nav-page-link');
    if (!navLink) return;
    e.preventDefault();
    e.stopPropagation();
    const page = navLink.getAttribute('data-page');
    if (!page) return;
    // 切换页面之前关闭所有浮窗
    _closeAllSubMenus();
    // 调用页面切换
    if (typeof switchPage === 'function') {
        switchPage(page);
    }
}, true); // ← capture phase！确保比普通 listener 先执行

// ========================================
// 移动端底部导航 touchend 处理（消除 300ms click 延迟）
// ========================================
// 问题：移动端浏览器在 touchend 后等待 ~300ms 才触发 click（检测双击缩放）
// 解决：监听 touchend 直接切页，preventDefault() 阻止延迟的 click 冒泡
// 注意：这不会与 motion.js setupTouchSwipe 冲突，因为 setupTouchSwipe
//       只在滑动距离超过阈值时才切页，轻点不会触发滑动
document.addEventListener('touchend', (e) => {
    const navLink = e.target.closest('.mobile-bottom-nav .nav-page-link');
    if (!navLink) return;
    const page = navLink.getAttribute('data-page');
    if (!page) return;
    // 阻止 300ms 后才触发的 click 事件
    e.preventDefault();
    // 立即关闭浮窗并切页（绕过 300ms 延迟）
    _closeAllSubMenus();
    switchPage(page);
}, { passive: false });

// ========================================
// 移动端左右滑动切换页面
// ========================================
// NOTE: Swipe navigation is now handled exclusively by motion.js setupTouchSwipe()
// which provides a full drag+velocity+rubber-band experience.
// The simple touchstart/touchend handler that was here has been removed because
// it competed with motion.js's handler, causing double page switches and
// animation stacking/jumping on mobile.
// See motion.js setupTouchSwipe() for the authoritative swipe implementation.

// ========================================
// 登录/注册 Modal 管理
// ========================================

// toggleAuthModal 由 motion.js 的 GSAP 版本覆盖
// 这里提供一个安全回退，以防 GSAP 尚未加载
// ★ 不使用 function 声明，避免覆盖 motion.js 已设置的 GSAP 版本
if (typeof window.toggleAuthModal !== 'function' || !window._gsapAuthModalReady) {
    window.toggleAuthModal = function toggleAuthModal() {
        const modal = document.getElementById('auth-modal');
        if (!modal) return;
        const content = modal.querySelector('.modal-content');
        const isOpening = !modal.classList.contains('active');

        // 如果 GSAP 可用，提供动画版本
        if (typeof gsap !== 'undefined') {
            gsap.killTweensOf(modal);
            if (content) gsap.killTweensOf(content);

            if (isOpening) {
                if (window.pauseBlobBreathing) window.pauseBlobBreathing();
                gsap.set(modal, { clearProps: 'all' });
                if (content) gsap.set(content, { clearProps: 'all' });
                modal.classList.add('active');
                modal.style.animation = 'none';
                if (content) content.style.animation = 'none';
                gsap.fromTo(modal, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power2.out' });
                if (content) gsap.fromTo(content, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power2.out', delay: 0.05 });
            } else {
                const tl = gsap.timeline({
                    onComplete: () => {
                        modal.classList.remove('active');
                        if (content) gsap.set(content, { clearProps: 'all' });
                        gsap.set(modal, { clearProps: 'all' });
                        modal.style.animation = '';
                        if (content) content.style.animation = '';
                        if (window.resumeBlobBreathing) window.resumeBlobBreathing();
                    }
                });
                if (content) tl.to(content, { y: 12, opacity: 0, duration: 0.18, ease: 'power2.in' }, 0);
                tl.to(modal, { opacity: 0, duration: 0.18, ease: 'power2.in' }, 0.02);
            }
            return;
        }

        // CSS-only 回退
        if (isOpening) {
            if (content) { content.style.opacity = ''; content.style.transform = ''; }
            modal.style.opacity = '';
            modal.classList.add('active');
        } else {
            modal.classList.remove('active');
            if (content) { content.style.opacity = ''; content.style.transform = ''; }
            modal.style.opacity = '';
        }
    };
}

// 点击 modal 外部关闭（调用统一函数）
window.addEventListener('click', (e) => {
    const modal = document.getElementById('auth-modal');
    if (e.target === modal && modal.classList.contains('active')) {
        toggleAuthModal();
    }
});

// ========================================
// 登录/注册 Tab 切换
// ========================================

window.switchAuthTab = function(tab, evt) {
    // 更新 Tab 按钮状态
    const tabBtns = document.querySelectorAll('.tab-btn');
    tabBtns.forEach(btn => btn.classList.remove('active'));
    
    // 高亮当前按钮
    const target = evt ? evt.currentTarget : (tab === 'register' ? tabBtns[1] : tabBtns[0]);
    if (target) target.classList.add('active');

    // 隐藏所有表单
    const authForms = document.querySelectorAll('.auth-form');
    authForms.forEach(form => form.classList.remove('active'));

    // 显示对应表单
    const targetForm = document.getElementById(`${tab}-form`);
    if (targetForm) {
        targetForm.classList.add('active');
    }
};

// ========================================
// 教务系统功能
// ========================================

let selectedOperations = new Set();
let teachSessionActive = false;

// 登录面板折叠
function toggleLoginPanel() {
    const body = document.getElementById('teach-login-body');
    const icon = document.getElementById('login-toggle-icon');
    if (body && icon) {
        body.classList.toggle('collapsed');
        icon.classList.toggle('collapsed');
    }
}

// 更新连接状态指示器
function updateTeachStatus(online, text) {
    const statusEl = document.getElementById('teach-status');
    if (!statusEl) return;
    statusEl.className = 'teach-status ' + (online ? 'teach-status-online' : 'teach-status-offline');
    const textEl = statusEl.querySelector('.status-text');
    if (textEl) textEl.textContent = text || (online ? '已连接' : '未连接');
}

// 隐藏占位提示
function hidePlaceholder() {
    const ph = document.getElementById('teach-placeholder');
    if (ph) ph.style.display = 'none';
}

// ★ 教务结果面板带动画的显示/隐藏
function _showTeachResult(resultDiv) {
    if (!resultDiv) return;
    if (resultDiv.style.display === 'block' && resultDiv._shown) return;
    resultDiv.style.display = 'block';
    resultDiv._shown = true;
    if (typeof gsap !== 'undefined') {
        gsap.fromTo(resultDiv,
            { opacity: 0, y: 18, scale: 0.97 },
            { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'power2.out', clearProps: 'transform' }
        );
    }
}
function _hideTeachResult(resultDiv) {
    if (!resultDiv) return;
    resultDiv._shown = false;
    if (typeof gsap !== 'undefined' && resultDiv.style.display !== 'none' && resultDiv.style.display !== '') {
        gsap.to(resultDiv, {
            opacity: 0, y: 12, duration: 0.25, ease: 'power2.in',
            onComplete: () => { resultDiv.style.display = 'none'; gsap.set(resultDiv, { clearProps: 'all' }); }
        });
    } else {
        resultDiv.style.display = 'none';
    }
}

window.togglePw=function togglePw(id,btn){const i=document.getElementById(id);if(!i)return;i.type=i.type==='password'?'text':'password';btn.classList.toggle('show-pw',i.type==='text')}
function showTeachCategory(categoryId) {
    document.querySelectorAll('.teach-dropdown').forEach(function(d) { d.classList.remove('open'); });
    document.querySelectorAll('.teach-tab').forEach(function(b) { b.classList.remove('active'); });
    var dd = document.getElementById('dd-' + categoryId);
    var btn = document.getElementById('cat-' + categoryId);
    if (dd && btn) {
        dd.classList.add('open');
        btn.classList.add('active');
    }
    var closeHandler = function(e) {
        if (!e.target.closest('.tab-unit') && !e.target.closest('.teach-dropdown')) {
            document.querySelectorAll('.teach-dropdown').forEach(function(d) { d.classList.remove('open'); });
            document.querySelectorAll('.teach-tab').forEach(function(b) { b.classList.remove('active'); });
            document.removeEventListener('click', closeHandler);
        }
    };
    setTimeout(function() { document.addEventListener('click', closeHandler); }, 0);
}
window.showTeachCategory = showTeachCategory;

function selectOperation(operation) {
    document.querySelectorAll('.teach-tab').forEach(function(b) { b.classList.remove('active'); });
    document.querySelectorAll('.teach-dropdown').forEach(function(d) { d.classList.remove('open'); });
    if (teachSessionActive) {
        document.querySelectorAll('.toolbar-btn').forEach(function(b) { b.classList.remove('active'); });
        if (event && event.currentTarget) event.currentTarget.classList.add('active');
        executeTeachOperation(operation);
        return;
    }
    var resultDiv = document.getElementById('teach-result');
    var content = document.getElementById('result-content');
    hidePlaceholder();
    content.innerHTML = '<div class="query-error"><p>请先填写登录信息并点击「连接」按钮</p></div>';
    _showTeachResult(resultDiv);
}
window.selectOperation = selectOperation;

function updateOperationStatus() {
    // 此函数在新布局中不再需要复杂逻辑
}

// ========================================
// 高峰模式切换
// ========================================
let peakModeActive = false;

function togglePeakMode() {
    peakModeActive = !peakModeActive;
    const btn = document.getElementById('peak-toggle');
    const wrapper = btn ? btn.closest('.peak-mode-wrapper') : null;

    if (btn) {
        btn.classList.toggle('active', peakModeActive);
        btn.title = '高峰模式：' + (peakModeActive ? '已开启' : '已关闭');
    }
    if (wrapper) {
        wrapper.classList.toggle('peak-active', peakModeActive);
    }

    if (peakModeActive) {
        showToast('⚡ 高峰模式已开启 — 将持续重试直到连接成功', 'warning');
    } else {
        showToast('高峰模式已关闭', 'info');
    }
}

// 教务系统表单提交
document.addEventListener('DOMContentLoaded', () => {
    const teachForm = document.getElementById('teach-form');
    if (teachForm) {
        teachForm.addEventListener('submit', (e) => {
            e.preventDefault();

            const studentId = document.getElementById('student-id').value;
            const webvpnPassword = document.getElementById('webvpn-password').value;
            const teachPassword = document.getElementById('teach-password').value;
            const rememberPassword = document.getElementById('remember-password').checked;

            if (!studentId || !webvpnPassword || !teachPassword) {
                showToast('请填写所有必填项', 'warning');
                return;
            }

            connectToTeachSystem(studentId, webvpnPassword, teachPassword);
        });
    }
});

// 存储会话token
let teachSessionToken = null;
let teachSessionStudentId = null;

async function connectToTeachSystem(studentId, webvpnPassword, teachPassword) {
    const resultDiv = document.getElementById('teach-result');
    const content = document.getElementById('result-content');
    hidePlaceholder();
    content.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">正在连接 WebVPN 和教务系统，请稍候...</p>';
    _showTeachResult(resultDiv);
    updateTeachStatus(false, '连接中...');

    try {
        const response = await fetch(`${window.API_BASE}/api/teach/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                student_id: studentId,
                webvpn_password: webvpnPassword,
                teach_password: teachPassword
            })
        });

        const data = await response.json();

        if (!data.success) {
            updateTeachStatus(false, '连接失败');
            let debugHtml = `
                <div class="query-error">
                    <p style="font-size: 1.05rem; margin-bottom: 0.5rem; font-weight: 600;">连接失败</p>
                    <p style="color: var(--red); margin-bottom: 0.8rem;"><strong>${escapeHtml(data.message)}</strong></p>
            `;
            
            if (data.debug_logs && Array.isArray(data.debug_logs)) {
                debugHtml += `<details style="margin-top: 0.5rem;"><summary style="cursor:pointer; font-size:0.82rem; color:var(--text-secondary);">查看调试日志</summary>`;
                debugHtml += `<div style="background: var(--bg-color); border-left: 3px solid var(--red); padding: 0.8rem; border-radius: 4px; margin-top: 0.5rem; max-height: 300px; overflow-y: auto; font-size: 0.78rem; font-family: monospace; line-height: 1.5;">`;
                data.debug_logs.forEach(log => {
                    let logColor = 'inherit';
                    if (log.includes('✓') || log.includes('成功')) logColor = '#2e7d32';
                    if (log.includes('❌') || log.includes('失败')) logColor = '#d32f2f';
                    if (log.includes('验证码')) logColor = '#1976d2';
                    debugHtml += `<div style="color: ${logColor};">${escapeHtml(log)}</div>`;
                });
                debugHtml += `</div></details>`;
            }
            
            debugHtml += `</div>`;
            content.innerHTML = debugHtml;
            return;
        }

        // 成功
        teachSessionToken = data.session_token;
        teachSessionStudentId = studentId;
        teachSessionActive = true;
        updateTeachStatus(true, `${studentId} 已连接`);

        // 折叠登录面板
        const loginBody = document.getElementById('teach-login-body');
        const toggleIcon = document.getElementById('login-toggle-icon');
        if (loginBody && !loginBody.classList.contains('collapsed')) {
            loginBody.classList.add('collapsed');
            if (toggleIcon) toggleIcon.classList.add('collapsed');
        }

        // 显示简洁的成功消息
        let successHtml = `
            <div class="query-success">
                <p style="font-size: 1rem; margin-bottom: 0.3rem; font-weight: 600; color: var(--green);">连接成功</p>
                <p style="font-size: 0.9rem; color: var(--text-secondary);">
                    学号 ${escapeHtml(studentId)}${data.student_name ? ' · ' + escapeHtml(data.student_name) : ''} — 点击上方按钮开始查询
                </p>
        `;
        
        if (data.debug_logs && Array.isArray(data.debug_logs)) {
            successHtml += `<details style="margin-top: 0.5rem;"><summary style="cursor:pointer; font-size:0.8rem; color:var(--text-secondary);">连接日志</summary>`;
            successHtml += `<div style="background: var(--bg-color); border-left: 3px solid var(--green); padding: 0.6rem; border-radius: 4px; margin-top: 0.4rem; max-height: 200px; overflow-y: auto; font-size: 0.76rem; font-family: monospace; line-height: 1.4;">`;
            data.debug_logs.forEach(log => {
                let logColor = 'inherit';
                if (log.includes('✓') || log.includes('成功')) logColor = '#2e7d32';
                if (log.includes('❌') || log.includes('失败')) logColor = '#d32f2f';
                successHtml += `<div style="color: ${logColor};">${escapeHtml(log)}</div>`;
            });
            successHtml += `</div></details>`;
        }
        
        successHtml += `</div>`;
        content.innerHTML = successHtml;

    } catch (error) {
        console.error('连接错误:', error);
        updateTeachStatus(false, '连接错误');
        content.innerHTML = `
            <div class="query-error">
                <p style="font-size: 1rem; font-weight: 600;">发生错误</p>
                <p style="font-size: 0.88rem;">${escapeHtml(error.message)}</p>
                <p style="font-size: 0.82rem; color: var(--text-secondary); margin-top: 0.5rem;">
                    请确保后端服务正在运行
                </p>
            </div>
        `;
        teachSessionActive = false;
    }
}

// 辅助函数：转义HTML特殊字符
function escapeHtml(text) {
    if (text == null) return '';
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return String(text).replace(/[&<>"']/g, m => map[m]);
}

// ========================================
// 快捷登录（使用sessionStorage中的密码进行自动连接）
// ========================================
async function quickReconnect() {
    // 使用后端 quick-login API（用 token 认证，后端自动取存储的密码）
    const token = localStorage.getItem('token');
    if (!token) {
        showToast('请先登录站点账号', 'warning');
        return;
    }

    const resultDiv = document.getElementById('teach-result');
    const content = document.getElementById('result-content');
    const quickBtn = document.getElementById('quick-login-btn');
    hidePlaceholder();
    content.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">⚡ 快捷登录中，正在自动连接 WebVPN 和教务系统...</p>';
    _showTeachResult(resultDiv);
    updateTeachStatus(false, '快捷登录中...');

    if (quickBtn) {
        quickBtn.disabled = true;
        quickBtn.querySelector('.quick-text').textContent = '连接中…';
    }

    try {
        const response = await fetch(`${window.API_BASE}/api/teach/quick-login`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            }
        });
        const data = await response.json();

        if (!data.success) {
            updateTeachStatus(false, '连接失败');
            let debugHtml = `
                <div class="query-error">
                    <p style="font-size: 1.05rem; margin-bottom: 0.5rem; font-weight: 600;">快捷登录失败</p>
                    <p style="color: var(--red); margin-bottom: 0.8rem;"><strong>${escapeHtml(data.message)}</strong></p>
            `;
            if (data.debug_logs && Array.isArray(data.debug_logs)) {
                debugHtml += `<details style="margin-top: 0.5rem;"><summary style="cursor:pointer; font-size:0.82rem; color:var(--text-secondary);">查看调试日志</summary>`;
                debugHtml += `<div style="background: var(--bg-color); border-left: 3px solid var(--red); padding: 0.8rem; border-radius: 4px; margin-top: 0.5rem; max-height: 300px; overflow-y: auto; font-size: 0.78rem; font-family: monospace; line-height: 1.5;">`;
                data.debug_logs.forEach(log => {
                    let logColor = 'inherit';
                    if (log.includes('✓') || log.includes('成功')) logColor = '#2e7d32';
                    if (log.includes('❌') || log.includes('失败')) logColor = '#d32f2f';
                    if (log.includes('验证码')) logColor = '#1976d2';
                    debugHtml += `<div style="color: ${logColor};">${escapeHtml(log)}</div>`;
                });
                debugHtml += `</div></details>`;
            }
            debugHtml += `</div>`;
            content.innerHTML = debugHtml;
            return;
        }

        // 快捷登录成功
        teachSessionToken = data.session_token;
        teachSessionStudentId = data.student_id;
        teachSessionActive = true;
        updateTeachStatus(true, `${data.student_id} 已连接`);

        // 隐藏登录表单，显示已连接横框
        const formWrapper = document.getElementById('teach-login-form-wrapper');
        const connectedBar = document.getElementById('teach-connected-bar');
        const connectedText = document.getElementById('connected-text');
        if (formWrapper) formWrapper.style.display = 'none';
        if (connectedBar) {
            connectedBar.style.display = '';
            if (connectedText) connectedText.textContent = `${data.student_name || data.student_id} 已连接`;
        }

        let successHtml = `
            <div class="query-success">
                <p style="font-size: 1rem; margin-bottom: 0.3rem; font-weight: 600; color: var(--green);">⚡ 快捷登录成功</p>
                <p style="font-size: 0.9rem; color: var(--text-secondary);">
                    学号 ${escapeHtml(data.student_id)}${data.student_name ? ' · ' + escapeHtml(data.student_name) : ''} — 点击上方按钮开始查询
                </p>
        `;
        if (data.debug_logs && Array.isArray(data.debug_logs)) {
            successHtml += `<details style="margin-top: 0.5rem;"><summary style="cursor:pointer; font-size:0.8rem; color:var(--text-secondary);">连接日志</summary>`;
            successHtml += `<div style="background: var(--bg-color); border-left: 3px solid var(--green); padding: 0.6rem; border-radius: 4px; margin-top: 0.4rem; max-height: 200px; overflow-y: auto; font-size: 0.76rem; font-family: monospace; line-height: 1.4;">`;
            data.debug_logs.forEach(log => {
                let logColor = 'inherit';
                if (log.includes('✓') || log.includes('成功')) logColor = '#2e7d32';
                if (log.includes('❌') || log.includes('失败')) logColor = '#d32f2f';
                successHtml += `<div style="color: ${logColor};">${escapeHtml(log)}</div>`;
            });
            successHtml += `</div></details>`;
        }
        successHtml += `</div>`;
        content.innerHTML = successHtml;

    } catch (error) {
        console.error('快捷登录错误:', error);
        updateTeachStatus(false, '连接错误');
        content.innerHTML = `
            <div class="query-error">
                <p style="font-weight: 600;">快捷登录失败</p>
                <p>${escapeHtml(error.message)}</p>
                <p style="font-size: 0.82rem; color: var(--text-secondary); margin-top: 0.5rem;">
                    请确保后端服务正在运行
                </p>
            </div>
        `;
    } finally {
        if (quickBtn) {
            quickBtn.disabled = false;
            quickBtn.querySelector('.quick-text').textContent = '快捷登录本人账号';
        }
    }
}

// ========================================
// 切换账号（断开当前教务连接）
// ========================================
function confirmDisconnect() {
    // 重置教务系统会话状态
    teachSessionToken = null;
    teachSessionStudentId = null;
    teachSessionActive = false;
    updateTeachStatus(false, '未连接');

    // 隐藏已连接横框，显示登录表单
    const connectedBar = document.getElementById('teach-connected-bar');
    const formWrapper = document.getElementById('teach-login-form-wrapper');
    if (connectedBar) connectedBar.style.display = 'none';
    if (formWrapper) formWrapper.style.display = '';

    // 清空结果区
    const resultDiv = document.getElementById('teach-result');
    const content = document.getElementById('result-content');
    _hideTeachResult(resultDiv);
    if (content) content.innerHTML = '';

    showToast('已断开连接，请重新登录', 'info');
}
window.confirmDisconnect = confirmDisconnect;

// 初始化快捷登录按钮可见性
function updateQuickLoginVisibility() {
    // 快捷登录按钮：只要用户已登录站点（有 token）即可
    const hasTeachInfo = !!localStorage.getItem('token');
    const quickBtn = document.getElementById('quick-login-btn');
    const disabledDiv = document.getElementById('quick-login-disabled');

    if (hasTeachInfo) {
        if (quickBtn) quickBtn.style.display = '';
        if (disabledDiv) disabledDiv.style.display = 'none';
    } else {
        if (quickBtn) quickBtn.style.display = 'none';
        if (disabledDiv) disabledDiv.style.display = '';
    }
}

// 页面加载后更新按钮状态
document.addEventListener('DOMContentLoaded', () => {
    updateQuickLoginVisibility();
});

function enableOperationButtons(enable) {
    const buttons = document.querySelectorAll('.toolbar-btn');
    buttons.forEach(btn => {
        if (enable) {
            btn.style.opacity = '1';
            btn.style.pointerEvents = 'auto';
            btn.style.cursor = 'pointer';
        } else {
            btn.style.opacity = '0.5';
            btn.style.pointerEvents = 'none';
            btn.style.cursor = 'not-allowed';
        }
    });
}

// 执行教务系统功能
async function executeTeachOperation(operation) {
    if (!teachSessionToken) {
        showToast('请先连接到教务系统', 'warning');
        return;
    }

    const resultDiv = document.getElementById('teach-result');
    const content = document.getElementById('result-content');
    
    const opNames = {
        'schedule': '个人课表',
        'grades': '成绩查询',
        'exams': '考试信息',
        'academic_status': '学业情况',
        'academic_warning': '学籍预警',
        'graduation_check': '毕业审核',
        'electives': '自主选课',
        'student_transfer': '异动申请',
        'retake_register': '重修报名',
        'projects': '教学项目报名',
        'grade_cancel': '成绩作废申请',
        'grad_retake': '毕业补考',
        'course_replace': '课程替代申请',
        'credit_recognize': '学分认定',
        'evaluations': '学生评价',
        'process_eval': '过程评价',
        'survey': '问卷调查',
        'feedback': '教学信息反馈',
        'topic_select': '学生选题',
        'topic_apply': '课题申报',
        'thesis_check': '论文查重',
        'defense_info': '答辩信息',
        'info': '个人信息',
        'info_maintain': '信息维护'
    };

    hidePlaceholder();
    content.innerHTML = `<p style="padding: 1rem; color: var(--text-secondary);">正在查询${opNames[operation]}...</p>`;
    _showTeachResult(resultDiv);

    try {
        const endpoint = `/api/teach/${operation}`;
        const bodyData = {
            session_token: teachSessionToken,
            student_id: teachSessionStudentId
        };
        // 如果之前选择过学期，查课表时自动带上
        if (operation === 'schedule' && selectedYear && selectedSemester) {
            bodyData.year = selectedYear;
            bodyData.semester = selectedSemester;
        }
        const response = await fetch(`${window.API_BASE}${endpoint}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(bodyData)
        });

        const data = await response.json();

        if (data.success) {
            // 根据操作类型渲染不同的结果
            if (operation === 'schedule' && data.data) {
                content.innerHTML = renderScheduleTable(data.data);
            } else if (operation === 'grades' && data.data) {
                content.innerHTML = renderGradesTable(data.data);
            } else {
                content.innerHTML = `
                    <div class="query-success">
                        <p style="font-weight: 600; color: var(--green);">${opNames[operation]}查询成功</p>
                        <pre>${JSON.stringify(data.data, null, 2)}</pre>
                    </div>
                `;
            }
        } else {
            content.innerHTML = `
                <div class="query-error">
                    <p style="font-weight: 600;">查询失败</p>
                    <p>${data.message}</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('查询错误:', error);
        content.innerHTML = `
            <div class="query-error">
                <p style="font-weight: 600;">发生错误</p>
                <p>${error.message}</p>
            </div>
        `;
    }
}

// 重新定义queryTeachSystem作为兼容函数
function queryTeachSystem(studentId, webvpnPassword) {
    // 此函数已废弃，使用connectToTeachSystem代替
    console.warn('queryTeachSystem已废弃，请使用connectToTeachSystem');
}

// ========================================
// 课表可视化渲染
// ========================================

// 课程颜色池 — refined for glass design
const courseColors = [
    { bg: 'rgba(232,130,93,0.10)', border: '#E8825D', text: '#c06040' },
    { bg: 'rgba(74,144,217,0.10)', border: '#4A90D9', text: '#3572b0' },
    { bg: 'rgba(92,184,92,0.10)', border: '#5CB85C', text: '#3d8b3d' },
    { bg: 'rgba(91,192,190,0.10)', border: '#5BC0BE', text: '#3d9a98' },
    { bg: 'rgba(189,127,87,0.10)', border: '#BD7F57', text: '#9a6340' },
    { bg: 'rgba(147,128,186,0.10)', border: '#9380BA', text: '#6f5f9a' },
    { bg: 'rgba(217,164,87,0.10)', border: '#D9A457', text: '#b08540' },
    { bg: 'rgba(217,83,79,0.10)', border: '#D9534F', text: '#b0403c' },
    { bg: 'rgba(106,178,200,0.10)', border: '#6AB2C8', text: '#4a8fa5' },
    { bg: 'rgba(176,142,103,0.10)', border: '#B08E67', text: '#8a7050' },
    { bg: 'rgba(160,190,110,0.10)', border: '#A0BE6E', text: '#7a9a4e' },
    { bg: 'rgba(200,150,140,0.10)', border: '#C8968C', text: '#a07060' },
];

function getCourseColor(courseName) {
    // 根据课程名称哈希分配颜色，同一门课颜色一致
    let hash = 0;
    for (let i = 0; i < courseName.length; i++) {
        hash = courseName.charCodeAt(i) + ((hash << 5) - hash);
    }
    return courseColors[Math.abs(hash) % courseColors.length];
}

// ========================================
// 课表周次切换
// ========================================

let scheduleFullData = null;
let currentWeek = 0; // 0 = 全部

function changeWeek(delta) {
    if (currentWeek === 0 && delta === -1) return;
    currentWeek = Math.max(0, Math.min(20, currentWeek + delta));
    updateScheduleDisplay();
}

function jumpToWeek() {
    // 移除已有弹窗
    document.getElementById('week-input-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'week-input-overlay';
    overlay.className = 'wall-confirm-overlay';
    overlay.innerHTML = `
        <div class="wall-confirm-panel week-input-panel">
            <div class="wall-confirm-icon" style="background:rgba(74,144,217,0.08); color:var(--accent,#4A90D9);">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            </div>
            <h3 class="wall-confirm-title">跳转到指定周</h3>
            <p class="wall-confirm-msg">输入 0 显示全部，1-20 指定周次</p>
            <input type="number" id="week-input-field" class="week-input-field" min="0" max="20" value="${currentWeek}" placeholder="周次">
            <div class="wall-confirm-actions">
                <button class="wall-confirm-btn cancel" id="week-input-cancel">取消</button>
                <button class="wall-confirm-btn" id="week-input-confirm" style="background:var(--accent); color:#fff; border-color:var(--accent);">确定</button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    const field = document.getElementById('week-input-field');
    const closeOverlay = () => {
        if (typeof gsap !== 'undefined') {
            var wcp = overlay.querySelector('.wall-confirm-panel');
            if (wcp) gsap.to(wcp, { opacity: 0, scale: 0.92, y: 10, duration: 0.2, ease: 'power2.in', force3D: true });
            gsap.to(overlay, { opacity: 0, duration: 0.2, force3D: true, onComplete: () => overlay.remove() });
        } else { overlay.remove(); }
    };

    const confirmAction = () => {
        const num = parseInt(field.value);
        if (!isNaN(num) && num >= 0 && num <= 20) {
            currentWeek = num;
            updateScheduleDisplay();
        }
        closeOverlay();
    };

    document.getElementById('week-input-cancel').addEventListener('click', closeOverlay);
    document.getElementById('week-input-confirm').addEventListener('click', confirmAction);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeOverlay(); });
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmAction(); if (e.key === 'Escape') closeOverlay(); });

    if (typeof gsap !== 'undefined') {
        gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.2, force3D: true });
        var wcp2 = overlay.querySelector('.wall-confirm-panel');
        if (wcp2) {
            gsap.fromTo(wcp2,
                { opacity: 0, scale: 0.9, y: 16 },
                { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'back.out(1.4)', delay: 0.03, force3D: true }
            );
        }
    }
    setTimeout(() => field.focus(), 100);
}

function updateScheduleDisplay() {
    if (!scheduleFullData) return;
    const content = document.getElementById('result-content');
    if (content) {
        content.innerHTML = renderScheduleForWeek(scheduleFullData, currentWeek);
    }
}

function isCourseInWeek(weeksStr, weekNum) {
    if (!weeksStr || weekNum <= 0) return true;
    const rangeMatch = weeksStr.match(/第?(\d+)[-~—](\d+)周/);
    if (!rangeMatch) return true;
    const start = parseInt(rangeMatch[1]);
    const end = parseInt(rangeMatch[2]);
    if (weekNum < start || weekNum > end) return false;
    if (/单周/.test(weeksStr) && weekNum % 2 === 0) return false;
    if (/双周/.test(weeksStr) && weekNum % 2 !== 0) return false;
    return true;
}

// 记住用户选择的学期
let selectedYear = null;
let selectedSemester = null;

function renderScheduleTable(data) {
    scheduleFullData = data;
    currentWeek = 0;
    return renderScheduleForWeek(data, 0);
}

// 切换学期并重新查询课表
async function switchScheduleSemester(year, semester) {
    const content = document.getElementById('result-content');
    if (!content) return;
    
    if (!teachSessionToken) {
        showToast('会话已过期，请重新连接教务系统', 'warning');
        return;
    }
    
    content.innerHTML = `
        <div class="loading-msg">
            <div class="loading-spinner"></div>
            <p>正在加载 ${year} 第${semester}学期课表...</p>
        </div>
    `;
    
    try {
        const response = await fetch(`${window.API_BASE}/api/teach/schedule`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                session_token: teachSessionToken,
                student_id: teachSessionStudentId,
                year: year,
                semester: semester
            })
        });
        
        const result = await response.json();
        if (result.success && result.data) {
            // 记住用户的选择
            selectedYear = year;
            selectedSemester = semester;
            content.innerHTML = renderScheduleTable(result.data);
        } else {
            content.innerHTML = `<div class="query-error"><p>${result.message || '查询失败'}</p></div>`;
        }
    } catch (error) {
        content.innerHTML = `<div class="query-error"><p>网络错误: ${error.message}</p></div>`;
    }
}

// 自定义下拉框控制
function toggleSemesterDropdown(event) {
    event.stopPropagation();
    const select = event.currentTarget;
    const items = select.querySelector('.select-items');
    const isOpen = select.classList.contains('active');
    
    // 关闭所有其他下拉框
    document.querySelectorAll('.custom-select.active').forEach(s => {
        if (s !== select) {
            s.classList.remove('active');
        }
    });
    
    // 切换当前下拉框
    select.classList.toggle('active');
    
    if (!isOpen && typeof gsap !== 'undefined' && items) {
        gsap.fromTo(items,
            { opacity: 0, y: -8 },
            { opacity: 1, y: 0, duration: 0.2, ease: 'power2.out' }
        );
    }
}

function selectSemester(year, semester, event) {
    event.stopPropagation();
    const select = event.currentTarget.closest('.custom-select');
    select.classList.remove('active');
    switchScheduleSemester(year, semester);
}

// 点击外部关闭下拉框
document.addEventListener('click', () => {
    document.querySelectorAll('.custom-select.active').forEach(s => {
        s.classList.remove('active');
    });
});

function renderScheduleForWeek(data, weekNum) {
    const grid = data.grid || [];
    const courses = data.courses || [];
    const count = data.count || 0;
    const term = data.term || {};

    if (count === 0 && grid.length === 0) {
        return `<div class="query-success"><p>课表查询成功，但当前学期暂无课表数据</p></div>`;
    }

    const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const weekText = weekNum === 0 ? '全部' : `第 ${weekNum} 周`;
    const termDisplay = term.current_year
        ? `${term.current_year} 第${term.current_semester || '?'}学期`
        : '';
    
    // 生成学期切换下拉框（自定义样式）
    let semesterSelector = '';
    if (term.years && term.years.length > 0 && term.semesters && term.semesters.length > 0) {
        // 优先使用用户选择的学期，否则使用后端返回的当前学期
        const displayYear = selectedYear || term.current_year;
        const displaySemester = selectedSemester || term.current_semester;
        const currentLabel = term.years.find(y => y.value === displayYear)?.label || displayYear;
        const currentSemLabel = term.semesters.find(s => s.value === displaySemester)?.label || displaySemester;
        const displayText = `${currentLabel} 第${currentSemLabel}学期`;
        
        const options = term.years.flatMap(y => 
            term.semesters.map(s => {
                const isSelected = y.value === displayYear && s.value === displaySemester;
                return {
                    year: y.value,
                    semester: s.value,
                    label: `${y.label} 第${s.label}学期`,
                    selected: isSelected
                };
            })
        );
        
        semesterSelector = `
            <div class="semester-switcher">
                <div class="custom-select" onclick="toggleSemesterDropdown(event)">
                    <div class="select-selected">${escapeHtml(displayText)}</div>
                    <div class="select-arrow">
                        <svg width="12" height="12" viewBox="0 0 12 12">
                            <path fill="currentColor" d="M6 8L2 4h8z"/>
                        </svg>
                    </div>
                    <div class="select-items">
                        ${options.map(opt => `
                            <div class="select-item ${opt.selected ? 'selected' : ''}" 
                                 data-year="${escapeHtml(opt.year)}" 
                                 data-semester="${escapeHtml(opt.semester)}"
                                 onclick="selectSemester('${escapeHtml(opt.year)}', '${escapeHtml(opt.semester)}', event)">
                                ${escapeHtml(opt.label)}
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    let html = `
        <div class="schedule-container">
            <div class="schedule-header">
                <h3>个人课表${termDisplay ? `<span class="schedule-term">${escapeHtml(termDisplay)}</span>` : ''}</h3>
                ${semesterSelector}
                <div class="week-switcher">
                    <button class="week-btn" onclick="changeWeek(-1)">‹</button>
                    <span class="week-display" onclick="jumpToWeek()">${weekText}</span>
                    <button class="week-btn" onclick="changeWeek(1)">›</button>
                </div>
                <span class="schedule-info">共 ${count} 门课程</span>
            </div>
            <div class="schedule-table-wrapper">
                <table class="schedule-table">
                    <thead>
                        <tr>
                            <th class="time-col">节次</th>
                            ${days.map(d => `<th>${d}</th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>
    `;

    for (const row of grid) {
        const filteredCells = [];
        for (let i = 0; i < 7; i++) {
            const cellData = row.cells[i];
            if (!cellData) {
                filteredCells.push(null);
            } else {
                const visible = weekNum === 0 ? cellData : cellData.filter(c => isCourseInWeek(c.weeks, weekNum));
                filteredCells.push(visible.length > 0 ? visible : null);
            }
        }

        html += `<tr>`;
        html += `<td class="time-cell">`;
        html += `<div class="time-period">${escapeHtml(row.time_slot || '')}</div>`;
        if (row.time_range) {
            html += `<div class="time-range">${escapeHtml(row.time_range)}</div>`;
        }
        html += `</td>`;

        for (let i = 0; i < 7; i++) {
            const cellCourses = filteredCells[i];
            if (!cellCourses) {
                html += `<td class="empty-cell"></td>`;
            } else {
                let cellHtml = '';
                for (const course of cellCourses) {
                    const color = getCourseColor(course.course_name || '');
                    const typeTag = course.course_type ? `<span class="course-type-tag">${escapeHtml(course.course_type)}</span>` : '';
                    cellHtml += `
                        <div class="course-card" style="background:${color.bg}; border-left:3px solid ${color.border};">
                            <div class="course-name" style="color:${color.text};">${escapeHtml(course.course_name || '')}${typeTag}</div>
                            ${course.teacher ? `<div class="course-detail">${escapeHtml(course.teacher)}</div>` : ''}
                            ${course.location ? `<div class="course-detail">${escapeHtml(course.location)}</div>` : ''}
                            ${course.weeks ? `<div class="course-detail">${escapeHtml(course.weeks)}</div>` : ''}
                        </div>
                    `;
                }
                html += `<td class="course-cell">${cellHtml}</td>`;
            }
        }
        html += `</tr>`;
    }

    html += `
                    </tbody>
                </table>
            </div>
        </div>
    `;

    return html;
}

// ========================================
// 成绩可视化渲染 + 学期切换
// ========================================

let gradesFullData = null;
let currentSemester = 'all';

function switchSemester(key) {
    currentSemester = key;
    if (gradesFullData) {
        const content = document.getElementById('result-content');
        if (content) {
            content.innerHTML = renderGradesForSemester(gradesFullData, key);
        }
    }
}

function renderGradesTable(data) {
    gradesFullData = data;
    currentSemester = 'all';
    return renderGradesForSemester(data, 'all');
}

/**
 * 将文字成绩转为数值，用于加权计算
 * 优秀→95  良好→85  中等→75  及格→65
 * 合格/不合格 等二级制成绩返回 NaN（不参与加权）
 */
function gradeTextToNumber(raw) {
    if (raw == null) return NaN;
    const s = String(raw).trim();
    const num = parseFloat(s);
    if (!isNaN(num)) return num;          // 已经是数字
    const map = { '优秀': 95, '优': 95, '良好': 85, '良': 85,
                  '中等': 75, '中': 75, '及格': 65 };
    return map[s] ?? NaN;                 // 合格/不合格 → NaN
}

function renderGradesForSemester(data, semesterKey) {
    const allGrades = data.grades || [];
    const semesters = data.semesters || [];

    if (allGrades.length === 0) {
        return `<div class="query-success"><p>成绩查询成功，但暂无成绩数据</p></div>`;
    }

    // 按学期筛选
    let grades = allGrades;
    if (semesterKey !== 'all') {
        const parts = semesterKey.split('_');
        grades = allGrades.filter(g => g.year === parts[0] && g.semester === parts[1]);
    }

    // 计算统计数据
    let totalScore = 0, totalCredit = 0, scoreCount = 0;
    const ZHIYU_TYPES = ['学必', '通必', '学科必修', '通识必修'];
    let zhiyuSum = 0, zhiyuCredit = 0;

    for (const g of grades) {
        const score = gradeTextToNumber(g.grade);
        const credit = parseFloat(g.credit);
        if (!isNaN(score) && score > 0) {
            totalScore += score;
            scoreCount++;
            if (!isNaN(credit) && credit > 0) {
                totalCredit += credit;
                if (ZHIYU_TYPES.includes(g.course_type)) {
                    zhiyuSum += score * credit;
                    zhiyuCredit += credit;
                }
            }
        }
    }

    const avg = scoreCount > 0 ? (totalScore / scoreCount).toFixed(2) : '—';
    const zhiyuAvg = zhiyuCredit > 0 ? (zhiyuSum / zhiyuCredit).toFixed(2) : '—';

    // 学期标签
    let tabsHtml = `<button class="semester-tab ${semesterKey === 'all' ? 'active' : ''}" onclick="switchSemester('all')">全部学期</button>`;
    for (const sem of semesters) {
        const key = sem.year + '_' + sem.semester;
        tabsHtml += `<button class="semester-tab ${semesterKey === key ? 'active' : ''}" onclick="switchSemester('${key}')">${sem.year} 第${sem.semester}学期</button>`;
    }

    let html = `
        <div class="grades-container">
            <div class="grades-header">
                <div class="grades-header-left">
                    <h3>成绩查询</h3>
                    <div class="grades-summary">共 <strong>${grades.length}</strong> 门 · 学分 <strong>${totalCredit}</strong> · 均分 <strong>${avg}</strong></div>
                </div>
                <div class="grades-zhiyu-badge">
                    <span class="zhiyu-label">智育加权</span>
                    <span class="zhiyu-value">${zhiyuAvg}</span>
                </div>
            </div>
            <div class="semester-tabs-wrapper">
                <div class="semester-tabs">${tabsHtml}</div>
            </div>
            <div class="grades-table-wrapper">
                <table class="grades-table">
                    <thead>
                        <tr>
                            ${grades[0] && grades[0].year ? '<th>学年</th>' : ''}
                            ${grades[0] && grades[0].semester ? '<th>学期</th>' : ''}
                            <th>课程名称</th>
                            ${grades[0] && grades[0].course_type ? '<th>课程性质</th>' : ''}
                            <th>学分</th>
                            <th>成绩</th>
                            ${grades[0] && grades[0].point ? '<th>绩点</th>' : ''}
                        </tr>
                    </thead>
                    <tbody>
    `;

    for (const grade of grades) {
        let gradeClass = '';
        const score = gradeTextToNumber(grade.grade);
        if (!isNaN(score)) {
            if (score >= 90) gradeClass = 'grade-excellent';
            else if (score >= 80) gradeClass = 'grade-good';
            else if (score >= 70) gradeClass = 'grade-medium';
            else if (score >= 60) gradeClass = 'grade-pass';
            else gradeClass = 'grade-fail';
        }

        html += `<tr>`;
        if (grades[0] && grades[0].year) html += `<td>${escapeHtml(grade.year || '')}</td>`;
        if (grades[0] && grades[0].semester) html += `<td>${escapeHtml(grade.semester || '')}</td>`;
        html += `<td class="course-name-cell">${escapeHtml(grade.course_name || '')}</td>`;
        if (grades[0] && grades[0].course_type) html += `<td>${escapeHtml(grade.course_type || '')}</td>`;
        html += `<td>${escapeHtml(grade.credit || '')}</td>`;
        html += `<td class="${gradeClass}">${escapeHtml(grade.grade || '')}</td>`;
        if (grades[0] && grades[0].point) html += `<td>${escapeHtml(grade.point || '')}</td>`;
        html += `</tr>`;
    }

    html += `
                    </tbody>
                </table>
            </div>
        </div>
    `;

    return html;
}


// ========================================
// 登录表单提交 (学号 + 教务密码 → 实时教务验证)
// ========================================

const loginForm = document.getElementById('login-form');
if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const studentId = document.getElementById('login-student-id').value.trim();
        const teachPassword = document.getElementById('login-password').value;
        const statusEl = document.getElementById('login-status');

        if (!studentId || !teachPassword) {
            if (statusEl) { statusEl.textContent = '请输入学号和教务密码'; statusEl.className = 'auth-status status-error'; }
            showToast('请输入学号和教务密码', 'warning');
            return;
        }

        const btn = loginForm.querySelector('.btn');
        const origText = btn ? btn.textContent : '登录';
        if (btn) { btn.textContent = '登录中…'; btn.disabled = true; }
        if (statusEl) { statusEl.textContent = '正在验证…'; statusEl.className = 'auth-status status-info'; }

        try {
            const API = window.API_BASE || '';
            const response = await fetch(`${API}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ student_id: studentId, teach_password: teachPassword })
            });
            const data = await response.json();

            if (data.success) {
                localStorage.setItem('user_student_id', studentId);
                localStorage.setItem('user_name', data.name || studentId);
                localStorage.setItem('user_logged_in', 'true');
                if (data.token) localStorage.setItem('token', data.token);
                if (data.user && data.user.id) localStorage.setItem('user_id', data.user.id);

                if (statusEl) { statusEl.textContent = '登录成功 ✓'; statusEl.className = 'auth-status status-success'; }
                setTimeout(() => {
                    toggleAuthModal();
                    if (statusEl) { statusEl.textContent = ''; statusEl.className = 'auth-status'; }
                    updateAuthUI();
                    updateQuickLoginVisibility();
                    _startNotifPolling();
                    showToast(`欢迎回来，${data.name || studentId} 🎉`, 'success');
                }, 600);
            } else {
                if (statusEl) { statusEl.textContent = data.message || '登录失败'; statusEl.className = 'auth-status status-error'; }
                showToast(data.message || '登录失败', 'error');
            }
        } catch (err) {
            console.error('登录错误:', err);
            if (statusEl) { statusEl.textContent = '网络错误，请确保后端服务运行中'; statusEl.className = 'auth-status status-error'; }
            showToast('网络错误，请确保后端服务运行中', 'error');
        } finally {
            if (btn) { btn.textContent = origText; btn.disabled = false; }
        }
    });
}

// ========================================
// 注册表单提交 (学号 + WebVPN密码 + 教务密码)
// ========================================

const registerForm = document.getElementById('register-form');
if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const studentId = document.getElementById('register-student-id').value.trim();
        const webvpnPassword = document.getElementById('register-webvpn-password').value;
        const teachPassword = document.getElementById('register-teach-password').value;
        const statusEl = document.getElementById('register-status');

        if (!studentId || !webvpnPassword || !teachPassword) {
            if (statusEl) { statusEl.textContent = '请填写所有字段'; statusEl.className = 'auth-status status-error'; }
            return;
        }

        const btn = registerForm.querySelector('.btn');
        const origText = btn ? btn.textContent : '验证并注册';
        if (btn) { btn.textContent = '验证中…'; btn.disabled = true; }
        if (statusEl) { statusEl.textContent = '正在通过教务系统验证身份，请稍候…'; statusEl.className = 'auth-status status-info'; }

        try {
            const API = window.API_BASE || '';
            const response = await fetch(`${API}/api/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    student_id: studentId,
                    webvpn_password: webvpnPassword,
                    teach_password: teachPassword
                })
            });
            const data = await response.json();

            if (data.success) {
                localStorage.setItem('user_student_id', studentId);
                localStorage.setItem('user_name', data.name || studentId);
                localStorage.setItem('user_logged_in', 'true');
                if (data.token) localStorage.setItem('token', data.token);
                if (data.user && data.user.id) localStorage.setItem('user_id', data.user.id);
                // 保存教务登录信息到sessionStorage（刷新页面后清除）
                sessionStorage.setItem('teach_student_id', studentId);
                sessionStorage.setItem('teach_webvpn_password', webvpnPassword);
                sessionStorage.setItem('teach_password', teachPassword);

                if (statusEl) { statusEl.textContent = `注册成功！欢迎 ${data.name || studentId}`; statusEl.className = 'auth-status status-success'; }
                setTimeout(() => {
                    toggleAuthModal();
                    if (statusEl) { statusEl.textContent = ''; statusEl.className = 'auth-status'; }
                    updateAuthUI();
                    updateQuickLoginVisibility();
                    showToast(`注册成功，欢迎 ${data.name || studentId} ✨`, 'success');
                }, 1000);
            } else {
                if (statusEl) { statusEl.textContent = data.message || '注册失败'; statusEl.className = 'auth-status status-error'; }
                showToast(data.message || '注册失败', 'error');
            }
        } catch (err) {
            console.error('注册错误:', err);
            if (statusEl) { statusEl.textContent = '网络错误'; statusEl.className = 'auth-status status-error'; }
            showToast('网络错误，请确保后端服务运行中', 'error');
        } finally {
            if (btn) { btn.textContent = origText; btn.disabled = false; }
        }
    });
}

// ========================================
// 移动菜单处理
// ========================================

function toggleMobileMenu() {
    const navMenu = document.querySelector('.nav-menu');
    const hamburger = document.querySelector('.hamburger');

    if (navMenu) {
        navMenu.classList.toggle('active');
    }
    if (hamburger) {
        hamburger.classList.toggle('active');
    }
}

// 点击导航链接时关闭移动菜单
document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', () => {
        const navMenu = document.querySelector('.nav-menu');
        const hamburger = document.querySelector('.hamburger');
        if (navMenu) navMenu.classList.remove('active');
        if (hamburger) hamburger.classList.remove('active');
    });
});

// ========================================
// 平滑滚动辅助函数
// ========================================

function smoothScroll(selector) {
    const element = document.querySelector(selector);
    if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
    }
}

// ========================================
// 云盘功能
// ========================================

const fileInput = document.getElementById('file-input');
if (fileInput) {
    fileInput.addEventListener('change', (e) => {
        const files = e.target.files;
        if (files.length > 0) {
            console.log('文件上传:', files);
            showToast(`已选择 ${files.length} 个文件，功能开发中`, 'info');
        }
    });
}

// 云盘拖拽上传
const uploadBox = document.querySelector('.upload-box');
if (uploadBox) {
    uploadBox.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadBox.style.borderColor = 'var(--accent)';
        uploadBox.style.background = 'var(--accent-bg)';
    });

    uploadBox.addEventListener('dragleave', (e) => {
        e.preventDefault();
        uploadBox.style.borderColor = '';
        uploadBox.style.background = '';
    });

    uploadBox.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadBox.style.borderColor = '';
        uploadBox.style.background = '';
        const files = e.dataTransfer.files;
        console.log('拖拽上传:', files);
        showToast(`拖拽 ${files.length} 个文件，功能开发中`, 'info');
    });
}

// ========================================
// 深浅主题切换功能
// ========================================

/**
 * 初始化主题系统
 * - 检测系统颜色方案偏好
 * - 恢复用户上次选择
 * - 应用主题
 */
function initializeTheme() {
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    // 优先使用保存的主题，其次使用系统偏好
    const isDark = savedTheme ? savedTheme === 'dark' : prefersDark;

    if (isDark) {
        document.body.classList.add('dark-theme');
        updateThemeButton(true);
    } else {
        document.body.classList.remove('dark-theme');
        updateThemeButton(false);
    }

    // ★ 同步 GPU 背景渲染（GPU bridge 可能尚未就绪，MutationObserver 会兜底）
    if (typeof window.transitionBackground === 'function') {
        window.transitionBackground(isDark);
    }
}

/**
 * 切换主题
 */
function toggleTheme() {
    const isDark = document.body.classList.contains('dark-theme');

    if (isDark) {
        // 切换到浅色
        document.body.classList.remove('dark-theme');
        localStorage.setItem('theme', 'light');
        updateThemeButton(false);
    } else {
        // 切换到深色
        document.body.classList.add('dark-theme');
        localStorage.setItem('theme', 'dark');
        updateThemeButton(true);
    }
    
    // ★ 同步 GPU 背景渲染
    if (typeof window.transitionBackground === 'function') {
        window.transitionBackground(!isDark);
    }

    // ★ 同步更新易班iframe主题
    updateYibanTheme(!isDark);
}
// Expose to window for inline onclick handlers
window.toggleTheme = toggleTheme;
// Stub for accountControl - referenced in teach login page but missing from recovered source
function accountControl() { console.warn('[stub] accountControl called but not implemented'); }
window.accountControl = accountControl;


/**
 * 更新主题按钮显示
 */
function updateThemeButton(isDark) {
    const themeBtn = document.querySelector('.theme-btn');
    if (themeBtn) {
        const lightIcon = themeBtn.querySelector('.theme-icon-light');
        const darkIcon = themeBtn.querySelector('.theme-icon-dark');
        if (lightIcon && darkIcon) {
            lightIcon.style.display = isDark ? 'none' : 'inline';
            darkIcon.style.display = isDark ? 'inline' : 'none';
        }
        themeBtn.title = isDark ? '切换为浅色主题' : '切换为深色主题';
    }
}

// 监听系统颜色方案变化
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    // 如果用户没有手动选择主题，则跟随系统
    if (!localStorage.getItem('theme')) {
        if (e.matches) {
            document.body.classList.add('dark-theme');
            updateThemeButton(true);
        } else {
            document.body.classList.remove('dark-theme');
            updateThemeButton(false);
        }
    }
});

// 页面加载时初始化主题
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeTheme);
} else {
    initializeTheme();
}

/**
 * 更新易班iframe主题
 */
function updateYibanTheme(isDark) {
    const iframe = document.getElementById('yiban-iframe');
    if (!iframe || !iframe.src) return;
    
    try {
        // ★ 向iframe发送主题切换消息
        iframe.contentWindow.postMessage({
            type: 'theme-change',
            theme: isDark ? 'dark' : 'light'
        }, '*');
        
        // ★ 给iframe添加/移除深色模式类
        if (isDark) {
            iframe.style.filter = 'invert(0.9) hue-rotate(180deg)';
        } else {
            iframe.style.filter = '';
        }
    } catch (e) {
        // Cross-origin iframe may block access
        console.log('[Theme] Yiban iframe theme sync blocked:', e);
    }
}

// ========================================
// 易班（Yiban）页面功能
// ========================================

let _yibanState = 'idle'; // idle | login-loading | captcha-waiting | dashboard | joining | done
let _yibanInviteCode = '';
let _yibanLogErrorCount = 0;

/**
 * 切换日志面板展开/折叠
 */
function yibanToggleLog() {
    const panel = document.getElementById('yiban-log-panel');
    const body = document.getElementById('yiban-log-body');
    if (!panel || !body) return;
    const isExpanded = panel.classList.contains('log-expanded');
    if (isExpanded) {
        panel.classList.remove('log-expanded');
        body.style.display = 'none';
    } else {
        panel.classList.add('log-expanded');
        body.style.display = '';
    }
}

/**
 * 日志输出到易班日志面板
 * 正常日志（info/success）保持折叠，异常（error/warn）自动展开
 */
function yibanLog(msg, type = 'info') {
    const panel = document.getElementById('yiban-log-panel');
    const body = document.getElementById('yiban-log-body');
    if (!panel || !body) return;
    const now = new Date();
    const timeStr = now.toLocaleTimeString('zh-CN', { hour12: false });
    const entry = document.createElement('div');
    entry.className = 'yiban-log-entry';
    entry.innerHTML = `<span class="yiban-log-time">[${timeStr}]</span><span class="yiban-log-msg log-${type}">${msg}</span>`;
    body.appendChild(entry);
    body.scrollTop = body.scrollHeight;

    // Auto-expand log panel on error or warn
    if (type === 'error' || type === 'warn') {
        _yibanLogErrorCount++;
        panel.classList.add('log-expanded');
        body.style.display = '';
        // Update error badge
        const badge = document.getElementById('yiban-log-badge');
        if (badge) {
            badge.style.display = '';
            badge.textContent = _yibanLogErrorCount;
        }
        // Visual emphasis
        panel.classList.remove('has-warnings');
        panel.classList.add(type === 'error' ? 'has-errors' : 'has-warnings');
    }
}

function yibanClearLog() {
    const body = document.getElementById('yiban-log-body');
    const panel = document.getElementById('yiban-log-panel');
    const badge = document.getElementById('yiban-log-badge');
    if (body) body.innerHTML = '';
    if (panel) {
        panel.classList.remove('log-expanded', 'has-errors', 'has-warnings');
    }
    if (badge) { badge.style.display = 'none'; badge.textContent = '0'; }
    if (body) body.style.display = 'none';
    _yibanLogErrorCount = 0;
}

function yibanSetStatus(status, text) {
    const el = document.getElementById('yiban-status');
    if (!el) return;
    el.className = `yiban-status yiban-status-${status}`;
    const textEl = el.querySelector('.status-text');
    if (textEl) textEl.textContent = text;
}

/**
 * 智能识别邀请码：从文本中提取冒号后面的8位字符
 */
function yibanRecognizeCodes() {
    const textarea = document.getElementById('yiban-recognize-input');
    const resultDiv = document.getElementById('yiban-recognize-result');
    const codesSpan = document.getElementById('yiban-recognized-codes');
    if (!textarea || !resultDiv || !codesSpan) return;

    const text = textarea.value.trim();
    if (!text) {
        showToast('请先粘贴包含邀请码的文本', 'warning');
        return;
    }

    // 匹配 "优课课群：XXXXXXXX" 或 "优课课群:XXXXXXXX" 格式
    const codes = [];
    const pattern = /优课课群[：:]\s*([A-Z0-9]{8})/g;
    let m;
    while ((m = pattern.exec(text)) !== null) {
        if (!codes.includes(m[1])) codes.push(m[1]);
    }

    if (codes.length === 0) {
        showToast('未识别到课群码（格式：优课课群：XXXXXXXX）', 'warning');
        resultDiv.style.display = 'none';
        return;
    }

    codesSpan.innerHTML = codes.map(code =>
        `<span class="recognize-code-tag" onclick="yibanFillCode('${code}')" title="点击填入邀请码">${code}</span>`
    ).join('');
    resultDiv.style.display = '';
    yibanFillCode(codes[0]);
    showToast(`成功识别 ${codes.length} 个邀请码`, 'success');
}

function yibanFillCode(code) {
    const input = document.getElementById('yiban-invite-code');
    if (input) {
        input.value = code;
        input.focus();
        input.style.borderColor = 'var(--green)';
        input.style.boxShadow = '0 0 0 3px rgba(92, 184, 92, 0.2)';
        setTimeout(() => { input.style.borderColor = ''; input.style.boxShadow = ''; }, 1500);
    }
    showToast(`已填入邀请码: ${code}`, 'success');
}

function yibanClearRecognize() {
    const textarea = document.getElementById('yiban-recognize-input');
    const resultDiv = document.getElementById('yiban-recognize-result');
    if (textarea) textarea.value = '';
    if (resultDiv) resultDiv.style.display = 'none';
}

// 自动识别：在textarea输入/粘贴时实时检测
document.addEventListener('DOMContentLoaded', () => {
    const textarea = document.getElementById('yiban-recognize-input');
    if (textarea) {
        textarea.addEventListener('input', () => {
            if (textarea.value.length > 10) yibanRecognizeCodes();
        });
    }

    // ── 页面加载时清除 yooc 代理 cookie（含 HttpOnly），确保每次刷新都重置登录状态 ──
    fetch('/yooc/_clear', { credentials: 'same-origin' }).catch(() => {});
    _yibanClearProxyCookies(); // also clear JS-accessible ones

    // ── 重置 iframe（移除旧 src，等切换到易班页面时再加载） ──
    const iframe = document.getElementById('yiban-iframe');
    if (iframe) iframe.removeAttribute('src');

    // ── iframe 缩放支持（按钮 + 移动端双指缩放） ──
    _yibanInitPinchZoom();
});

/**
 * 清除所有 /yooc 路径下的代理 cookie，重置登录会话
 */
function _yibanClearProxyCookies() {
    const cookies = document.cookie.split(';');
    for (const c of cookies) {
        const name = c.split('=')[0].trim();
        if (!name) continue;
        // 尝试在多个可能的路径下删除 cookie
        for (const path of ['/yooc', '/yooc/', '/']) {
            document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=${path}`;
        }
    }
}

let _yibanZoomScale = 1;

function yibanIframeZoom(delta) {
    _yibanZoomScale = Math.max(0.4, Math.min(3, _yibanZoomScale + delta));
    _yibanApplyZoom();
}

function yibanIframeZoomReset() {
    _yibanZoomScale = 1;
    _yibanApplyZoom();
}

function _yibanApplyZoom() {
    const iframe = document.getElementById('yiban-iframe');
    const label = document.getElementById('yiban-zoom-label');
    if (iframe) {
        // Scale the iframe, and adjust its effective size so it fills the container
        iframe.style.transform = `scale(${_yibanZoomScale})`;
        iframe.style.width = (100 / _yibanZoomScale) + '%';
        iframe.style.height = (100 / _yibanZoomScale) + '%';
    }
    if (label) label.textContent = Math.round(_yibanZoomScale * 100) + '%';
}

function _yibanInitPinchZoom() {
    const wrapper = document.getElementById('yiban-iframe-wrapper');
    if (!wrapper) return;

    let startDist = 0;
    let startScale = 1;
    // Transparent overlay to capture touch events over the iframe
    let overlay = wrapper.querySelector('.yiban-pinch-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'yiban-pinch-overlay';
        overlay.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;z-index:10;touch-action:none;pointer-events:none;';
        wrapper.appendChild(overlay);
    }

    function getDist(t) {
        const dx = t[0].clientX - t[1].clientX;
        const dy = t[0].clientY - t[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
    }

    wrapper.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
            e.preventDefault();
            startDist = getDist(e.touches);
            startScale = _yibanZoomScale;
            // Show overlay to prevent iframe from swallowing touches
            overlay.style.pointerEvents = 'auto';
        }
    }, { passive: false });

    wrapper.addEventListener('touchmove', (e) => {
        if (e.touches.length === 2 && startDist > 0) {
            e.preventDefault();
            const dist = getDist(e.touches);
            const ratio = dist / startDist;
            _yibanZoomScale = Math.max(0.4, Math.min(3, startScale * ratio));
            _yibanApplyZoom();
        }
    }, { passive: false });

    wrapper.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) {
            startDist = 0;
            overlay.style.pointerEvents = 'none';
        }
    });
}

/**
 * 开始自动加入课群流程
 * 通过同源反向代理在 iframe 中加载易班优课，实现自动操作
 */
function yibanStartProcess() {
    const username = document.getElementById('yiban-username')?.value?.trim();
    const password = document.getElementById('yiban-password')?.value?.trim();
    const inviteCode = document.getElementById('yiban-invite-code')?.value?.trim();

    if (!username || !password) { showToast('请填写易班用户名和密码', 'warning'); return; }
    if (!inviteCode) { showToast('请填写课群邀请码', 'warning'); return; }

    _yibanInviteCode = inviteCode;
    _yibanState = 'login-loading';
    yibanSetStatus('running', '正在加载...');
    yibanLog('开始自动加入课群流程', 'info');
    yibanLog(`用户名: ${username}`, 'info');
    yibanLog(`邀请码: ${inviteCode}`, 'info');

    const iframePanel = document.getElementById('yiban-iframe-panel');
    const iframe = document.getElementById('yiban-iframe');
    if (!iframePanel || !iframe) return;

    yibanLog('正在通过代理加载易班优课登录页面...', 'info');

    // 移除旧的 load 监听器
    iframe.onload = null;

    // 设置 load 事件处理
    iframe.onload = function () {
        try {
            const doc = iframe.contentDocument || iframe.contentWindow.document;
            const url = iframe.contentWindow.location.pathname || '';

            if (url.includes('/login') && _yibanState === 'login-loading') {
                // ── 登录页：自动填写账号密码 ──
                yibanLog('✅ 登录页面已加载', 'success');
                // 兼容桌面版 (input[name="a/b"]) 和移动版 (#accont/#password)
                const aInput = doc.querySelector('input[name="a"]') || doc.querySelector('#accont');
                const bInput = doc.querySelector('input[name="b"]') || doc.querySelector('#password');
                if (aInput && bInput) {
                    aInput.value = username;
                    bInput.value = password;
                    // 触发 input/change 事件以便表单框架识别值变化
                    aInput.dispatchEvent(new Event('input', { bubbles: true }));
                    aInput.dispatchEvent(new Event('change', { bubbles: true }));
                    bInput.dispatchEvent(new Event('input', { bubbles: true }));
                    bInput.dispatchEvent(new Event('change', { bubbles: true }));
                    // 同时用 jQuery 方式触发（yooc 页面用 jQuery）
                    try {
                        const iWin = iframe.contentWindow;
                        if (iWin.jQuery) {
                            iWin.jQuery(aInput).trigger('input').trigger('change');
                            iWin.jQuery(bInput).trigger('input').trigger('change');
                        }
                    } catch(_) {}
                    yibanLog('✅ 账号密码已自动填写', 'success');

                    // 自动点击「登录优课」按钮（触发验证码弹窗）
                    setTimeout(() => {
                        try {
                            const submitBtn = doc.querySelector('#yooc_submit');
                            if (submitBtn) {
                                submitBtn.click();
                                yibanLog('✅ 已自动点击「登录优课」按钮', 'success');
                                yibanLog('👉 请完成图形验证码，系统将自动继续', 'info');
                            } else {
                                yibanLog('⚠ 未找到登录按钮，请手动点击「登录优课」', 'warn');
                            }
                        } catch (e) {
                            yibanLog('⚠ 点击登录按钮失败: ' + e.message, 'warn');
                        }
                    }, 800);

                    _yibanState = 'captcha-waiting';
                    yibanSetStatus('running', '等待验证码...');
                } else {
                    yibanLog('⚠ 未找到登录表单输入框，请手动填写', 'warn');
                }
            } else if ((url.includes('/dashboard') || url.includes('/mygroup')) && 
                       (_yibanState === 'captcha-waiting' || _yibanState === 'login-loading')) {
                // ── 课群页面：登录成功，自动加入课群 ──
                _yibanState = 'dashboard';
                yibanLog('✅ 登录成功！已进入课群页面', 'success');
                yibanSetStatus('running', '正在加入课群...');
                setTimeout(() => yibanAutoJoinInIframe(iframe, _yibanInviteCode), 1500);
            }
        } catch (e) {
            yibanLog('页面加载事件处理: ' + e.message, 'warn');
        }
    };

    // 通过反向代理加载登录页（同源，可操作 DOM）
    // _reset=1 让代理剥离 Cookie，确保显示登录页而非已登录状态
    iframe.src = '/yooc/login?_reset=1';
}

/**
 * 在同源 iframe 中自动添加课群
 */
function yibanAutoJoinInIframe(iframe, inviteCode) {
    try {
        const doc = iframe.contentDocument || iframe.contentWindow.document;
        _yibanState = 'joining';

        // 1. 点击"添加课群"按钮
        const addBtn = doc.querySelector('.mykq#join .ri .rb');
        if (!addBtn) {
            yibanLog('⚠ 未找到「添加课群」按钮，页面可能未完全加载', 'warn');
            yibanLog('请在下方 iframe 中手动操作', 'info');
            yibanSetStatus('success', '请手动添加');
            return;
        }

        addBtn.click();
        yibanLog('✅ 已点击「添加课群」按钮', 'success');

        // 2. 等待输入框出现，填写邀请码
        setTimeout(() => {
            const input = doc.querySelector('.mykq#join .ri div.f.a input, .mykq#join .ri div.f input');
            if (input) {
                input.value = inviteCode;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                yibanLog(`✅ 已填写邀请码: ${inviteCode}`, 'success');

                // 3. 点击确认按钮
                setTimeout(() => {
                    const confirmBtn = doc.querySelector('.mykq#join .na span.ab, .mykq#join .ri span.f.a.ab');
                    if (confirmBtn) {
                        confirmBtn.click();
                        yibanLog('✅ 已点击确认，正在搜索课群...', 'success');

                        // 4. 等待搜索结果，点击"加入课群"
                        let attempts = 0;
                        const checkJoin = setInterval(() => {
                            attempts++;
                            const joinBtn = doc.querySelector('.mykq#join .rs .btn>.b.o');
                            if (joinBtn && !joinBtn.classList.contains('disabled')) {
                                clearInterval(checkJoin);
                                joinBtn.click();
                                yibanLog('🎉 已点击「加入课群」！', 'success');
                                _yibanState = 'done';
                                yibanSetStatus('success', '加入成功！');
                            } else if (joinBtn && joinBtn.classList.contains('disabled')) {
                                clearInterval(checkJoin);
                                yibanLog('ℹ️ 该课群已加入或你是群主', 'info');
                                _yibanState = 'done';
                                yibanSetStatus('success', '已加入');
                            } else if (attempts >= 10) {
                                clearInterval(checkJoin);
                                // 检查是否有"没有找到"提示
                                const notFound = doc.querySelector('.mykq#join .rs h1');
                                if (notFound && notFound.textContent.includes('没有找到')) {
                                    yibanLog('❌ 未找到该邀请码对应的课群', 'error');
                                    yibanSetStatus('error', '邀请码无效');
                                } else {
                                    yibanLog('⚠ 等待超时，请在 iframe 中手动点击加入', 'warn');
                                    yibanSetStatus('success', '请手动确认');
                                }
                                _yibanState = 'done';
                            }
                        }, 1000);
                    } else {
                        yibanLog('⚠ 未找到确认按钮，请手动点击', 'warn');
                    }
                }, 500);
            } else {
                yibanLog('⚠ 未找到邀请码输入框，请手动操作', 'warn');
            }
        }, 800);
    } catch (e) {
        yibanLog('自动操作出错: ' + e.message, 'error');
        yibanSetStatus('error', '操作失败');
    }
}

// ========================================
// Monitor 性能监控面板（真实数据）
// ========================================

(function initMonitor() {
    const CIRCUMFERENCE = 2 * Math.PI * 52; // gauge circle r=52
    // 系统状态 API 由前端静态服务器(8000)提供，不走 Flask(5000)
    const API = '';

    /**
     * Set a gauge ring to a percentage value with color tier
     */
    function setGauge(id, pct) {
        const el = document.getElementById(id);
        if (!el) return;
        const clamped = Math.max(0, Math.min(100, pct));
        const offset = CIRCUMFERENCE * (1 - clamped / 100);
        el.style.strokeDasharray = CIRCUMFERENCE;
        el.style.strokeDashoffset = offset;

        // Color tier
        el.classList.remove('tier-low', 'tier-mid', 'tier-high', 'tier-crit');
        if (clamped < 40)      el.classList.add('tier-low');
        else if (clamped < 65) el.classList.add('tier-mid');
        else if (clamped < 85) el.classList.add('tier-high');
        else                   el.classList.add('tier-crit');
    }

    function setText(id, text) {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    }

    // ---- Sparkline Canvas ----
    const sparkData = [];
    const SPARK_MAX = 40;
    let sparkCanvas = null;
    let sparkCtx = null;

    function initSparkline() {
        sparkCanvas = document.getElementById('net-sparkline');
        if (!sparkCanvas) return;
        sparkCtx = sparkCanvas.getContext('2d');
        // Set actual pixel size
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

        // Fill area
        sparkCtx.beginPath();
        sparkCtx.moveTo(0, h);
        sparkData.forEach((v, i) => {
            const x = i * step;
            const y = h - (v / max) * (h - 4);
            if (i === 0) sparkCtx.lineTo(x, y);
            else sparkCtx.lineTo(x, y);
        });
        sparkCtx.lineTo((sparkData.length - 1) * step, h);
        sparkCtx.closePath();

        const isDark = document.body.classList.contains('dark-theme');
        const grad = sparkCtx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, isDark ? 'rgba(74,144,217,0.25)' : 'rgba(74,144,217,0.18)');
        grad.addColorStop(1, 'rgba(74,144,217,0.02)');
        sparkCtx.fillStyle = grad;
        sparkCtx.fill();

        // Stroke line
        sparkCtx.beginPath();
        sparkData.forEach((v, i) => {
            const x = i * step;
            const y = h - (v / max) * (h - 4);
            i === 0 ? sparkCtx.moveTo(x, y) : sparkCtx.lineTo(x, y);
        });
        sparkCtx.strokeStyle = isDark ? 'rgba(74,144,217,0.7)' : 'rgba(74,144,217,0.55)';
        sparkCtx.lineWidth = 1.5;
        sparkCtx.stroke();
    }

    function fmtBytes(b) {
        if (b < 1024) return b + ' B';
        if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
        if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + ' MB';
        return (b / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
    }

    // ---- 从 API 获取真实数据 ----
    let sysInfoLoaded = false;
    let _lastProcHash = '';    // 进程列表 diff 指纹
    let _lastGaugeVals = {};   // gauge 值缓存，避免无变化时重复设置 SVG

    /** 简易哈希 — 数据不变时跳过 DOM 操作 */
    function _mHash(arr) {
        const s = JSON.stringify(arr);
        let h = 0;
        for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
        return h.toString(36);
    }

    /** 仅当值变化时才调用 setGauge（避免每 3s 无意义的 SVG 属性重写） */
    function setGaugeIfChanged(id, pct) {
        if (_lastGaugeVals[id] !== pct) {
            _lastGaugeVals[id] = pct;
            setGauge(id, pct);
        }
    }

    /** 仅当文本变化时才写入 DOM */
    function setTextIfChanged(id, text) {
        const el = document.getElementById(id);
        if (el && el.textContent !== String(text)) el.textContent = text;
    }

    /** Animate gauge counter value using CSS @property or GSAP fallback (from modern.js) */
    function _setGaugeCounter(id, value) {
        const el = document.getElementById(id);
        if (!el) return;
        // Skip if value hasn't changed
        const strVal = String(value);
        if (el._lastCounterVal === strVal) return;
        el._lastCounterVal = strVal;

        if (window._animateCounterValue) {
            window._animateCounterValue(el, value);
        } else {
            // Direct fallback if modern.js hasn't loaded yet
            el.textContent = strVal;
        }
    }

    async function refreshData() {
        try {
            const errDiv = document.getElementById('monitor-error');
            if (errDiv) errDiv.style.display = 'none';

            const res = await fetch(`${API}/api/system/stats`, { cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + res.statusText);
            const d = await res.json();

            // 系统信息栏（只设置一次即可，后续如有变化也会更新）
            if (!sysInfoLoaded || d.sys_model) {
                setText('sys-model', d.sys_model || '未知');
                setText('sys-chip', d.sys_chip || '未知');
                setText('sys-memory', d.sys_memory || '未知');
                setText('sys-os', d.sys_os || '未知');
                sysInfoLoaded = true;
            }

            // 运行时间
            const uptimeEl = document.querySelector('.uptime-text');
            if (uptimeEl && d.uptime_text && uptimeEl.textContent !== d.uptime_text) {
                uptimeEl.textContent = d.uptime_text;
            }

            // Gauges — 条件更新
            const cpu = Math.round(d.cpu_pct || 0);
            const mem = Math.round(d.mem_pct || 0);
            const disk = Math.round(d.disk_pct || 0);

            setGaugeIfChanged('gauge-cpu', cpu);
            setGaugeIfChanged('gauge-mem', mem);
            setGaugeIfChanged('gauge-disk', disk);

            // 总功耗 — gauge ring 显示 power_total (W)，subtitle 根据是否有数据显示对应内容
            const powerTotal = d.power_total;
            if (powerTotal !== undefined && powerTotal !== null) {
                setGaugeIfChanged('gauge-power', Math.round(powerTotal));
                _setGaugeCounter('gauge-power-val', (typeof powerTotal === 'number' ? powerTotal.toFixed(1) : powerTotal));
                // 有独显时显示 GPU 内存信息，否则留空
                const gpuMemInfo = (d.gpu_mem_used_fmt && d.gpu_mem_total_fmt)
                    ? `${d.gpu_mem_used_fmt} / ${d.gpu_mem_total_fmt}` : '';
                setTextIfChanged('gauge-power-sub', gpuMemInfo);
            } else {
                // 无功耗数据（通常是无 sudo 权限）
                setGaugeIfChanged('gauge-power', 0);
                _setGaugeCounter('gauge-power-val', '--');
                setTextIfChanged('gauge-power-sub', '需 sudo 权限');
            }

            // Gauge value counters — use CSS @property animation if available
            _setGaugeCounter('gauge-cpu-val', cpu);
            _setGaugeCounter('gauge-mem-val', mem);
            _setGaugeCounter('gauge-disk-val', disk);

            setTextIfChanged('gauge-cpu-sub', `${d.cpu_count_physical || '?'}核 / ${d.cpu_count_logical || '?'}线程`);
            setTextIfChanged('gauge-mem-sub', `${d.mem_used_fmt || '?'} / ${d.mem_total_fmt || '?'}`);
            setTextIfChanged('gauge-disk-sub', `${d.disk_used_fmt || '?'} / ${d.disk_total_fmt || '?'}`);


            // Network
            setTextIfChanged('net-up-speed', d.net_up_speed_fmt || '-- B/s');
            setTextIfChanged('net-down-speed', d.net_down_speed_fmt || '-- B/s');
            setTextIfChanged('net-up-total', d.net_sent_total_fmt || '--');
            setTextIfChanged('net-down-total', d.net_recv_total_fmt || '--');

            pushSparkValue(d.net_down_speed || 0);
            drawSparkline();

            // Temperature (SOC — from powermetrics thermal pressure level)
            const socLevel = d.soc_temp_level;
            if (socLevel !== null && socLevel !== undefined) {
                // Map thermal pressure level to a display value and bar width
                const levelMap = { 'Nominal': ['正常', 25], 'Fair': ['轻度', 50], 'Serious': ['较高', 75], 'Critical': ['危险', 100] };
                const [label, barPct] = levelMap[socLevel] || [socLevel, 0];
                setTextIfChanged('temp-soc', label);
                const socBar = document.getElementById('temp-soc-bar');
                if (socBar) socBar.style.width = barPct + '%';
            } else {
                setTextIfChanged('temp-soc', 'N/A');
            }

            // Power (from powermetrics, requires sudo on macOS)
            if (d.power_total !== undefined && d.power_total !== null) {
                const totalW = typeof d.power_total === 'number' ? d.power_total.toFixed(1) : d.power_total;
                setTextIfChanged('power-total', totalW + ' W');
                const totalBar = document.getElementById('power-total-bar');
                if (totalBar && typeof d.power_total === 'number') {
                    // 假设最大功耗 60W，按比例显示
                    totalBar.style.width = Math.min((d.power_total / 60) * 100, 100) + '%';
                }
                setTextIfChanged('power-cpu', typeof d.power_cpu === 'number' ? d.power_cpu.toFixed(1) + ' W' : (d.power_cpu || '--'));
                setTextIfChanged('power-gpu', typeof d.power_gpu === 'number' ? d.power_gpu.toFixed(1) + ' W' : (d.power_gpu || '--'));
                setTextIfChanged('power-ane', typeof d.power_ane === 'number' ? d.power_ane.toFixed(1) + ' W' : (d.power_ane || '--'));
            } else if (d.power_total === null) {
                setTextIfChanged('power-total', '需 sudo 权限');
                setTextIfChanged('power-cpu', '--');
                setTextIfChanged('power-gpu', '--');
                setTextIfChanged('power-ane', '--');
            }

            // Process list — diff: 仅在列表变化时才重写 DOM
            const procBody = document.getElementById('process-list-body');
            if (procBody && d.processes && d.processes.length > 0) {
                const procHash = _mHash(d.processes);
                if (procHash !== _lastProcHash) {
                    _lastProcHash = procHash;
                    procBody.innerHTML = d.processes.map(p => `
                        <div class="process-item">
                            <span class="proc-name">${p.name}</span>
                            <span class="proc-cpu">${(p.cpu || 0).toFixed(1)}%</span>
                            <span class="proc-mem">${fmtBytes(p.mem || 0)}</span>
                        </div>
                    `).join('');
                }
            }

        } catch (err) {
            console.warn('[Monitor] 获取系统数据失败:', err.message);
            const errDiv = document.getElementById('monitor-error');
            if (errDiv) {
                errDiv.style.display = '';
                errDiv.textContent = '数据加载失败: ' + err.message;
            }
        }
    }

    // ---- Init on DOM ready ----
    // Only poll when monitor page is visible (huge perf save)
    let _monitorTimer = null;
    function startMonitor() {
        if (_monitorTimer) return; // 已经在轮询中，避免重复
        initSparkline();
        refreshData(); // first draw
        _monitorTimer = setInterval(refreshData, 3000);
    }
    function stopMonitor() {
        if (_monitorTimer) { clearInterval(_monitorTimer); _monitorTimer = null; }
    }

    // Expose so switchPage can call it
    window._monitorStart = startMonitor;
    window._monitorStop = stopMonitor;

    // Only start if monitor page is already active
    const monitorPage = document.getElementById('monitor-page');
    if (monitorPage && monitorPage.classList.contains('active')) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startMonitor);
        } else {
            startMonitor();
        }
    }
})();

console.log('[OK] 页面管理脚本加载成功');
console.log('[OK] 主题系统已初始化');

// ========================================
// NAS 文件管理
// ========================================
let nasCurrentView = 'personal';

function nasSwitch(view, btn) {
    nasCurrentView = view;
    document.querySelectorAll('.nas-tab').forEach(t => t.classList.remove('active'));
    if (btn) btn.classList.add('active');
    nasLoadFiles();
}

async function nasLoadFiles() {
    const token = localStorage.getItem('token');
    if (!token) {
        document.getElementById('files-list').innerHTML =
            '<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);padding:2rem;">请先登录后查看文件</td></tr>';
        return;
    }

    const API = window.API_BASE || '';
    try {
        const res = await fetch(`${API}/api/nas/files?view=${nasCurrentView}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (!data.success) {
            showToast(data.message || '加载失败', 'error');
            return;
        }

        // 更新配额
        const q = data.quota;
        const pFill = document.getElementById('quota-personal-fill');
        const pText = document.getElementById('quota-personal-text');
        const sFill = document.getElementById('quota-shared-fill');
        const sText = document.getElementById('quota-shared-text');
        if (pFill) pFill.style.width = q.personal_pct + '%';
        if (pText) pText.textContent = `${q.personal_used_fmt} / ${q.personal_limit_fmt}`;
        if (sFill) sFill.style.width = q.shared_pct + '%';
        if (sText) sText.textContent = `${q.shared_used_fmt} / ${q.shared_limit_fmt}`;

        // 渲染文件列表
        const tbody = document.getElementById('files-list');
        const fileList = data.files || [];
        if (!fileList.length) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);padding:2rem;">${nasCurrentView === 'personal' ? '个人空间暂无文件' : '共享空间暂无文件'}</td></tr>`;
            return;
        }

        tbody.innerHTML = fileList.map(f => {
            const date = f.uploaded_at ? new Date(f.uploaded_at).toLocaleDateString('zh-CN') : '-';
            const shareBadge = f.shared
                ? '<span class="share-badge shared">已共享</span>'
                : '<span class="share-badge private">私有</span>';
            const shareBtn = nasCurrentView === 'personal'
                ? `<button class="file-btn share" onclick="nasToggleShare('${_escAttr(f.file_key)}')">${f.shared ? '取消共享' : '共享'}</button>`
                : (f.file_key && f.file_key.startsWith('shared/') ? `<button class="file-btn share" onclick="nasToggleShare('${_escAttr(f.file_key)}')">取回</button>` : '');
            return `<tr>
                <td><div class="file-name"><span class="file-icon">${_esc(f.icon)}</span><span class="file-name-text" title="${_escAttr(f.name)}">${_esc(f.name)}</span></div></td>
                <td><span class="uploader-name">${_esc(f.uploader)}</span></td>
                <td><span class="file-size">${_esc(f.size)}</span></td>
                <td><span class="file-date">${date}</span></td>
                <td>${shareBadge}</td>
                <td><div class="file-actions">
                    <button class="file-btn" onclick="nasDownload('${_escAttr(f.file_key)}')">下载</button>
                    <button class="file-btn rename" onclick="nasRename('${_escAttr(f.file_key)}', '${_escAttr(f.name)}')">重命名</button>
                    ${shareBtn}
                    <button class="file-btn delete" onclick="nasDelete('${_escAttr(f.file_key)}')">删除</button>
                </div></td>
            </tr>`;
        }).join('');
    } catch (e) {
        console.error('NAS load error:', e);
        showToast('NAS 加载失败，请确保后端运行中', 'error');
    }
}

function _esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function _escAttr(s) { return String(s||'').replace(/'/g,"\\'").replace(/"/g,'&quot;'); }

async function nasUploadFile() {
    const input = document.getElementById('file-input');
    const file = input.files[0];
    if (!file) return;

    const token = localStorage.getItem('token');
    if (!token) { showToast('请先登录', 'warning'); return; }

    const isShared = document.getElementById('upload-shared').checked;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('shared', isShared ? 'true' : 'false');

    const API = window.API_BASE || '';
    try {
        showToast('正在上传…', 'info');
        const res = await fetch(`${API}/api/nas/upload`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
        });
        const data = await res.json();
        if (data.success) {
            showToast(`上传成功：${data.file.name}`, 'success');
            input.value = '';
            nasLoadFiles();
        } else {
            showToast(data.message || '上传失败', 'error');
        }
    } catch (e) {
        console.error('Upload error:', e);
        showToast('上传失败，请检查网络', 'error');
    }
}

async function nasDownload(fileKey) {
    const token = localStorage.getItem('token');
    if (!token) { showToast('请先登录', 'warning'); return; }
    const API = window.API_BASE || '';
    const url = `${API}/api/nas/download?file_key=${encodeURIComponent(fileKey)}&token=${encodeURIComponent(token)}`;
    try {
        showToast('正在下载...', 'info');
        const res = await fetch(url);
        if (!res.ok) {
            const err = await res.json().catch(() => null);
            showToast(err?.error || '下载失败', 'error');
            return;
        }
        const blob = await res.blob();
        // 从 Content-Disposition 或 fileKey 中提取文件名
        let filename = fileKey.split('/').pop() || 'download';
        const cd = res.headers.get('Content-Disposition');
        if (cd) {
            const m = cd.match(/filename[*]?=(?:UTF-8''|"?)([^";]+)/i);
            if (m) filename = decodeURIComponent(m[1].replace(/"/g, ''));
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 100);
    } catch (e) {
        console.error('Download error:', e);
        showToast('下载失败，请检查网络', 'error');
    }
}

async function nasDelete(fileKey) {
    const token = localStorage.getItem('token');
    if (!token) { showToast('请先登录', 'warning'); return; }

    if (!confirm('确定删除这个文件吗？')) return;

    const API = window.API_BASE || '';
    try {
        const res = await fetch(`${API}/api/nas/delete`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ file_key: fileKey })
        });
        const data = await res.json();
        if (data.success) {
            showToast('文件已删除', 'success');
            nasLoadFiles();
        } else {
            showToast(data.message || '删除失败', 'error');
        }
    } catch (e) {
        showToast('删除失败', 'error');
    }
}

async function nasRename(fileKey, oldName) {
    const token = localStorage.getItem('token');
    if (!token) { showToast('请先登录', 'warning'); return; }

    // 分离文件名和扩展名
    const dotIdx = oldName.lastIndexOf('.');
    const baseName = dotIdx > 0 ? oldName.substring(0, dotIdx) : oldName;
    const ext = dotIdx > 0 ? oldName.substring(dotIdx) : '';

    const newBase = prompt('请输入新文件名（不含扩展名）：', baseName);
    if (newBase === null || newBase.trim() === '') return; // 用户取消或空输入

    const newName = newBase.trim() + ext;
    if (newName === oldName) return; // 没变

    const API = window.API_BASE || '';
    try {
        const res = await fetch(`${API}/api/nas/rename`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ file_key: fileKey, new_name: newName })
        });
        const data = await res.json();
        if (data.success) {
            showToast('重命名成功', 'success');
            nasLoadFiles();
        } else {
            showToast(data.message || '重命名失败', 'error');
        }
    } catch (e) {
        console.error('Rename error:', e);
        showToast('重命名失败', 'error');
    }
}

async function nasToggleShare(fileKey) {
    const token = localStorage.getItem('token');
    if (!token) { showToast('请先登录', 'warning'); return; }

    const API = window.API_BASE || '';
    try {
        const res = await fetch(`${API}/api/nas/toggle-share`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ file_key: fileKey })
        });
        const data = await res.json();
        if (data.success) {
            showToast(data.message, 'success');
            nasLoadFiles();
        } else {
            showToast(data.message || '操作失败', 'error');
        }
    } catch (e) {
        showToast('操作失败', 'error');
    }
}

// NAS 拖拽上传
document.addEventListener('DOMContentLoaded', () => {
    const zone = document.getElementById('upload-drop-zone');
    if (!zone) return;
    ['dragenter', 'dragover'].forEach(ev => {
        zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
    });
    ['dragleave', 'drop'].forEach(ev => {
        zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('drag-over'); });
    });
    zone.addEventListener('drop', (e) => {
        const file = e.dataTransfer.files[0];
        if (!file) return;
        const input = document.getElementById('file-input');
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        nasUploadFile();
    });
});

// hashchange fallback：切到 cloud 也加载
window.addEventListener('hashchange', () => {
    if (location.hash === '#cloud' && typeof nasLoadFiles === 'function') nasLoadFiles();
});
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
        this._initSearch();
        this._startAutoRefresh();  // 启动自动刷新
    }

    /* ═══════════════════════════════════════════
       校园墙搜索
       ═══════════════════════════════════════════ */
    _initSearch() {
        const input = document.getElementById('wall-search-input');
        const clearBtn = document.getElementById('wall-search-clear');
        if (!input) return;

        let debounceTimer = null;
        input.addEventListener('input', () => {
            clearBtn.style.display = input.value ? 'flex' : 'none';
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => this._doSearch(input.value.trim()), 300);
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                clearTimeout(debounceTimer);
                this._doSearch(input.value.trim());
            }
            if (e.key === 'Escape') {
                input.value = '';
                clearBtn.style.display = 'none';
                this._clearSearch();
            }
        });
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                input.value = '';
                clearBtn.style.display = 'none';
                input.focus();
                this._clearSearch();
            });
        }
    }

    async _doSearch(query) {
        if (!query) { this._clearSearch(); return; }
        // 显示搜索中状态
        const grid = document.querySelector('.wall-grid');
        if (grid) grid.innerHTML = '<div style="text-align:center;color:var(--text-tertiary);padding:2rem;">搜索中…</div>';
        try {
            const { ok, data } = await this._request(`/posts?q=${encodeURIComponent(query)}&per_page=50`);
            if (!ok) return;
            const posts = data.posts || [];
            this._renderSearchResults(posts, query);
        } catch (e) {
            console.warn('[CampusWall] search failed:', e);
        }
    }

    _renderSearchResults(posts, query) {
        const grid = document.querySelector('.wall-grid');
        if (!grid) return;
        if (posts.length === 0) {
            grid.innerHTML = `<div style="text-align:center;color:var(--text-tertiary);padding:2rem;">未找到与「${_escHtml(query)}」相关的动态</div>`;
            return;
        }
        const html = posts.map(p => this._tileHTML(p)).join('');
        grid.innerHTML = html;
        // 绑定新渲染的 tile 点击
        grid.querySelectorAll('.wall-tile').forEach(tile => {
            tile.addEventListener('click', () => {
                const cat = tile.dataset.category;
                if (cat) this.expandTile(cat);
            });
        });
        this._toast(`找到 ${posts.length} 条相关动态`, 'info');
    }

    _clearSearch() {
        // 恢复原始分类视图
        const grid = document.querySelector('.wall-grid');
        if (!grid || !this.categories) return;
        grid.innerHTML = Object.entries(this.categories).map(([key, cat]) =>
            `<div class="wall-tile glass-tile" data-category="${key}" style="cursor:pointer;">
                <div class="tile-icon">${cat.icon}</div>
                <div class="tile-label">${cat.label}</div>
                <div class="tile-count" id="tile-count-${key}">加载中…</div>
            </div>`
        ).join('');
        // 重新绑定 tile 点击
        grid.querySelectorAll('.wall-tile').forEach(tile => {
            tile.addEventListener('click', () => {
                const cat = tile.dataset.category;
                if (cat) this.expandTile(cat);
            });
        });
        // 加载各分类统计
        Object.keys(this.categories).forEach(cat => this._loadCategoryStats(cat));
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
        if (typeof gsap !== 'undefined' && panel) {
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
            if (panel) gsap.killTweensOf(panel);
            gsap.killTweensOf(overlay);
            if (panel) gsap.to(panel, { scale: 0.97, opacity: 0, duration: 0.18, ease: 'power2.in', force3D: true });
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
            if (content) gsap.to(content, {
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
                var confirmPanel = overlay.querySelector('.wall-confirm-panel');
                if (confirmPanel) {
                    gsap.fromTo(confirmPanel,
                        { opacity: 0, scale: 0.9, y: 16 },
                        { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'back.out(1.4)', delay: 0.03, force3D: true }
                    );
                }
            }

            const close = (result) => {
                if (typeof gsap !== 'undefined') {
                    var wcpClose = overlay.querySelector('.wall-confirm-panel');
                    if (wcpClose) gsap.to(wcpClose, { opacity: 0, scale: 0.92, y: 10, duration: 0.2, ease: 'power2.in', force3D: true });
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
window.handlePublishClick = handlePublishClick;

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
        if (typeof gsap !== 'undefined' && panel) {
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
        if (panel) tl.to(panel, { opacity: 0, scale: 0.95, y: 16, duration: 0.2, ease: 'power2.in', force3D: true }, 0);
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
// ========== 平滑滚动功能 ==========
function smoothScroll(target) {
    try {
        const element = document.querySelector(target);
        if (element) {
            element.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });
        }
    } catch (_) { /* invalid selector, ignore */ }
}

// ========== 导航栏交互 ==========
class Navigation {
    constructor() {
        this.hamburger = document.querySelector('.hamburger');
        this.navMenu = document.querySelector('.nav-menu');
        this.navLinks = document.querySelectorAll('.nav-link');
        
        if (this.hamburger) {
            this.init();
        }
    }

    init() {
        // 汉堡菜单点击事件
        this.hamburger.addEventListener('click', () => {
            this.toggleMenu();
        });

        // 导航链接点击事件
        this.navLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                this.handleNavClick(e);
            });
        });

        // 窗口滚动事件 - 使用节流，避免强制重排
        let scrollRaf = 0;
        window.addEventListener('scroll', () => {
            if (scrollRaf) return;
            scrollRaf = requestAnimationFrame(() => {
                scrollRaf = 0;
                this.updateActiveNav();
            });
        }, { passive: true });
    }

    toggleMenu() {
        this.navMenu.classList.toggle('active');
        this.hamburger.classList.toggle('active');
    }

    handleNavClick(e) {
        // SPA page links: call switchPage instead of returning early
        if (e.currentTarget.hasAttribute('data-page')) {
            const page = e.currentTarget.getAttribute('data-page');
            // Close menu if open
            if (this.navMenu.classList.contains('active')) {
                this.toggleMenu();
            }
            if (typeof switchPage === 'function') {
                switchPage(page);
            }
            e.preventDefault();
            return;
        }

        const target = e.currentTarget.getAttribute('href');
        
        // 移除活跃状态
        this.navLinks.forEach(link => link.classList.remove('active'));
        
        // 添加活跃状态
        e.currentTarget.classList.add('active');

        // 关闭菜单
        if (this.navMenu.classList.contains('active')) {
            this.toggleMenu();
        }

        // 平滑滚动
        if (target.startsWith('#')) {
            e.preventDefault();
            smoothScroll(target);
        }
    }

    updateActiveNav() {
        const sections = document.querySelectorAll('section[id]');
        const scrollY = window.scrollY;

        // Fast path: skip if no sections visible (SPA mode)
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
            this.navLinks.forEach(link => {
                const isActive = link.getAttribute('href') === `#${activeId}`;
                link.classList.toggle('active', isActive);
            });
        }
    }
}

// ========== 表单处理 ==========
class ContactForm {
    constructor() {
        this.form = document.getElementById('contactForm');
        if (this.form) {
            this.init();
        }
    }

    init() {
        this.form.addEventListener('submit', (e) => {
            this.handleSubmit(e);
        });
    }

    handleSubmit(e) {
        e.preventDefault();

        // 获取表单数据
        const formData = new FormData(this.form);
        const data = {
            name: this.form.querySelector('input[type="text"]').value,
            email: this.form.querySelector('input[type="email"]').value,
            message: this.form.querySelector('textarea').value
        };

        // 验证表单
        if (!this.validateForm(data)) {
            this.showMessage('请填写所有字段', 'error');
            return;
        }

        // 这里可以添加发送数据到后端的逻辑
        console.log('表单数据:', data);
        
        // 显示成功消息
        this.showMessage('感谢你的消息！我会尽快回复。', 'success');
        
        // 重置表单
        this.form.reset();
    }

    validateForm(data) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        
        if (!data.name || !data.email || !data.message) {
            return false;
        }

        if (!emailRegex.test(data.email)) {
            this.showMessage('请输入有效的邮箱地址', 'error');
            return false;
        }

        return true;
    }

    showMessage(message, type) {
        // Reuse existing message element if possible
        let messageEl = document.getElementById('_alert-toast');
        if (!messageEl) {
            messageEl = document.createElement('div');
            messageEl.id = '_alert-toast';
            messageEl.style.cssText = 'position:fixed;top:80px;right:20px;z-index:2000;min-width:300px;';
            document.body.appendChild(messageEl);
        }
        messageEl.className = `alert alert-${type}`;
        messageEl.textContent = message;
        messageEl.style.opacity = '1';

        // 3秒后淡出
        setTimeout(() => {
            messageEl.style.transition = 'opacity 0.3s ease-out';
            messageEl.style.opacity = '0';
        }, 3000);
    }
}

// ========== 动画观察器 (已由 motion.js 统一处理) ==========
// AnimationObserver 已移除，避免与 motion.js 的 IntersectionObserver 重复

// ========== 主题切换（可选） ==========
class ThemeToggle {
    constructor() {
        this.prefersDark = window.matchMedia('(prefers-color-scheme: dark)');
        this.init();
    }

    init() {
        // 检查用户偏好
        if (this.prefersDark.matches) {
            document.body.classList.add('dark-mode');
        }

        // 监听系统主题变化
        this.prefersDark.addListener(() => {
            if (this.prefersDark.matches) {
                document.body.classList.add('dark-mode');
            } else {
                document.body.classList.remove('dark-mode');
            }
        });
    }
}

// ========== 加载动画 ==========
class LoadingManager {
    static show() {
        const loader = document.createElement('div');
        loader.className = 'loader';
        loader.id = 'global-loader';
        document.body.appendChild(loader);
    }

    static hide() {
        const loader = document.getElementById('global-loader');
        if (loader) {
            loader.remove();
        }
    }
}

// ========== 页面性能优化 ==========
class PerformanceOptimizer {
    constructor() {
        this.init();
    }

    init() {
        // 延迟加载图片
        this.lazyLoadImages();

        // 监听页面可见性
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.pauseAnimations();
            } else {
                this.resumeAnimations();
            }
        });
    }

    lazyLoadImages() {
        const images = document.querySelectorAll('img[data-src]');
        
        if ('IntersectionObserver' in window) {
            const imageObserver = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const img = entry.target;
                        img.src = img.dataset.src;
                        img.removeAttribute('data-src');
                        imageObserver.unobserve(img);
                    }
                });
            });

            images.forEach(img => imageObserver.observe(img));
        }
    }

    pauseAnimations() {
        // Pause GSAP blob breathing when tab hidden
        if (window.pauseBlobBreathing) window.pauseBlobBreathing();
    }

    resumeAnimations() {
        if (window.resumeBlobBreathing) window.resumeBlobBreathing();
    }
}

// ========== 工具函数 ==========
const Utils = {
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
        return (
            rect.top >= 0 &&
            rect.left >= 0 &&
            rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
            rect.right <= (window.innerWidth || document.documentElement.clientWidth)
        );
    },

    /**
     * 复制文本到剪贴板
     */
    copyToClipboard(text) {
        navigator.clipboard.writeText(text).then(() => {
            console.log('已复制到剪贴板');
        }).catch(err => {
            console.error('复制失败:', err);
        });
    }
};

// ========== 背景音乐控制 + Web Audio API ==========
const BgMusic = (() => {
    let audio = null;
    let audioContext = null;
    let analyser = null;
    let frequencyData = null;
    let isPlaying = false;
    let userEnabled = localStorage.getItem('bg_music_enabled') === 'true';
    const GAP_SECONDS = 5; // 两次播放间隔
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
        // 计算低频能量（鼓点通常在 0-250Hz，对应前几个 bin）
        const lowFreqBins = frequencyData.slice(0, 8);
        const avg = lowFreqBins.reduce((a, b) => a + b, 0) / lowFreqBins.length / 255;
        return Math.min(avg, 1);
    }

    function init() {
        audio = new Audio('assets/Space Walk.aac');
        audio.volume = 0.2; // 降低音量到 0.2
        audio.preload = 'auto';
        audio.crossOrigin = 'anonymous';

        // 播放结束后等 5 秒再重播
        audio.addEventListener('ended', () => {
            if (!userEnabled) return;
            setTimeout(() => {
                if (userEnabled) {
                    audio.play().catch(() => {});
                }
            }, GAP_SECONDS * 1000);
        });

        // 播放/暂停事件
        audio.addEventListener('play', () => {
            updateBtnState(true);
            if (!audioContext) initAudioContext();
            if (audioContext.state === 'suspended') audioContext.resume();
            // 触发音乐响应式动画
            setTimeout(() => window.startAudioReactive && window.startAudioReactive(), 50);
        });
        audio.addEventListener('pause', () => {
            updateBtnState(false);
            // 停止音乐响应式动画
            window.stopAudioReactive && window.stopAudioReactive();
        });

        // 首次用户交互后：仅在用户之前已手动开启过音乐时自动播放
        const attemptAutoPlay = () => {
            if (autoPlayAttempted) return;
            autoPlayAttempted = true;
            try { initAudioContext(); } catch (_) {}
            if (audioContext && audioContext.state === 'suspended') audioContext.resume();
            // 仅当用户之前手动开启过音乐时才自动播放（默认关闭）
            if (userEnabled) {
                audio.play().catch(() => {});
            }
            document.removeEventListener('click', attemptAutoPlay);
            document.removeEventListener('keydown', attemptAutoPlay);
            document.removeEventListener('touchstart', attemptAutoPlay);
        };
        document.addEventListener('click', attemptAutoPlay, { once: false });
        document.addEventListener('keydown', attemptAutoPlay, { once: false });
        document.addEventListener('touchstart', attemptAutoPlay, { once: false });

        syncUI();
    }

    function toggle() {
        if (!audio) init();
        userEnabled = !userEnabled;
        localStorage.setItem('bg_music_enabled', userEnabled);

        if (userEnabled) {
            if (!audioContext) initAudioContext();
            if (audioContext.state === 'suspended') audioContext.resume();
            audio.play().catch(() => {});
        } else {
            audio.pause();
            audio.currentTime = 0;
            updateBtnState(false);
        }
    }

    function updateBtnState(playing) {
        isPlaying = playing;
        const btn = document.querySelector('.music-btn');
        if (!btn) return;
        const iconOff = btn.querySelector('.music-icon-off');
        const iconOn = btn.querySelector('.music-icon-on');
        if (playing) {
            btn.classList.add('playing');
            if (iconOff) iconOff.style.display = 'none';
            if (iconOn) iconOn.style.display = '';
        } else {
            btn.classList.remove('playing');
            if (iconOff) iconOff.style.display = '';
            if (iconOn) iconOn.style.display = 'none';
        }
    }

    function syncUI() {
        updateBtnState(false);
    }

    return { init, toggle, getFrequencyData, isPlaying: () => isPlaying };
})();

function toggleBgMusic() {
    BgMusic.toggle();
}
// Expose to window for inline onclick handlers
window.toggleBgMusic = toggleBgMusic;

// ========== 音乐响应式光球动画 ==========
const AudioReactive = (() => {
    let intervalId = null;
    let isActive = false;
    let isSwitchingPage = false;
    const blobOuters = []; // .bg-blob (for music-reactive class toggle)

    function init() {
        document.querySelectorAll('.bg-blob').forEach(blob => {
            blobOuters.push(blob);
        });

        // 延迟挂接 motionSwitchPage：确保 motion.js 的链已经建完
        setTimeout(() => {
            const finalSwitch = window.motionSwitchPage;
            if (finalSwitch) {
                window.motionSwitchPage = async function (pageName, options) {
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
        blobOuters.forEach(b => b.classList.add('music-reactive'));
        // 使用 rAF 替代 setInterval — 帧率精确、自动省电（标签页不可见时暂停）
        function animLoop() {
            if (!isActive) return;
            tick();
            intervalId = requestAnimationFrame(animLoop);
        }
        intervalId = requestAnimationFrame(animLoop);
    }

    function stop() {
        if (intervalId) { cancelAnimationFrame(intervalId); intervalId = null; }
        isActive = false;
        blobOuters.forEach(b => b.classList.remove('music-reactive'));
        // Reset GPU audio level
        if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
            window.NeuronGPUBridge.setAudioLevel(0);
        }
    }

    let _lastBeat = 0;
    function tick() {
        if (!isActive) return;
        const freq = BgMusic.getFrequencyData(); // 0-1

        // Pipe audio level to GPU bridge (WebGPU or WebGL)
        if (window.NeuronGPUBridge && window.NeuronGPUBridge.ready) {
            window.NeuronGPUBridge.setAudioLevel(freq);
        }
    }

    return { init, start, stop };
})();

// ========== 页面初始化 ==========
document.addEventListener('DOMContentLoaded', () => {
    console.log('页面加载完成，初始化应用...');

    // 初始化各个模块
    const navigation = new Navigation();
    const contactForm = new ContactForm();
    // AnimationObserver 已由 motion.js 统一处理
    const themeToggle = new ThemeToggle();
    const performanceOptimizer = new PerformanceOptimizer();

    // 初始化背景音乐和音乐响应式动画
    BgMusic.init();
    AudioReactive.init();

    // 向全局作用域导出功能
    window.smoothScroll = smoothScroll;
    window.Utils = Utils;
    window.startAudioReactive = () => AudioReactive.start();
    window.stopAudioReactive = () => AudioReactive.stop();
});

// ========== 窗口加载完成 ==========
window.addEventListener('load', () => {
    console.log('所有资源加载完成');
    // 可以在这里添加页面完全加载后的操作
});

// ========== 处理未捕获的错误 ==========
window.addEventListener('error', (event) => {
    console.error('发生错误:', event.message);
});

// ========== 处理未捕获的Promise拒绝 ==========
window.addEventListener('unhandledrejection', (event) => {
    console.error('未处理的Promise拒绝:', event.reason);
});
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
                duration: 0.4,
                ease: 'elastic.out(1, 0.78)',
                stagger: 0.05
            }, 0);
        }

        // Subtitles — smooth slide with overshoot
        if (subtitles.length) {
            tl.to(subtitles, {
                opacity: 1, y: 0,
                duration: 0.3,
                ease: 'back.out(1.3)',
                stagger: 0.03
            }, 0.08);
        }

        // Descriptions
        if (descriptions.length) {
            tl.to(descriptions, {
                opacity: 1, y: 0,
                duration: 0.25,
                ease: 'back.out(1.1)'
            }, 0.12);
        }

        // Buttons — pop in with spring
        if (buttons.length) {
            gsap.set(buttons, { opacity: 0, y: 20, scale: 0.92 });
            tl.to(buttons, {
                opacity: 1, y: 0, scale: 1,
                duration: 0.3,
                ease: 'elastic.out(1, 0.65)',
                stagger: 0.04
            }, 0.15);
        }

        // Cards — staggered spring entrance
        if (cards.length) {
            gsap.set(cards, { opacity: 0, y: 40 });
            tl.to(cards, {
                opacity: 1, y: 0,
                duration: 0.35,
                ease: 'back.out(1.4)',
                stagger: 0.05
            }, 0.1);
        }

        // Panels (teach page) + dynamically visible panels
        const allPanels = [...panels, ...visibleDynamic];
        if (allPanels.length) {
            tl.to(allPanels, {
                opacity: 1, y: 0,
                duration: 0.25,
                ease: 'power2.out',
                stagger: 0.05
            }, 0.05);
        }

        // Other .mo elements
        if (others.length) {
            tl.to(others, {
                opacity: 1, y: 0,
                duration: 0.25,
                ease: 'power2.out',
                stagger: 0.03
            }, 0.1);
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
                duration: 0.12,
                ease: 'power2.in',
                stagger: 0.01,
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
            setTimeout(() => { isTransitioning = false; }, 150);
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

        let raf = 0, cx = 0, cy = 0;
        let _glowFrameSkip = 0;

        // Global mousemove handler for liquid glass effect
        // ★ 触摸设备上跳过鼠标光球效果 —— 避免无意义的样式重计算
        if (matchMedia('(pointer: coarse)').matches) return;

        // ★ 滚动节流：滚动期间暂停 glass glow 更新，减少样式重计算
        var _scrollTimer = 0;
        window.addEventListener('scroll', () => {
            _scrolling = true;
            clearTimeout(_scrollTimer);
            _scrollTimer = setTimeout(() => { _scrolling = false; }, 150);
        }, { passive: true });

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
        try { if (isTransitioning || document.hidden || _scrolling) return; } catch(e) { return; }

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
    const pageOrder = ['wall', 'blog', 'teach', 'yiban', 'cloud', 'monitor', 'about'];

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
                const PAGE_ORDER = ['wall', 'blog', 'teach', 'yiban', 'cloud', 'monitor', 'about'];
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

        const webgpuChecked = backend === 'webgpu';
        const webgpuState = backend === 'webgpu' ? 'yes' : backend === 'webgl' ? 'partial' : 'no';

        const staticItems = `
            <div class="feature-item feature-item-perf-level">
                <span class="feature-item-name">
                    <span class="feature-item-icon supported"></span>
                    性能效果
                </span>
                <div class="perf-level-selector">
                    <button class="perf-level-btn active" data-level="normal" title="全部特效开启">正常</button>
                    <button class="perf-level-btn" data-level="low" title="温和降低特效负载">低效果</button>
                    <button class="perf-level-btn" data-level="off" title="关闭所有动画效果">关闭动画</button>
                </div>
            </div>
            <div class="feature-item">
                <span class="feature-item-name">
                    <span class="feature-item-icon ${webgpuState === 'yes' ? 'supported' : webgpuState === 'partial' ? 'partial' : 'unsupported'}"></span>
                    渲染后端
                </span>
                <span class="feature-item-status ${webgpuState === 'yes' ? 'yes' : webgpuState === 'partial' ? 'partial-status' : 'no'}">${getRendererLabel()}</span>
            </div>
            <div class="feature-item feature-item-toggle" data-toggle="webgpu">
                <span class="feature-item-name">
                    <span class="feature-item-icon ${webgpuState === 'yes' ? 'supported' : webgpuState === 'partial' ? 'partial' : 'unsupported'}"></span>
                    WebGPU 渲染
                </span>
                <label class="feature-toggle" title="当前: ${getRendererLabel()} · 点击无效（仅展示）">
                    <input type="checkbox" ${webgpuChecked ? 'checked' : ''} disabled>
                    <span class="feature-toggle-slider"></span>
                </label>
            </div>
        `;

        list.innerHTML = staticItems + items.map(item => `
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

        // Perf level - using local state to track current level
        let _currentPerfLevel = 'normal';
        list.querySelectorAll('.perf-level-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.level === _currentPerfLevel);
        });
        list.querySelectorAll('.perf-level-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const level = btn.dataset.level;
                if (level !== _currentPerfLevel) {
                    _currentPerfLevel = level;
                    list.querySelectorAll('.perf-level-btn').forEach(b => {
                        b.classList.toggle('active', b.dataset.level === level);
                    });
                    window.dispatchEvent(new CustomEvent('perf-level-change', { detail: { level } }));
                }
            });
        });

        // WebGPU toggle handler
        const webgpuToggle = list.querySelector('[data-toggle="webgpu"] input[type="checkbox"]');
        if (webgpuToggle) {
            webgpuToggle.disabled = false; // Enable the toggle
            webgpuToggle.addEventListener('change', async (e) => {
                const checked = e.target.checked;
                e.target.disabled = true;
                const badge = document.querySelector('.renderer-badge');
                const label = badge ? badge.querySelector('.renderer-badge-label') : null;
                if (label) label.textContent = '切换中...';
                try {
                    await NeuronGPUBridge.switchBackend(checked ? 'webgpu' : 'webgl');
                } catch (err) {
                    console.warn('[modern] Backend switch failed:', err);
                    e.target.checked = !checked;
                }
                e.target.disabled = false;
                if (badge) {
                    const backend = getRendererBackend();
                    badge.dataset.backend = backend;
                    if (label) label.textContent = getRendererLabel();
                }
                updateFeatureList();
            });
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
// ── Schedule (课表) Tabs ──────────────────────────────────────────────────────
// sc-tab: 今日/本周/设置 标签页切换
document.addEventListener('DOMContentLoaded', () => {
    const scTabs = document.getElementById('schedule-center-tabs');
    if (scTabs) {
        scTabs.addEventListener('click', (e) => {
            const tab = e.target.closest('.sc-tab');
            if (!tab) return;
            const tabName = tab.dataset.scTab;
            scTabs.querySelectorAll('.sc-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            // 根据 tab 显示不同内容
            const root = document.getElementById('schedule-center-root');
            if (!root) return;
            if (tabName === 'today') {
                root.innerHTML = '<div class="sc-timeline" id="sc-timeline-container"></div>';
            } else if (tabName === 'week') {
                root.innerHTML = '<div class="sc-week-grid" id="sc-week-grid"></div>';
            } else if (tabName === 'settings') {
                root.innerHTML = '<div class="sc-empty-card"><h3>设置</h3><p>课表设置开发中…</p></div>';
            }
        });
    }
});

// ── Benchmark Tabs ────────────────────────────────────────────────────────────
// switchBenchTab: 基准测试 Tab 切换 (sr/interp/flow/face/seg)
function switchBenchTab(tab) {
    document.querySelectorAll('.bench-tab').forEach(b => b.classList.remove('active'));
    const btn = document.querySelector(`.bench-tab[data-bench="${tab}"]`);
    if (btn) btn.classList.add('active');
    document.querySelectorAll('.bench-panel').forEach(p => p.classList.remove('active'));
    const panel = document.getElementById(`bench-${tab}`);
    if (panel) panel.classList.add('active');
}
window.switchBenchTab = switchBenchTab;

// openBenchChart: 打开基准测试图表弹窗
function openBenchChart(modelId) {
    showToast(`图表功能开发中：${modelId}`, 'info');
    // TODO: 实现完整的图表弹窗
}
window.openBenchChart = openBenchChart;

// ── Processing Controls ──────────────────────────────────────────────────────
// startProcessing / cancelProcessing / togglePauseProcessing
let _processingActive = false;
let _processingPaused = false;

function startProcessing() {
    if (_processingActive) return;
    _processingActive = true;
    _processingPaused = false;
    const startBtn = document.getElementById('start-process-btn');
    const cancelBtn = document.getElementById('cancel-process-btn');
    const pauseBtn = document.getElementById('pause-process-btn');
    if (startBtn) { startBtn.disabled = true; startBtn.textContent = '处理中…'; }
    if (cancelBtn) cancelBtn.disabled = false;
    if (pauseBtn) pauseBtn.disabled = false;
    showToast('处理功能开发中，暂不可用', 'warning');
}
window.startProcessing = startProcessing;

function cancelProcessing() {
    if (!_processingActive) return;
    _processingActive = false;
    _processingPaused = false;
    const startBtn = document.getElementById('start-process-btn');
    const cancelBtn = document.getElementById('cancel-process-btn');
    const pauseBtn = document.getElementById('pause-process-btn');
    if (startBtn) { startBtn.disabled = false; startBtn.textContent = '🚀 开始处理'; }
    if (cancelBtn) cancelBtn.disabled = true;
    if (pauseBtn) { pauseBtn.disabled = true; pauseBtn.textContent = '⏸ 暂停'; }
}
window.cancelProcessing = cancelProcessing;

function togglePauseProcessing() {
    if (!_processingActive) return;
    _processingPaused = !_processingPaused;
    const pauseBtn = document.getElementById('pause-process-btn');
    if (pauseBtn) pauseBtn.textContent = _processingPaused ? '▶ 继续' : '⏸ 暂停';
    showToast(_processingPaused ? '已暂停' : '已继续', 'info');
}
window.togglePauseProcessing = togglePauseProcessing;

// ── Task History Modal ───────────────────────────────────────────────────────
function closeTaskHistoryModal() {
    const modal = document.getElementById('task-history-modal');
    if (modal) modal.style.display = 'none';
}
window.closeTaskHistoryModal = closeTaskHistoryModal;

// ── Android Download Modal ──────────────────────────────────────────────────
function closeAndroidDownloadModal() {
    const modal = document.getElementById('android-download-modal');
    if (modal) modal.setAttribute('aria-hidden', 'true');
}
window.closeAndroidDownloadModal = closeAndroidDownloadModal;

// ── Welcome Modal ────────────────────────────────────────────────────────────
function closeWelcomeModal() {
    const modal = document.getElementById('welcome-modal');
    if (modal) modal.setAttribute('aria-hidden', 'true');
}
window.closeWelcomeModal = closeWelcomeModal;

function openRegisterFromWelcome() {
    closeWelcomeModal();
    switchAuthTab('register', event);
    toggleAuthModal();
}
window.openRegisterFromWelcome = openRegisterFromWelcome;

// ── Postprocess Media Type ───────────────────────────────────────────────────
let _currentMediaType = 'image';

function selectMediaType(type) {
    _currentMediaType = type;
    document.querySelectorAll('.media-type-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.media === type);
    });
    const selectBtn = document.getElementById('select-file-btn');
    if (selectBtn) {
        selectBtn.setAttribute('data-media', type);
    }
}
window.selectMediaType = selectMediaType;

function selectFileForCurrentMediaType() {
    // 根据当前媒体类型触发对应的文件输入
    if (_currentMediaType === 'image') {
        const input = document.getElementById('image-file-input');
        if (input) { input.click(); return; }
    }
    // 默认使用通用 file-input
    const input = document.getElementById('file-input');
    if (input) input.click();
    showToast('选择文件功能开发中', 'info');
}
window.selectFileForCurrentMediaType = selectFileForCurrentMediaType;

/**
 * gpu-bridge.js — GPU Rendering Bridge
 *
 * Manages the background visual effects with a three-tier fallback:
 *   1. WebGPU (Rust/WASM) — best quality, lowest CPU
 *   2. WebGL  (JS shader)  — same visuals, slightly more CPU
 *   3. Static (no animation) — CSS blob elements frozen, zero cost
 *
 * CSS blob animations are NEVER used as an animated fallback.
 */

window.NeuronGPUBridge = (() => {
    'use strict';

    // ── Renderer state ──
    let _backend = 'none';       // 'webgpu' | 'webgl' | 'static' | 'none'
    let _ready = false;
    let _fallback = false;       // true → no GPU renderer, static only

    let gpu = null;              // Rust NeuronGPU WASM instance (tier 1)
    let webglRenderer = null;    // NeuronWebGLRenderer (tier 2)
    let canvas = null;
    let animFrame = null;
    let startTime = 0;

    // ── Current state ──
    let darkMode = 0;
    let darkModeTarget = 0;
    let audioLevel = 0;
    let mouseNorm = [0.5, 0.5];

    // ── Blob configs per page (normalised screen coords) ──
    // sRGB base colors — saturated for punch
    const BLOB_COLORS = [
        [0.95, 0.50, 0.32],   // warm copper (more saturated)
        [0.30, 0.80, 0.78],   // teal
        [0.24, 0.54, 0.92],   // blue
    ];

    // P3 wide-gamut colors — used when display supports Display P3
    const BLOB_COLORS_P3 = [
        [0.99, 0.46, 0.26],   // warm copper — out-of-sRGB red-orange
        [0.22, 0.86, 0.84],   // teal — extended green
        [0.18, 0.50, 0.98],   // blue — deeper vivid blue
    ];

    // Select palette based on display gamut
    const _useP3 = window.matchMedia('(color-gamut: p3)').matches;
    const activeBlobColors = _useP3 ? BLOB_COLORS_P3 : BLOB_COLORS;

    const BLOB_CONFIGS = {
        blog:    [{ x: 0.18, y: 0.12, s: 1.10, o: 0.68 }, { x: 0.85, y: 0.55, s: 1.02, o: 0.58 }, { x: 0.40, y: 0.82, s: 0.96, o: 0.50 }],
        wall:    [{ x: 0.72, y: 0.18, s: 1.22, o: 0.62 }, { x: 0.15, y: 0.65, s: 1.10, o: 0.52 }, { x: 0.88, y: 0.85, s: 0.88, o: 0.44 }],
        teach:   [{ x: 0.85, y: 0.12, s: 1.18, o: 0.60 }, { x: 0.10, y: 0.50, s: 0.90, o: 0.50 }, { x: 0.55, y: 0.88, s: 0.82, o: 0.42 }],
        yiban:   [{ x: 0.25, y: 0.80, s: 1.15, o: 0.60 }, { x: 0.80, y: 0.20, s: 1.00, o: 0.52 }, { x: 0.12, y: 0.25, s: 0.92, o: 0.44 }],
        cloud:   [{ x: 0.08, y: 0.78, s: 1.28, o: 0.60 }, { x: 0.92, y: 0.15, s: 1.14, o: 0.50 }, { x: 0.50, y: 0.42, s: 0.80, o: 0.40 }],
        monitor: [{ x: 0.82, y: 0.78, s: 0.86, o: 0.46 }, { x: 0.20, y: 0.18, s: 0.78, o: 0.38 }, { x: 0.55, y: 0.50, s: 0.72, o: 0.32 }],
        about:   [{ x: 0.50, y: 0.15, s: 1.25, o: 0.65 }, { x: 0.12, y: 0.72, s: 1.00, o: 0.52 }, { x: 0.88, y: 0.60, s: 1.10, o: 0.48 }],
    };

    // Interpolation state
    let blobCurrent = BLOB_CONFIGS.blog.map(b => ({ ...b }));
    let blobTarget  = BLOB_CONFIGS.blog.map(b => ({ ...b }));

    // ── Canvas setup (shared by both GPU tiers) ────────────────

    function ensureCanvas() {
        canvas = document.getElementById('neuron-gpu-canvas');
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.id = 'neuron-gpu-canvas';
            // ★ canvas 放回 .bg-canvas 内部
            const bgCanvas = document.querySelector('.bg-canvas');
            if (bgCanvas) bgCanvas.prepend(canvas);
            else document.body.prepend(canvas);
        }
        // ★ 确保 canvas 在 .bg-canvas 内部
        const bgCanvas = document.querySelector('.bg-canvas');
        if (bgCanvas && canvas.parentElement !== bgCanvas) {
            bgCanvas.prepend(canvas);
        }

        // Cap render DPR at 1.0 — soft blobs look identical at lower resolution
        // but GPU commit cost drops 2-4x (the CSS size stays 100% so it upscales)
        const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
        const w = Math.max(window.innerWidth, 1);
        const h = Math.max(window.innerHeight, 1);
        canvas.width  = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.cssText =
            'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;';

        return canvas;
    }

    /** Hide CSS blob elements — GPU/WebGL canvas takes over */
    function hideCSSBlobs() {
        document.querySelectorAll('.bg-blob').forEach(b => {
            b.style.display = 'none';
        });
    }

    // ── Tier 1: WebGPU (Rust WASM) ─────────────────────────────

    async function tryWebGPU() {
        if (!navigator.gpu) {
            console.info('[NeuronGPU] WebGPU API not available, trying WebGL...');
            return false;
        }

        // Safari exposes navigator.gpu but may lack a usable adapter
        try {
            const adapter = await navigator.gpu.requestAdapter();
            if (!adapter) {
                console.info('[NeuronGPU] WebGPU adapter unavailable (Safari?), trying WebGL...');
                return false;
            }
        } catch (adapterErr) {
            console.info('[NeuronGPU] WebGPU adapter request failed:', adapterErr.message);
            return false;
        }

        try {
            const module = await import('../wgpu-renderer/pkg/neuron_gpu.js');
            await module.default();  // init WASM

            ensureCanvas();
            gpu = await module.NeuronGPU.create('neuron-gpu-canvas');

            _backend = 'webgpu';
            console.log('[NeuronGPU] ✓ WebGPU (Rust/WASM) renderer active');
            return true;
        } catch (e) {
            console.warn('[NeuronGPU] WebGPU init failed:', e.message || e);
            gpu = null;
            return false;
        }
    }

    // ── Tier 2: WebGL (JS fallback) ─────────────────────────────

    function tryWebGL() {
        if (!window.NeuronWebGLRenderer) {
            console.warn('[NeuronGPU] WebGL renderer module not loaded');
            return false;
        }

        try {
            // If switching from WebGPU, we need to remove the old canvas first
            // because WebGPU has exclusive control of the canvas surface
            const oldCanvas = document.getElementById('neuron-gpu-canvas');
            if (oldCanvas) {
                // Try to get rid of WebGPU's hold on this canvas
                oldCanvas.remove();
            }
            canvas = null; // Reset so ensureCanvas creates fresh one
            ensureCanvas();

            // Diagnostic: log canvas dimensions and body class
            console.log('[NeuronGPU] Canvas dimensions:', canvas.width, 'x', canvas.height);
            console.log('[NeuronGPU] Body dark-theme:', document.body.classList.contains('dark-theme'));

            // Test WebGL on a fresh temporary canvas first
            const testCanvas = document.createElement('canvas');
            const testGL = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
            console.log('[NeuronGPU] Fresh canvas WebGL test:', testGL ? 'supported' : 'not supported');

            if (!NeuronWebGLRenderer.init(canvas)) {
                console.warn('[NeuronGPU] WebGL context creation failed on neuron-gpu-canvas');
                return false;
            }

            const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
            NeuronWebGLRenderer.resize(
                Math.round(window.innerWidth * dpr),
                Math.round(window.innerHeight * dpr)
            );

            webglRenderer = NeuronWebGLRenderer;
            _backend = 'webgl';
            console.log('[NeuronGPU] ✓ WebGL fallback renderer active');
            return true;
        } catch (e) {
            console.warn('[NeuronGPU] WebGL init failed:', e);
            webglRenderer = null;
            return false;
        }
    }

    // ── Tier 3: Static (no animation) ───────────────────────────

    function activateStatic() {
        _backend = 'static';
        _fallback = true;
        // Hide GPU canvas (nothing is rendering to it)
        if (canvas) canvas.style.display = 'none';
        // ★ Fix: Show CSS blobs when GPU renderers are unavailable
        document.querySelectorAll('.bg-blob').forEach(b => {
            b.style.display = '';
        });
        // Freeze blob animations to avoid unnecessary CPU usage
        document.querySelectorAll('.blob-inner').forEach(b => {
            b.style.animation = 'none';
        });
        document.querySelectorAll('.bg-blob').forEach(b => {
            b.style.willChange = 'auto';
        });
        console.log('[NeuronGPU] Static mode — CSS blobs visible');
    }

    // ── Initialisation ─────────────────────────────────────────

    async function init() {
        // Tier 1: WebGL (default — most compatible)
        if (tryWebGL()) {
            hideCSSBlobs();
            finishInit();
            return true;
        }

        // Tier 2: WebGPU (best quality)
        if (await tryWebGPU()) {
            hideCSSBlobs();
            finishInit();
            return true;
        }

        // Tier 3: Static (minimal — frozen blobs, no animation)
        activateStatic();
        return false;
    }

    function finishInit() {
        pushBlobsToRenderer();

        window.addEventListener('resize', handleResize, { passive: true });
        document.addEventListener('mousemove', handleMouse, { passive: true });

        // WebGL context loss recovery
        if (canvas && _backend === 'webgl') {
            canvas.addEventListener('webglcontextlost', (e) => {
                e.preventDefault(); // Allow context restore
                console.warn('[NeuronGPU] WebGL context lost');
            });
            canvas.addEventListener('webglcontextrestored', () => {
                console.log('[NeuronGPU] WebGL context restored, re-initializing...');
                if (tryWebGL()) {
                    pushBlobsToRenderer();
                }
            });
        }

        if (document.body.classList.contains('dark-theme')) {
            darkMode = darkModeTarget = 1;
            // ★ Fix: Mark dark mode as unconverged so first frame pushes to GPU
            _darkConverged = false;
        }

        // Watch for dark-theme class changes — pages.js may add/remove it
        // after GPU bridge init (script timing race)
        const _darkObserver = new MutationObserver(() => {
            const isDark = document.body.classList.contains('dark-theme');
            const target = isDark ? 1 : 0;
            if (target !== darkModeTarget) {
                darkModeTarget = target;
                _darkConverged = false;
            }
        });
        _darkObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

        startTime = performance.now() * 0.001;
        _ready = true;
        animFrame = requestAnimationFrame(loop);
    }

    // ── Event handlers ─────────────────────────────────────────

    function handleResize() {
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
        const w = Math.round(window.innerWidth  * dpr);
        const h = Math.round(window.innerHeight * dpr);
        canvas.width  = w;
        canvas.height = h;

        if (_backend === 'webgpu' && gpu) {
            gpu.resize(w, h);
        } else if (_backend === 'webgl' && webglRenderer) {
            webglRenderer.resize(w, h);
        }
    }

    let _mouseRaf = 0;
    function handleMouse(e) {
        // Coalesce rapid mouse events into a single rAF update
        const cx = e.clientX, cy = e.clientY;
        if (_mouseRaf) return;
        _mouseRaf = 1;
        mouseNorm[0] = cx / window.innerWidth;
        mouseNorm[1] = cy / window.innerHeight;
        _idleFrameCount = 0;  // ★ 鼠标移动时立即恢复全帧率
        // Reset flag in microtask (faster than rAF, but coalesces within same event burst)
        Promise.resolve().then(() => { _mouseRaf = 0; });
    }

    // ── Blob management ────────────────────────────────────────

    function pushBlobsToRenderer() {
        for (let i = 0; i < 3; i++) {
            const b = blobCurrent[i];
            const c = activeBlobColors[i];
            // Keep blobs visible in dark mode (65% opacity) instead of aggressively dimming
            const eff_opacity = b.o * (1 - darkMode * 0.35);

            if (_backend === 'webgpu' && gpu) {
                gpu.set_blob(i, b.x, b.y, b.s, eff_opacity, c[0], c[1], c[2]);
            } else if (_backend === 'webgl' && webglRenderer) {
                webglRenderer.setBlob(i, b.x, b.y, b.s, eff_opacity, c[0], c[1], c[2]);
            }
        }
    }

    // ── Render loop ────────────────────────────────────────────

    // Exponential decay rate (per second) — lower = slower, more graceful
    const BLOB_DECAY_RATE = 1.6;   // ~2.2s to reach 95% of target
    const DARK_DECAY_RATE = 2.5;   // ~1.2s for dark-mode crossfade
    let lastFrameTime = 0;
    let _blobsConverged = false;
    let _darkConverged = false;

    // ── Throttle: reduce GPU work during user input to lower INP ──
    let _inputActive = false;
    let _inputTimer = 0;
    let _skipCount = 0;
    let _idleFrameCount = 0;

    function _onInputStart() {
        _inputActive = true;
        _skipCount = 0;
        clearTimeout(_inputTimer);
        _inputTimer = setTimeout(() => { _inputActive = false; }, 400);
    }

    // Listen for user interactions that benefit from lower GPU overhead
    function _hookInputThrottle() {
        const events = ['pointerdown', 'keydown', 'focusin'];
        events.forEach(evt => {
            document.addEventListener(evt, _onInputStart, { passive: true, capture: true });
        });
    }
    // Hook after DOM ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _hookInputThrottle);
    } else {
        _hookInputThrottle();
    }

    function loop() {
        if (!_ready) return;

        // Skip rendering when tab is not visible — save CPU/GPU
        if (document.hidden) {
            animFrame = requestAnimationFrame(loop);
            return;
        }

        // During user input: render every 3rd frame (~20fps)
        // Uses setTimeout instead of rAF to avoid blocking the compositor thread
        if (_inputActive) {
            _skipCount++;
            if (_skipCount % 3 !== 0) {
                animFrame = requestAnimationFrame(loop);
                return;
            }
        }

        const now = performance.now() * 0.001;
        const time = now - startTime;
        const dt = lastFrameTime ? Math.min(now - lastFrameTime, 0.05) : 0.016;
        lastFrameTime = now;

        // Delta-time driven exponential ease (frame-rate independent)
        const blobAlpha = 1 - Math.exp(-BLOB_DECAY_RATE * dt);
        const darkAlpha = 1 - Math.exp(-DARK_DECAY_RATE * dt);

        // Smooth dark-mode transition — skip when converged
        if (!_darkConverged) {
            if (Math.abs(darkMode - darkModeTarget) > 0.001) {
                darkMode += (darkModeTarget - darkMode) * darkAlpha;
            } else {
                darkMode = darkModeTarget;
                _darkConverged = true;
            }
        }

        // Interpolate blobs toward target — skip when converged
        if (!_blobsConverged) {
            let maxDelta = 0;
            for (let i = 0; i < 3; i++) {
                const dx = blobTarget[i].x - blobCurrent[i].x;
                const dy = blobTarget[i].y - blobCurrent[i].y;
                const ds = blobTarget[i].s - blobCurrent[i].s;
                const do_ = blobTarget[i].o - blobCurrent[i].o;
                blobCurrent[i].x += dx * blobAlpha;
                blobCurrent[i].y += dy * blobAlpha;
                blobCurrent[i].s += ds * blobAlpha;
                blobCurrent[i].o += do_ * blobAlpha;
                maxDelta = Math.max(maxDelta, Math.abs(dx), Math.abs(dy), Math.abs(ds), Math.abs(do_));
            }
            if (maxDelta < 0.0005) _blobsConverged = true;
        }

        // Only push blob data to GPU when interpolation is active
        const needBlobPush = !_blobsConverged || !_darkConverged;

        // ★ 空闲节流：当 blob 和暗色模式都收敛且无音频时，降至 ~15fps
        const isIdle = _blobsConverged && _darkConverged && audioLevel < 0.01;
        if (isIdle) {
            _idleFrameCount = (_idleFrameCount || 0) + 1;
            if (_idleFrameCount % 4 !== 0) {
                animFrame = requestAnimationFrame(loop);
                return;
            }
        } else {
            _idleFrameCount = 0;
        }

        if (_backend === 'webgpu' && gpu) {
            try {
                gpu.set_time(time);
                gpu.set_mouse(mouseNorm[0], mouseNorm[1]);
                gpu.set_audio_level(audioLevel);
                if (needBlobPush) {
                    gpu.set_dark_mode(darkMode);
                    pushBlobsToRenderer();
                }
                gpu.render();
            } catch (e) {
                // WebGPU device lost — fallback to WebGL
                console.warn('[NeuronGPU] WebGPU render error, falling back to WebGL:', e.message || e);
                gpu = null;
                _backend = 'none';
                // Attempt WebGL fallback
                if (tryWebGL()) {
                    _backend = 'webgl';
                    pushBlobsToRenderer();
                    console.log('[NeuronGPU] ✓ Recovered: WebGL fallback active');
                } else {
                    console.error('[NeuronGPU] Both WebGPU and WebGL failed');
                    activateStatic();
                }
            }
        } else if (_backend === 'webgl' && webglRenderer) {
            // Check for WebGL context loss
            if (webglRenderer._gl && webglRenderer._gl.isContextLost && webglRenderer._gl.isContextLost()) {
                // Context lost — skip this frame, browser will fire webglcontextrestored
            } else {
                webglRenderer.setMouse(mouseNorm[0], mouseNorm[1]);
                webglRenderer.setAudioLevel(audioLevel);
                if (needBlobPush) {
                    webglRenderer.setDarkMode(darkMode);
                    pushBlobsToRenderer();
                } else {
                    // ★ Fix: Still update dark mode even when blobs are converged
                    webglRenderer.setDarkMode(darkMode);
                }
                webglRenderer.render();
            }
        }

        animFrame = requestAnimationFrame(loop);
    }

    // ── Public API ─────────────────────────────────────────────

    // FPS display removed

    return {
        init,

        get ready()    { return _ready; },
        get fallback() { return _fallback; },
        get backend()  { return _backend; },

        /** Morph blobs to the target page layout. */
        morphBlobsForPage(pageName) {
            if (_fallback) return;
            const conf = BLOB_CONFIGS[pageName] || BLOB_CONFIGS.blog;
            for (let i = 0; i < 3; i++) {
                blobTarget[i] = { ...conf[i] };
            }
            _blobsConverged = false; // re-enable interpolation
            // Cancel input throttle — page switch needs full framerate for smooth blob morph
            _inputActive = false;
            clearTimeout(_inputTimer);
        },

        /** Smoothly transition between light / dark background. */
        setDarkMode(dark) {
            darkModeTarget = dark ? 1 : 0;
            _darkConverged = false; // re-enable interpolation
        },

        /** Feed current audio frequency energy (0..1). */
        setAudioLevel(v) {
            audioLevel = v;
        },

        /** Pause the render loop — canvas stays visible (frozen last frame). */
        pause() {
            if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
            // ★ 不再隐藏 canvas —— 保留最后一帧可见，模态框下仍能看到光球
        },

        /** Resume after pause — restart render loop. */
        resume() {
            if (_ready && !animFrame) animFrame = requestAnimationFrame(loop);
        },

        /** Tear down. */
        destroy() {
            if (animFrame) cancelAnimationFrame(animFrame);
            window.removeEventListener('resize', handleResize);
            document.removeEventListener('mousemove', handleMouse);
            _ready = false;

            if (_backend === 'webgpu') gpu = null;
            if (_backend === 'webgl' && webglRenderer) {
                webglRenderer.destroy();
                webglRenderer = null;
            }
            _backend = 'none';
        },
        /** Switch between WebGPU and WebGL backends */
        switchBackend(backend) {
            if (!_ready) return Promise.reject(new Error('Not initialized'));
            if (backend === 'webgpu') {
                if (_backend === 'webgpu') return Promise.resolve('webgpu');
                // Remove existing canvas to avoid conflicts when switching renderers
                const oldCanvas = document.getElementById('neuron-gpu-canvas');
                if (oldCanvas) oldCanvas.remove();
                canvas = null;
                _backend = 'none';
                gpu = null;
                return tryWebGPU().then(success => {
                    if (!success) throw new Error('WebGPU unavailable');
                    return 'webgpu';
                });
            } else if (backend === 'webgl') {
                if (_backend === 'webgl') return Promise.resolve('webgl');
                // Cancel current render loop to avoid race conditions
                if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
                if (gpu) { gpu = null; }
                _backend = 'none';
                _blobsConverged = false;
                _darkConverged = false;
                const success = tryWebGL();
                if (!success) return Promise.resolve('none');
                hideCSSBlobs();
                pushBlobsToRenderer();
                _ready = true;
                animFrame = requestAnimationFrame(loop);
                return Promise.resolve('webgl');
            }
            return Promise.reject(new Error('Unknown backend: ' + backend));
        },
    };
})();

// ── Auto-init after DOM ready ──
(function _autoInit() {
    const go = () => {
        // Wait for NeuronWebGLRenderer to be defined (comes later in bundle)
        const tryInit = () => {
            if (window.NeuronGPUBridge && window.NeuronWebGLRenderer) {
                NeuronGPUBridge.init().catch(e => {
                    console.warn('[NeuronGPU] Auto-init error:', e);
                });
            } else {
                setTimeout(tryInit, 10);
            }
        };
        tryInit();
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', go);
    } else {
        go();
    }
})();
/**
 * webgl-fallback.js — WebGL Fallback Renderer
 *
 * Pure-JS WebGL2/WebGL1 renderer that replicates the Rust/WebGPU
 * shader (metaball blobs, mica dark-mode, breathing, audio-reactive).
 * Used when WebGPU or the Rust WASM module is unavailable.
 *
 * Single full-screen triangle, all computation in fragment shader.
 */

window.NeuronWebGLRenderer = (() => {
    'use strict';

    let gl = null;
    let program = null;
    let canvas = null;
    let animFrame = null;
    let startTime = 0;
    let _ready = false;

    // ── Uniform locations ──
    const loc = {};

    // ── State mirrors (same as gpu-bridge) ──
    let darkMode = 0;
    let audioLevel = 0;
    let mouseNorm = [0.5, 0.5];
    const blobs = [
        { x: 0.5, y: 0.5, s: 1.0, o: 0.0, r: 1, g: 1, b: 1 },
        { x: 0.5, y: 0.5, s: 1.0, o: 0.0, r: 1, g: 1, b: 1 },
        { x: 0.5, y: 0.5, s: 1.0, o: 0.0, r: 1, g: 1, b: 1 },
    ];

    // ── Shaders ──

    const VERT_SRC = `
        attribute vec2 a_pos;
        void main() {
            gl_Position = vec4(a_pos, 0.0, 1.0);
        }
    `;

    // Fragment shader — port of the WGSL neuron-bg shader
    const FRAG_SRC = `
        precision highp float;

        uniform vec2 u_resolution;
        uniform float u_time;
        uniform float u_dark_mode;
        uniform vec2 u_mouse;
        uniform float u_audio_level;

        // Blob data: [x, y, scale, opacity, r, g, b, _]
        uniform vec4 u_blob_pos[3];   // xy = position, z = scale, w = opacity
        uniform vec3 u_blob_color[3]; // rgb

        // Soft inverse-square metaball field
        float blob_field(vec2 p, vec2 centre, float radius) {
            float d2 = dot(p - centre, p - centre);
            float r2 = radius * radius;
            return r2 / (d2 + r2 * 0.08);
        }

        void main() {
            vec2 px = gl_FragCoord.xy;
            vec2 uv = px / u_resolution;
            // Flip Y — WebGL's gl_FragCoord.y is bottom-up
            uv.y = 1.0 - uv.y;
            px.y = u_resolution.y - px.y;

            vec3 colour = vec3(0.0);
            float alpha = 0.0;

            // 1. Metaball blobs
            for (int i = 0; i < 3; i++) {
                vec2 centre = u_blob_pos[i].xy * u_resolution;
                float base_r = u_blob_pos[i].z * min(u_resolution.x, u_resolution.y) * 0.35;
                float opacity = u_blob_pos[i].w;

                if (opacity < 0.001) continue;

                // Breathing — visible drift + scale pulse
                float phase = u_time * 0.13 + float(i) * 2.094;
                float bx = sin(phase) * base_r * 0.14;
                float by = cos(phase * 0.57 + 1.0) * base_r * 0.12;
                float bs = 1.0 + sin(phase * 0.79) * 0.09;

                // Audio-reactive pulse
                float ap = 1.0 + u_audio_level * 0.18;

                vec2 c = centre + vec2(bx, by);
                float r = base_r * bs * ap;

                float f = blob_field(px, c, r);
                float intensity = smoothstep(0.12, 0.55, f) * opacity;
                float bloom = smoothstep(0.06, 0.30, f) * u_audio_level * 0.25 * opacity;

                colour += u_blob_color[i] * (intensity + bloom);
                alpha = max(alpha, intensity + bloom);
            }

            // 2. Dark-mode mica gradient
            if (u_dark_mode > 0.01) {
                vec3 mica = vec3(0.0);

                float d1 = distance(uv, vec2(0.25, 0.20));
                mica += vec3(0.94, 0.62, 0.48) * exp(-d1 * d1 * 3.0) * 0.09;

                float d2 = distance(uv, vec2(0.80, 0.45));
                mica += vec3(0.36, 0.75, 0.74) * exp(-d2 * d2 * 3.5) * 0.07;

                float d3 = distance(uv, vec2(0.30, 0.82));
                mica += vec3(0.29, 0.56, 0.85) * exp(-d3 * d3 * 3.0) * 0.06;

                float dm = u_dark_mode;
                // Lightly tint blobs and add subtle mica ambient (keep saturation)
                colour = colour * (1.0 - dm * 0.18) + mica * dm * 0.45;
                alpha = max(alpha, max(max(mica.r, mica.g), mica.b) * 2.5 * dm);
            }

            // 3. Mouse proximity ambient glow — wide, visible halo
            vec2 mouse_px = u_mouse * u_resolution;
            // Flip mouse Y to match
            mouse_px.y = u_resolution.y - mouse_px.y;
            float mouse_d = distance(px, mouse_px);
            float mouse_glow = exp(-mouse_d * mouse_d / (320.0 * 320.0)) * 0.14;
            if (mouse_glow > 0.001) {
                vec3 glow_col = u_dark_mode > 0.5
                    ? vec3(0.75, 0.80, 0.88)
                    : vec3(0.95, 0.55, 0.40);
                colour += glow_col * mouse_glow;
                alpha = max(alpha, mouse_glow);
            }

            // Output (premultiplied alpha)
            float a = clamp(alpha, 0.0, 1.0);
            gl_FragColor = vec4(colour * a, a);
        }
    `;

    // ── Helpers ──

    function compileShader(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            console.error('[WebGL] Shader compile:', gl.getShaderInfoLog(s));
            gl.deleteShader(s);
            return null;
        }
        return s;
    }

    function createProgram(vSrc, fSrc) {
        const v = compileShader(gl.VERTEX_SHADER, vSrc);
        const f = compileShader(gl.FRAGMENT_SHADER, fSrc);
        if (!v || !f) return null;
        const p = gl.createProgram();
        gl.attachShader(p, v);
        gl.attachShader(p, f);
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            console.error('[WebGL] Link:', gl.getProgramInfoLog(p));
            return null;
        }
        // Detach & delete shaders after linking
        gl.detachShader(p, v);
        gl.detachShader(p, f);
        gl.deleteShader(v);
        gl.deleteShader(f);
        return p;
    }

    // ── Public API ──

    function init(canvasEl) {
        canvas = canvasEl;

        // Request Display P3 color space when available for wider gamut
        // preserveDrawingBuffer: true prevents the compositor from reading a cleared
        // buffer during GSAP layer recomposition (page switch animations)
        // Try with minimal options first to maximize compatibility
        const ctxOpts = { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true };
        const ctxOptsP3 = { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true, colorSpace: 'display-p3' };

        // Try WebGL2 first (basic, then with P3), then WebGL1
        gl = canvas.getContext('webgl2', ctxOpts);
        if (!gl) gl = canvas.getContext('webgl2', ctxOptsP3);
        if (!gl) {
            gl = canvas.getContext('webgl', ctxOpts);
            if (!gl) gl = canvas.getContext('webgl', ctxOptsP3);
        }
        if (!gl) {
            console.warn('[WebGL] No WebGL support');
            return false;
        }

        program = createProgram(VERT_SRC, FRAG_SRC);
        if (!program) return false;

        // Full-screen triangle (over-sized to cover clip space)
        const verts = new Float32Array([-1, -1, 3, -1, -1, 3]);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

        const aPos = gl.getAttribLocation(program, 'a_pos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        gl.useProgram(program);

        // Cache uniform locations
        loc.resolution = gl.getUniformLocation(program, 'u_resolution');
        loc.time = gl.getUniformLocation(program, 'u_time');
        loc.dark_mode = gl.getUniformLocation(program, 'u_dark_mode');
        loc.mouse = gl.getUniformLocation(program, 'u_mouse');
        loc.audio_level = gl.getUniformLocation(program, 'u_audio_level');
        for (let i = 0; i < 3; i++) {
            loc[`blob_pos_${i}`] = gl.getUniformLocation(program, `u_blob_pos[${i}]`);
            loc[`blob_color_${i}`] = gl.getUniformLocation(program, `u_blob_color[${i}]`);
        }

        // Blending for premultiplied alpha compositing
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        _ready = true;
        startTime = performance.now() * 0.001;

        console.log('[WebGL] ✓ Fallback renderer active');
        return true;
    }

    function resize(w, h) {
        if (!canvas) return;
        canvas.width = w;
        canvas.height = h;
        if (gl) gl.viewport(0, 0, w, h);
    }

    function render() {
        if (!_ready || !gl) return;

        // Clear to fully transparent — required with preserveDrawingBuffer:true
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        const time = performance.now() * 0.001 - startTime;

        gl.uniform2f(loc.resolution, canvas.width, canvas.height);
        gl.uniform1f(loc.time, time);
        gl.uniform1f(loc.dark_mode, darkMode);
        gl.uniform2f(loc.mouse, mouseNorm[0], mouseNorm[1]);
        gl.uniform1f(loc.audio_level, audioLevel);

        for (let i = 0; i < 3; i++) {
            const b = blobs[i];
            gl.uniform4f(loc[`blob_pos_${i}`], b.x, b.y, b.s, b.o);
            gl.uniform3f(loc[`blob_color_${i}`], b.r, b.g, b.b);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function destroy() {
        if (program && gl) {
            gl.deleteProgram(program);
            program = null;
        }
        gl = null;
        _ready = false;
    }

    return {
        init,
        resize,
        render,
        destroy,

        get ready() { return _ready; },
        get _gl() { return gl; },

        setDarkMode(v) { darkMode = v; },
        setAudioLevel(v) { audioLevel = v; },
        setMouse(x, y) { mouseNorm = [x, y]; },

        setBlob(idx, x, y, s, o, r, g, b) {
            if (idx < 3) {
                blobs[idx] = { x, y, s, o, r, g, b };
            }
        },
    };
})();
/**
 * graphql-client.js — Lightweight GraphQL Client with urql-style caching
 *
 * Features:
 * - Document caching (normalized by query + variables)
 * - Deduplication of in-flight requests
 * - Automatic cache invalidation on mutations
 * - TTL-based expiry
 * - Stale-while-revalidate pattern
 * - SSE subscription support (for live data)
 */

window.__gqlClient = (() => {
    'use strict';

    const ENDPOINT = (window.API_BASE || '') + '/graphql';
    const DEFAULT_TTL = 30_000;       // 30s cache TTL
    const STALE_TTL   = 120_000;      // 2min — stale data served while revalidating

    // ── Cache store ──
    const cache = new Map();          // key → { data, timestamp, promise? }
    const inflight = new Map();       // key → Promise (dedup)

    function cacheKey(query, variables) {
        return JSON.stringify({ q: query.replace(/\s+/g, ' ').trim(), v: variables || {} });
    }

    // ── Core fetch ──

    async function rawFetch(query, variables, options = {}) {
        const headers = { 'Content-Type': 'application/json' };
        const token = localStorage.getItem('token');
        if (token) headers['Authorization'] = 'Bearer ' + token;

        const res = await fetch(ENDPOINT, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                query,
                variables: variables || {},
                operationName: options.operationName || undefined,
            }),
            signal: options.signal,
        });

        if (!res.ok) {
            throw new Error(`GraphQL HTTP ${res.status}`);
        }

        const json = await res.json();
        if (json.errors && json.errors.length > 0) {
            const err = new Error(json.errors[0].message);
            err.graphQLErrors = json.errors;
            err.data = json.data;
            throw err;
        }

        return json.data;
    }

    // ── Query with caching ──

    async function query(gql, variables, options = {}) {
        const key = cacheKey(gql, variables);
        const ttl = options.ttl ?? DEFAULT_TTL;
        const now = Date.now();

        // 1. Check cache
        const cached = cache.get(key);
        if (cached) {
            const age = now - cached.timestamp;

            // Fresh — return immediately
            if (age < ttl) {
                return cached.data;
            }

            // Stale but usable — serve stale, revalidate in background
            if (age < STALE_TTL && !options.forceRefresh) {
                // Background revalidate (don't await)
                revalidate(key, gql, variables);
                return cached.data;
            }
        }

        // 2. Deduplicate in-flight
        if (inflight.has(key)) {
            return inflight.get(key);
        }

        // 3. Fetch
        const promise = rawFetch(gql, variables, options)
            .then(data => {
                cache.set(key, { data, timestamp: Date.now() });
                inflight.delete(key);
                return data;
            })
            .catch(err => {
                inflight.delete(key);
                // If stale data exists, return it on error
                if (cached) {
                    console.warn('[GQL] Fetch failed, serving stale:', err.message);
                    return cached.data;
                }
                throw err;
            });

        inflight.set(key, promise);
        return promise;
    }

    async function revalidate(key, gql, variables) {
        try {
            const data = await rawFetch(gql, variables);
            cache.set(key, { data, timestamp: Date.now() });
        } catch {
            // Silent — stale data already served
        }
    }

    // ── Mutation (always bypasses cache, invalidates related queries) ──

    async function mutate(gql, variables, options = {}) {
        const data = await rawFetch(gql, variables, options);

        // Invalidate matching cache entries
        if (options.invalidate) {
            const patterns = Array.isArray(options.invalidate) ? options.invalidate : [options.invalidate];
            for (const [key] of cache) {
                for (const pattern of patterns) {
                    if (key.includes(pattern)) {
                        cache.delete(key);
                        break;
                    }
                }
            }
        } else {
            // By default, clear all query cache on mutation
            cache.clear();
        }

        return data;
    }

    // ── Convenience helpers ──

    // Pre-built queries matching the Go GraphQL schema
    const QUERIES = {
        posts: `{ posts(category: $category, limit: $limit, offset: $offset) { id content author_id category media likes created_at author_name avatar_url } }`,
        post: `{ post(id: $id) { id content author_id category media likes created_at author_name avatar_url } }`,
        comments: `{ comments(postId: $postId) { id content author_id created_at author_name avatar_url } }`,
        categories: `{ categories }`,
        categoryStats: `{ categoryStats { category count } }`,
        articles: `{ articles(category: $category, limit: $limit, offset: $offset) { id title summary content category cover_url author_id likes views created_at author_name } }`,
        me: `{ me { id username student_id avatar_url role } }`,
        systemStats: `{ systemStats }`,
        notifications: `{ notifications { id type message is_read created_at } }`,
        unreadCount: `{ unreadCount }`,
    };

    const MUTATIONS = {
        likePost: `mutation { likePost(id: $id) { id likes } }`,
        markNotificationsRead: `mutation { markNotificationsRead { success } }`,
    };

    // ── High-level API ──

    return {
        query,
        mutate,
        rawFetch,
        cache,

        /** Clear all cached data */
        clearCache() { cache.clear(); },

        /** Invalidate specific patterns */
        invalidate(...patterns) {
            for (const [key] of cache) {
                for (const p of patterns) {
                    if (key.includes(p)) { cache.delete(key); break; }
                }
            }
        },

        // ── Typed query helpers ──

        async getPosts(category = 'wall', limit = 20, offset = 0) {
            return query(QUERIES.posts, { category, limit, offset });
        },

        async getPost(id) {
            return query(QUERIES.post, { id });
        },

        async getComments(postId) {
            return query(QUERIES.comments, { postId }, { ttl: 10_000 });
        },

        async getCategories() {
            return query(QUERIES.categories, {}, { ttl: 60_000 });
        },

        async getCategoryStats() {
            return query(QUERIES.categoryStats, {}, { ttl: 60_000 });
        },

        async getArticles(category = '', limit = 20, offset = 0) {
            return query(QUERIES.articles, { category, limit, offset });
        },

        async getMe() {
            return query(QUERIES.me, {}, { ttl: 300_000 });
        },

        async getSystemStats() {
            return query(QUERIES.systemStats, {}, { ttl: 2_000 });
        },

        async getNotifications() {
            return query(QUERIES.notifications, {}, { ttl: 15_000 });
        },

        async getUnreadCount() {
            return query(QUERIES.unreadCount, {}, { ttl: 10_000 });
        },

        async likePost(id) {
            return mutate(MUTATIONS.likePost, { id }, { invalidate: ['posts'] });
        },

        async markNotificationsRead() {
            return mutate(MUTATIONS.markNotificationsRead, {}, { invalidate: ['notifications', 'unreadCount'] });
        },

        // ── Debug info ──
        get cacheSize() { return cache.size; },
        get QUERIES() { return QUERIES; },
        get MUTATIONS() { return MUTATIONS; },
    };
})();

console.log('[GQL] ✓ GraphQL client ready — urql-style caching enabled');

// ========================================
// Zectrix 页面处理器
// ========================================
    // ── Zectrix 三栏布局 — 完整 API 实现 ──
    ;(function() {
    const API_BASE = '/api/zectrix';
    const zx = {
        apiKey: localStorage.getItem('zectrix_api_key') || '',
        devices: [],
        todos: [],
        selectedDevice: null,
        bindToken: null,
        selectedImages: [],
        filter: 'all',
        connected: false
    };

    // ── 工具函数 ──
    function apiHeaders() {
        return {
            'Content-Type': 'application/json',
            'X-API-Key': zx.apiKey
        };
    }

    async function apiGet(path) {
        const res = await fetch(API_BASE + path, { headers: apiHeaders() });
        if (res.status === 401 || res.status === 403) {
            updateStatus('未连接', 'offline', 'API Key 无效');
            zx.connected = false;
            return null;
        }
        if (!res.ok) throw new Error(res.status);
        return res.json();
    }

    async function apiPost(path, body) {
        const res = await fetch(API_BASE + path, {
            method: 'POST',
            headers: apiHeaders(),
            body: JSON.stringify(body)
        });
        if (res.status === 401 || res.status === 403) { updateStatus('未连接', 'offline', 'API Key 无效'); return null; }
        if (!res.ok) throw new Error(res.status);
        return res.json();
    }

    async function apiPut(path, body) {
        const res = await fetch(API_BASE + path, {
            method: 'PUT',
            headers: apiHeaders(),
            body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(res.status);
        return true;
    }

    async function apiDel(path) {
        const res = await fetch(API_BASE + path, { method: 'DELETE', headers: apiHeaders() });
        if (!res.ok) throw new Error(res.status);
        return true;
    }

    function toast(msg) {
        if (window.showToast) showToast(msg);
        else alert(msg);
    }

    // ── 连接状态更新 ──
    function updateStatus(text, cls, subtext) {
        const dot = document.getElementById('zectrix-status-dot');
        const txt = document.getElementById('zectrix-status-text');
        if (dot) dot.className = 'zectrix-status-dot ' + (cls || 'offline');
        if (txt) txt.textContent = subtext ? (text + ' · ' + subtext) : text;
    }

    // ── 设备列表渲染 ──
    function renderDevices() {
        const list = document.getElementById('zectrix-devices');
        const empty = document.getElementById('zectrix-devices-empty');
        const pushSel = document.getElementById('zectrix-push-device');
        if (!list) return;
        list.innerHTML = '';
        if (!zx.devices || zx.devices.length === 0) {
            if (empty) empty.style.display = '';
            if (pushSel) pushSel.innerHTML = '<option>无可用设备</option>';
            return;
        }
        if (empty) empty.style.display = 'none';
        zx.devices.forEach(dev => {
            const div = document.createElement('div');
            div.className = 'zectrix-device-card' + (zx.selectedDevice === dev.id ? ' selected' : '');
            div.dataset.id = dev.id;
            div.innerHTML = `<div class="zectrix-device-alias">${dev.alias || dev.id}</div><div class="zectrix-device-id">${dev.id}</div><div class="zectrix-device-board">${dev.board || ''}</div>`;
            div.addEventListener('click', () => selectDevice(dev.id));
            list.appendChild(div);
        });
        if (pushSel) {
            pushSel.innerHTML = '';
            zx.devices.forEach(dev => {
                const opt = document.createElement('option');
                opt.value = dev.id;
                opt.textContent = dev.alias || dev.id;
                pushSel.appendChild(opt);
            });
        }
    }

    function selectDevice(id) {
        zx.selectedDevice = id;
        document.querySelectorAll('.zectrix-device-card').forEach(c => c.classList.toggle('selected', c.dataset.id === id));
    }

    // ── 待办列表渲染 ──
    function renderTodos() {
        const list = document.getElementById('zectrix-todos');
        const empty = document.getElementById('zectrix-todos-empty');
        if (!list) return;
        list.innerHTML = '';
        const filtered = zx.todos.filter(t => {
            if (zx.filter === 'all') return true;
            if (zx.filter === '0') return t.state === 0;
            if (zx.filter === '1') return t.state === 1;
            return true;
        });
        if (filtered.length === 0) {
            if (empty) empty.style.display = '';
            return;
        }
        if (empty) empty.style.display = 'none';
        filtered.forEach(todo => {
            const item = document.createElement('div');
            item.className = 'zectrix-todo-item' + (todo.state === 1 ? ' completed' : '');
            item.dataset.id = todo.id;
            item.innerHTML = `
                <div class="zectrix-todo-checkbox" data-action="toggle" title="${todo.state === 1 ? '标记未完成' : '标记完成'}"></div>
                <div class="zectrix-todo-body">
                    <div class="zectrix-todo-title">${todo.content}</div>
                    <div class="zectrix-todo-meta">
                        <span>📅 ${todo.date || new Date().toLocaleDateString()}</span>
                        ${todo.priority ? `<span class="zectrix-todo-priority ${todo.priority}">⬤ ${todo.priority === 'high' ? '高' : todo.priority === 'low' ? '低' : '中'}</span>` : ''}
                        ${todo.device_alias ? `<span>📱 ${todo.device_alias}</span>` : ''}
                    </div>
                </div>
                <button class="zectrix-todo-delete" data-action="delete" title="删除">✕</button>
            `;
            list.appendChild(item);
        });
    }

    // ── 刷新设备列表 ──
    async function loadDevices() {
        if (!zx.apiKey) return;
        try {
            const data = await apiGet('/devices');
            if (!data) return;
            zx.devices = data.devices || data || [];
            if (zx.devices.length > 0 && !zx.selectedDevice) {
                zx.selectedDevice = zx.devices[0].id;
            }
            renderDevices();
            updateStatus('已连接', 'online', zx.devices.length + ' 台设备');
        } catch(e) { toast('加载设备失败'); }
    }

    // ── 加载待办列表 ──
    async function loadTodos() {
        if (!zx.apiKey) return;
        try {
            const data = await apiGet('/todos');
            if (!data) return;
            zx.todos = data.todos || data || [];
            renderTodos();
        } catch(e) { toast('加载待办失败'); }
    }

    // ── 连接按钮 ──
    const connectBtn = document.getElementById('zectrix-connect-btn');
    if (connectBtn) {
        connectBtn.addEventListener('click', async () => {
            const key = document.getElementById('zectrix-apikey')?.value.trim();
            if (!key) { toast('请输入 API Key'); return; }
            zx.apiKey = key;
            localStorage.setItem('zectrix_api_key', key);
            connectBtn.textContent = '连接中…';
            updateStatus('连接中…', 'offline');
            try {
                const data = await apiGet('/devices');
                if (!data) { connectBtn.textContent = '连接'; return; }
                zx.connected = true;
                zx.devices = data.devices || data || [];
                if (zx.devices.length > 0) zx.selectedDevice = zx.devices[0].id;
                renderDevices();
                await loadTodos();
                updateStatus('已连接', 'online', zx.devices.length + ' 台设备');
                connectBtn.textContent = '已连接';
                const showBindBtnTop = document.getElementById('zectrix-show-bind-btn-top');
                if (showBindBtnTop) showBindBtnTop.style.display = '';
                setTimeout(() => connectBtn.textContent = '连接', 2000);
            } catch(e) {
                toast('连接失败，请检查 API Key');
                connectBtn.textContent = '连接';
                updateStatus('未连接', 'offline');
                const showBindBtnTop2 = document.getElementById('zectrix-show-bind-btn-top');
                if (showBindBtnTop2) showBindBtnTop2.style.display = 'none';
            }
        });
    }

    // ── 刷新设备 ──
    const refreshBtn = document.getElementById('zectrix-refresh-devices');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
            if (!zx.apiKey) { toast('请先输入 API Key'); return; }
            refreshBtn.style.opacity = '0.6';
            loadDevices().finally(() => refreshBtn.style.opacity = '1');
        });
    }

    // ── 绑定设备（弹窗模式） ──
    const bindModal = document.getElementById('zectrix-bind-modal');
    const bindModalClose = document.getElementById('zectrix-bind-modal-close');
    const bindCanvas = document.getElementById('zectrix-bind-canvas');

    function openBindModal() {
        if (!zx.apiKey) { toast('请先连接 API'); return; }
        if (!bindModal) return;
        bindModal.classList.add('is-open');
        // 清空旧 canvas 内容，重新生成
        if (bindCanvas) bindCanvas.innerHTML = '';
        fetchBindToken();
        // 每 30 秒刷新 token
        if (zx._bindInterval) clearInterval(zx._bindInterval);
        zx._bindInterval = setInterval(fetchBindToken, 30000);
    }

    function closeBindModal() {
        if (!bindModal) return;
        bindModal.classList.remove('is-open');
        if (zx._bindInterval) { clearInterval(zx._bindInterval); zx._bindInterval = null; }
    }

    async function fetchBindToken() {
        try {
            const data = await apiGet('/bind');
            if (!data) return;
            zx.bindToken = data.token || data.bind_token || data.qr_token;
            if (zx.bindToken && window.QRCode && bindCanvas) {
                bindCanvas.innerHTML = '';
                new QRCode(bindCanvas, { text: zx.bindToken, width: 200, height: 200 });
            } else if (zx.bindToken && bindCanvas) {
                bindCanvas.innerHTML = '';
                const div = document.createElement('div');
                div.style.cssText = 'word-break:break-all;font-size:12px;color:var(--text-secondary);padding:.5rem;text-align:center';
                div.textContent = zx.bindToken;
                bindCanvas.appendChild(div);
            }
        } catch(e) { toast('获取绑定码失败'); }
    }

    // 新增 topbar 绑定按钮
    const showBindBtnTop = document.getElementById('zectrix-show-bind-btn-top');
    if (showBindBtnTop) showBindBtnTop.addEventListener('click', openBindModal);

    // 旧的列内绑定按钮也保留（弹窗模式）
    const showBindBtn = document.getElementById('zectrix-show-bind-btn');
    if (showBindBtn) showBindBtn.addEventListener('click', openBindModal);

    // 弹窗关闭
    if (bindModalClose) bindModalClose.addEventListener('click', closeBindModal);
    if (bindModal) {
        bindModal.addEventListener('click', (e) => {
            if (e.target === bindModal) closeBindModal();
        });
    }

    // ── 新建待办 ──
    const todoAddBtn = document.getElementById('zectrix-todo-add');
    const todoInputRow = document.getElementById('zectrix-todo-form-container');
    const todoInput = document.getElementById('zectrix-todo-input');

    if (todoAddBtn) {
        todoAddBtn.addEventListener('click', () => {
            if (!zx.apiKey) { toast('请先连接 API'); return; }
            if (todoInputRow) {
                const shown = todoInputRow.style.display !== 'none';
                if (shown) {
                    // 提交
                    submitTodo();
                } else {
                    todoInputRow.style.display = '';
                    todoInput?.focus();
                }
            }
        });
    }

    if (todoInput) {
        todoInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') submitTodo();
        });
    }

    async function submitTodo() {
        const input = document.getElementById('zectrix-todo-input');
        const text = input?.value.trim();
        if (!text) return;
        try {
            const data = await apiPost('/todos', { content: text, state: 0 });
            if (!data) return;
            const todo = data.todo || data;
            zx.todos.unshift(todo);
            renderTodos();
            if (input) input.value = '';
        } catch(e) { toast('创建待办失败'); }
    }

    // ── 待办筛选 ──
    document.querySelectorAll('.zectrix-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            zx.filter = btn.dataset.filter;
            document.querySelectorAll('.zectrix-filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderTodos();
        });
    });

    // ── 待办操作（事件代理） ──
    document.addEventListener('click', async (e) => {
        const toggle = e.target.closest('.zectrix-todo-checkbox[data-action="toggle"]');
        if (toggle) {
            const item = toggle.closest('.zectrix-todo-item');
            const id = item?.dataset.id;
            if (!id) return;
            const todo = zx.todos.find(t => String(t.id) === String(id));
            if (!todo) return;
            const newState = todo.state === 1 ? 0 : 1;
            try {
                await apiPut('/todos/' + id + '/state', { state: newState });
                todo.state = newState;
                renderTodos();
            } catch(e) { toast('更新失败'); }
        }
        const del = e.target.closest('.zectrix-todo-delete[data-action="delete"]');
        if (del) {
            const item = del.closest('.zectrix-todo-item');
            const id = item?.dataset.id;
            if (!id) return;
            try {
                await apiDel('/todos/' + id);
                zx.todos = zx.todos.filter(t => String(t.id) !== String(id));
                renderTodos();
            } catch(e) { toast('删除失败'); }
        }
    });

    // ── 图片选择 ──
    const imageInput = document.getElementById('zectrix-image-input');
    const imageHint = document.getElementById('zectrix-image-hint');
    const selectedFiles = document.getElementById('zectrix-selected-files');

    if (imageInput) {
        imageInput.addEventListener('change', () => {
            zx.selectedImages = Array.from(imageInput.files || []).slice(0, 5);
            if (selectedFiles) {
                selectedFiles.innerHTML = '';
                zx.selectedImages.forEach(f => {
                    const d = document.createElement('div');
                    d.className = 'zectrix-selected-file';
                    d.textContent = f.name + ' (' + (f.size/1024).toFixed(1) + 'KB)';
                    selectedFiles.appendChild(d);
                });
            }
            if (imageHint) imageHint.textContent = zx.selectedImages.length > 0
                ? '已选 ' + zx.selectedImages.length + ' 张图片'
                : '点击选择图片（≤2MB，最多5张）';
        });
    }

    // ── 推送图片 ──
    const pushImageBtn = document.getElementById('zectrix-push-image');
    if (pushImageBtn) {
        pushImageBtn.addEventListener('click', async () => {
            if (!zx.apiKey) { toast('请先连接 API'); return; }
            if (zx.selectedImages.length === 0) { toast('请先选择图片'); return; }
            const deviceId = document.getElementById('zectrix-push-device')?.value || zx.selectedDevice;
            if (!deviceId) { toast('请选择目标设备'); return; }
            const dither = document.getElementById('zectrix-dither')?.checked ? 1 : 0;
            const page = document.getElementById('zectrix-img-page')?.value;
            pushImageBtn.disabled = true;
            pushImageBtn.textContent = '推送中…';
            try {
                for (const file of zx.selectedImages) {
                    if (file.size > 2 * 1024 * 1024) { toast('图片 ' + file.name + ' 超过 2MB'); continue; }
                    const base64 = await fileToBase64(file);
                    await apiPost('/push/image', {
                        device_id: deviceId,
                        image: base64,
                        dither,
                        ...(page ? { page: parseInt(page) } : {})
                    });
                }
                toast('图片推送成功');
                zx.selectedImages = [];
                if (imageInput) imageInput.value = '';
                if (selectedFiles) selectedFiles.innerHTML = '';
                if (imageHint) imageHint.textContent = '点击选择图片（≤2MB，最多5张）';
            } catch(e) { toast('推送失败'); }
            finally { pushImageBtn.disabled = false; pushImageBtn.textContent = '推送图片'; }
        });
    }

    // ── 推送文本 ──
    const pushTextBtn = document.getElementById('zectrix-push-text');
    if (pushTextBtn) {
        pushTextBtn.addEventListener('click', async () => {
            if (!zx.apiKey) { toast('请先连接 API'); return; }
            const text = document.getElementById('zectrix-text-content')?.value.trim();
            if (!text) { toast('请输入文本内容'); return; }
            const deviceId = document.getElementById('zectrix-push-device')?.value || zx.selectedDevice;
            if (!deviceId) { toast('请选择目标设备'); return; }
            const fontSize = parseInt(document.getElementById('zectrix-font-size')?.value || '20');
            const page = document.getElementById('zectrix-text-page')?.value;
            pushTextBtn.disabled = true;
            pushTextBtn.textContent = '推送中…';
            try {
                await apiPost('/push/text', {
                    device_id: deviceId,
                    content: text,
                    font_size: fontSize,
                    ...(page ? { page: parseInt(page) } : {})
                });
                toast('文本推送成功');
            } catch(e) { toast('推送失败'); }
            finally { pushTextBtn.disabled = false; pushTextBtn.textContent = '推送文本'; }
        });
    }

    // ── 文件转 Base64 ──
    function fileToBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    // ── 自动初始化 ──
    if (zx.apiKey) {
        document.getElementById('zectrix-apikey').value = zx.apiKey;
        updateStatus('连接中…', 'offline');
        loadDevices();
        loadTodos();
    } else {
        updateStatus('未连接', 'offline', '输入 API Key');
    }

    })();
})();
