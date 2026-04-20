// news.js — RSS 订阅聚合器前端逻辑

let newsCurrentPage = 1;
let newsPageSize = 20;
let newsTotal = 0;
let newsSources = [];
let newsUnreadOnly = false;

// DOM 初始化后
document.addEventListener('DOMContentLoaded', () => {
  // 登录状态变化时刷新 UI
  const origSwitch = window.switchPage;
  // 监听登录状态变化，刷新资讯页
});

// 切换到资讯页时加载数据
window.newsOnPageShow = function() {
  newsLoadSources();
  newsLoadFeed();
};

// 加载订阅源列表
async function newsLoadSources() {
  const user = getCurrentUser();
  const loggedIn = !!user;
  const addBtn = document.getElementById('news-add-btn');
  const refreshBtn = document.getElementById('news-refresh-btn');
  const markreadBtn = document.getElementById('news-markread-btn');
  if (addBtn) addBtn.style.display = loggedIn ? 'inline-block' : 'none';
  if (refreshBtn) refreshBtn.style.display = loggedIn ? 'inline-block' : 'none';
  if (markreadBtn) markreadBtn.style.display = loggedIn ? 'inline-block' : 'none';

  const listEl = document.getElementById('news-sources-list');
  if (!loggedIn) {
    if (listEl) listEl.innerHTML = '<p class="news-empty">登录后管理订阅源</p>';
    return;
  }

  try {
    const resp = await fetch(`${API_BASE}/api/rss/sources`);
    const data = await resp.json();
    newsSources = data.sources || [];
    newsRenderSources();
  } catch (e) {
    console.warn('[News] loadSources error:', e);
  }
}

// 渲染订阅源列表
function newsRenderSources() {
  const listEl = document.getElementById('news-sources-list');
  if (!listEl) return;

  if (newsSources.length === 0) {
    listEl.innerHTML = '<p class="news-empty">暂未添加订阅源，点击上方「+ 添加订阅源」开始</p>';
    return;
  }

  listEl.innerHTML = newsSources.map(s => `
    <div class="news-source-item glass-tile" data-source-id="${s.id}">
      <div class="news-source-info">
        <span class="news-source-title">${escHtml(s.title || s.url)}</span>
        <span class="news-source-category">[${escHtml(s.category || 'other')}]</span>
        <span class="news-source-meta">${s.last_fetch ? `上次更新: ${formatDate(s.last_fetch)}` : '未抓取'}</span>
      </div>
      <div class="news-source-actions">
        <button class="btn btn-secondary btn-small" onclick="newsRefreshSource(${s.id})" title="刷新">🔄</button>
        <button class="btn btn-secondary btn-small" onclick="newsDeleteSource(${s.id})" title="删除">🗑️</button>
      </div>
    </div>
  `).join('');
}

// 显示添加订阅源弹窗
function newsShowAddSource() {
  const modal = document.getElementById('news-add-source-modal');
  if (modal) {
    modal.style.display = 'flex';
    document.getElementById('news-feed-url').value = '';
    document.getElementById('news-add-error').textContent = '';
  }
}

// 关闭弹窗
function closeNewsAddSourceModal() {
  const modal = document.getElementById('news-add-source-modal');
  if (modal) modal.style.display = 'none';
}

// 添加订阅源
async function newsAddSource() {
  const url = document.getElementById('news-feed-url').value.trim();
  const category = document.getElementById('news-feed-category').value;
  const errEl = document.getElementById('news-add-error');

  if (!url) {
    errEl.textContent = '请输入订阅地址';
    return;
  }

  try {
    const resp = await fetch(`${API_BASE}/api/rss/sources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, category }),
    });
    const data = await resp.json();

    if (data.error || data.message?.includes('错误')) {
      errEl.textContent = data.error || data.message || '添加失败';
      return;
    }

    closeNewsAddSourceModal();
    newsLoadSources();
  } catch (e) {
    errEl.textContent = '网络错误，请重试';
  }
}

// 删除订阅源
async function newsDeleteSource(sourceId) {
  if (!confirm('确定删除该订阅源？')) return;
  try {
    await fetch(`${API_BASE}/api/rss/sources/${sourceId}`, { method: 'DELETE' });
    newsLoadSources();
  } catch (e) {
    console.warn('[News] deleteSource error:', e);
  }
}

// 刷新单个订阅源
async function newsRefreshSource(sourceId) {
  try {
    await fetch(`${API_BASE}/api/rss/refresh`, { method: 'POST' });
    newsLoadSources();
    newsLoadFeed();
  } catch (e) {
    console.warn('[News] refreshSource error:', e);
  }
}

// 刷新全部订阅源
async function newsRefreshAll() {
  try {
    const resp = await fetch(`${API_BASE}/api/rss/refresh`, { method: 'POST' });
    const data = await resp.json();
    toast(`已刷新 ${data.refreshed} 个订阅源，新增 ${data.new_items} 篇文章`);
    newsLoadSources();
    newsLoadFeed();
  } catch (e) {
    console.warn('[News] refreshAll error:', e);
    toast('刷新失败', 'error');
  }
}

// 标记全部已读
async function newsMarkAllRead() {
  try {
    await fetch(`${API_BASE}/api/rss/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_id: 'all', is_read: true }),
    });
    newsLoadFeed();
  } catch (e) {
    console.warn('[News] markAllRead error:', e);
  }
}

// 加载文章流
async function newsLoadFeed() {
  const user = getCurrentUser();
  if (!user) {
    const listEl = document.getElementById('news-feed-list');
    if (listEl) listEl.innerHTML = '<p class="news-empty">登录后查看订阅内容</p>';
    return;
  }

  newsUnreadOnly = document.getElementById('news-show-unread')?.checked || false;

  try {
    const resp = await fetch(`${API_BASE}/api/rss/feed?page=${newsCurrentPage}&page_size=${newsPageSize}&unread=${newsUnreadOnly}`);
    const data = await resp.json();
    newsTotal = data.total || 0;
    newsRenderFeed(data.items || []);
    newsRenderPagination();
  } catch (e) {
    console.warn('[News] loadFeed error:', e);
  }
}

// 渲染文章列表
function newsRenderFeed(items) {
  const listEl = document.getElementById('news-feed-list');
  if (!listEl) return;

  if (items.length === 0) {
    listEl.innerHTML = '<p class="news-empty">暂无文章，试试点击「刷新」按钮抓取</p>';
    return;
  }

  listEl.innerHTML = items.map(item => `
    <div class="blog-card mo glass-tile news-item ${item.is_read ? 'news-item-read' : ''}"
         data-item-id="${item.id}"
         onclick="newsToggleRead(${item.id}, ${!item.is_read})">
      <div class="blog-card-header">
        <h3>${escHtml(item.title || '无标题')}</h3>
        ${item.is_read ? '<span class="news-read-badge">已读</span>' : ''}
      </div>
      <p class="blog-excerpt">${escHtml(truncate(item.description || '', 200))}</p>
      <div class="blog-card-footer">
        <span class="blog-category">${escHtml(item.category || 'other')}</span>
        <span class="blog-author">${escHtml(item.source_title || 'RSS')}</span>
        <span class="blog-date">${item.pub_date ? formatDate(item.pub_date) : ''}</span>
        <a href="${escHtml(item.link || '#')}" target="_blank" rel="noopener" class="news-item-link"
           onclick="event.stopPropagation()">↗</a>
      </div>
    </div>
  `).join('');
}

// 切换已读状态
async function newsToggleRead(itemId, isRead) {
  try {
    await fetch(`${API_BASE}/api/rss/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_id: String(itemId), is_read: isRead }),
    });
    // UI 本地更新
    const el = document.querySelector(`.news-item[data-item-id="${itemId}"]`);
    if (el) {
      if (isRead) {
        el.classList.add('news-item-read');
        const badge = el.querySelector('.news-read-badge');
        if (!badge) {
          const h = el.querySelector('h3');
          if (h) h.insertAdjacentHTML('afterend', '<span class="news-read-badge">已读</span>');
        }
      } else {
        el.classList.remove('news-item-read');
        const b = el.querySelector('.news-read-badge');
        if (b) b.remove();
      }
    }
  } catch (e) {
    console.warn('[News] toggleRead error:', e);
  }
}

// 分页
function newsPrevPage() {
  if (newsCurrentPage > 1) {
    newsCurrentPage--;
    newsLoadFeed();
  }
}

function newsNextPage() {
  const totalPages = Math.ceil(newsTotal / newsPageSize);
  if (newsCurrentPage < totalPages) {
    newsCurrentPage++;
    newsLoadFeed();
  }
}

function newsRenderPagination() {
  const totalPages = Math.max(1, Math.ceil(newsTotal / newsPageSize));
  const infoEls = document.querySelectorAll('#news-page-info');
  infoEls.forEach(el => { el.textContent = `第 ${newsCurrentPage} / ${totalPages} 页，共 ${newsTotal} 篇`; });

  const prevBtns = document.querySelectorAll('#news-prev-btn, #news-prev-btn-bottom');
  const nextBtns = document.querySelectorAll('#news-next-btn, #news-next-btn-bottom');
  prevBtns.forEach(el => { el.disabled = newsCurrentPage <= 1; });
  nextBtns.forEach(el => { el.disabled = newsCurrentPage >= totalPages; });
}

// ── Helpers ──

function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(str, max) {
  if (!str) return '';
  if (str.length <= max) return str;
  return str.slice(0, max) + '…';
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
}
