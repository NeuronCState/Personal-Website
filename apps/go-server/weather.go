package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// WeatherHandler 返回 wttr.in 解析后的天气数据
// GET /api/weather?city=城市名
func handleWeather(w http.ResponseWriter, r *http.Request) {
	city := strings.TrimSpace(r.URL.Query().Get("city"))
	if city == "" {
		city = "Beijing"
	}

	data, err := fetchWeather(city)
	if err != nil {
		jsonError(w, 502, "天气获取失败: "+err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(data)
}

// fetchWeather 从 wttr.in 获取并解析天气
func fetchWeather(city string) (map[string]interface{}, error) {
	// wttr.in 支持中文城市名，但 URL 需要编码
	encodedCity := url.PathEscape(city)
	// 使用 ?format=j1 获取 JSON 格式
	resp, err := http.Get(fmt.Sprintf("https://wttr.in/%s?format=j1", encodedCity))
	if err != nil {
		return nil, fmt.Errorf("请求失败: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("wttr.in 返回状态码: %d", resp.StatusCode)
	}

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("读取响应失败: %w", err)
	}

	return parseWeatherJSON(body, city)
}

// parseWeatherJSON 解析 wttr.in 的 j1 JSON 格式
func parseWeatherJSON(body []byte, city string) (map[string]interface{}, error) {
	var raw struct {
		CurrentCondition []struct {
			TempC       string `json:"temp_C"`
			TempF       string `json:"temp_F"`
			WeatherCode string `json:"weatherCode"`
			WeatherDesc []struct {
				Value string `json:"value"`
			} `json:"weatherDesc"`
			Humidity   string `json:"humidity"`
			WindspeedKmph string `json:"windspeedKmph"`
			Winddir16  string `json:"winddir16"`
			Pressure   string `json:"pressure"`
			Visibility string `json:"visibility"`
			UVIndex    string `json:"UVIndex"`
		} `json:"current_condition"`
		NearestArea []struct {
			AreaName []struct {
				Value string `json:"value"`
			} `json:"areaName"`
			Country []struct {
				Value string `json:"value"`
			} `json:"country"`
			Region []struct {
				Value string `json:"value"`
			} `json:"region"`
		} `json:"nearest_area"`
		Weather []struct {
			Date string `json:"date"`
			MaxTempC string `json:"maxTempC"`
			MinTempC string `json:"minTempC"`
		} `json:"weather"`
	}

	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, fmt.Errorf("JSON 解析失败: %w", err)
	}

	result := map[string]interface{}{
		"city":       city,
		"success":    true,
		"source":     "wttr.in",
	}

	// 当前位置
	if len(raw.NearestArea) > 0 {
		area := raw.NearestArea[0]
		if len(area.AreaName) > 0 {
			result["area_name"] = area.AreaName[0].Value
		}
		if len(area.Country) > 0 {
			result["country"] = area.Country[0].Value
		}
		if len(area.Region) > 0 {
			result["region"] = area.Region[0].Value
		}
	}

	// 当前天气
	if len(raw.CurrentCondition) > 0 {
		cc := raw.CurrentCondition[0]

		tempC, _ := strconv.ParseFloat(cc.TempC, 64)
		humidity, _ := strconv.Atoi(cc.Humidity)
		windSpeed, _ := strconv.Atoi(cc.WindspeedKmph)
		pressure, _ := strconv.Atoi(cc.Pressure)
		uvIndex, _ := strconv.Atoi(cc.UVIndex)
		visibility, _ := strconv.Atoi(cc.Visibility)

		result["temperature_c"] = tempC
		result["temperature_f"], _ = strconv.ParseFloat(cc.TempF, 64)
		result["humidity"] = humidity
		result["wind_speed_kmh"] = windSpeed
		result["wind_direction"] = cc.Winddir16
		result["pressure_mb"] = pressure
		result["visibility_km"] = visibility
		result["uv_index"] = uvIndex
		result["weather_code"] = cc.WeatherCode

		// 天气描述（英文）
		if len(cc.WeatherDesc) > 0 {
			desc := cc.WeatherDesc[0].Value
			result["description"] = desc
			result["description_cn"] = translateWeatherDesc(desc)
			result["icon"] = getWeatherIcon(cc.WeatherCode)
		}
	}

	// 未来几天
	var forecast []map[string]interface{}
	for i, day := range raw.Weather {
		forecast = append(forecast, map[string]interface{}{
			"date":      day.Date,
			"max_temp":  day.MaxTempC,
			"min_temp":  day.MinTempC,
			"day_index": i,
		})
	}
	result["forecast"] = forecast

	return result, nil
}

// translateWeatherDesc 将英文天气描述翻译为中文
func translateWeatherDesc(desc string) string {
	desc = strings.ToLower(desc)
	switch {
	case strings.Contains(desc, "sunny") || strings.Contains(desc, "clear"):
		return "晴朗"
	case strings.Contains(desc, "partly"):
		return "多云"
	case strings.Contains(desc, "cloudy") || strings.Contains(desc, "overcast"):
		return "阴天"
	case strings.Contains(desc, "mist") || strings.Contains(desc, "fog"):
		return "雾"
	case strings.Contains(desc, "rain"):
		return "雨天"
	case strings.Contains(desc, "drizzle"):
		return "毛毛雨"
	case strings.Contains(desc, "shower"):
		return "阵雨"
	case strings.Contains(desc, "snow"):
		return "雪天"
	case strings.Contains(desc, "sleet"):
		return "雨夹雪"
	case strings.Contains(desc, "thunder"):
		return "雷暴"
	case strings.Contains(desc, "hail"):
		return "冰雹"
	case strings.Contains(desc, "wind"):
		return "大风"
	default:
		return desc
	}
}

// getWeatherIcon 根据 wttr.in 天气码返回 emoji 图标
// wttr.in 天气码参考: https://wttr.in/weatherapi.txt
func getWeatherIcon(code string) string {
	// 常见天气码
	codes := map[string]string{
		"113": "☀️",  // Sunny / Clear
		"116": "⛅",  // Partly cloudy
		"119": "☁️",  // Cloudy
		"122": "☁️",  // Overcast
		"143": "🌫️",  // Mist / Fog
		"176": "🌦️",  // Patchy rain nearby
		"179": "🌨️",  // Patchy snow nearby
		"182": "🌨️",  // Patchy sleet nearby
		"185": "🌨️",  // Patchy freezing drizzle nearby
		"200": "⛈️",  // Thundery outbreaks
		"227": "🌨️",  // Blowing snow
		"230": "❄️",  // Blizzard
		"248": "🌫️",  // Fog
		"260": "🌫️",  // Freezing fog
		"263": "🌧️",  // Patchy light drizzle
		"266": "🌧️",  // Light drizzle
		"281": "🌨️",  // Freezing drizzle
		"284": "🌨️",  // Heavy freezing drizzle
		"293": "🌧️",  // Patchy light rain
		"296": "🌧️",  // Light rain
		"299": "🌧️",  // Moderate rain at times
		"302": "🌧️",  // Moderate rain
		"305": "🌧️",  // Heavy rain at times
		"308": "🌧️",  // Heavy rain
		"311": "🌨️",  // Light freezing rain
		"314": "🌨️",  // Moderate or heavy freezing rain
		"317": "🌨️",  // Light sleet
		"320": "🌨️",  // Moderate or heavy sleet
		"323": "🌨️",  // Patchy light snow
		"326": "🌨️",  // Light snow
		"329": "🌨️",  // Moderate or heavy snow
		"332": "❄️",  // Heavy snow
		"335": "🌨️",  // Patchy heavy snow
		"338": "❄️",  // Heavy snow
		"350": "🌨️",  // Ice pellets
		"353": "🌦️",  // Light rain shower
		"356": "🌧️",  // Moderate or heavy rain shower
		"359": "🌧️",  // Torrential rain shower
		"362": "🌨️",  // Light sleet showers
		"365": "🌨️",  // Moderate or heavy sleet showers
		"368": "🌨️",  // Light snow showers
		"371": "🌨️",  // Moderate or heavy snow showers
		"374": "🌨️",  // Light showers of ice pellets
		"377": "🌨️",  // Moderate or heavy showers of ice pellets
		"386": "🌩️",  // Patchy light rain with thunder
		"389": "⛈️",  // Moderate or heavy rain with thunder
		"392": "🌩️",  // Patchy light snow with thunder
		"395": "⛈️",  // Moderate or heavy snow with thunder
	}

	// 尝试精确匹配
	if icon, ok := codes[code]; ok {
		return icon
	}

	// 尝试数字前缀匹配
	for prefix, icon := range codes {
		if strings.HasPrefix(code, prefix[:1]) {
			return icon
		}
	}

	// 兜底
	return "🌡️"
}
