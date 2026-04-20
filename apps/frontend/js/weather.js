// weather.js — 天气小组件
// 由后端 /api/weather 接口提供数据 (wttr.in)

let weatherCity = localStorage.getItem('weather_city') || 'Shenyang';
let weatherCache = null;
let weatherCacheTime = 0;
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

// 初始化天气小组件
document.addEventListener('DOMContentLoaded', () => {
  // 显示小组件
  const widget = document.getElementById('weather-widget');
  if (widget) widget.style.display = 'flex';

  // 恢复记忆的城市
  const input = document.getElementById('weather-city-input');
  if (input) input.value = weatherCity;

  fetchWeather();
});

// 切换天气面板显示
function toggleWeatherWidget() {
  const panel = document.getElementById('weather-panel');
  if (!panel) return;
  if (panel.style.display === 'none') {
    panel.style.display = 'block';
    document.getElementById('weather-city-input').focus();
  } else {
    panel.style.display = 'none';
  }
}

// 获取天气数据
async function fetchWeather(city) {
  if (!city) {
    city = document.getElementById('weather-city-input')?.value.trim() || weatherCity;
  }

  if (!city) return;

  // 检查缓存
  if (weatherCache && weatherCache.city === city &&
      Date.now() - weatherCacheTime < CACHE_TTL) {
    renderWeather(weatherCache);
    return;
  }

  try {
    const resp = await fetch(`${API_BASE}/api/weather?city=${encodeURIComponent(city)}`);
    const data = await resp.json();

    if (data.success) {
      weatherCache = data;
      weatherCacheTime = Date.now();
      weatherCity = city;
      localStorage.setItem('weather_city', city);
      renderWeather(data);
    } else {
      showWeatherError(data.error || '获取天气失败');
    }
  } catch (e) {
    console.warn('[Weather] fetchWeather error:', e);
    // 离线降级：显示缓存
    if (weatherCache) {
      renderWeather(weatherCache);
    } else {
      showWeatherError('网络异常');
    }
  }
}

// 渲染天气数据
function renderWeather(data) {
  const icon = data.icon || '🌡️';
  const temp = data.temperature_c !== undefined ? `${Math.round(data.temperature_c)}°` : '--°';
  const city = data.area_name || data.city || '--';

  // 顶部按钮
  document.getElementById('weather-icon-text').textContent = icon;
  document.getElementById('weather-temp-text').textContent = temp;
  document.getElementById('weather-city-text').textContent = city;

  // 展开面板
  document.getElementById('weather-main-icon').textContent = icon;
  document.getElementById('weather-main-temp').textContent =
    data.temperature_c !== undefined ? `${Math.round(data.temperature_c)}°C` : '--°C';
  document.getElementById('weather-main-desc').textContent = data.description_cn || data.description || '--';
  document.getElementById('weather-humidity').textContent = data.humidity !== undefined ? `${data.humidity}%` : '--%';
  document.getElementById('weather-wind').textContent = data.wind_speed_kmh !== undefined ? `${data.wind_speed_kmh} km/h` : '--km/h';
  document.getElementById('weather-pressure').textContent = data.pressure_mb !== undefined ? `${data.pressure_mb} hPa` : '--hPa';
  document.getElementById('weather-uv').textContent = data.uv_index !== undefined ? data.uv_index : '--';

  // 隐藏错误
  const errEl = document.getElementById('weather-error');
  if (errEl) errEl.style.display = 'none';
}

function showWeatherError(msg) {
  document.getElementById('weather-main-desc').textContent = msg;
}

// 天气面板关闭
function closeWeatherPanel() {
  document.getElementById('weather-panel').style.display = 'none';
}
