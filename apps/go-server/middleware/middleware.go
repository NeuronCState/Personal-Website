// middleware/middleware.go — HTTP middleware (CORS, CSRF, Auth, Security, RateLimit)
package middleware

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"personal-website/models"
	"personal-website/tools"
)

// ── Context Key ────────────────────────────────────────────

type ctxKey string

const userCtxKey ctxKey = "user"

// ── User type (from models) ────────────────────────────────

type User = models.User

// GetAuthUser extracts the authenticated user from the request context.
func GetAuthUser(r *http.Request) *User {
	if u, ok := r.Context().Value(userCtxKey).(*User); ok {
		return u
	}
	return nil
}

// WithUser returns a new context with the user attached.
func WithUser(ctx context.Context, user *User) context.Context {
	return context.WithValue(ctx, userCtxKey, user)
}

// ── CORS Middleware ────────────────────────────────────────

var allowedOrigins = []string{
	"http://localhost:8000",
	"http://localhost:5173",
	"http://127.0.0.1:8000",
}

func init() {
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

// CORSMiddleware enables Cross-Origin Resource Sharing.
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

// ── Security Middleware ─────────────────────────────────────

func SecurityMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("X-XSS-Protection", "1; mode=block")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}

// ── Rate Limit Middleware ──────────────────────────────────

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
		clean := bucket[:0]
		for _, t := range bucket {
			if now.Sub(t) < rateWindow {
				clean = append(clean, t)
			}
		}
		if len(clean) >= rateLimit {
			rateLock.Unlock()
			JSONError(w, 429, "请求过于频繁，请稍后再试")
			return
		}
		clean = append(clean, now)
		rateBuckets[ip] = clean
		rateLock.Unlock()

		next.ServeHTTP(w, r)
	})
}

// ── CSRF Middleware ────────────────────────────────────────

// CSRFMiddleware checks the Origin header on state-changing requests.
func CSRFMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "GET" || r.Method == "HEAD" || r.Method == "OPTIONS" {
			next.ServeHTTP(w, r)
			return
		}
		origin := r.Header.Get("Origin")
		if origin == "" {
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

// CSRFSafe wraps a handler to validate Origin on state-changing requests.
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

// ── Auth Middleware ─────────────────────────────────────────

// AuthRequired wraps a handler to require a valid auth token.
// The DB is required to look up the user.
func AuthRequired(next http.HandlerFunc, db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := r.Header.Get("Authorization")
		if token == "" {
			if c, err := r.Cookie("token"); err == nil {
				token = c.Value
			}
		}
		if token == "" {
			JSONError(w, 401, "请先登录")
			return
		}
		if strings.HasPrefix(token, "Bearer ") {
			token = token[7:]
		}

		uid := tools.ResolveToken(token)
		if uid == nil {
			JSONError(w, 401, "无效令牌")
			return
		}
		user, err := models.GetUserByID(db, *uid)
		if err != nil || user == nil {
			JSONError(w, 401, "用户不存在")
			return
		}
		ctx := WithUser(r.Context(), user)
		next.ServeHTTP(w, r.WithContext(ctx))
	}
}

// ── JSON Helpers ────────────────────────────────────────────

func JSONOK(w http.ResponseWriter, data interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(data)
}

func JSONError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]interface{}{"error": msg, "success": false, "message": msg})
}

// ── RealIP ────────────────────────────────────────────────

func RealIP(r *http.Request) string {
	for _, h := range []string{"X-Forwarded-For", "X-Real-Ip", "CF-Connecting-IP"} {
		if v := r.Header.Get(h); v != "" {
			return strings.Split(v, ",")[0]
		}
	}
	parts := strings.Split(r.RemoteAddr, ":")
	if len(parts) > 0 {
		return parts[0]
	}
	return r.RemoteAddr
}

// ── parseInt ───────────────────────────────────────────────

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

func ReadJSON(r *http.Request, v ...interface{}) map[string]interface{} {
	if len(v) > 0 {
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

func GetStr(m map[string]interface{}, key string) string {
	if v, ok := m[key]; ok {
		if s, ok := v.(string); ok {
			return strings.TrimSpace(s)
		}
	}
	return ""
}

func GetBool(m map[string]interface{}, key string) bool {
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
