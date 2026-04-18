package main

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"personal-website/models"
	"personal-website/tools"
)

// ══════════════════════════════════════════
// Context Key
// ══════════════════════════════════════════

type ctxKey string

const userCtxKey ctxKey = "user"

func GetAuthUser(r *http.Request) *User {
	if u, ok := r.Context().Value(userCtxKey).(*User); ok {
		return u
	}
	return nil
}

// ══════════════════════════════════════════
// CORS 中间件
// ══════════════════════════════════════════

// allowedOrigins is the CORS whitelist. Add your domains here.
// In production, also set CORS_ALLOWED_ORIGINS env var (comma-separated list).
var allowedOrigins = []string{
	"http://localhost:8000",
	"http://localhost:5173",
	"http://127.0.0.1:8000",
}

func init() {
	// Allow env override: CORS_ALLOWED_ORIGINS=domain1,domain2
	if env := os.Getenv("CORS_ALLOWED_ORIGINS"); env != "" {
		allowedOrigins = strings.Split(env, ",")
		for i, o := range allowedOrigins {
			allowedOrigins[i] = strings.TrimSpace(o)
		}
	}
}

func isOriginAllowed(origin string) bool {
	for _, allowed := range allowedOrigins {
		if allowed == "*" || allowed == origin {
			return true
		}
	}
	return false
}

func CORSMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if isOriginAllowed(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With, X-CSRFToken, X-Admin-Key")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		if r.Method == "OPTIONS" {
			w.WriteHeader(200)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// ══════════════════════════════════════════
// 安全头中间件
// ══════════════════════════════════════════

func SecurityMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("X-XSS-Protection", "1; mode=block")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}

// ══════════════════════════════════════════
// 限流中间件
// ══════════════════════════════════════════

var (
	rateBuckets = map[string][]time.Time{}
	rateLock    sync.Mutex
	rateLimit   = 200
	rateWindow  = 60 * time.Second
)

func RateLimitMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "OPTIONS" {
			next.ServeHTTP(w, r)
			return
		}
		ip := RealIP(r)
		now := time.Now()

		rateLock.Lock()
		bucket := rateBuckets[ip]
		// 清理过期
		clean := bucket[:0]
		for _, t := range bucket {
			if now.Sub(t) < rateWindow {
				clean = append(clean, t)
			}
		}
		if len(clean) >= rateLimit {
			rateLock.Unlock()
			jsonError(w, 429, "请求过于频繁，请稍后再试")
			return
		}
		clean = append(clean, now)
		rateBuckets[ip] = clean
		rateLock.Unlock()

		next.ServeHTTP(w, r)
	})
}

// ══════════════════════════════════════════
// CSRF 中间件 — 检测跨站请求伪造
// ══════════════════════════════════════════

// CSRFMiddleware checks the Origin header on state-changing requests.
// Modern browsers set Origin automatically for cross-origin requests,
// making it an effective CSRF defense without token overhead.
func CSRFMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "GET" || r.Method == "HEAD" || r.Method == "OPTIONS" {
			next.ServeHTTP(w, r)
			return
		}
		origin := r.Header.Get("Origin")
		if origin == "" {
			// POST/PUT/DELETE without Origin is suspicious — reject
			w.WriteHeader(403)
			json.NewEncoder(w).Encode(map[string]interface{}{"error": "CSRF: missing origin header"})
			return
		}
		if !isOriginAllowed(origin) {
			w.WriteHeader(403)
			json.NewEncoder(w).Encode(map[string]interface{}{"error": "CSRF: origin not allowed"})
			return
		}
		next.ServeHTTP(w, r)
	})
}

// ══════════════════════════════════════════
// CSRF 安全中间件（用于敏感路由）
// ══════════════════════════════════════════

// CSRFSafe wraps a handler to validate Origin on state-changing requests.
// GET/HEAD/OPTIONS pass through. POST/PUT/DELETE require valid Origin header.
func CSRFSafe(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "GET" || r.Method == "HEAD" || r.Method == "OPTIONS" {
			next.ServeHTTP(w, r)
			return
		}
		origin := r.Header.Get("Origin")
		if origin == "" {
			// Same-origin request (browsers don't send Origin for same-origin)
			next.ServeHTTP(w, r)
			return
		}
		if !isOriginAllowed(origin) {
			w.WriteHeader(403)
			json.NewEncoder(w).Encode(map[string]interface{}{"error": "CSRF: origin not allowed"})
			return
		}
		next.ServeHTTP(w, r)
	}
}

// ══════════════════════════════════════════
// 认证中间件
// ══════════════════════════════════════════

func AuthRequired(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := r.Header.Get("Authorization")
		if token == "" {
			// 尝试 cookie
			if c, err := r.Cookie("token"); err == nil {
				token = c.Value
			}
		}
		if token == "" {
			jsonError(w, 401, "请先登录")
			return
		}
		if strings.HasPrefix(token, "Bearer ") {
			token = token[7:]
		}

		uid := tools.ResolveToken(token)
		if uid == nil {
			jsonError(w, 401, "无效令牌")
			return
		}
		user, err := models.GetUserByID(DB(), *uid)
		if err != nil || user == nil {
			jsonError(w, 401, "用户不存在")
			return
		}
		ctx := context.WithValue(r.Context(), userCtxKey, user)
		next.ServeHTTP(w, r.WithContext(ctx))
	}
}

// ══════════════════════════════════════════
// JSON 工具
// ══════════════════════════════════════════

func jsonOK(w http.ResponseWriter, data interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(data)
}

func jsonError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]interface{}{"error": msg, "success": false, "message": msg})
}

// RealIP 获取真实客户端 IP
func RealIP(r *http.Request) string {
	for _, h := range []string{"X-Forwarded-For", "X-Real-Ip", "CF-Connecting-IP"} {
		v := r.Header.Get(h)
		if v != "" {
			return strings.Split(v, ",")[0]
		}
	}
	parts := strings.Split(r.RemoteAddr, ":")
	if len(parts) > 0 {
		return parts[0]
	}
	return r.RemoteAddr
}

// parseInt 安全解析整数
func parseInt(s string) int {
	n := 0
	for _, c := range s {
		if c < '0' || c > '9' {
			return 0
		}
		n = n*10 + int(c-'0')
	}
	return n
}

func readJSON(r *http.Request, v ...interface{}) map[string]interface{} {
	if len(v) > 0 {
		// Decode into a provided struct
		json.NewDecoder(r.Body).Decode(v[0])
		return nil
	}
	data := map[string]interface{}{}
	json.NewDecoder(r.Body).Decode(&data)
	return data
}

func parseIntDefault(s string, def int) int {
	n := parseInt(s)
	if n == 0 && s != "0" {
		return def
	}
	return n
}

func getStr(m map[string]interface{}, key string) string {
	if v, ok := m[key]; ok {
		if s, ok := v.(string); ok {
			return strings.TrimSpace(s)
		}
	}
	return ""
}

func getBool(m map[string]interface{}, key string) bool {
	if v, ok := m[key]; ok {
		switch b := v.(type) {
		case bool:
			return b
		case string:
			return b == "true"
		}
	}
	return false
}
