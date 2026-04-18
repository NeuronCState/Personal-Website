package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"personal-website/tools"
)

// ══════════════════════════════════════════
// NAS 文件存储
// ══════════════════════════════════════════

var (
	nasRoot        string
	nasMaxFileSize int64 = 100 * 1024 * 1024 // 100MB
	nasAllowedExt        = map[string]bool{
		"txt": true, "pdf": true, "doc": true, "docx": true, "xls": true, "xlsx": true, "ppt": true, "pptx": true,
		"png": true, "jpg": true, "jpeg": true, "gif": true, "webp": true, "svg": true,
		"zip": true, "rar": true, "7z": true, "tar": true, "gz": true,
		"mp3": true, "mp4": true, "avi": true, "mkv": true, "mov": true,
		"py": true, "js": true, "html": true, "css": true, "json": true, "md": true, "csv": true,
	}
	metaFile string
	metaMu   sync.Mutex
)

func initNAS() {
	nasRoot = filepath.Join(ProjectRoot, "nas_storage")
	metaFile = filepath.Join(nasRoot, "_meta.json")
	os.MkdirAll(filepath.Join(nasRoot, "personal"), 0755)
	os.MkdirAll(filepath.Join(nasRoot, "shared"), 0755)
}

func userDir(studentID string) string {
	safe := secureFilename(studentID)
	p := filepath.Join(nasRoot, "personal", safe)
	os.MkdirAll(p, 0755)
	return p
}

func secureFilename(name string) string {
	// Remove path separators and dangerous chars
	name = strings.ReplaceAll(name, "/", "_")
	name = strings.ReplaceAll(name, "\\", "_")
	name = strings.ReplaceAll(name, "..", "_")
	name = strings.TrimSpace(name)
	if name == "" {
		name = "unnamed"
	}
	return name
}

func loadMeta() map[string]map[string]interface{} {
	data, err := os.ReadFile(metaFile)
	if err != nil {
		return map[string]map[string]interface{}{}
	}
	var m map[string]map[string]interface{}
	if err := json.Unmarshal(data, &m); err != nil {
		return map[string]map[string]interface{}{}
	}
	return m
}

func saveMeta(meta map[string]map[string]interface{}) {
	data, _ := json.MarshalIndent(meta, "", "  ")
	tmp := metaFile + ".tmp"
	os.WriteFile(tmp, data, 0644)
	os.Rename(tmp, metaFile)
}

func fileIcon(filename string) string {
	ext := strings.ToLower(filepath.Ext(filename))
	ext = strings.TrimPrefix(ext, ".")
	icons := map[string]string{
		"pdf": "PDF", "doc": "DOC", "docx": "DOC", "xls": "XLS", "xlsx": "XLS",
		"ppt": "PPT", "pptx": "PPT", "png": "IMG", "jpg": "IMG", "jpeg": "IMG",
		"gif": "IMG", "webp": "IMG", "svg": "IMG", "zip": "ZIP", "rar": "ZIP",
		"7z": "ZIP", "tar": "ZIP", "gz": "ZIP", "mp3": "AUD", "mp4": "VID",
		"avi": "VID", "mkv": "VID", "mov": "VID", "py": "PY", "js": "JS",
		"html": "HTM", "css": "CSS", "json": "JSN", "md": "MD", "csv": "CSV", "txt": "TXT",
	}
	if v, ok := icons[ext]; ok {
		return v
	}
	return "FILE"
}

func formatSize(bytes int64) string {
	switch {
	case bytes < 1024:
		return fmt.Sprintf("%d B", bytes)
	case bytes < 1024*1024:
		return fmt.Sprintf("%.1f KB", float64(bytes)/1024)
	case bytes < 1024*1024*1024:
		return fmt.Sprintf("%.1f MB", float64(bytes)/(1024*1024))
	default:
		return fmt.Sprintf("%.1f GB", float64(bytes)/(1024*1024*1024))
	}
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

func dirSize(path string) int64 {
	var total int64
	filepath.Walk(path, func(p string, info os.FileInfo, err error) error {
		if err == nil && !info.IsDir() {
			total += info.Size()
		}
		return nil
	})
	return total
}

// ── 文件列表 ──

func handleNASListFiles(w http.ResponseWriter, r *http.Request) {
	user := r.Context().Value(userCtxKey).(*User)
	view := r.URL.Query().Get("view")
	if view == "" {
		view = "personal"
	}
	studentID := user.Username

	metaMu.Lock()
	meta := loadMeta()
	metaMu.Unlock()

	var files []map[string]interface{}
	// ★ 初始化为空切片而非 nil，确保 JSON 序列化为 [] 而不是 null
	files = make([]map[string]interface{}, 0)

	if view == "personal" {
		uDir := userDir(studentID)
		entries, _ := os.ReadDir(uDir)
		for _, e := range entries {
			if e.IsDir() || strings.HasPrefix(e.Name(), ".") {
				continue
			}
			info, err := e.Info()
			if err != nil {
				continue
			}
			fileKey := fmt.Sprintf("personal/%s/%s", studentID, e.Name())
			fm := meta[fileKey]
			uploadedAt := ""
			uploader := studentID
			shared := false
			if fm != nil {
				if v, ok := fm["uploaded_at"].(string); ok {
					uploadedAt = v
				}
				if v, ok := fm["uploader_name"].(string); ok {
					uploader = v
				}
				if v, ok := fm["shared"].(bool); ok {
					shared = v
				}
			}
			files = append(files, map[string]interface{}{
				"name":        e.Name(),
				"size":        formatSize(info.Size()),
				"size_bytes":  info.Size(),
				"icon":        fileIcon(e.Name()),
				"uploaded_at": uploadedAt,
				"uploader":    uploader,
				"shared":      shared,
				"file_key":    fileKey,
			})
		}
	} else if view == "shared" {
		sharedDir := filepath.Join(nasRoot, "shared")
		entries, _ := os.ReadDir(sharedDir)
		for _, e := range entries {
			if e.IsDir() || strings.HasPrefix(e.Name(), ".") {
				continue
			}
			info, err := e.Info()
			if err != nil {
				continue
			}
			fileKey := fmt.Sprintf("shared/%s", e.Name())
			fm := meta[fileKey]
			uploadedAt := ""
			uploader := ""
			if fm != nil {
				if v, ok := fm["uploaded_at"].(string); ok {
					uploadedAt = v
				}
				if v, ok := fm["uploader_name"].(string); ok {
					uploader = v
				}
			}
			files = append(files, map[string]interface{}{
				"name":        e.Name(),
				"size":        formatSize(info.Size()),
				"size_bytes":  info.Size(),
				"icon":        fileIcon(e.Name()),
				"uploaded_at": uploadedAt,
				"uploader":    uploader,
				"shared":      true,
				"file_key":    fileKey,
			})
		}
	}

	// 按时间倒序
	sort.Slice(files, func(i, j int) bool {
		a, _ := files[i]["uploaded_at"].(string)
		b, _ := files[j]["uploaded_at"].(string)
		return a > b
	})

	personalUsed := dirSize(userDir(studentID))
	sharedUsed := dirSize(filepath.Join(nasRoot, "shared"))
	personalLimit := int64(1024 * 1024 * 1024)  // 1GB
	sharedLimit := int64(10 * 1024 * 1024 * 1024) // 10GB

	jsonOK(w, map[string]interface{}{
		"success": true,
		"files":   files,
		"quota": map[string]interface{}{
			"personal_used":      personalUsed,
			"personal_limit":     personalLimit,
			"personal_used_fmt":  formatSize(personalUsed),
			"personal_limit_fmt": formatSize(personalLimit),
			"personal_pct":       round2(float64(personalUsed) / float64(personalLimit) * 100),
			"shared_used":        sharedUsed,
			"shared_limit":       sharedLimit,
			"shared_used_fmt":    formatSize(sharedUsed),
			"shared_limit_fmt":   formatSize(sharedLimit),
			"shared_pct":         round2(float64(sharedUsed) / float64(sharedLimit) * 100),
		},
	})
}

// ── 文件上传 ──

func handleNASUpload(w http.ResponseWriter, r *http.Request) {
	user := r.Context().Value(userCtxKey).(*User)
	studentID := user.Username

	r.Body = http.MaxBytesReader(w, r.Body, nasMaxFileSize)
	if err := r.ParseMultipartForm(nasMaxFileSize); err != nil {
		jsonError(w, 400, "文件太大")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		jsonError(w, 400, "未选择文件")
		return
	}
	defer file.Close()

	filename := secureFilename(header.Filename)
	if filename == "" || filename == "unnamed" {
		jsonError(w, 400, "文件名不合法")
		return
	}

	ext := strings.ToLower(filepath.Ext(filename))
	ext = strings.TrimPrefix(ext, ".")
	if !nasAllowedExt[ext] {
		jsonError(w, 400, "不支持的文件格式: ."+ext)
		return
	}

	isShared := r.FormValue("shared") == "true"
	var destDir, fileKey string
	if isShared {
		destDir = filepath.Join(nasRoot, "shared")
		fileKey = "shared/" + filename
	} else {
		destDir = userDir(studentID)
		fileKey = fmt.Sprintf("personal/%s/%s", studentID, filename)
	}

	destPath := filepath.Join(destDir, filename)

	// 同名文件加时间戳
	if _, err := os.Stat(destPath); err == nil {
		namePart := strings.TrimSuffix(filename, filepath.Ext(filename))
		extPart := filepath.Ext(filename)
		ts := time.Now().Unix()
		filename = fmt.Sprintf("%s_%d%s", namePart, ts, extPart)
		destPath = filepath.Join(destDir, filename)
		if isShared {
			fileKey = "shared/" + filename
		} else {
			fileKey = fmt.Sprintf("personal/%s/%s", studentID, filename)
		}
	}

	dst, err := os.Create(destPath)
	if err != nil {
		jsonError(w, 500, "保存文件失败")
		return
	}
	io.Copy(dst, file)
	dst.Close()

	info, _ := os.Stat(destPath)

	// 保存元数据
	uploaderName := user.Nickname
	if uploaderName == "" {
		uploaderName = user.RealName
	}
	if uploaderName == "" {
		uploaderName = studentID
	}

	metaMu.Lock()
	meta := loadMeta()
	meta[fileKey] = map[string]interface{}{
		"original_name": header.Filename,
		"uploader_id":   studentID,
		"uploader_name": uploaderName,
		"uploaded_at":   time.Now().UTC().Format(time.RFC3339),
		"shared":        isShared,
		"size":          info.Size(),
	}
	saveMeta(meta)
	metaMu.Unlock()

	w.WriteHeader(201)
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"message": "上传成功",
		"file": map[string]interface{}{
			"name":     filename,
			"size":     formatSize(info.Size()),
			"icon":     fileIcon(filename),
			"shared":   isShared,
			"file_key": fileKey,
		},
	})
}

// ── 文件下载 ──

func handleNASDownload(w http.ResponseWriter, r *http.Request) {
	// 手动鉴权（支持 query token）
	token := r.URL.Query().Get("token")
	if token == "" {
		auth := r.Header.Get("Authorization")
		if strings.HasPrefix(auth, "Bearer ") {
			token = auth[7:]
		}
	}
	if token == "" {
		jsonError(w, 401, "请先登录")
		return
	}
	userIDPtr := tools.ResolveToken(token)
	if userIDPtr == nil {
		jsonError(w, 401, "无效令牌")
		return
	}
	userID := *userIDPtr

	var username string
	DB().QueryRow("SELECT username FROM users WHERE id=?", userID).Scan(&username)
	if username == "" {
		jsonError(w, 401, "用户不存在")
		return
	}

	fileKey := r.URL.Query().Get("file_key")
	if fileKey == "" {
		jsonError(w, 400, "缺少 file_key")
		return
	}

	var directory, filename string
	if strings.HasPrefix(fileKey, "personal/") {
		parts := strings.SplitN(fileKey, "/", 3)
		if len(parts) < 3 || parts[1] != username {
			jsonError(w, 403, "无权访问此文件")
			return
		}
		directory = userDir(username)
		filename = parts[2]
	} else if strings.HasPrefix(fileKey, "shared/") {
		parts := strings.SplitN(fileKey, "/", 2)
		if len(parts) < 2 {
			jsonError(w, 400, "无效路径")
			return
		}
		directory = filepath.Join(nasRoot, "shared")
		filename = parts[1]
	} else {
		jsonError(w, 400, "无效路径")
		return
	}

	fp := filepath.Join(directory, filename)
	if _, err := os.Stat(fp); os.IsNotExist(err) {
		jsonError(w, 404, "文件不存在")
		return
	}

	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	http.ServeFile(w, r, fp)
}

// ── 文件删除 ──

func handleNASDelete(w http.ResponseWriter, r *http.Request) {
	user := r.Context().Value(userCtxKey).(*User)
	studentID := user.Username

	var data struct {
		FileKey string `json:"file_key"`
	}
	readJSON(r, &data)
	if data.FileKey == "" {
		jsonError(w, 400, "缺少 file_key")
		return
	}

	metaMu.Lock()
	meta := loadMeta()
	metaMu.Unlock()

	var fp string
	if strings.HasPrefix(data.FileKey, "personal/") {
		parts := strings.SplitN(data.FileKey, "/", 3)
		if len(parts) < 3 || parts[1] != studentID {
			jsonError(w, 403, "无权删除此文件")
			return
		}
		fp = filepath.Join(userDir(studentID), parts[2])
	} else if strings.HasPrefix(data.FileKey, "shared/") {
		fm := meta[data.FileKey]
		uploaderID := ""
		if fm != nil {
			if v, ok := fm["uploader_id"].(string); ok {
				uploaderID = v
			}
		}
		if uploaderID != studentID {
			jsonError(w, 403, "只有上传者可以删除共享文件")
			return
		}
		parts := strings.SplitN(data.FileKey, "/", 2)
		fp = filepath.Join(nasRoot, "shared", parts[1])
	} else {
		jsonError(w, 400, "无效路径")
		return
	}

	os.Remove(fp)

	metaMu.Lock()
	meta = loadMeta()
	delete(meta, data.FileKey)
	saveMeta(meta)
	metaMu.Unlock()

	jsonOK(w, map[string]interface{}{"success": true, "message": "文件已删除"})
}

// ── 文件重命名 ──

func handleNASRename(w http.ResponseWriter, r *http.Request) {
	user := r.Context().Value(userCtxKey).(*User)
	studentID := user.Username

	var data struct {
		FileKey string `json:"file_key"`
		NewName string `json:"new_name"`
	}
	readJSON(r, &data)
	if data.FileKey == "" || data.NewName == "" {
		jsonError(w, 400, "缺少参数")
		return
	}

	safeName := secureFilename(strings.TrimSpace(data.NewName))
	if safeName == "" || safeName == "unnamed" {
		jsonError(w, 400, "文件名不合法")
		return
	}

	ext := strings.ToLower(filepath.Ext(safeName))
	ext = strings.TrimPrefix(ext, ".")
	if ext != "" && !nasAllowedExt[ext] {
		jsonError(w, 400, "不支持的文件格式: ."+ext)
		return
	}

	var directory, oldFilename, newKey string
	if strings.HasPrefix(data.FileKey, "personal/") {
		parts := strings.SplitN(data.FileKey, "/", 3)
		if len(parts) < 3 || parts[1] != studentID {
			jsonError(w, 403, "无权操作此文件")
			return
		}
		directory = userDir(studentID)
		oldFilename = parts[2]
		newKey = fmt.Sprintf("personal/%s/%s", studentID, safeName)
	} else if strings.HasPrefix(data.FileKey, "shared/") {
		metaMu.Lock()
		meta := loadMeta()
		metaMu.Unlock()
		fm := meta[data.FileKey]
		uploaderID := ""
		if fm != nil {
			if v, ok := fm["uploader_id"].(string); ok {
				uploaderID = v
			}
		}
		if uploaderID != studentID {
			jsonError(w, 403, "只有上传者可以重命名共享文件")
			return
		}
		directory = filepath.Join(nasRoot, "shared")
		parts := strings.SplitN(data.FileKey, "/", 2)
		oldFilename = parts[1]
		newKey = "shared/" + safeName
	} else {
		jsonError(w, 400, "无效路径")
		return
	}

	oldPath := filepath.Join(directory, oldFilename)
	newPath := filepath.Join(directory, safeName)

	if _, err := os.Stat(oldPath); os.IsNotExist(err) {
		jsonError(w, 404, "文件不存在")
		return
	}
	if oldPath == newPath {
		jsonOK(w, map[string]interface{}{"success": true, "message": "文件名未变化"})
		return
	}
	if _, err := os.Stat(newPath); err == nil {
		jsonError(w, 409, "同名文件已存在")
		return
	}

	if err := os.Rename(oldPath, newPath); err != nil {
		jsonError(w, 500, "重命名失败")
		return
	}

	metaMu.Lock()
	meta := loadMeta()
	fm := meta[data.FileKey]
	delete(meta, data.FileKey)
	if fm == nil {
		fm = map[string]interface{}{}
	}
	fm["original_name"] = safeName
	meta[newKey] = fm
	saveMeta(meta)
	metaMu.Unlock()

	jsonOK(w, map[string]interface{}{
		"success":      true,
		"message":      "重命名成功",
		"new_file_key": newKey,
	})
}

// ── 切换共享 ──

func handleNASToggleShare(w http.ResponseWriter, r *http.Request) {
	user := r.Context().Value(userCtxKey).(*User)
	studentID := user.Username

	var data struct {
		FileKey string `json:"file_key"`
	}
	readJSON(r, &data)
	if data.FileKey == "" {
		jsonError(w, 400, "缺少 file_key")
		return
	}

	if strings.HasPrefix(data.FileKey, "personal/") {
		// 个人 → 共享
		parts := strings.SplitN(data.FileKey, "/", 3)
		if len(parts) < 3 || parts[1] != studentID {
			jsonError(w, 403, "无权操作此文件")
			return
		}
		filename := parts[2]
		src := filepath.Join(userDir(studentID), filename)
		if _, err := os.Stat(src); os.IsNotExist(err) {
			jsonError(w, 404, "文件不存在")
			return
		}

		dstDir := filepath.Join(nasRoot, "shared")
		dst := filepath.Join(dstDir, filename)
		if _, err := os.Stat(dst); err == nil {
			namePart := strings.TrimSuffix(filename, filepath.Ext(filename))
			extPart := filepath.Ext(filename)
			filename = fmt.Sprintf("%s_%d%s", namePart, time.Now().Unix(), extPart)
			dst = filepath.Join(dstDir, filename)
		}

		os.Rename(src, dst)
		newKey := "shared/" + filename

		metaMu.Lock()
		meta := loadMeta()
		fm := meta[data.FileKey]
		delete(meta, data.FileKey)
		if fm == nil {
			fm = map[string]interface{}{}
		}
		fm["shared"] = true
		meta[newKey] = fm
		saveMeta(meta)
		metaMu.Unlock()

		jsonOK(w, map[string]interface{}{
			"success":      true,
			"message":      "文件已设为共享",
			"new_file_key": newKey,
		})

	} else if strings.HasPrefix(data.FileKey, "shared/") {
		// 共享 → 个人
		metaMu.Lock()
		meta := loadMeta()
		metaMu.Unlock()

		fm := meta[data.FileKey]
		uploaderID := ""
		if fm != nil {
			if v, ok := fm["uploader_id"].(string); ok {
				uploaderID = v
			}
		}
		if uploaderID != studentID {
			jsonError(w, 403, "只有上传者可以取消共享")
			return
		}

		parts := strings.SplitN(data.FileKey, "/", 2)
		filename := parts[1]
		src := filepath.Join(nasRoot, "shared", filename)
		if _, err := os.Stat(src); os.IsNotExist(err) {
			jsonError(w, 404, "文件不存在")
			return
		}

		dst := filepath.Join(userDir(studentID), filename)
		os.Rename(src, dst)
		newKey := fmt.Sprintf("personal/%s/%s", studentID, filename)

		metaMu.Lock()
		meta = loadMeta()
		fm = meta[data.FileKey]
		delete(meta, data.FileKey)
		if fm == nil {
			fm = map[string]interface{}{}
		}
		fm["shared"] = false
		meta[newKey] = fm
		saveMeta(meta)
		metaMu.Unlock()

		jsonOK(w, map[string]interface{}{
			"success":      true,
			"message":      "文件已取消共享",
			"new_file_key": newKey,
		})

	} else {
		jsonError(w, 400, "无效路径")
	}
}

// Silence unused import warning
var _ = strconv.Itoa
var _ = log.Println
