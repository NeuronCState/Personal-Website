// handlers/handlers.go — shared handler infrastructure
package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"

	"personal-website/middleware"
)

// Re-export GetAuthUser from middleware so all handlers can use it.
var GetAuthUser = middleware.GetAuthUser

// Root is the dependency container for all handlers.
// Pass the DB connection at construction time.
type Root struct {
	DB *sql.DB
}

// JSONOK sends a successful JSON response.
func (r *Root) JSONOK(w http.ResponseWriter, data interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(data)
}

// JSONError sends an error JSON response.
func (r *Root) JSONError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]interface{}{"error": msg, "success": false, "message": msg})
}

// parseInt parses a decimal integer string; returns 0 on failure.
func (r *Root) parseInt(s string) int {
	n := 0
	for _, c := range s {
		if c < '0' || c > '9' {
			return 0
		}
		n = n*10 + int(c-'0')
	}
	return n
}

// parseIntDefault returns def if parseInt returns 0 for non-zero input.
func (r *Root) parseIntDefault(s string, def int) int {
	n := r.parseInt(s)
	if n == 0 && s != "0" {
		return def
	}
	return n
}

// getStr safely extracts a trimmed string from a map.
func (r *Root) getStr(m map[string]interface{}, key string) string {
	if v, ok := m[key]; ok {
		if s, ok := v.(string); ok {
			return strings.TrimSpace(s)
		}
	}
	return ""
}

// getBool safely extracts a bool from a map.
func (r *Root) getBool(m map[string]interface{}, key string) bool {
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

// readJSON decodes the request body into a map or provided struct.
func (r *Root) readJSON(rx *http.Request, v ...interface{}) map[string]interface{} {
	if len(v) > 0 {
		json.NewDecoder(rx.Body).Decode(v[0])
		return nil
	}
	data := map[string]interface{}{}
	json.NewDecoder(rx.Body).Decode(&data)
	return data
}

// Package-level config setters (called from main.go before serving)

// SetBlogUploadDir sets the blog upload directory.
func SetBlogUploadDir(dir string) {
	BLOG_UPLOAD_DIR = dir
}

// ProjectRoot is the server's project root directory.
var ProjectRoot string

// SetProjectRoot sets the project root for handlers that need file paths.
func SetProjectRoot(root string) {
	ProjectRoot = root
}
