// zectrix.go — Zectrix 墨水屏设备 API 反向代理
// 前端: /api/zectrix/*  →  后端代理 →  https://api.zectrix.net/api/v1/device/proxy/*
package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// Zectrix API 基础地址（来自官方文档）
const zectrixAPI = "https://api.zectrix.net/api/v1/device/proxy"

// getAPIKey 从请求 Header X-API-Key 获取
func getAPIKey(r *http.Request) string {
	return r.Header.Get("X-API-Key")
}

// writeJSON 统一 JSON 响应
func writeJSON(w http.ResponseWriter, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

// proxyToZectrix 将请求转发到 Zectrix 官方 API
// method: GET/POST/PUT/DELETE
// path:   Zectrix API 路径（不含 base URL）
// query:  可选的 QueryString 参数
// body:   请求体（nil 表示无 body）
func proxyToZectrix(w http.ResponseWriter, r *http.Request, method, path string, query url.Values, body interface{}) {
	apiKey := getAPIKey(r)
	if apiKey == "" {
		http.Error(w, `{"error": "Missing X-API-Key"}`, http.StatusUnauthorized)
		return
	}

	// 构建完整的 target URL
	target := zectrixAPI + path
	if query != nil && len(query) > 0 {
		target += "?" + query.Encode()
	}

	// 序列化 body（如果存在）
	var bodyReader io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			http.Error(w, `{"error": "bad request body"}`, http.StatusBadRequest)
			return
		}
		bodyReader = bytes.NewReader(data)
	}

	req, err := http.NewRequest(method, target, bodyReader)
	if err != nil {
		http.Error(w, `{"error": "upstream error"}`, http.StatusBadGateway)
		return
	}

	req.Header.Set("X-API-Key", apiKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "PersonalWebsite/1.0")

	// 转发原始 ClientIP
	if ip := r.Header.Get("X-Forwarded-For"); ip != "" {
		req.Header.Set("X-Real-IP", strings.Split(ip, ",")[0])
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		http.Error(w, `{"error": "cannot reach Zectrix API"}`, http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	// 透传响应状态和 body
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(resp.StatusCode)
	io.Copy(w, resp.Body)
}

// ── 设备管理 ─────────────────────────────────────────────

// GET /api/zectrix/devices
// → GET /api/v1/device/proxy/device/list
func handleZectrixDevices(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}
	query := url.Values{"api_key": []string{getAPIKey(r)}}
	proxyToZectrix(w, r, http.MethodGet, "/device/list", query, nil)
}

// GET /api/zectrix/bind
// → GET /api/v1/device/proxy/device/bind
func handleZectrixBind(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}
	query := url.Values{"api_key": []string{getAPIKey(r)}}
	proxyToZectrix(w, r, http.MethodGet, "/device/bind", query, nil)
}

// ── 待办事项 ─────────────────────────────────────────────

// GET /api/zectrix/todos
// → GET /api/v1/device/proxy/todo/list
func handleZectrixTodos(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}
	query := url.Values{"api_key": []string{getAPIKey(r)}}
	proxyToZectrix(w, r, http.MethodGet, "/todo/list", query, nil)
}

// POST /api/zectrix/todos
// → POST /api/v1/device/proxy/todo/add
func handleZectrixTodoAdd(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}
	var body map[string]interface{}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, `{"error": "invalid json"}`, http.StatusBadRequest)
		return
	}
	body["api_key"] = getAPIKey(r)
	proxyToZectrix(w, r, http.MethodPost, "/todo/add", nil, body)
}

// PUT /api/zectrix/todos/{id}/state
// → PUT /api/v1/device/proxy/todo/state
func handleZectrixTodoState(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}
	// 从 path 提取 todo ID: /api/zectrix/todos/123/state
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/zectrix/todos/"), "/")
	idStr := parts[0]

	var body map[string]interface{}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, `{"error": "invalid json"}`, http.StatusBadRequest)
		return
	}
	body["api_key"] = getAPIKey(r)
	body["id"] = idStr
	proxyToZectrix(w, r, http.MethodPut, "/todo/state", nil, body)
}

// DELETE /api/zectrix/todos/{id}
// → DELETE /api/v1/device/proxy/todo/delete?id=...
func handleZectrixTodoDelete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}
	idStr := strings.TrimPrefix(r.URL.Path, "/api/zectrix/todos/")
	query := url.Values{
		"api_key": []string{getAPIKey(r)},
		"id":      []string{idStr},
	}
	proxyToZectrix(w, r, http.MethodDelete, "/todo/delete", query, nil)
}

// ── 墨水屏推送 ───────────────────────────────────────────

// POST /api/zectrix/push/text
// → POST /api/v1/device/proxy/push/text
// Body: { device_id, content, font_size?, page? }
func handleZectrixPushText(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}
	var body map[string]interface{}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, `{"error": "invalid json"}`, http.StatusBadRequest)
		return
	}
	if body["device_id"] == nil || body["content"] == nil {
		http.Error(w, `{"error": "device_id and content required"}`, http.StatusBadRequest)
		return
	}
	body["api_key"] = getAPIKey(r)
	proxyToZectrix(w, r, http.MethodPost, "/push/text", nil, body)
}

// POST /api/zectrix/push/image
// → POST /api/v1/device/proxy/push/pic
// Body: { device_id, image: base64, dither: 0|1, page? }
func handleZectrixPushImage(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		DeviceID string `json:"device_id"`
		Image    string `json:"image"` // base64 encoded
		Dither   int    `json:"dither"`
		Page     int    `json:"page"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, `{"error": "invalid json"}`, http.StatusBadRequest)
		return
	}
	if body.DeviceID == "" || body.Image == "" {
		http.Error(w, `{"error": "device_id and image required"}`, http.StatusBadRequest)
		return
	}

	// 验证 base64 长度（≤2MB 图片 ≈ ~2.7MB base64）
	if len(body.Image) > 3*1024*1024 {
		http.Error(w, `{"error": "image too large (max 2MB)"}`, http.StatusBadRequest)
		return
	}

	// Zectrix API 的 push/pic 接受 data=base64 格式
	upstreamBody := url.Values{
		"api_key":  []string{getAPIKey(r)},
		"deviceid": []string{body.DeviceID},
		"data":     []string{body.Image},
		"dither":   []string{strconv.Itoa(body.Dither)},
	}
	if body.Page > 0 {
		upstreamBody["page"] = []string{strconv.Itoa(body.Page)}
	}

	req, err := http.NewRequest(http.MethodPost, zectrixAPI+"/push/pic", strings.NewReader(upstreamBody.Encode()))
	if err != nil {
		http.Error(w, `{"error": "upstream error"}`, http.StatusBadGateway)
		return
	}
	req.Header.Set("X-API-Key", getAPIKey(r))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		http.Error(w, `{"error": "cannot reach Zectrix API"}`, http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(resp.StatusCode)
	io.Copy(w, resp.Body)
}
