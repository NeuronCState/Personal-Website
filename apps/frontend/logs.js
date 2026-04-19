/* ═══════════════════════════════════════════════════════════
   Logs Dashboard — 统一 JS (Live Logs + Database)
   ═══════════════════════════════════════════════════════════ */
const qs = (id) => document.getElementById(id);

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function badgeForStatus(status) {
    if (status >= 500) return 'err';
    if (status >= 400) return 'warn';
    return 'ok';
}

function fmtTime(t) {
    if (!t) return '-';
    try { const d = new Date(t); return isNaN(d) ? t : d.toLocaleString('zh-CN', { month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' }); } catch { return t; }
}

/* ═══════════════════════════════════════
   Tab 切换
   ═══════════════════════════════════════ */
let currentPage = 'live';
let pollTimer = null;

function initTabs() {
    const links = document.querySelectorAll('.tab-link');
    links.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const tab = link.dataset.tab;
            if (tab === currentPage) return;
            switchPage(tab);
        });
    });

    // URL hash 初始化
    const hash = location.hash.replace('#', '') || location.pathname.replace(/^\//, '');
    if (hash === 'db') switchPage('db', false);
    else switchPage('live', false);
}

function switchPage(tab, pushState = true) {
    currentPage = tab;
    document.querySelectorAll('.tab-link').forEach(l => l.classList.toggle('active', l.dataset.tab === tab));
    document.querySelectorAll('.page').forEach(p => {
        const isTarget = p.id === 'page-' + tab;
        if (isTarget && !p.classList.contains('active')) {
            p.classList.remove('active');
            // 强制 reflow 使动画生效
            void p.offsetWidth;
            p.classList.add('active');
        } else if (!isTarget) {
            p.classList.remove('active');
        }
    });

    if (tab === 'live') {
        startPolling();
    } else {
        stopPolling();
        if (!dbData) loadDbData();
    }

    if (pushState) {
        history.replaceState(null, '', tab === 'db' ? '/db' : '/');
    }
}

/* ═══════════════════════════════════════
   Live Logs — 系统资源渲染
   ═══════════════════════════════════════ */
const SYS_THRESHOLDS = {
    cpu:  { warn: 80, crit: 95 },
    mem:  { warn: 80, crit: 95 },
    disk: { warn: 85, crit: 95 },
};

function sysLevel(metric, pct) {
    const t = SYS_THRESHOLDS[metric];
    if (!t) return 'ok';
    if (pct >= t.crit) return 'crit';
    if (pct >= t.warn) return 'warn';
    return 'ok';
}

function renderSystem(sys) {
    if (!sys) return;

    const infoLabel = qs('sys-info-label');
    if (infoLabel) infoLabel.textContent = `${sys.sys_os || ''} · ${sys.sys_chip || ''} · ${sys.uptime_text || ''}`;

    const cpuPct = Math.round(sys.cpu_pct || 0);
    setSysCard('cpu', cpuPct, sysLevel('cpu', cpuPct), `${cpuPct}%`,
        `${sys.cpu_count_physical || '?'}核 ${sys.cpu_count_logical || '?'}线程`);

    const memPct = Math.round(sys.mem_pct || 0);
    setSysCard('mem', memPct, sysLevel('mem', memPct), `${memPct}%`,
        `${sys.mem_used_fmt || '?'} / ${sys.mem_total_fmt || '?'}`);

    const diskPct = Math.round(sys.disk_pct || 0);
    setSysCard('disk', diskPct, sysLevel('disk', diskPct), `${diskPct}%`,
        `${sys.disk_used_fmt || '?'} / ${sys.disk_total_fmt || '?'}`);

    // Network — 使用独立的上/下速度显示
    const up = qs('sys-net-up');
    const down = qs('sys-net-down');
    if (up) up.textContent = sys.net_up_speed_fmt || '--';
    if (down) down.textContent = sys.net_down_speed_fmt || '--';
    const netSub = qs('sys-net-sub');
    if (netSub) netSub.textContent = `上传 ${sys.net_sent_total_fmt || '--'} · 下载 ${sys.net_recv_total_fmt || '--'}`;
}

function setSysCard(metric, pct, level, valueText, subText) {
    const card = qs(`sys-${metric}-card`);
    const bar  = qs(`sys-${metric}-bar`);
    const val  = qs(`sys-${metric}-value`);
    const sub  = qs(`sys-${metric}-sub`);
    const alert = qs(`sys-${metric}-alert`);

    if (val) val.textContent = valueText;
    if (sub) sub.textContent = subText;
    if (bar) {
        bar.style.width = pct + '%';
        bar.className = 'sys-bar-fill sys-bar-' + level;
    }
    if (card) {
        card.classList.remove('sys-level-ok', 'sys-level-warn', 'sys-level-crit');
        card.classList.add('sys-level-' + level);
    }
    if (alert) {
        if (level === 'crit')      { alert.textContent = '⚠ 危险'; alert.className = 'sys-card-alert alert-crit'; }
        else if (level === 'warn') { alert.textContent = '⚡ 警告'; alert.className = 'sys-card-alert alert-warn'; }
        else                       { alert.textContent = '';        alert.className = 'sys-card-alert'; }
    }
}

/* ═══════════════════════════════════════
   Live Logs — 表格渲染
   ═══════════════════════════════════════ */
function renderClients(clients) {
    const body = qs('clients-body');
    if (!body) return;
    body.innerHTML = clients.map(c => `
        <tr>
            <td class="mono">${escapeHtml(c.ip)}</td>
            <td class="geo">${escapeHtml(c.location || '')}</td>
            <td class="user-cell">${escapeHtml(c.user || '')}</td>
            <td>${escapeHtml(c.method || '-')}</td>
            <td class="mono">${escapeHtml(c.path || '-')}</td>
            <td><span class="badge ${badgeForStatus(c.status || 200)}">${c.status || '-'}</span></td>
            <td class="muted">${new Date(c.last_seen * 1000).toLocaleTimeString()}</td>
        </tr>
    `).join('');
}

function renderRequests(requests) {
    const body = qs('requests-body');
    if (!body) return;
    body.innerHTML = requests.slice().reverse().map(r => {
        const detail = r.detail || '';
        let detailCell;
        if (detail) {
            const cls = detail.startsWith('✓') ? 'teach-ok' : detail.startsWith('🌐') ? 'teach-visit' : 'teach-fail';
            detailCell = `<span class="teach-detail ${cls}">${escapeHtml(detail)}</span>`;
        } else {
            detailCell = `<span class="mono resp-preview">${escapeHtml(r.response)}</span>`;
        }
        const userTag = r.user ? `<span class="user-tag">${escapeHtml(r.user)}</span>` : '<span class="muted">—</span>';
        const isLocal = r.ip === '127.0.0.1' || r.ip === '::1' || r.ip === 'localhost';
        const ipClass = isLocal ? 'mono local-ip' : 'mono';
        const ipDisplay = isLocal ? `${escapeHtml(r.ip)} <span class="local-badge">本机</span>` : escapeHtml(r.ip);
        const locationDisplay = r.location ? escapeHtml(r.location) : (isLocal ? '<span class="local-badge">本机</span>' : '');
        return `
        <tr class="${isLocal ? 'local-row' : ''}">
            <td class="mono">${escapeHtml(r.time)}</td>
            <td class="${ipClass}">${ipDisplay}</td>
            <td class="geo">${locationDisplay}</td>
            <td>${userTag}</td>
            <td>${escapeHtml(r.method)}</td>
            <td class="mono">${escapeHtml(r.path)}</td>
            <td><span class="badge ${badgeForStatus(r.status)}">${r.status}</span></td>
            <td>${r.duration_ms} ms</td>
            <td>${detailCell}</td>
        </tr>`;
    }).join('');
}

/* ═══════════════════════════════════════
   Live Logs — 轮询
   ═══════════════════════════════════════ */
async function poll() {
    try {
        const res = await fetch('/events', { cache: 'no-store' });
        const data = await res.json();

        qs('now-text').textContent = data.time;
        qs('active-count').textContent = data.active_count;
        qs('total-count').textContent = data.total_count;
        qs('error-count').textContent = data.error_count;

        renderSystem(data.system || null);
        renderClients(data.clients || []);
        renderRequests(data.requests || []);

        const st = qs('status-text');
        if (st && !st.classList.contains('ok')) { st.textContent = '运行中'; st.classList.add('ok'); }
    } catch (e) {
        const st = qs('status-text');
        if (st) { st.textContent = '异常'; st.classList.remove('ok'); }
    }
}

function startPolling() {
    if (pollTimer) return;
    poll();
    pollTimer = setInterval(poll, 1000);
}

function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

/* ═══════════════════════════════════════════════════════════
   DATABASE 页面
   ═══════════════════════════════════════════════════════════ */
let dbData = null;          // { users:[], posts:[], comments:[], stats:{} }
let dbCurrentTab = 'users';
let dbFilters = [];         // [{ type:'keyword'|'username'|'date', value:string, from?:string, to?:string }]

const CATEGORY_MAP = {
    confession: '表白墙', treehole: '树洞', help: '求助',
    market: '二手', food: '美食', game: '游戏',
    feedback: '吐槽', lost: '失物',
};

/* ─── 初始化 DB 事件 ─── */
function initDb() {
    // Tab 切换
    document.querySelectorAll('.db-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            dbCurrentTab = btn.dataset.table;
            document.querySelectorAll('.db-tab').forEach(b => b.classList.toggle('active', b === btn));
            renderDbTable();
        });
    });

    // 搜索类型切换
    const typeSelect = qs('db-search-type');
    typeSelect?.addEventListener('change', () => {
        const isDate = typeSelect.value === 'date';
        const dateRange = qs('db-date-range');
        const input = qs('db-search-input');
        if (dateRange) dateRange.style.display = isDate ? 'flex' : 'none';
        if (input) {
            input.style.display = isDate ? 'none' : '';
            input.placeholder = typeSelect.value === 'username' ? '输入用户名…' : '搜索关键词…';
        }
    });

    // 添加筛选
    qs('db-search-add')?.addEventListener('click', addFilter);
    qs('db-search-input')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') addFilter(); });

    // 刷新
    qs('db-refresh-btn')?.addEventListener('click', loadDbData);
}

/* ─── 添加筛选条件 ─── */
function addFilter() {
    const type = qs('db-search-type')?.value || 'keyword';
    if (type === 'date') {
        const from = qs('db-date-from')?.value;
        const to = qs('db-date-to')?.value;
        if (!from && !to) return;
        dbFilters.push({ type: 'date', value: `${from || '?'} → ${to || '?'}`, from: from || '', to: to || '' });
    } else {
        const input = qs('db-search-input');
        const val = input?.value.trim();
        if (!val) return;
        dbFilters.push({ type, value: val });
        if (input) input.value = '';
    }
    renderFilterChips();
    renderDbTable();
}

function removeFilter(idx) {
    dbFilters.splice(idx, 1);
    renderFilterChips();
    renderDbTable();
}

function renderFilterChips() {
    const container = qs('db-filter-chips');
    if (!container) return;
    container.innerHTML = dbFilters.map((f, i) => {
        const typeLabel = f.type === 'keyword' ? '🔍' : f.type === 'username' ? '👤' : '📅';
        return `<span class="filter-chip type-${f.type}">
            ${typeLabel} ${escapeHtml(f.value)}
            <button class="filter-chip-remove" onclick="removeFilter(${i})">✕</button>
        </span>`;
    }).join('');
}

/* ─── 加载 DB 数据 ─── */
async function loadDbData() {
    try {
        const res = await fetch('/db/api', {
            cache: 'no-store',
            headers: { 'X-Admin-Key': 'neroun-admin-2024' }
        });
        dbData = await res.json();
        renderDbTable();
    } catch (e) {
        console.error('[DB] load failed', e);
    }
}

/* ─── 筛选逻辑 ─── */
function applyFilters(rows) {
    if (!dbFilters.length) return rows;
    return rows.filter(row => {
        return dbFilters.every(f => {
            const rowStr = Object.values(row).join(' ').toLowerCase();
            if (f.type === 'keyword') {
                return rowStr.includes(f.value.toLowerCase());
            }
            if (f.type === 'username') {
                const names = [
                    row.username, row.real_name,
                    row.author_username, row.author_real_name,
                    row.author_id
                ].filter(Boolean).join(' ').toLowerCase();
                return names.includes(f.value.toLowerCase());
            }
            if (f.type === 'date') {
                const dateStr = row.created_at || '';
                if (!dateStr) return false;
                const ts = new Date(dateStr).getTime();
                if (isNaN(ts)) return false;
                if (f.from) {
                    const fromTs = new Date(f.from + 'T00:00:00').getTime();
                    if (ts < fromTs) return false;
                }
                if (f.to) {
                    const toTs = new Date(f.to + 'T23:59:59').getTime();
                    if (ts > toTs) return false;
                }
                return true;
            }
            return true;
        });
    });
}

/* ─── 渲染 DB 表格 ─── */
function renderDbTable() {
    if (!dbData) return;
    const thead = qs('db-thead');
    const tbody = qs('db-tbody');
    const count = qs('db-result-count');
    if (!thead || !tbody) return;

    let headers, rows, renderRow;

    if (dbCurrentTab === 'users') {
        headers = ['ID','学号','姓名','年级','专业','WebVPN密码','教务密码','验证','操作'];
        rows = applyFilters(dbData.users || []);
        renderRow = u => `<tr>
            <td class="mono">${u.id}</td>
            <td class="mono" style="color:var(--accent);font-weight:600">${escapeHtml(u.username)}</td>
            <td>${escapeHtml(u.real_name || '—')}</td>
            <td>${escapeHtml(u.grade || '—')}</td>
            <td>${escapeHtml(u.major || '—')}</td>
            <td>${pwCell(u.webvpn_password_plain)}</td>
            <td>${pwCell(u.teach_password_plain)}</td>
            <td>${u.is_verified ? '<span style="color:var(--green)">✅</span>' : '<span class="muted">✗</span>'}</td>
            <td>
                <div style="display:flex;gap:4px">
                    <button class="db-edit-btn" onclick="openDbForm('users',${u.id})">编辑</button>
                    <button class="db-btn-del" onclick="confirmDelete('users',${u.id},'${escapeHtml(u.username)}')">删除</button>
                </div>
            </td>
        </tr>`;
    } else if (dbCurrentTab === 'posts') {
        headers = ['ID','分类','类型','作者','内容','❤️','👁️','匿名','发布时间','操作'];
        rows = applyFilters(dbData.posts || []);
        renderRow = p => {
            const author = p.is_anonymous ? '匿名' : (p.author_real_name || p.author_username || `#${p.author_id}`);
            const cat = CATEGORY_MAP[p.category] || p.category || '-';
            const preview = (p.content || p.title || '').slice(0, 60);
            const typeLabel = p.post_type === 'blog' ? '📰' : '📝';
            return `<tr>
                <td class="mono">${p.id}</td>
                <td><span style="color:var(--accent);font-size:0.78rem">${escapeHtml(cat)}</span></td>
                <td>${typeLabel}</td>
                <td class="user-cell">${escapeHtml(author)}</td>
                <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(preview)}</td>
                <td>${p.likes || 0}</td>
                <td>${p.views || 0}</td>
                <td class="muted">${p.is_anonymous ? '是' : '否'}</td>
                <td class="muted">${fmtTime(p.created_at)}</td>
                <td>
                    <div style="display:flex;gap:4px">
                        <button class="db-edit-btn" onclick="openDbForm('posts',${p.id})">编辑</button>
                        <button class="db-btn-del" onclick="confirmDelete('posts',${p.id},'帖子#${p.id}')">删除</button>
                    </div>
                </td>
            </tr>`;
        };
    } else {
        headers = ['ID','帖子ID','作者','内容','匿名','时间','操作'];
        rows = applyFilters(dbData.comments || []);
        renderRow = c => {
            const author = c.is_anonymous ? '匿名' : (c.author_real_name || `#${c.author_id}`);
            const preview = (c.content || '').slice(0, 80);
            return `<tr>
                <td class="mono">${c.id}</td>
                <td class="mono">${c.post_id}</td>
                <td class="user-cell">${escapeHtml(author)}</td>
                <td style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(preview)}</td>
                <td class="muted">${c.is_anonymous ? '是' : '否'}</td>
                <td class="muted">${fmtTime(c.created_at)}</td>
                <td>
                    <div style="display:flex;gap:4px">
                        <button class="db-edit-btn" onclick="openDbForm('comments',${c.id})">编辑</button>
                        <button class="db-btn-del" onclick="confirmDelete('comments',${c.id},'评论#${c.id}')">删除</button>
                    </div>
                </td>
            </tr>`;
        };
    }

    thead.innerHTML = `<tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>`;
    if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="${headers.length}" style="padding:32px;text-align:center;color:var(--muted)">暂无数据</td></tr>`;
    } else {
        tbody.innerHTML = rows.map(renderRow).join('');
    }
    if (count) count.textContent = `${rows.length} 条记录`;
}

/* ─── 密码显隐 ─── */
function pwCell(val) {
    if (!val) return '<span class="muted">—</span>';
    return `<span class="pw-cell" onclick="this.classList.toggle('revealed')" style="cursor:pointer">
        <span class="pw-mask" style="color:var(--muted)">••••••</span>
        <span class="pw-real" style="display:none;color:#fbbf24;font-family:monospace">${escapeHtml(val)}</span>
    </span>`;
}
// 全局切换
document.addEventListener('click', (e) => {
    const cell = e.target.closest('.pw-cell');
    if (!cell) return;
    const mask = cell.querySelector('.pw-mask');
    const real = cell.querySelector('.pw-real');
    if (mask && real) {
        const show = mask.style.display !== 'none';
        mask.style.display = show ? 'none' : '';
        real.style.display = show ? '' : 'none';
    }
});

/* ─── 删除确认 ─── */
const TABLE_LABELS = { users: '用户', posts: '帖子', comments: '评论' };

function confirmDelete(table, id, label) {
    const overlay = qs('db-modal-overlay');
    if (!overlay) return;
    overlay.style.display = 'flex';

    qs('db-modal-title').textContent = '确认删除';
    qs('db-modal-desc').innerHTML = `删除 ${TABLE_LABELS[table]} <b style="color:var(--accent)">${escapeHtml(label)}</b> ？此操作不可恢复。`;

    const optionsEl = qs('db-modal-options');
    if (table === 'users') {
        optionsEl.innerHTML = `
            <label><input type="checkbox" id="chk-comments"> 同时删除该用户的评论</label>
            <label><input type="checkbox" id="chk-posts"> 同时删除该用户的帖子</label>
            <label><input type="checkbox" id="chk-nas-personal"> 同时删除 NAS 个人文件</label>
            <label><input type="checkbox" id="chk-nas-shared"> 同时删除 NAS 共享文件</label>`;
    } else if (table === 'posts') {
        optionsEl.innerHTML = `<p style="color:var(--red);font-size:0.82rem">⚠ 将同时删除该帖子的所有评论</p>`;
    } else {
        optionsEl.innerHTML = '';
    }

    const confirmBtn = qs('db-modal-confirm');
    // 克隆替换以清除旧事件
    const newBtn = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(newBtn, confirmBtn);

    newBtn.addEventListener('click', async () => {
        newBtn.textContent = '删除中…';
        newBtn.disabled = true;

        const body = { table, id };
        if (table === 'users') {
            body.delete_comments = qs('chk-comments')?.checked || false;
            body.delete_posts = qs('chk-posts')?.checked || false;
            body.delete_nas_personal = qs('chk-nas-personal')?.checked || false;
            body.delete_nas_shared = qs('chk-nas-shared')?.checked || false;
        }

        try {
            const res = await fetch('/db/api/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Admin-Key': 'neroun-admin-2024' },
                body: JSON.stringify(body)
            });
            const data = await res.json();
            if (data.success) {
                closeDbModal();
                loadDbData();
            } else {
                alert('删除失败: ' + (data.message || ''));
                closeDbModal();
            }
        } catch {
            alert('请求失败');
            closeDbModal();
        }
    });
}

function closeDbModal() {
    const overlay = qs('db-modal-overlay');
    if (overlay) overlay.style.display = 'none';
    // 重置按钮文字
    const btn = qs('db-modal-confirm');
    if (btn) { btn.textContent = '确认删除'; btn.disabled = false; }
}

// 点击遮罩关闭
qs('db-modal-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'db-modal-overlay') closeDbModal();
});

/* ═══════════════════════════════════════
   新增/编辑表单
   ═══════════════════════════════════════ */

// 全局状态
let formMode = 'create';   // 'create' | 'edit'
let formTable = '';
let formID = null;

// ── 打开表单 ──
function openDbForm(table, id = null) {
    formTable = table;
    formMode = id ? 'edit' : 'create';
    formID = id;

    const overlay = qs('db-form-overlay');
    const title = qs('db-form-title');
    const body = qs('db-form-body');

    title.textContent = id ? `编辑 ${TABLE_LABELS[table] || table}` : `新增 ${TABLE_LABELS[table] || table}`;

    if (id && dbData) {
        // 预填充数据
        let record = null;
        if (table === 'users') record = (dbData.users || []).find(u => u.id === id);
        if (table === 'posts') record = (dbData.posts || []).find(p => p.id === id);
        if (table === 'comments') record = (dbData.comments || []).find(c => c.id === id);
        body.innerHTML = buildFormFields(table, record || {});
    } else {
        body.innerHTML = buildFormFields(table, {});
    }

    overlay.classList.add('show');
    // 聚焦第一个输入框
    setTimeout(() => {
        body.querySelector('input, select, textarea')?.focus();
    }, 100);
}

// ── 关闭表单 ──
function closeDbForm() {
    qs('db-form-overlay')?.classList.remove('show');
    formTable = '';
    formID = null;
}

// 点击遮罩关闭
qs('db-form-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'db-form-overlay') closeDbForm();
});

// ESC 关闭
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDbForm();
});

// ── 按表构建表单字段 ──
function buildFormFields(table, record) {
    if (table === 'users') {
        return `
        <div class="db-field-row">
            <div class="db-field">
                <label>学号（用户名） *</label>
                <input type="text" id="f-username" value="${escapeHtml(record.username || '')}" placeholder="例: 2021001234" ${formMode === 'edit' ? 'readonly' : ''}>
                ${formMode === 'edit' ? '<span class="db-form-hint">用户名不可更改</span>' : ''}
            </div>
            <div class="db-field">
                <label>${formMode === 'create' ? '密码 *' : '新密码'}</label>
                <input type="password" id="f-password" placeholder="${formMode === 'create' ? '必填' : '留空则不改'}" autocomplete="new-password">
            </div>
        </div>
        <div class="db-field-row">
            <div class="db-field">
                <label>真实姓名</label>
                <input type="text" id="f-real_name" value="${escapeHtml(record.real_name || '')}" placeholder="可选">
            </div>
            <div class="db-field">
                <label>昵称</label>
                <input type="text" id="f-nickname" value="${escapeHtml(record.nickname || '')}" placeholder="可选">
            </div>
        </div>
        <div class="db-field-row">
            <div class="db-field">
                <label>年级</label>
                <input type="text" id="f-grade" value="${escapeHtml(record.grade || '')}" placeholder="例: 2021">
            </div>
            <div class="db-field">
                <label>专业</label>
                <input type="text" id="f-major" value="${escapeHtml(record.major || '')}" placeholder="可选">
            </div>
        </div>
        ${formMode === 'edit' ? `
        <div class="db-field-row">
            <div class="db-field">
                <label>WebVPN 密码</label>
                <input type="password" id="f-webvpn_password" placeholder="留空则不改" autocomplete="new-password">
                <span class="db-form-hint">明文，服务器加密存储</span>
            </div>
            <div class="db-field">
                <label>教务密码</label>
                <input type="password" id="f-teach_password" placeholder="留空则不改" autocomplete="new-password">
                <span class="db-form-hint">明文，服务器加密存储</span>
            </div>
        </div>` : ''}
        <div class="db-field db-field-check">
            <input type="checkbox" id="f-is_verified" ${record.is_verified ? 'checked' : ''}>
            <label for="f-is_verified">已验证身份</label>
        </div>
        <div class="db-form-error" id="f-error"></div>
        `;
    }

    if (table === 'posts') {
        const categories = ['confession','treehole','help','market','food','game','feedback','lost'];
        const catOptions = categories.map(c =>
            `<option value="${c}" ${record.category === c ? 'selected' : ''}>${CATEGORY_MAP[c] || c}</option>`
        ).join('');
        return `
        <div class="db-field">
            <label>分类 *</label>
            <select id="f-category">${catOptions}</select>
        </div>
        <div class="db-field-row">
            <div class="db-field">
                <label>帖子类型</label>
                <select id="f-post_type">
                    <option value="wall" ${(record.post_type || 'wall') === 'wall' ? 'selected' : ''}>动态</option>
                    <option value="blog" ${record.post_type === 'blog' ? 'selected' : ''}>文章</option>
                </select>
            </div>
            <div class="db-field">
                <label>作者ID</label>
                <input type="number" id="f-author_id" value="${record.author_id || ''}" placeholder="用户ID，留空为系统">
            </div>
        </div>
        <div class="db-field">
            <label>标题</label>
            <input type="text" id="f-title" value="${escapeHtml(record.title || '')}" placeholder="可选">
        </div>
        <div class="db-field">
            <label>内容 *</label>
            <textarea id="f-content" placeholder="内容…" rows="4">${escapeHtml(record.content || '')}</textarea>
        </div>
        <div class="db-field-row">
            <div class="db-field">
                <label>点赞数</label>
                <input type="number" id="f-likes" value="${record.likes || 0}" min="0">
            </div>
            <div class="db-field">
                <label>浏览数</label>
                <input type="number" id="f-views" value="${record.views || 0}" min="0">
            </div>
        </div>
        <div class="db-field db-field-check">
            <input type="checkbox" id="f-is_anonymous" ${record.is_anonymous ? 'checked' : ''}>
            <label for="f-is_anonymous">匿名发布</label>
        </div>
        <div class="db-form-error" id="f-error"></div>
        `;
    }

    if (table === 'comments') {
        return `
        <div class="db-field">
            <label>帖子ID *</label>
            <input type="number" id="f-post_id" value="${record.post_id || ''}" placeholder="所属帖子ID" ${formMode === 'edit' ? 'readonly' : ''}>
            ${formMode === 'edit' ? '<span class="db-form-hint">编辑时帖子ID不可更改</span>' : ''}
        </div>
        <div class="db-field">
            <label>作者ID</label>
            <input type="number" id="f-author_id" value="${record.author_id || ''}" placeholder="用户ID，留空为游客">
        </div>
        <div class="db-field">
            <label>内容 *</label>
            <textarea id="f-content" placeholder="评论内容…" rows="3">${escapeHtml(record.content || '')}</textarea>
        </div>
        <div class="db-field db-field-check">
            <input type="checkbox" id="f-is_anonymous" ${record.is_anonymous ? 'checked' : ''}>
            <label for="f-is_anonymous">匿名评论</label>
        </div>
        <div class="db-form-error" id="f-error"></div>
        `;
    }

    return '<p style="color:var(--text-tertiary)">不支持的表</p>';
}

// ── 提交表单 ──
async function submitDbForm() {
    const errorEl = qs('f-error');
    if (errorEl) { errorEl.classList.remove('show'); errorEl.textContent = ''; }

    const fields = {};

    if (formTable === 'users') {
        if (formMode === 'create') {
            const username = qs('f-username')?.value.trim();
            const password = qs('f-password')?.value;
            if (!username) { showFormError('用户名不能为空'); return; }
            if (!password) { showFormError('密码不能为空'); return; }
            fields.username = username;
            fields.password = password;
        }
        fields.real_name = qs('f-real_name')?.value.trim() || '';
        fields.nickname = qs('f-nickname')?.value.trim() || '';
        fields.grade = qs('f-grade')?.value.trim() || '';
        fields.major = qs('f-major')?.value.trim() || '';
        fields.is_verified = qs('f-is_verified')?.checked || false;
        // 改密码（编辑模式）
        if (formMode === 'edit') {
            const webvpnPwd = qs('f-webvpn_password')?.value;
            const teachPwd = qs('f-teach_password')?.value;
            if (webvpnPwd) fields.webvpn_password = webvpnPwd;
            if (teachPwd) fields.teach_password = teachPwd;
        }
    } else if (formTable === 'posts') {
        const category = qs('f-category')?.value;
        const content = qs('f-content')?.value.trim();
        if (!category) { showFormError('分类不能为空'); return; }
        if (!content) { showFormError('内容不能为空'); return; }
        if (formMode === 'create') {
            const postID = qs('f-post_id')?.value;
            if (postID) fields.author_id = parseInt(postID) || 0;
        }
        fields.category = category;
        fields.post_type = qs('f-post_type')?.value || 'wall';
        fields.title = qs('f-title')?.value.trim() || '';
        fields.content = content;
        fields.likes = parseInt(qs('f-likes')?.value) || 0;
        fields.views = parseInt(qs('f-views')?.value) || 0;
        fields.is_anonymous = qs('f-is_anonymous')?.checked || false;
    } else if (formTable === 'comments') {
        const content = qs('f-content')?.value.trim();
        const postID = qs('f-post_id')?.value;
        if (formMode === 'create') {
            if (!postID) { showFormError('帖子ID不能为空'); return; }
            fields.post_id = parseInt(postID) || 0;
        }
        if (!content) { showFormError('内容不能为空'); return; }
        fields.content = content;
        const authorID = qs('f-author_id')?.value;
        if (authorID) fields.author_id = parseInt(authorID) || 0;
        fields.is_anonymous = qs('f-is_anonymous')?.checked || false;
    }

    const submitBtn = qs('db-form-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = '保存中…';

    try {
        const payload = { table: formTable, fields };
        if (formMode === 'edit') {
            payload.id = formID;
        }
        const endpoint = formMode === 'edit' ? '/db/api/update' : '/db/api/create';
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Admin-Key': 'neroun-admin-2024'
            },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
            closeDbForm();
            loadDbData();
        } else {
            showFormError(data.message || '操作失败');
            submitBtn.disabled = false;
            submitBtn.textContent = '保存';
        }
    } catch (e) {
        showFormError('网络错误，请重试');
        submitBtn.disabled = false;
        submitBtn.textContent = '保存';
    }
}

function showFormError(msg) {
    const errorEl = qs('f-error');
    if (errorEl) {
        errorEl.textContent = '⚠ ' + msg;
        errorEl.classList.add('show');
    }
}

/* ═══════════════════════════════════════
   启动
   ═══════════════════════════════════════ */
initTabs();
initDb();
startPolling();
