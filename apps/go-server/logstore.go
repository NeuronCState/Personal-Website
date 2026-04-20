package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"golang.org/x/crypto/bcrypt"
	"io"
	stdlog "log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/blevesearch/bleve"
	bq "github.com/blevesearch/bleve/search/query"
	"github.com/gorilla/websocket"

	"personal-website/tools"
)

// ══════════════════════════════════════════
// 请求日志存储
// ══════════════════════════════════════════

type LogRecord struct {
	Time        string `json:"time"`
	Method      string `json:"method"`
	Path        string `json:"path"`
	Status      int    `json:"status"`
	IP          string `json:"ip"`
	User        string `json:"user"`
	Duration    int64  `json:"duration_ms"`
	Error       bool   `json:"error"`
	Location    string `json:"location"`
	Detail      string `json:"detail"`
	Response    string `json:"response"`
}

type LogStore struct {
	mu       sync.Mutex
	requests []LogRecord
	clients  map[string]map[string]interface{}
	total    int
	errors   int
	limit    int
}

var logStore = &LogStore{
	requests: []LogRecord{},
	clients:  map[string]map[string]interface{}{},
	limit:    300,
}

func (ls *LogStore) AddRequest(rec LogRecord) {
	now := float64(time.Now().Unix())
	ls.mu.Lock()
	defer ls.mu.Unlock()

	ls.requests = append(ls.requests, rec)
	if len(ls.requests) > ls.limit {
		ls.requests = ls.requests[len(ls.requests)-ls.limit:]
	}
	ls.total++
	if rec.Error {
		ls.errors++
	}
	if rec.IP != "" {
		client := map[string]interface{}{
			"ip":        rec.IP,
			"last_seen": now,
			"path":      rec.Path,
			"status":    rec.Status,
			"method":    rec.Method,
			"user":      rec.User,
		}
		// 查询用户 nickname / real_name
		if DB != nil && rec.User != "" {
			var nickname, realName string
			DB().QueryRow("SELECT COALESCE(nickname,''), COALESCE(real_name,'') FROM users WHERE username=?", rec.User).Scan(&nickname, &realName)
			client["nickname"] = nickname
			client["has_real_name"] = realName != ""
			if realName != "" {
				client["user"] = realName
			}
		}
		ls.clients[rec.IP] = client
	}

	// Async: broadcast to WebSocket and index to Bleve (after lock release)
	go func() {
		snapshot := ls.Snapshot()
		if data, err := json.Marshal(snapshot); err == nil {
			wsBroadcast(data)
		}
		searchIndexAsync(RequestLogDoc{
			ID:        fmt.Sprintf("%d-%d", time.Now().UnixNano(), ls.total),
			Method:    rec.Method,
			Path:      rec.Path,
			Status:    rec.Status,
			Duration:  rec.Duration,
			RemoteIP:  rec.IP,
			UserAgent: "",
			Timestamp: time.Now().Format(time.RFC3339),
			User:      rec.User,
			Error:     rec.Error,
			Location:  "",
			Detail:    rec.Detail,
		})
	}()
}

func (ls *LogStore) Snapshot() map[string]interface{} {
	now := float64(time.Now().Unix())
	ls.mu.Lock()
	clients := make([]map[string]interface{}, 0, len(ls.clients))
	for _, c := range ls.clients {
		clients = append(clients, c)
	}
	active := 0
	for _, c := range clients {
		if ts, ok := c["last_seen"].(float64); ok && now-ts <= 60 {
			active++
		}
	}
	reqs := make([]LogRecord, len(ls.requests))
	copy(reqs, ls.requests)
	total := ls.total
	errors := ls.errors
	ls.mu.Unlock()

	// 取最后200条
	if len(reqs) > 200 {
		reqs = reqs[len(reqs)-200:]
	}

	// Enrich with geo
	for i := range reqs {
		reqs[i].Location = geoLookup(reqs[i].IP)
	}
	for _, c := range clients {
		if ip, ok := c["ip"].(string); ok {
			c["location"] = geoLookup(ip)
		}
	}

	return map[string]interface{}{
		"time":         time.Now().Format("2006-01-02 15:04:05"),
		"active_count": active,
		"total_count":  total,
		"error_count":  errors,
		"clients":      clients,
		"requests":     reqs,
	}
}

// ── IP 地理位置 ──

var (
	geoCache   = map[string]string{}
	geoCacheMu sync.RWMutex
)

func geoLookup(ip string) string {
	if ip == "" || strings.HasPrefix(ip, "127.") || strings.HasPrefix(ip, "10.") ||
		strings.HasPrefix(ip, "192.168.") || strings.HasPrefix(ip, "172.") || ip == "::1" {
		return "本地"
	}
	geoCacheMu.RLock()
	if v, ok := geoCache[ip]; ok {
		geoCacheMu.RUnlock()
		return v
	}
	geoCacheMu.RUnlock()

	// 异步查询
	go func() {
		loc := "未知"
		apiURL := fmt.Sprintf("http://ip-api.com/json/%s?fields=status,country,regionName,city&lang=zh-CN", url.QueryEscape(ip))
		client := &http.Client{Timeout: 3 * time.Second}
		resp, err := client.Get(apiURL)
		if err == nil {
			defer resp.Body.Close()
			var data map[string]interface{}
			if json.NewDecoder(resp.Body).Decode(&data) == nil {
				if data["status"] == "success" {
					country, _ := data["country"].(string)
					region, _ := data["regionName"].(string)
					city, _ := data["city"].(string)
					loc = strings.TrimSpace(country + " " + region + " " + city)
				}
			}
		}
		geoCacheMu.Lock()
		geoCache[ip] = loc
		geoCacheMu.Unlock()
	}()

	return ""
}

// ── 日志面板 /events ──

func handleLogEvents(w http.ResponseWriter, r *http.Request) {
	snapshot := logStore.Snapshot()

	// 包含系统监控数据(与 Python 版本一致)
	sysStats.mu.RLock()
	snapshot["system"] = sysStats.data
	sysStats.mu.RUnlock()

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(snapshot)
}

// ── DB Viewer API ──

func handleDBAPI(w http.ResponseWriter, r *http.Request) {
	if DB == nil {
		jsonError(w, 500, "数据库未初始化")
		return
	}

	// Admin key 验证（logs.js 用 X-Admin-Key）
	if r.Header.Get("X-Admin-Key") != "neroun-admin-2024" {
		if GetAuthUser(r) == nil {
			jsonError(w, 401, "请先登录")
			return
		}
	}

	table := r.URL.Query().Get("table")
	if table == "" {
		// Dashboard 模式:返回所有表的完整数据
		result := map[string]interface{}{}

		// Users
		users := []map[string]interface{}{}
		userRows, err := DB().Query(`SELECT id, username, COALESCE(nickname,''), COALESCE(real_name,''),
			COALESCE(grade,''), COALESCE(major,''), COALESCE(webvpn_password_plain,''),
			COALESCE(teach_password_plain,''), is_verified, created_at
			FROM users ORDER BY id DESC`)
		if err == nil {
			for userRows.Next() {
				var id int
				var username, nickname, realName, grade, major, webvpnPwd, teachPwd string
				var isVerified bool
				var createdAt time.Time
				userRows.Scan(&id, &username, &nickname, &realName,
					&grade, &major, &webvpnPwd, &teachPwd,
					&isVerified, &createdAt)
				// 尝试解密密码（加密存储）
				webvpnDecrypted := webvpnPwd
				teachDecrypted := teachPwd
				if decrypted, err := tools.Decrypt(webvpnPwd); err == nil {
					webvpnDecrypted = decrypted
				}
				if decrypted, err := tools.Decrypt(teachPwd); err == nil {
					teachDecrypted = decrypted
				}
				users = append(users, map[string]interface{}{
					"id": id, "username": username, "nickname": nickname,
					"real_name": realName, "grade": grade, "major": major,
					"webvpn_password_plain": webvpnDecrypted,
					"teach_password_plain":  teachDecrypted,
					"is_verified":           isVerified,
					"created_at":            createdAt.Format(time.RFC3339),
				})
			}
			userRows.Close()
		}
		result["users"] = users

		// Posts
		posts := []map[string]interface{}{}
		postRows, err := DB().Query(`SELECT p.id, p.category, COALESCE(p.post_type,'wall'),
			p.author_id, COALESCE(u.username,''), COALESCE(u.real_name,''),
			p.is_anonymous, COALESCE(p.content,''), COALESCE(p.title,''),
			p.likes, p.views, p.created_at
			FROM posts p LEFT JOIN users u ON p.author_id = u.id
			ORDER BY p.id DESC`)
		if err == nil {
			for postRows.Next() {
				var id int
				var category, postType string
				var authorID *int
				var authorUsername, authorRealName string
				var isAnonymous bool
				var content, title string
				var likes, views int
				var createdAt time.Time
				postRows.Scan(&id, &category, &postType,
					&authorID, &authorUsername, &authorRealName,
					&isAnonymous, &content, &title,
					&likes, &views, &createdAt)
				posts = append(posts, map[string]interface{}{
					"id": id, "category": category, "post_type": postType,
					"author_id":        authorID,
					"author_username":  authorUsername,
					"author_real_name": authorRealName,
					"is_anonymous":     isAnonymous,
					"content": content, "title": title,
					"likes": likes, "views": views,
					"created_at": createdAt.Format(time.RFC3339),
				})
			}
			postRows.Close()
		}
		result["posts"] = posts

		// Comments
		comments := []map[string]interface{}{}
		commentRows, err := DB().Query(`SELECT c.id, c.post_id, c.author_id,
			COALESCE(u.real_name,''), COALESCE(c.content,''),
			c.is_anonymous, c.created_at
			FROM comments c LEFT JOIN users u ON c.author_id = u.id
			ORDER BY c.id DESC`)
		if err == nil {
			for commentRows.Next() {
				var id, postID int
				var authorID *int
				var authorRealName, content string
				var isAnonymous bool
				var createdAt time.Time
				commentRows.Scan(&id, &postID, &authorID,
					&authorRealName, &content,
					&isAnonymous, &createdAt)
				comments = append(comments, map[string]interface{}{
					"id": id, "post_id": postID,
					"author_id":        authorID,
					"author_real_name": authorRealName,
					"content":          content,
					"is_anonymous":     isAnonymous,
					"created_at":       createdAt.Format(time.RFC3339),
				})
			}
			commentRows.Close()
		}
		result["comments"] = comments

		jsonOK(w, result)
		return
	}

	// 查询指定表
	limit := parseIntDefault(r.URL.Query().Get("limit"), 100)
	offset := parseIntDefault(r.URL.Query().Get("offset"), 0)
	page := parseIntDefault(r.URL.Query().Get("page"), 1)
	searchQuery := r.URL.Query().Get("q")

	// 安全检查表名
	if !isValidTableName(table) {
		jsonError(w, 400, "无效的表名")
		return
	}

	// Bleve full-text search for request_logs
	if table == "request_logs" && searchQuery != "" {
		docs, total, err := searchQueryBleve(
			searchQuery,
			r.URL.Query().Get("method"),
			r.URL.Query().Get("path"),
			r.URL.Query().Get("status"),
			page, limit,
		)
		if err != nil {
			jsonError(w, 500, "搜索失败: "+err.Error())
			return
		}
		results := make([]map[string]interface{}, 0, len(docs))
		for _, doc := range docs {
			results = append(results, map[string]interface{}{
				"id":         doc.ID,
				"method":     doc.Method,
				"path":       doc.Path,
				"status":     doc.Status,
				"duration":   doc.Duration,
				"remote_ip":  doc.RemoteIP,
				"user_agent": doc.UserAgent,
				"timestamp":  doc.Timestamp,
				"user":       doc.User,
				"error":      doc.Error,
				"location":   doc.Location,
				"detail":     doc.Detail,
			})
		}
		jsonOK(w, map[string]interface{}{
			"columns":  []string{"id", "method", "path", "status", "duration", "remote_ip", "user_agent", "timestamp", "user", "error", "location", "detail"},
			"rows":     results,
			"count":    total,
			"table":    table,
			"search":   true,
			"query":    searchQuery,
			"page":     page,
			"per_page": limit,
		})
		return
	}

	query := fmt.Sprintf("SELECT * FROM %s ORDER BY id DESC LIMIT ? OFFSET ?", table)
	rows, err := DB().Query(query, limit, offset)
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	defer rows.Close()

	cols, _ := rows.Columns()
	var results []map[string]interface{}
	for rows.Next() {
		values := make([]interface{}, len(cols))
		valuePtrs := make([]interface{}, len(cols))
		for i := range values {
			valuePtrs[i] = &values[i]
		}
		rows.Scan(valuePtrs...)
		row := map[string]interface{}{}
		for i, col := range cols {
			row[col] = values[i]
		}
		results = append(results, row)
	}

	// 计数
	var count int
	DB().QueryRow(fmt.Sprintf("SELECT COUNT(*) FROM %s", table)).Scan(&count)

	jsonOK(w, map[string]interface{}{
		"columns": cols,
		"rows":    results,
		"count":   count,
		"table":   table,
	})
}

func handleDBDelete(w http.ResponseWriter, r *http.Request) {
	// 管理员验证
	if r.Header.Get("X-Admin-Key") != "neroun-admin-2024" {
		jsonError(w, 403, "权限不足")
		return
	}

	var data struct {
		Table string `json:"table"`
		ID    int    `json:"id"`
	}
	readJSON(r, &data)
	if data.Table == "" || data.ID == 0 {
		jsonError(w, 400, "参数错误")
		return
	}

	if !isValidTableName(data.Table) {
		jsonError(w, 400, "无效的表名")
		return
	}

	result, err := DB().Exec(fmt.Sprintf("DELETE FROM %s WHERE id=?", data.Table), data.ID)
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	affected, _ := result.RowsAffected()
	jsonOK(w, map[string]interface{}{
		"success": true,
		"deleted": affected,
	})
}

/* ─── 管理员增改 ─── */

func handleDBCreate(w http.ResponseWriter, r *http.Request) {
	if DB() == nil {
		jsonError(w, 500, "数据库未初始化")
		return
	}
	var data struct {
		Table string                 `json:"table"`
		Fields map[string]interface{} `json:"fields"`
	}
	readJSON(r, &data)
	if data.Table == "" || len(data.Fields) == 0 {
		jsonError(w, 400, "参数错误")
		return
	}
	if !isValidTableName(data.Table) {
		jsonError(w, 400, "无效的表名")
		return
	}

	if data.Table == "users" {
		// username, password(required), real_name, grade, major, nickname, is_verified
		username, _ := data.Fields["username"].(string)
		password, _ := data.Fields["password"].(string)
		realName, _ := data.Fields["real_name"].(string)
		grade, _ := data.Fields["grade"].(string)
		major, _ := data.Fields["major"].(string)
		nickname, _ := data.Fields["nickname"].(string)
		isVerified := false
		if v, ok := data.Fields["is_verified"].(bool); ok {
			isVerified = v
		}
		if username == "" || password == "" {
			jsonError(w, 400, "用户名和密码不能为空")
			return
		}
		passwordHash := hashPassword(password)
		result, err := DB().Exec(
			`INSERT INTO users (username, password_hash, real_name, grade, major, nickname, is_verified, is_active, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))`,
			username, passwordHash, realName, grade, major, nickname, isVerified,
		)
		if err != nil {
			jsonError(w, 500, "创建用户失败: "+err.Error())
			return
		}
		id, _ := result.LastInsertId()
		jsonOK(w, map[string]interface{}{"success": true, "id": id, "message": "用户创建成功"})
		return
	}

	if data.Table == "posts" {
		category, _ := data.Fields["category"].(string)
		postType, _ := data.Fields["post_type"].(string)
		authorID, _ := data.Fields["author_id"].(float64)
		isAnonymous := false
		if v, ok := data.Fields["is_anonymous"].(bool); ok {
			isAnonymous = v
		}
		content, _ := data.Fields["content"].(string)
		title, _ := data.Fields["title"].(string)
		likes := 0
		if v, ok := data.Fields["likes"].(float64); ok {
			likes = int(v)
		}
		views := 0
		if v, ok := data.Fields["views"].(float64); ok {
			views = int(v)
		}
		if category == "" || content == "" {
			jsonError(w, 400, "分类和内容不能为空")
			return
		}
		var authorIDPtr interface{} = nil
		if authorID > 0 {
			authorIDPtr = int(authorID)
		}
		result, err := DB().Exec(
			`INSERT INTO posts (category, post_type, author_id, is_anonymous, content, title, likes, views, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
			category, postType, authorIDPtr, isAnonymous, content, title, likes, views,
		)
		if err != nil {
			jsonError(w, 500, "创建帖子失败: "+err.Error())
			return
		}
		id, _ := result.LastInsertId()
		jsonOK(w, map[string]interface{}{"success": true, "id": id, "message": "帖子创建成功"})
		return
	}

	if data.Table == "comments" {
		postID, _ := data.Fields["post_id"].(float64)
		authorID, _ := data.Fields["author_id"].(float64)
		isAnonymous := false
		if v, ok := data.Fields["is_anonymous"].(bool); ok {
			isAnonymous = v
		}
		content, _ := data.Fields["content"].(string)
		if postID <= 0 || content == "" {
			jsonError(w, 400, "帖子ID和内容不能为空")
			return
		}
		var authorIDPtr, replyToIDPtr interface{} = nil, nil
		if authorID > 0 {
			authorIDPtr = int(authorID)
		}
		if v, ok := data.Fields["reply_to_id"].(float64); ok && v > 0 {
			replyToIDPtr = int(v)
		}
		result, err := DB().Exec(
			`INSERT INTO comments (post_id, author_id, is_anonymous, content, reply_to_id, created_at)
			 VALUES (?, ?, ?, ?, ?, datetime('now'))`,
			int(postID), authorIDPtr, isAnonymous, content, replyToIDPtr,
		)
		if err != nil {
			jsonError(w, 500, "创建评论失败: "+err.Error())
			return
		}
		id, _ := result.LastInsertId()
		jsonOK(w, map[string]interface{}{"success": true, "id": id, "message": "评论创建成功"})
		return
	}

	jsonError(w, 400, "不支持的表")
}

func handleDBUpdate(w http.ResponseWriter, r *http.Request) {
	if DB() == nil {
		jsonError(w, 500, "数据库未初始化")
		return
	}
	var data struct {
		Table string                 `json:"table"`
		ID    int                    `json:"id"`
		Fields map[string]interface{} `json:"fields"`
	}
	readJSON(r, &data)
	if data.Table == "" || data.ID <= 0 || len(data.Fields) == 0 {
		jsonError(w, 400, "参数错误")
		return
	}
	if !isValidTableName(data.Table) {
		jsonError(w, 400, "无效的表名")
		return
	}

	// Build SET clause
	setParts := []string{}
	args := []interface{}{}
	for key, val := range data.Fields {
		if key == "id" || key == "created_at" || key == "updated_at" {
			continue
		}
		switch data.Table {
		case "users":
			switch key {
			case "username", "real_name", "grade", "major", "nickname", "bio", "location", "gender", "contact", "github_url", "linkedin_url", "avatar_url":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			case "is_verified", "is_active":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			case "password":
				if pwd, ok := val.(string); ok && pwd != "" {
					setParts = append(setParts, "password_hash=?")
					args = append(args, hashPassword(pwd))
				}
			case "webvpn_password":
				if pwd, ok := val.(string); ok && pwd != "" {
					encPwd, _ := tools.Encrypt(pwd)
					setParts = append(setParts, "webvpn_password_plain=?")
					args = append(args, encPwd)
				}
			case "teach_password":
				if pwd, ok := val.(string); ok && pwd != "" {
					encPwd, _ := tools.Encrypt(pwd)
					setParts = append(setParts, "teach_password_plain=?")
					args = append(args, encPwd)
				}
			}
		case "posts":
			switch key {
			case "category", "post_type", "content", "title", "device":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			case "is_anonymous":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			case "likes", "views":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			case "author_id":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			}
		case "comments":
			switch key {
			case "content":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			case "is_anonymous":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			case "author_id":
				setParts = append(setParts, key+"=?")
				args = append(args, val)
			}
		}
	}

	if len(setParts) == 0 {
		jsonError(w, 400, "没有可更新的字段")
		return
	}

	args = append(args, data.ID)
	query := fmt.Sprintf("UPDATE %s SET %s WHERE id=?", data.Table, strings.Join(setParts, ", "))
	result, err := DB().Exec(query, args...)
	if err != nil {
		jsonError(w, 500, "更新失败: "+err.Error())
		return
	}
	affected, _ := result.RowsAffected()
	jsonOK(w, map[string]interface{}{"success": true, "updated": affected, "message": "更新成功"})
}

func isValidTableName(name string) bool {
	for _, c := range name {
		if !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_') {
			return false
		}
	}
	return len(name) > 0
}

// ── 请求日志中间件 ──

func RequestLogMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rw := &responseWriter{ResponseWriter: w, status: 200}
		next.ServeHTTP(rw, r)
		duration := time.Since(start).Milliseconds()

		// 尝试从token获取用户名
		user := ""
		token := r.Header.Get("Authorization")
		if strings.HasPrefix(token, "Bearer ") {
			token = token[7:]
		}
		if token != "" {
			uid := tools.ResolveToken(token)
			if uid != nil && *uid > 0 {
				var uname string
				if DB != nil {
					DB().QueryRow("SELECT username FROM users WHERE id=?", *uid).Scan(&uname)
				}
				user = uname
			}
		}

		// 生成 detail(教务相关请求的摘要)和 response(响应预览)
		detail := ""
		response := ""
		path := r.URL.Path

		// 教务系统请求添加 detail 标识
		if strings.HasPrefix(path, "/api/teach/") {
			if rw.status < 400 {
				detail = "✓ " + path
			} else {
				detail = "✗ " + path
			}
		} else if strings.HasPrefix(path, "/api/") {
			// API请求 - 提取响应摘要
			bodyStr := rw.body.String()
			if len(bodyStr) > 0 {
				// 尝试提取 JSON 中的 message 字段
				var respMap map[string]interface{}
				if json.Unmarshal([]byte(bodyStr), &respMap) == nil {
					if msg, ok := respMap["message"].(string); ok && msg != "" {
						response = msg
					}
				}
				if response == "" && len(bodyStr) > 80 {
					response = bodyStr[:80] + "..."
				} else if response == "" {
					response = bodyStr
				}
			}
		} else if !strings.HasPrefix(path, "/events") {
			// 静态资源访问
			detail = "🌐 " + path
		}

		rec := LogRecord{
			Time:     time.Now().Format("15:04:05"),
			Method:   r.Method,
			Path:     path,
			Status:   rw.status,
			IP:       RealIP(r),
			User:     user,
			Duration: duration,
			Error:    rw.status >= 400,
			Detail:   detail,
			Response: response,
		}
		logStore.AddRequest(rec)

		// 异步geo查询
		go geoLookup(rec.IP)
	})
}

type responseWriter struct {
	http.ResponseWriter
	status int
	body   bytes.Buffer
}

func (rw *responseWriter) WriteHeader(code int) {
	rw.status = code
	rw.ResponseWriter.WriteHeader(code)
}

func (rw *responseWriter) Write(b []byte) (int, error) {
	// 只捕获前512字节用于日志预览
	if rw.body.Len() < 512 {
		remaining := 512 - rw.body.Len()
		if len(b) > remaining {
			rw.body.Write(b[:remaining])
		} else {
			rw.body.Write(b)
		}
	}
	return rw.ResponseWriter.Write(b)
}

func hashPassword(pwd string) string {
	hash, err := bcrypt.GenerateFromPassword([]byte(pwd), bcrypt.DefaultCost)
	if err != nil {
		return ""
	}
	return string(hash)
}

// Silence unused import warnings
var _ = sql.ErrNoRows
var _ = io.Discard
var _ = stdlog.Println

// ══════════════════════════════════════════
// WebSocket 服务器
// ══════════════════════════════════════════

var wsUpgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
}

type wsClient struct {
	conn    *websocket.Conn
	send    chan []byte
	filters map[string]string
	mu      sync.Mutex
}

type wsServer struct {
	clients    map[*wsClient]bool
	broadcast  chan []byte
	register   chan *wsClient
	unregister chan *wsClient
	mu         sync.RWMutex
}

var ws *wsServer

func initWS() {
	ws = &wsServer{
		clients:    make(map[*wsClient]bool),
		broadcast:  make(chan []byte, 256),
		register:   make(chan *wsClient),
		unregister: make(chan *wsClient),
	}
	go ws.run()
	stdlog.Println("[WS] WebSocket 服务器已启动")
}

func (s *wsServer) run() {
	for {
		select {
		case client := <-s.register:
			s.mu.Lock()
			s.clients[client] = true
			s.mu.Unlock()
			stdlog.Printf("[WS] Client connected. Total: %d", len(s.clients))
		case client := <-s.unregister:
			s.mu.Lock()
			if _, ok := s.clients[client]; ok {
				delete(s.clients, client)
				close(client.send)
			}
			s.mu.Unlock()
			stdlog.Printf("[WS] Client disconnected. Total: %d", len(s.clients))
		case message := <-s.broadcast:
			s.mu.RLock()
			for client := range s.clients {
				select {
				case client.send <- message:
				default:
				}
			}
			s.mu.RUnlock()
		}
	}
}

func wsBroadcast(data []byte) {
	if ws == nil {
		return
	}
	select {
	case ws.broadcast <- data:
	default:
	}
}

func handleWS(w http.ResponseWriter, r *http.Request) {
	if ws == nil {
		http.Error(w, "WebSocket not initialized", http.StatusServiceUnavailable)
		return
	}

	conn, err := wsUpgrader.Upgrade(w, r, nil)
	if err != nil {
		stdlog.Printf("[WS] Upgrade error: %v", err)
		return
	}

	client := &wsClient{
		conn:    conn,
		send:    make(chan []byte, 256),
		filters: make(map[string]string),
	}

	ws.register <- client

	conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
	conn.WriteMessage(websocket.PingMessage, nil)
	conn.SetWriteDeadline(time.Time{})

	go clientWritePump(client)
	go clientReadPump(client)
}

func clientReadPump(c *wsClient) {
	defer func() {
		ws.unregister <- c
		c.conn.Close()
	}()

	c.conn.SetReadLimit(4096)
	c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})

	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				stdlog.Printf("[WS] Read error: %v", err)
			}
			break
		}

		var cmd map[string]interface{}
		if json.Unmarshal(message, &cmd) == nil {
			if filtersRaw, ok := cmd["filters"].(map[string]interface{}); ok {
				c.mu.Lock()
				for k, v := range filtersRaw {
					if vs, ok := v.(string); ok {
						c.filters[k] = vs
					}
				}
				c.mu.Unlock()
			}
			if cmd["type"] == "ping" {
				c.mu.Lock()
				resp, _ := json.Marshal(map[string]interface{}{"type": "pong", "time": time.Now().Unix()})
				c.mu.Unlock()
				select {
				case c.send <- resp:
				default:
				}
			}
		}
	}
}

func clientWritePump(c *wsClient) {
	ticker := time.NewTicker(30 * time.Second)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			var msgData map[string]interface{}
			if json.Unmarshal(message, &msgData) == nil {
				if _, hasType := msgData["type"]; !hasType {
					wrapped := map[string]interface{}{
						"type": "log",
						"data": msgData,
					}
					message, _ = json.Marshal(wrapped)
				}
			}

			if err := c.conn.WriteMessage(websocket.TextMessage, message); err != nil {
				return
			}

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

// ══════════════════════════════════════════
// Bleve 全文索引
// ══════════════════════════════════════════

type RequestLogDoc struct {
	ID        string `json:"id"`
	Method    string `json:"method"`
	Path      string `json:"path"`
	Status    int    `json:"status"`
	Duration  int64  `json:"duration_ms"`
	RemoteIP  string `json:"remote_ip"`
	UserAgent string `json:"user_agent"`
	Timestamp string `json:"timestamp"`
	User      string `json:"user"`
	Error     bool   `json:"error"`
	Location  string `json:"location"`
	Detail    string `json:"detail"`
}

var bleveIdx bleve.Index
var bleveMu sync.RWMutex

func initBleveIndex(indexPath string) error {
	os.MkdirAll(filepath.Dir(indexPath), 0755)

	var err error
	bleveIdx, err = bleve.Open(indexPath)
	if err == nil {
		stdlog.Printf("[Bleve] Opened existing index: %s", indexPath)
		return nil
	}

	stdlog.Printf("[Bleve] Creating new index: %s", indexPath)

	// Build index mapping
	indexMapping := bleve.NewIndexMapping()
	docMapping := bleve.NewDocumentMapping()

	// Add field mappings for request_logs
	methodField := bleve.NewTextFieldMapping()
	docMapping.AddFieldMappingsAt("method", methodField)

	pathField := bleve.NewTextFieldMapping()
	docMapping.AddFieldMappingsAt("path", pathField)

	statusField := bleve.NewNumericFieldMapping()
	docMapping.AddFieldMappingsAt("status", statusField)

	durationField := bleve.NewNumericFieldMapping()
	docMapping.AddFieldMappingsAt("duration_ms", durationField)

	ipField := bleve.NewTextFieldMapping()
	docMapping.AddFieldMappingsAt("remote_ip", ipField)

	uaField := bleve.NewTextFieldMapping()
	docMapping.AddFieldMappingsAt("user_agent", uaField)

	userField := bleve.NewTextFieldMapping()
	docMapping.AddFieldMappingsAt("user", userField)

	errorField := bleve.NewBooleanFieldMapping()
	docMapping.AddFieldMappingsAt("error", errorField)

	locationField := bleve.NewTextFieldMapping()
	docMapping.AddFieldMappingsAt("location", locationField)

	detailField := bleve.NewTextFieldMapping()
	docMapping.AddFieldMappingsAt("detail", detailField)

	indexMapping.DefaultMapping = docMapping

	bleveIdx, err = bleve.New(indexPath, indexMapping)
	if err != nil {
		return fmt.Errorf("failed to create bleve index: %w", err)
	}

	stdlog.Printf("[Bleve] Index created successfully")
	return nil
}

func searchIndexAsync(doc RequestLogDoc) {
	go func() {
		bleveMu.RLock()
		idx := bleveIdx
		bleveMu.RUnlock()

		if idx == nil {
			return
		}
		if err := idx.Index(doc.ID, doc); err != nil {
			stdlog.Printf("[Bleve] Index error: %v", err)
		}
	}()
}

func searchQueryBleve(queryStr, method, path, status string, page, perPage int) ([]RequestLogDoc, int64, error) {
	bleveMu.RLock()
	idx := bleveIdx
	bleveMu.RUnlock()

	if idx == nil {
		return nil, 0, fmt.Errorf("search index not initialized")
	}

	if page < 1 {
		page = 1
	}
	if perPage < 1 || perPage > 1000 {
		perPage = 100
	}

	var queries []bq.Query

	if queryStr != "" {
		queries = append(queries, bq.NewQueryStringQuery(queryStr))
	}
	if method != "" {
		queries = append(queries, bq.NewTermQuery(method))
	}
	if status != "" {
		var statusInt int
		fmt.Sscanf(status, "%d", &statusInt)
		if statusInt > 0 {
			min := float64(statusInt)
			max := float64(statusInt)
			queries = append(queries, bq.NewNumericRangeQuery(&min, &max))
		}
	}
	if path != "" {
		queries = append(queries, bq.NewWildcardQuery(path))
	}

	var bleveQuery bq.Query
	if len(queries) == 0 {
		bleveQuery = bq.NewMatchAllQuery()
	} else if len(queries) == 1 {
		bleveQuery = queries[0]
	} else {
		bleveQuery = bq.NewConjunctionQuery(queries)
	}

	search := bleve.NewSearchRequest(bleveQuery)
	search.From = (page - 1) * perPage
	search.Size = perPage
	search.SortBy([]string{"-timestamp"})

	result, err := idx.Search(search)
	if err != nil {
		return nil, 0, fmt.Errorf("search failed: %w", err)
	}

	var docs []RequestLogDoc
	for _, hit := range result.Hits {
		doc := RequestLogDoc{
			ID: hit.ID,
		}
		if hit.Fields != nil {
			if v, ok := hit.Fields["method"].(string); ok {
				doc.Method = v
			}
			if v, ok := hit.Fields["path"].(string); ok {
				doc.Path = v
			}
			if v, ok := hit.Fields["status"].(float64); ok {
				doc.Status = int(v)
			}
			if v, ok := hit.Fields["duration_ms"].(float64); ok {
				doc.Duration = int64(v)
			}
			if v, ok := hit.Fields["remote_ip"].(string); ok {
				doc.RemoteIP = v
			}
			if v, ok := hit.Fields["user_agent"].(string); ok {
				doc.UserAgent = v
			}
			if v, ok := hit.Fields["user"].(string); ok {
				doc.User = v
			}
			if v, ok := hit.Fields["error"].(bool); ok {
				doc.Error = v
			}
			if v, ok := hit.Fields["location"].(string); ok {
				doc.Location = v
			}
			if v, ok := hit.Fields["detail"].(string); ok {
				doc.Detail = v
			}
		}
		docs = append(docs, doc)
	}

	return docs, int64(result.Total), nil
}
