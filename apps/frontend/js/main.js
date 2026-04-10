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
        // SPA page links are handled by pages.js switchPage() — skip them here
        if (e.currentTarget.hasAttribute('data-page')) return;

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
