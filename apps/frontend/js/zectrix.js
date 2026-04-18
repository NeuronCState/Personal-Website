// Zectrix 页面处理器 — Vite 打包版本
// 页面专属逻辑，作为 ES module 导入（自动执行）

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

function apiHeaders() {
    return { 'Content-Type': 'application/json', 'X-API-Key': zx.apiKey };
}
async function apiGet(path) {
    const res = await fetch(API_BASE + path, { headers: apiHeaders() });
    if (res.status === 401 || res.status === 403) { updateStatus('未连接', 'offline', 'API Key 无效'); zx.connected = false; return null; }
    if (!res.ok) throw new Error(res.status);
    return res.json();
}
async function apiPost(path, body) {
    const res = await fetch(API_BASE + path, { method: 'POST', headers: apiHeaders(), body: JSON.stringify(body) });
    if (res.status === 401 || res.status === 403) { updateStatus('未连接', 'offline', 'API Key 无效'); return null; }
    if (!res.ok) throw new Error(res.status);
    return res.json();
}
async function apiPut(path, body) {
    const res = await fetch(API_BASE + path, { method: 'PUT', headers: apiHeaders(), body: JSON.stringify(body) });
    if (res.status === 401 || res.status === 403) { updateStatus('未连接', 'offline', 'API Key 无效'); return null; }
    if (!res.ok) throw new Error(res.status);
    return res.json();
}
async function apiDel(path) {
    const res = await fetch(API_BASE + path, { method: 'DELETE', headers: apiHeaders() });
    if (!res.ok) throw new Error(res.status);
    return true;
}
function toast(msg) { if (window.showToast) showToast(msg); else alert(msg); }

function updateStatus(text, cls, subtext) {
    const dot = document.getElementById('zectrix-status-dot');
    const txt = document.getElementById('zectrix-api-key-status');
    if (dot) dot.className = 'zectrix-status-dot ' + (cls || 'offline');
    if (txt) txt.textContent = subtext ? (text + ' · ' + subtext) : text;
}

function renderDevices() {
    const deviceName = document.getElementById('zectrix-device-name');
    const dot = document.getElementById('zectrix-status-dot');
    if (zx.devices && zx.devices.length > 0) {
        if (!zx.selectedDevice) zx.selectedDevice = zx.devices[0].id;
        const dev = zx.devices.find(d => d.id === zx.selectedDevice);
        if (deviceName) deviceName.textContent = dev ? (dev.alias || dev.id) : '未知设备';
        if (dot) { dot.classList.remove('offline'); dot.classList.add('online'); }
        zx.connected = true;
    } else {
        if (deviceName) deviceName.textContent = '未连接设备';
        if (dot) { dot.classList.remove('online'); dot.classList.add('offline'); }
        zx.connected = false;
    }
}

function selectDevice(id) { zx.selectedDevice = id; renderDevices(); }

function renderTodos() {
    const list = document.getElementById('zectrix-todo-list');
    if (!list) return;
    list.innerHTML = '';
    const filtered = zx.todos.filter(t => {
        if (zx.filter === 'all') return true;
        if (zx.filter === 'pending') return t.state === 0;
        if (zx.filter === 'done') return t.state === 1;
        return true;
    });
    if (filtered.length === 0) {
        list.innerHTML = '<div style="text-align:center;color:var(--text-tertiary);padding:2rem;font-size:.85rem;">暂无待办</div>';
        return;
    }
    filtered.forEach(todo => {
        const item = document.createElement('div');
        item.className = 'zectrix-todo-item' + (todo.state === 1 ? ' completed' : '');
        item.dataset.id = todo.id;
        const prioLabels = { high: '🔴 高', medium: '🟡 中', low: '🟢 低' };
        const prioClass = { high: 'high', medium: 'medium', low: 'low' };
        item.innerHTML = `
            <input type="checkbox" class="zectrix-todo-checkbox" ${todo.state === 1 ? 'checked' : ''}>
            <div class="zectrix-todo-body">
                <div class="zectrix-todo-title">${todo.content}</div>
                <div class="zectrix-todo-meta">
                    ${todo.priority ? '<span class="zectrix-todo-priority ' + prioClass[todo.priority] + '">' + prioLabels[todo.priority] + '</span>' : ''}
                    <span class="zectrix-todo-date">${todo.date || ''}</span>
                </div>
            </div>
            <button class="zectrix-todo-delete" title="删除">✕</button>
        `;
        list.appendChild(item);
    });
}

async function loadDevices() {
    try {
        const data = await apiGet('/devices');
        if (data && data.devices) zx.devices = data.devices;
        else if (Array.isArray(data)) zx.devices = data;
        if (zx.devices.length > 0 && !zx.selectedDevice) zx.selectedDevice = zx.devices[0].id;
        renderDevices();
    } catch(e) { console.error('加载设备失败', e); }
}

async function loadTodos() {
    try {
        const data = await apiGet('/todos');
        if (data && data.todos) zx.todos = data.todos;
        else if (Array.isArray(data)) zx.todos = data;
        renderTodos();
    } catch(e) { console.error('加载待办失败', e); }
}

async function updateTodo(id, fields) {
    try { await apiPut('/todos/' + id + '/state', fields); await loadTodos(); return true; }
    catch(e) { toast('更新失败'); return false; }
}

async function deleteTodo(id) {
    try { await apiDel('/todos/' + id); await loadTodos(); return true; }
    catch(e) { toast('删除失败'); return false; }
}

document.addEventListener('DOMContentLoaded', () => {

    // Side panel tab switching
    document.querySelectorAll('.zectrix-side-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            const side = tab.dataset.sideTab;
            document.querySelectorAll('.zectrix-side-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.zectrix-side-content').forEach(c => c.classList.remove('active'));
            tab.classList.add('active');
            const target = document.querySelector('.zectrix-side-content[data-side-content="' + side + '"]');
            if (target) target.classList.add('active');
        });
    });

    // Filter buttons
    document.querySelectorAll('.zectrix-filter-btn[data-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.zectrix-filter-btn[data-filter]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            zx.filter = btn.dataset.filter;
            renderTodos();
        });
    });

    // Add Todo
    const addBtn = document.getElementById('zectrix-add-btn');
    if (addBtn) {
        addBtn.addEventListener('click', () => {
            const titleInput = document.getElementById('zectrix-form-title');
            const dateInput = document.getElementById('zectrix-form-date');
            const prioritySelect = document.getElementById('zectrix-form-priority');
            const formTitle = document.querySelector('.zectrix-form-header h3');
            if (titleInput) titleInput.value = '';
            if (dateInput) dateInput.value = '';
            if (prioritySelect) prioritySelect.value = 'medium';
            if (formTitle) formTitle.textContent = '新建待办';
            document.querySelectorAll('.zectrix-side-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.zectrix-side-content').forEach(c => c.classList.remove('active'));
            const todoTab = document.querySelector('.zectrix-side-tab[data-side-tab="todo"]');
            const todoContent = document.querySelector('.zectrix-side-content[data-side-content="todo"]');
            if (todoTab) todoTab.classList.add('active');
            if (todoContent) todoContent.classList.add('active');
            document.querySelectorAll('.zectrix-todo-item.selected').forEach(i => i.classList.remove('selected'));
        });
    }

    // Todo item click → form
    document.addEventListener('click', (e) => {
        const item = e.target.closest('.zectrix-todo-item');
        if (item && !e.target.closest('.zectrix-todo-checkbox') && !e.target.closest('.zectrix-todo-delete')) {
            const title = item.querySelector('.zectrix-todo-title')?.textContent;
            const titleInput = document.getElementById('zectrix-form-title');
            const dateInput = document.getElementById('zectrix-form-date');
            const priorityEl = item.querySelector('.zectrix-todo-priority');
            const prioritySelect = document.getElementById('zectrix-form-priority');
            const formTitle = document.querySelector('.zectrix-form-header h3');
            if (titleInput) titleInput.value = title || '';
            if (dateInput) dateInput.value = '';
            if (prioritySelect && priorityEl) {
                const cls = priorityEl.className;
                prioritySelect.value = cls.includes('high') ? 'high' : cls.includes('low') ? 'low' : 'medium';
            }
            if (formTitle) formTitle.textContent = '编辑待办';
            document.querySelectorAll('.zectrix-side-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.zectrix-side-content').forEach(c => c.classList.remove('active'));
            const todoTab = document.querySelector('.zectrix-side-tab[data-side-tab="todo"]');
            const todoContent = document.querySelector('.zectrix-side-content[data-side-content="todo"]');
            if (todoTab) todoTab.classList.add('active');
            if (todoContent) todoContent.classList.add('active');
            document.querySelectorAll('.zectrix-todo-item.selected').forEach(i => i.classList.remove('selected'));
            item.classList.add('selected');
        }
    });

    // Form submit
    const todoForm = document.getElementById('zectrix-todo-form');
    if (todoForm) {
        todoForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const titleInput = document.getElementById('zectrix-form-title');
            const dateInput = document.getElementById('zectrix-form-date');
            const prioritySelect = document.getElementById('zectrix-form-priority');
            const title = titleInput?.value.trim();
            if (!title) return;
            const priority = prioritySelect?.value || 'medium';
            const date = dateInput?.value || '';
            const selectedItem = document.querySelector('.zectrix-todo-item.selected');
            if (selectedItem) {
                const id = selectedItem.dataset.id;
                await updateTodo(id, { content: title, date, priority, state: selectedItem.classList.contains('completed') ? 1 : 0 });
                selectedItem.classList.remove('selected');
            }
            if (titleInput) titleInput.value = '';
            if (dateInput) dateInput.value = '';
            if (prioritySelect) prioritySelect.value = 'medium';
            const formTitle = document.querySelector('.zectrix-form-header h3');
            if (formTitle) formTitle.textContent = '新建待办';
        });
    }

    // Cancel
    const cancelBtn = document.getElementById('zectrix-form-cancel');
    if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
            const titleInput = document.getElementById('zectrix-form-title');
            const dateInput = document.getElementById('zectrix-form-date');
            const prioritySelect = document.getElementById('zectrix-form-priority');
            const formTitle = document.querySelector('.zectrix-form-header h3');
            if (titleInput) titleInput.value = '';
            if (dateInput) dateInput.value = '';
            if (prioritySelect) prioritySelect.value = 'medium';
            if (formTitle) formTitle.textContent = '新建待办';
            document.querySelectorAll('.zectrix-todo-item.selected').forEach(i => i.classList.remove('selected'));
        });
    }

    // Todo toggle & delete
    document.addEventListener('click', async (e) => {
        const toggle = e.target.closest('.zectrix-todo-checkbox');
        if (toggle) {
            const item = toggle.closest('.zectrix-todo-item');
            if (item) {
                item.classList.toggle('completed');
                const id = item.dataset.id;
                const done = item.classList.contains('completed');
                if (id) {
                    const todo = zx.todos.find(t => t.id == id || t.id === id);
                    if (todo) { todo.state = done ? 1 : 0; await updateTodo(id, { state: todo.state }); }
                }
            }
        }
        const del = e.target.closest('.zectrix-todo-delete');
        if (del) {
            const item = del.closest('.zectrix-todo-item');
            if (item) { await deleteTodo(item.dataset.id); }
        }
    });

    // Image push
    const fileInput = document.getElementById('zectrix-push-file');
    const pushImgBtn = document.getElementById('zectrix-push-img-btn');
    if (fileInput && pushImgBtn) {
        fileInput.addEventListener('change', () => { pushImgBtn.disabled = !fileInput.files || fileInput.files.length === 0; });
        pushImgBtn.addEventListener('click', async () => {
            if (!zx.connected || !zx.selectedDevice) { toast('请先连接设备'); return; }
            if (!fileInput.files || fileInput.files.length === 0) return;
            pushImgBtn.disabled = true; pushImgBtn.textContent = '推送中...';
            try {
                const dither = document.getElementById('zectrix-push-dither')?.checked ? 1 : 0;
                const page = document.getElementById('zectrix-push-img-page')?.value;
                for (let i = 0; i < fileInput.files.length; i++) {
                    const file = fileInput.files[i];
                    const base64 = await new Promise((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result.split(',')[1]);
                        reader.onerror = reject;
                        reader.readAsDataURL(file);
                    });
                    await apiPost('/push/image', { device: zx.selectedDevice, image: base64, filename: file.name, dither, page: page ? parseInt(page) : undefined });
                }
                toast('图片推送成功'); fileInput.value = ''; pushImgBtn.disabled = true;
            } catch(e) { toast('推送失败'); }
            finally { pushImgBtn.disabled = false; pushImgBtn.textContent = '推送图片'; }
        });
    }

    // Text push
    const pushTextBtn = document.getElementById('zectrix-push-text-btn');
    if (pushTextBtn) {
        pushTextBtn.addEventListener('click', async () => {
            if (!zx.connected || !zx.selectedDevice) { toast('请先连接设备'); return; }
            const textarea = document.getElementById('zectrix-push-textarea');
            const fontSize = document.getElementById('zectrix-push-fontsize')?.value;
            const page = document.getElementById('zectrix-push-text-page')?.value;
            const text = textarea?.value.trim();
            if (!text) return;
            pushTextBtn.disabled = true; pushTextBtn.textContent = '推送中...';
            try {
                await apiPost('/push/text', { device: zx.selectedDevice, text, fontSize: fontSize ? parseInt(fontSize) : 20, page: page ? parseInt(page) : undefined });
                toast('文本推送成功'); if (textarea) textarea.value = '';
            } catch(e) { toast('推送失败'); }
            finally { pushTextBtn.disabled = false; pushTextBtn.textContent = '推送文本'; }
        });
    }

    // API Key connect
    const connectBtn = document.getElementById('zectrix-connect-btn');
    if (connectBtn) {
        connectBtn.addEventListener('click', async () => {
            const keyInput = document.getElementById('zectrix-apikey');
            const key = keyInput?.value.trim();
            if (!key) { toast('请输入 API Key'); return; }
            zx.apiKey = key;
            localStorage.setItem('zectrix_api_key', key);
            connectBtn.disabled = true; connectBtn.textContent = '连接中…';
            updateStatus('连接中…', 'offline');
            try {
                const data = await apiGet('/devices');
                if (!data) { connectBtn.disabled = false; connectBtn.textContent = '连接'; updateStatus('未连接', 'offline', 'API Key 无效'); return; }
                zx.connected = true;
                zx.devices = data.devices || data || [];
                if (zx.devices.length > 0 && !zx.selectedDevice) zx.selectedDevice = zx.devices[0].id;
                renderDevices();
                await loadTodos();
                updateStatus('已连接', 'online', zx.devices.length + ' 台设备');
                connectBtn.textContent = '已连接';
                setTimeout(() => { if (connectBtn) { connectBtn.textContent = '连接'; connectBtn.disabled = false; } }, 2000);
            } catch(e) { toast('连接失败'); connectBtn.disabled = false; connectBtn.textContent = '连接'; updateStatus('未连接', 'offline'); }
        });
    }

    // Refresh
    const refreshBtn = document.getElementById('zectrix-refresh-btn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', async () => {
            refreshBtn.textContent = '⟳';
            await loadDevices();
            await loadTodos();
            setTimeout(() => { if (refreshBtn) refreshBtn.textContent = '↻'; }, 500);
        });
    }

});

// Auto-init on load
if (zx.apiKey) {
    updateStatus('连接中…', 'offline');
    loadDevices();
    loadTodos();
} else {
    updateStatus('未连接', 'offline', '输入 API Key');
}
