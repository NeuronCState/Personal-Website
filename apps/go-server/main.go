package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"personal-website/handlers"
	"personal-website/internal/handler"
	"personal-website/internal/store"
	"personal-website/models"
	"personal-website/services"
	"personal-website/tools"
)

// ── 全局 ──

var ProjectRoot string

// generateCSRFToken 生成一个随机的 CSRF token
func generateCSRFToken() string {
	b := make([]byte, 16)
	rand.Read(b)
	return hex.EncodeToString(b)
}

// createLocalProxy 创建反向代理到指定的本地端口
func createLocalProxy(target string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		prefix := "/local-1027"
		if !strings.HasPrefix(path, prefix) {
			http.NotFound(w, r)
			return
		}
		targetPath := strings.TrimPrefix(path, prefix)
		if targetPath == "" || !strings.HasPrefix(targetPath, "/") {
			targetPath = "/" + targetPath
		}
		targetURL := "http://" + target + targetPath
		if r.URL.RawQuery != "" {
			targetURL += "?" + r.URL.RawQuery
		}

		pr, err := http.NewRequest(r.Method, targetURL, r.Body)
		if err != nil {
			http.Error(w, "proxy error", 502)
			return
		}
		pr.Header = r.Header
		pr.Host = target

		client := &http.Client{Timeout: 30 * time.Second}
		resp, err := client.Do(pr)
		if err != nil {
			http.Error(w, "无法连接本地服务 ("+target+")", 502)
			return
		}
		defer resp.Body.Close()

		for k, v := range resp.Header {
			if strings.EqualFold(k, "Content-Type") || strings.EqualFold(k, "Content-Length") ||
				strings.EqualFold(k, "Cache-Control") || strings.EqualFold(k, "ETag") {
				continue
			}
			w.Header().Set(k, v[0])
		}
		w.Header().Set("Content-Type", resp.Header.Get("Content-Type"))
		w.WriteHeader(resp.StatusCode)
		io.Copy(w, resp.Body)
	}
}
func main() {
	// 确定项目根目录（go-server 的上级目录）
	exe, _ := os.Executable()
	exeDir := filepath.Dir(exe)
	// 开发时可能在 go-server/ 内运行
	if _, err := os.Stat(filepath.Join(exeDir, "..", "frontend")); err == nil {
		ProjectRoot = filepath.Join(exeDir, "..")
	} else if _, err := os.Stat(filepath.Join(exeDir, "frontend")); err == nil {
		ProjectRoot = exeDir
	} else {
		// 使用工作目录
		wd, _ := os.Getwd()
		if _, err := os.Stat(filepath.Join(wd, "frontend")); err == nil {
			ProjectRoot = wd
		} else {
			ProjectRoot = filepath.Join(wd, "..")
		}
	}
	ProjectRoot, _ = filepath.Abs(ProjectRoot)
	log.Printf("📂 项目根目录: %s", ProjectRoot)

	// 初始化上传目录
	BLOG_UPLOAD_DIR = filepath.Join(ProjectRoot, "uploads", "blog")
	os.MkdirAll(BLOG_UPLOAD_DIR, 0755)

	// 初始化
	models.InitDB(ProjectRoot)
	h := &handlers.Root{DB: models.DB}
	handlers.Register(h)
	handlers.SetBlogUploadDir(BLOG_UPLOAD_DIR)
	handlers.SetProjectRoot(ProjectRoot)
	initNAS()
	tools.InitTokenStore(ProjectRoot)
	initGraphQLResolvers()
	go collectStats() // 后台系统监控
	go services.StartOCRService() // 后台启动 ddddocr OCR 服务

	// 初始化 WebSocket 服务器
	handler.InitWSServer()

	// 初始化 Bleve 全文索引
	searchIndexPath := store.GetSearchIndexPath(ProjectRoot)
	os.MkdirAll(filepath.Dir(searchIndexPath), 0755)
	if err := store.InitSearchStore(searchIndexPath); err != nil {
		log.Printf("[Search] 警告: Bleve 索引初始化失败: %v", err)
	} else {
		log.Printf("[Search] Bleve 索引已初始化: %s", searchIndexPath)
	}

	// 创建路由
	mux := http.NewServeMux()

	// ══════════════════════════════
	// Auth 路由
	// ══════════════════════════════
	mux.HandleFunc("POST /api/auth/register", CSRFSafe(handleRegister))
	mux.HandleFunc("POST /api/auth/login", CSRFSafe(handleLogin))
	mux.HandleFunc("POST /api/auth/logout", AuthRequired(handleLogout))
	mux.HandleFunc("GET /api/auth/me", AuthRequired(handleMe))
	mux.HandleFunc("GET /api/auth/profile", AuthRequired(handleGetProfile))
	mux.HandleFunc("PUT /api/auth/profile", AuthRequired(handleUpdateProfile))
	mux.HandleFunc("POST /api/auth/avatar", AuthRequired(handleUploadAvatar))
	mux.HandleFunc("GET /api/user/{id}", handleUserPublicInfo)

	// User CRUD
	mux.HandleFunc("GET /api/users", handleListUsers)
	mux.HandleFunc("GET /api/users/{id}", handleGetUser)
	mux.HandleFunc("PUT /api/users/{id}", handleUpdateUser)
	mux.HandleFunc("DELETE /api/users/{id}", handleDeleteUser)

	// ══════════════════════════════
	// Blog / Wall 路由
	// ══════════════════════════════
	mux.HandleFunc("GET /api/blog/categories", h.HandleGetCategories)
	mux.HandleFunc("GET /api/blog/categories/{category}/stats", h.HandleCategoryStats)
	mux.HandleFunc("GET /api/blog/posts", h.HandleGetPosts)
	mux.HandleFunc("GET /api/blog/posts/{id}", h.HandleGetPost)
	mux.HandleFunc("POST /api/blog/posts", AuthRequired(h.HandleCreatePost))
	mux.HandleFunc("DELETE /api/blog/posts/{id}", AuthRequired(h.HandleDeletePost))
	mux.HandleFunc("POST /api/blog/posts/{id}/like", h.HandleLikePost)
	mux.HandleFunc("GET /api/blog/posts/{id}/comments", h.HandleGetComments)
	mux.HandleFunc("POST /api/blog/posts/{id}/comments", AuthRequired(h.HandleCreateComment))

	// Blog articles
	mux.HandleFunc("GET /api/blog/articles/categories", h.HandleGetBlogCategories)
	mux.HandleFunc("GET /api/blog/articles", h.HandleGetArticles)
	mux.HandleFunc("POST /api/blog/articles", AuthRequired(h.HandleCreateArticle))

	// Notifications
	mux.HandleFunc("GET /api/notifications", AuthRequired(h.HandleGetNotifications))
	mux.HandleFunc("POST /api/notifications/read", AuthRequired(h.HandleMarkNotificationsRead))
	mux.HandleFunc("GET /api/notifications/unread-count", AuthRequired(h.HandleUnreadCount))

	// ══════════════════════════════
	// 天气
	// ══════════════════════════════
	mux.HandleFunc("GET /api/weather", handleWeather)

	// ══════════════════════════════
	// RSS 订阅聚合器
	// ══════════════════════════════
	mux.HandleFunc("GET /api/rss/sources", h.HandleListRSSSources)
	mux.HandleFunc("POST /api/rss/sources", AuthRequired(h.HandleAddRSSSource))
	mux.HandleFunc("DELETE /api/rss/sources/{id}", AuthRequired(h.HandleDeleteRSSSource))
	mux.HandleFunc("GET /api/rss/feed", AuthRequired(h.HandleGetRSSFeed))
	mux.HandleFunc("POST /api/rss/read", AuthRequired(h.HandleMarkRSSItemRead))
	mux.HandleFunc("POST /api/rss/refresh", AuthRequired(h.HandleRefreshRSS))

	// ══════════════════════════════
	// 站内公告
	// ══════════════════════════════
	mux.HandleFunc("GET /api/announcements", h.HandleGetAnnouncements)
	mux.HandleFunc("POST /api/announcements", AuthRequired(h.HandleCreateAnnouncement))
	mux.HandleFunc("DELETE /api/announcements/{id}", AuthRequired(h.HandleDeleteAnnouncement))

	// Upload & Feedback
	mux.HandleFunc("POST /api/blog/upload", AuthRequired(h.HandleUploadFile))
	mux.HandleFunc("POST /api/feedback", AuthRequired(h.HandleSubmitFeedback))
	mux.HandleFunc("GET /api/feedback/status", AuthRequired(h.HandleFeedbackStatus))

	// ══════════════════════════════
	// Teach 路由
	// ══════════════════════════════
	mux.HandleFunc("POST /api/teach/login", handleTeachLogin)
	mux.HandleFunc("POST /api/teach/quick-login", handleTeachQuickLogin)
	mux.HandleFunc("POST /api/teach/disconnect", handleTeachDisconnect)
	mux.HandleFunc("GET /api/teach/menu", handleTeachMenu)
	mux.HandleFunc("GET /api/teach/info", handleTeachInfo)
	mux.HandleFunc("POST /api/teach/schedule", handleGetSchedule)
	mux.HandleFunc("POST /api/teach/schedule/export", handleScheduleExport)
	mux.HandleFunc("POST /api/teach/grades", handleGetGrades)
	mux.HandleFunc("GET /api/teach/exams", handleGetExams)
	mux.HandleFunc("POST /api/teach/exams", handleGetExams)
	mux.HandleFunc("GET /api/teach/electives", handleGetElectives)
	mux.HandleFunc("POST /api/teach/electives", handleGetElectives)
	mux.HandleFunc("GET /api/teach/evaluations", handleGetEvaluations)
	mux.HandleFunc("POST /api/teach/evaluations", handleGetEvaluations)
	mux.HandleFunc("POST /api/teach/evaluations/submit", handleSubmitEvaluation)
	mux.HandleFunc("GET /api/teach/projects", handleGetProjects)
	mux.HandleFunc("POST /api/teach/projects", handleGetProjects)
	mux.HandleFunc("POST /api/teach/classrooms", handleGetClassrooms)
	mux.HandleFunc("GET /api/teach/academic-status", handleGetAcademicStatus)
	mux.HandleFunc("POST /api/teach/academic-status", handleGetAcademicStatus)
	mux.HandleFunc("POST /api/teach/evaluation", handleTeachEvaluation)
	mux.HandleFunc("POST /api/teach/courses", handleTeachCourses)
	mux.HandleFunc("POST /api/teach/debug", handleTeachDebug)

	// ══════════════════════════════
	// NAS 路由
	// ══════════════════════════════
	mux.HandleFunc("GET /api/nas/files", AuthRequired(handleNASListFiles))
	mux.HandleFunc("POST /api/nas/upload", AuthRequired(handleNASUpload))
	mux.HandleFunc("GET /api/nas/download", handleNASDownload)
	mux.HandleFunc("DELETE /api/nas/delete", AuthRequired(handleNASDelete))
	mux.HandleFunc("POST /api/nas/rename", AuthRequired(handleNASRename))
	mux.HandleFunc("POST /api/nas/toggle-share", AuthRequired(handleNASToggleShare))

	// ══════════════════════════════
	// GraphQL 端点
	// ══════════════════════════════
	mux.HandleFunc("POST /graphql", handleGraphQL)
	mux.HandleFunc("GET /graphql", handleGraphQL)

	// ══════════════════════════════
	// 系统监控 / 日志
	// ══════════════════════════════
	mux.HandleFunc("GET /api/system/stats", handleSystemStats)

	// ══════════════════════════════
	// Zectrix 墨水屏路由
	// ══════════════════════════════
	mux.HandleFunc("GET /api/zectrix/devices", handleZectrixDevices)
	mux.HandleFunc("GET /api/zectrix/bind", handleZectrixBind)
	mux.HandleFunc("GET /api/zectrix/todos", handleZectrixTodos)
	mux.HandleFunc("POST /api/zectrix/todos", handleZectrixTodoAdd)
	mux.HandleFunc("PUT /api/zectrix/todos/{id}/state", handleZectrixTodoState)
	mux.HandleFunc("DELETE /api/zectrix/todos/{id}", handleZectrixTodoDelete)
	mux.HandleFunc("POST /api/zectrix/push/text", handleZectrixPushText)
	mux.HandleFunc("POST /api/zectrix/push/image", handleZectrixPushImage)

	mux.HandleFunc("GET /api/csrf-token", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		token := generateCSRFToken()
		http.SetCookie(w, &http.Cookie{Name: "csrf_token", Value: token, Path: "/", HttpOnly: false, SameSite: http.SameSiteLaxMode})
		json.NewEncoder(w).Encode(map[string]string{"csrf_token": token})
	})
	mux.HandleFunc("GET /api/encoding", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		encoding := "identity"
		if strings.Contains(r.Header.Get("Accept-Encoding"), "br") {
			encoding = "br"
		} else if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			encoding = "gzip"
		}
		json.NewEncoder(w).Encode(map[string]string{"encoding": encoding})
	})
	mux.HandleFunc("GET /events", handleLogEvents)
	mux.HandleFunc("GET /ws", handler.HandleWS)
	mux.HandleFunc("GET /db/api", handleDBAPI)
	mux.HandleFunc("DELETE /db/api/delete", handleDBDelete)
	mux.HandleFunc("POST /db/api/create", handleDBCreate)
	mux.HandleFunc("POST /db/api/update", handleDBUpdate)

	// ══════════════════════════════
	// 本地服务反向代理（1027端口）
	// ══════════════════════════════
	mux.HandleFunc("/local-1027/", createLocalProxy("localhost:1027"))

	// ══════════════════════════════
	// Yooc 反向代理
	// ══════════════════════════════
	mux.HandleFunc("/yooc/", handleYoocProxy)

	// ══════════════════════════════
	// 静态文件（前端 SPA）
	frontendDir := filepath.Join(ProjectRoot, "frontend")
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		// 如果是 /uploads/ 或 /images/ 静态资源
		if strings.HasPrefix(r.URL.Path, "/uploads/") {
			http.StripPrefix("/uploads/", http.FileServer(http.Dir(filepath.Join(ProjectRoot, "uploads")))).ServeHTTP(w, r)
			return
		}

		// SPA: 尝试从 frontend/ 目录返回文件
		path := r.URL.Path
		if path == "/" {
			path = "/index.html"
		}

		filePath := filepath.Join(frontendDir, filepath.Clean(path))
		if _, err := os.Stat(filePath); err == nil {
			// 确保 .wasm 和 .js 文件有正确的 MIME 类型
			// 避免 SPA fallback 导致 module 脚本被当作 text/html 返回
			switch {
			case strings.HasSuffix(path, ".wasm"):
				w.Header().Set("Content-Type", "application/wasm")
			case strings.HasSuffix(path, ".js"):
				w.Header().Set("Content-Type", "application/javascript")
			case strings.HasSuffix(path, ".mjs"):
				w.Header().Set("Content-Type", "application/javascript")
			}
			http.ServeFile(w, r, filePath)
			return
		}

		// SPA fallback: 返回 index.html
		http.ServeFile(w, r, filepath.Join(frontendDir, "index.html"))
	})

	// 组装中间件
	var handler http.Handler = mux
	handler = RequestLogMiddleware(handler)
	handler = CORSMiddleware(handler)
	handler = SecurityMiddleware(handler)

	// ── 日志监控独立端口 ──
	logPort := os.Getenv("LOG_PORT")
	if logPort == "" {
		logPort = "8001"
	}
	go startLogServer(logPort, ProjectRoot, mux)

	// ── 启动 ──
	port := os.Getenv("PORT")
	if port == "" {
		port = "8000"
	}
	addr := "0.0.0.0:" + port

	fmt.Println("╔══════════════════════════════════════════╗")
	fmt.Println("║     🚀 Personal Website (Go)             ║")
	fmt.Println("╠══════════════════════════════════════════╣")
	fmt.Printf("║  Main:    http://localhost:%s           ║\n", port)
	fmt.Printf("║  Logs:    http://localhost:%s           ║\n", logPort)
	fmt.Println("║  /api/*   → Backend API                  ║")
	fmt.Println("║  /yooc/*  → Yooc.me Proxy                ║")
	fmt.Println("║  /*       → Frontend SPA                  ║")
	fmt.Println("╚══════════════════════════════════════════╝")

	log.Fatal(http.ListenAndServe(addr, handler))
}

// startLogServer 在独立端口启动日志监控页面服务
func startLogServer(port string, projectRoot string, mainMux *http.ServeMux) {
	logMux := http.NewServeMux()
	frontendDir := filepath.Join(projectRoot, "frontend")

	// 日志页面需要的 API 端点 — 代理到主 mux
	logMux.HandleFunc("GET /events", handleLogEvents)
	logMux.HandleFunc("GET /api/system/stats", handleSystemStats)
	logMux.HandleFunc("GET /db/api", handleDBAPI)
	logMux.HandleFunc("DELETE /db/api/delete", handleDBDelete)
	logMux.HandleFunc("POST /db/api/create", handleDBCreate)
	logMux.HandleFunc("POST /db/api/update", handleDBUpdate)

	// 日志页面静态文件
	logMux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		if path == "/" || path == "" {
			path = "/logs.html"
		}

		// 允许的文件：logs.html, logs-db.html, logs.css, logs.js
		allowed := map[string]bool{
			"/logs.html":    true,
			"/logs-db.html": true,
			"/logs.css":     true,
			"/logs.js":      true,
		}

		if allowed[path] {
			http.ServeFile(w, r, filepath.Join(frontendDir, filepath.Clean(path)))
			return
		}

		// 其他请求重定向到日志首页
		http.Redirect(w, r, "/", http.StatusFound)
	})

	var logHandler http.Handler = logMux
	logHandler = CORSMiddleware(logHandler)

	addr := "0.0.0.0:" + port
	if err := http.ListenAndServe(addr, logHandler); err != nil {
		log.Printf("⚠️  日志端口 %s 启动失败: %v", port, err)
	}
}
