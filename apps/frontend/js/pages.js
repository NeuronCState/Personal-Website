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
        gsap.to(p, { opacity: 0, y: -12, scale: 0.95, duration: 0.2, ease: 'power2.in', force3D: true });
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
                gsap.to(p, { opacity: 0, y: -12, scale: 0.95, duration: 0.2, ease: 'power2.in', force3D: true });
                gsap.to(overlay, { opacity: 0, duration: 0.2, force3D: true, onComplete: () => overlay.remove() });
            } else { overlay.remove(); }
        }
    });

    if (typeof gsap !== 'undefined') {
        const panel = overlay.querySelector('.notif-panel');
        gsap.set(panel, { force3D: true });
        gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power2.out', force3D: true });
        gsap.fromTo(panel,
            { opacity: 0, y: -20, scale: 0.92 },
            { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(1.4)', delay: 0.05, force3D: true }
        );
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
        gsap.fromTo(overlay.querySelector('.profile-panel'),
            { opacity: 0, scale: 0.92, y: 20 },
            { opacity: 1, scale: 1, y: 0, duration: 0.4, ease: 'back.out(1.3)', force3D: true }
        );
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
        gsap.to(panel, { opacity: 0, scale: 0.92, y: 15, duration: 0.25, ease: 'power2.in', force3D: true });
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

// ========================================
// 页面切换功能
// ========================================

function switchPage(pageName) {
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

    // 资讯页: 加载 RSS 订阅内容
    if (pageName === 'news' && typeof newsOnPageShow === 'function') {
        newsOnPageShow();
    }
}

// ★ 页面切换后钩子 — 供 motion.js 的滑动/GSAP 切页调用
// switchPage 内部已含相同逻辑，此处仅供非 switchPage 路径（如手势滑动）触发
window._onPageSwitch = function (pageName) {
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

function switchAuthTab(tab, evt) {
    // 更新 Tab 按钮状态
    const tabBtns = document.querySelectorAll('.tab-btn');
    tabBtns.forEach(btn => btn.classList.remove('active'));
    
    // 高亮当前按钮
    const target = evt ? evt.currentTarget : tabBtns[tab === 'register' ? 1 : 0];
    if (target) target.classList.add('active');

    // 隐藏所有表单
    const authForms = document.querySelectorAll('.auth-form');
    authForms.forEach(form => form.classList.remove('active'));

    // 显示对应表单
    const targetForm = document.getElementById(`${tab}-form`);
    if (targetForm) {
        targetForm.classList.add('active');
    }
}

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

function selectOperation(operation) {
    // 如果已连接，执行操作
    if (teachSessionActive) {
        // 高亮当前按钮
        document.querySelectorAll('.toolbar-btn').forEach(b => b.classList.remove('active'));
        if (event && event.currentTarget) event.currentTarget.classList.add('active');
        executeTeachOperation(operation);
        return;
    }
    
    // 未连接时提示
    const resultDiv = document.getElementById('teach-result');
    const content = document.getElementById('result-content');
    hidePlaceholder();
    content.innerHTML = `
        <div class="query-error">
            <p>请先填写登录信息并点击「连接」按钮</p>
        </div>
    `;
    _showTeachResult(resultDiv);
}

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
        'schedule': '课表',
        'grades': '成绩',
        'courses': '选课',
        'evaluation': '评定'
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
            gsap.to(overlay.querySelector('.wall-confirm-panel'), { opacity: 0, scale: 0.92, y: 10, duration: 0.2, ease: 'power2.in', force3D: true });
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
        gsap.fromTo(overlay.querySelector('.wall-confirm-panel'),
            { opacity: 0, scale: 0.9, y: 16 },
            { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'back.out(1.4)', delay: 0.03, force3D: true }
        );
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
    
    if (!isOpen && typeof gsap !== 'undefined') {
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
            const res = await fetch(`${API}/api/system/stats`, { cache: 'no-store' });
            if (!res.ok) throw new Error('API error');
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

            // GPU — 若后端返回了真实数据则展示，否则仅显示名称
            const gpuPct = d.gpu_pct;
            if (gpuPct !== null && gpuPct !== undefined) {
                setGaugeIfChanged('gauge-gpu', Math.round(gpuPct));
                _setGaugeCounter('gauge-gpu-val', Math.round(gpuPct));
                const gpuMemInfo = (d.gpu_mem_used_fmt && d.gpu_mem_total_fmt)
                    ? `${d.gpu_mem_used_fmt} / ${d.gpu_mem_total_fmt}`
                    : (d.gpu_name || 'GPU');
                setTextIfChanged('gauge-gpu-sub', gpuMemInfo);
            } else {
                // 没有利用率数据，但可能有 GPU 名称
                setGaugeIfChanged('gauge-gpu', 0);
                _setGaugeCounter('gauge-gpu-val', '--');
                setTextIfChanged('gauge-gpu-sub', d.gpu_name || '不可用');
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

            // Temperature
            const cpuTemp = d.cpu_temp;
            if (cpuTemp !== null && cpuTemp !== undefined) {
                setTextIfChanged('temp-cpu', cpuTemp + '°C');
                const cpuBar = document.getElementById('temp-cpu-bar');
                if (cpuBar) cpuBar.style.width = Math.min(cpuTemp, 100) + '%';
            } else {
                setTextIfChanged('temp-cpu', 'N/A');
            }
            // SSD temp not commonly available via psutil
            setTextIfChanged('temp-ssd', 'N/A');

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
