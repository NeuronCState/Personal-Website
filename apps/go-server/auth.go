package main

import (
	"database/sql"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
	"personal-website/models"
	"personal-website/services"
	"personal-website/tools"
)

// ══════════════════════════════════════════
// POST /api/auth/register
// ══════════════════════════════════════════

func handleRegister(w http.ResponseWriter, r *http.Request) {
	data := readJSON(r)
	studentID := getStr(data, "student_id")
	webvpnPassword := getStr(data, "webvpn_password")
	teachPassword := getStr(data, "teach_password")

	if studentID == "" || webvpnPassword == "" || teachPassword == "" {
		jsonError(w, 400, "请填写学号、WebVPN密码和教务密码")
		return
	}

	// 检查是否已注册
	existing, _ := models.GetUserByUsername(DB(), studentID)
	if existing != nil {
		jsonError(w, 400, "该学号已注册，请直接登录")
		return
	}

	// WebVPN+教务系统验证身份
	realName, grade, major, err := VerifyStudentIdentity(studentID, webvpnPassword, teachPassword)
	if err != nil {
		jsonError(w, 401, err.Error())
		return
	}
	if realName == "" {
		jsonError(w, 401, "无法从教务系统获取学生信息，请检查教务密码是否正确")
		return
	}

	// 真实姓名去重
	displayName := realName
	var sameCount int
	DB().QueryRow("SELECT COUNT(*) FROM users WHERE real_name = ?", realName).Scan(&sameCount)
	if sameCount > 0 {
		displayName = fmt.Sprintf("%s#%d", realName, sameCount+1)
	}

	// 密码哈希
	hash, _ := bcrypt.GenerateFromPassword([]byte(webvpnPassword), bcrypt.DefaultCost)

	// 加密存储凭证（ AES-256-GCM）
	encWebVPN, _ := tools.Encrypt(webvpnPassword)
	encTeach, _ := tools.Encrypt(teachPassword)

	now := time.Now()
	res, err := DB().Exec(`INSERT INTO users (username, email, real_name, password_hash,
		webvpn_password_plain, teach_password_plain, grade, major, is_verified,
		created_at, updated_at, is_active, gender)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1, '未设定')`,
		studentID, studentID+"@stu.synu.edu.cn", displayName, string(hash),
		encWebVPN, encTeach, grade, major, now, now,
	)
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	uid64, _ := res.LastInsertId()
	uid := int(uid64)
	user, _ := models.GetUserByID(DB(), uid)
	token := tools.GenerateToken(uid)

	jsonOK(w, map[string]interface{}{
		"success": true,
		"message": "注册成功",
		"name":    realName,
		"user":    user.ToDict(true),
		"token":   token,
	})
}

// ══════════════════════════════════════════
// POST /api/auth/login
// ══════════════════════════════════════════

func handleLogin(w http.ResponseWriter, r *http.Request) {
	data := readJSON(r)
	studentID := nvl(getStr(data, "student_id"), getStr(data, "username"))
	teachPassword := nvl(getStr(data, "teach_password"), getStr(data, "password"))

	if studentID == "" || teachPassword == "" {
		jsonError(w, 400, "请输入学号和教务密码")
		return
	}

	user, err := models.GetUserByUsername(DB(), studentID)
	if err != nil || user == nil {
		jsonError(w, 401, "该学号未注册，请先注册")
		return
	}

	// P0-5: Decrypt stored password (may be legacy plaintext or new AES-GCM)
	storedPassword := user.DecryptTeachPassword()
	if storedPassword == "" || storedPassword != teachPassword {
		jsonError(w, 401, "教务密码错误")
		return
	}

	token := tools.GenerateToken(user.ID)
	jsonOK(w, map[string]interface{}{
		"success": true,
		"message": "登录成功",
		"name":    nvl(user.RealName, user.Username),
		"user":    user.ToDict(true),
		"token":   token,
	})
}

// ══════════════════════════════════════════
// POST /api/auth/logout
// ══════════════════════════════════════════

func handleLogout(w http.ResponseWriter, r *http.Request) {
	jsonOK(w, map[string]interface{}{"success": true, "message": "已登出"})
}

// ══════════════════════════════════════════
// GET /api/auth/me
// ══════════════════════════════════════════

func handleMe(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	jsonOK(w, map[string]interface{}{
		"success": true,
		"user":    user.ToDict(true),
		"name":    nvl(user.RealName, user.Username),
	})
}

// ══════════════════════════════════════════
// GET /api/auth/profile
// ══════════════════════════════════════════

func handleGetProfile(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	jsonOK(w, map[string]interface{}{
		"success": true,
		"profile": map[string]interface{}{
			"username":   user.Username,
			"real_name":  user.RealName,
			"nickname":   nvl(user.Nickname, user.RealName),
			"email":      user.Email,
			"avatar_url": user.AvatarURL,
			"bio":        user.Bio,
			"location":   user.Location,
			"gender":     nvl(user.Gender, "未设定"),
			"contact":    user.Contact,
			"github_url": user.GithubURL,
			"created_at": user.CreatedAt.Format(time.RFC3339),
			"is_verified": user.IsVerified,
		},
	})
}

// ══════════════════════════════════════════
// PUT /api/auth/profile
// ══════════════════════════════════════════

func handleUpdateProfile(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	data := readJSON(r)

	allowed := []string{"nickname", "bio", "location", "gender", "contact", "github_url"}
	updated := []string{}

	for _, field := range allowed {
		if val, exists := data[field]; exists {
			v := strings.TrimSpace(fmt.Sprintf("%v", val))
			if len(v) > 200 {
				v = v[:200]
			}
			if field == "nickname" && v != "" {
				var dupID int
				err := DB().QueryRow("SELECT id FROM users WHERE nickname = ? AND id != ?", v, user.ID).Scan(&dupID)
				if err == nil {
					jsonError(w, 409, fmt.Sprintf("昵称「%s」已被使用，请换一个", v))
					return
				}
			}
			_, err := DB().Exec(fmt.Sprintf("UPDATE users SET %s = ?, updated_at = ? WHERE id = ?", field), v, time.Now(), user.ID)
			if err == nil {
				updated = append(updated, field)
			}
		}
	}

	if len(updated) == 0 {
		jsonError(w, 400, "没有可更新的字段")
		return
	}

	user, _ = models.GetUserByID(DB(), user.ID) // 刷新
	jsonOK(w, map[string]interface{}{
		"success": true,
		"message": "资料已更新",
		"name":    nvl(user.RealName, user.Username),
	})
}

// ══════════════════════════════════════════
// POST /api/auth/avatar
// ══════════════════════════════════════════

func handleUploadAvatar(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	r.ParseMultipartForm(10 << 20) // 10 MB
	file, handler, err := r.FormFile("avatar")
	if err != nil {
		jsonError(w, 400, "未选择文件")
		return
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(handler.Filename))
	allowed := map[string]bool{".png": true, ".jpg": true, ".jpeg": true, ".gif": true, ".webp": true}
	if !allowed[ext] {
		jsonError(w, 400, "不支持的文件格式")
		return
	}

	uploadDir := filepath.Join(ProjectRoot, "frontend", "images", "avatars")
	os.MkdirAll(uploadDir, 0755)

	filename := fmt.Sprintf("avatar_%d%s", user.ID, ext)
	dst, err := os.Create(filepath.Join(uploadDir, filename))
	if err != nil {
		jsonError(w, 500, "保存文件失败")
		return
	}
	defer dst.Close()
	io.Copy(dst, file)

	avatarURL := "/images/avatars/" + filename
	DB().Exec("UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?", avatarURL, time.Now(), user.ID)

	jsonOK(w, map[string]interface{}{
		"success":    true,
		"avatar_url": avatarURL,
		"message":    "头像已更新",
	})
}

// ══════════════════════════════════════════
// GET /api/auth/user/{id}/info
// ══════════════════════════════════════════

func handleUserPublicInfo(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.Atoi(idStr)
	if err != nil {
		jsonError(w, 400, "无效用户ID")
		return
	}
	user, err := models.GetUserByID(DB(), id)
	if err != nil || user == nil {
		jsonError(w, 404, "用户不存在")
		return
	}

	var postCount, commentCount int
	DB().QueryRow("SELECT COUNT(*) FROM posts WHERE author_id = ?", id).Scan(&postCount)
	DB().QueryRow("SELECT COUNT(*) FROM comments WHERE author_id = ?", id).Scan(&commentCount)

	jsonOK(w, map[string]interface{}{
		"success": true,
		"user": map[string]interface{}{
			"id":            user.ID,
			"real_name":     nvl(user.RealName, user.Username),
			"avatar_url":    user.AvatarURL,
			"bio":           user.Bio,
			"gender":        nvl(user.Gender, "未设定"),
			"grade":         user.Grade,
			"major":         user.Major,
			"post_count":    postCount,
			"comment_count": commentCount,
			"created_at":    user.CreatedAt.Format(time.RFC3339),
		},
	})
}

// ══════════════════════════════════════════
// User CRUD  /api/users/*
// ══════════════════════════════════════════

func handleGetUser(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	user, err := models.GetUserByID(DB(), id)
	if err != nil {
		jsonError(w, 404, "用户不存在")
		return
	}
	jsonOK(w, user.ToDict(false))
}

func handleUpdateUser(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	user, err := models.GetUserByID(DB(), id)
	if err != nil || user == nil {
		jsonError(w, 404, "用户不存在")
		return
	}
	data := readJSON(r)
	for _, field := range []string{"bio", "location", "github_url", "linkedin_url", "avatar_url"} {
		if val, ok := data[field]; ok {
			DB().Exec(fmt.Sprintf("UPDATE users SET %s = ? WHERE id = ?", field), val, id)
		}
	}
	user, _ = models.GetUserByID(DB(), id)
	jsonOK(w, map[string]interface{}{
		"message": "用户信息已更新",
		"user":    user.ToDict(false),
	})
}

func handleDeleteUser(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	_, err := models.GetUserByID(DB(), id)
	if err != nil {
		jsonError(w, 404, "用户不存在")
		return
	}
	DB().Exec("DELETE FROM users WHERE id = ?", id)
	jsonOK(w, map[string]interface{}{"message": "用户已删除"})
}

func handleListUsers(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	perPage, _ := strconv.Atoi(r.URL.Query().Get("per_page"))
	if page < 1 {
		page = 1
	}
	if perPage < 1 {
		perPage = 10
	}
	offset := (page - 1) * perPage

	var total int
	DB().QueryRow("SELECT COUNT(*) FROM users").Scan(&total)

	rows, err := DB().Query("SELECT id FROM users ORDER BY id LIMIT ? OFFSET ?", perPage, offset)
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	// 先收集 ID，关闭 rows 后再逐个查询，避免嵌套查询死锁
	var uids []int
	for rows.Next() {
		var uid int
		rows.Scan(&uid)
		uids = append(uids, uid)
	}
	rows.Close()

	users := []map[string]interface{}{}
	for _, uid := range uids {
		u, _ := models.GetUserByID(DB(), uid)
		if u != nil {
			users = append(users, u.ToDict(false))
		}
	}

	pages := (total + perPage - 1) / perPage
	jsonOK(w, map[string]interface{}{
		"users":        users,
		"total":        total,
		"pages":        pages,
		"current_page": page,
	})
}

// VerifyStudentIdentity 通过 WebVPN + 教务系统验证学生身份
func VerifyStudentIdentity(studentID, webvpnPassword, teachPassword string) (realName, grade, major string, err error) {
	vpn := services.NewWebVPNLogin()
	success, session, msg := vpn.Login(studentID, webvpnPassword)
	if !success {
		return "", "", "", fmt.Errorf("WebVPN 验证失败: %s", msg)
	}
	// 使用 WebVPN session 登录教务系统获取学生信息
	realName, grade, major = services.ExtractStudentInfo(session, studentID, teachPassword)
	if realName == "" {
		return "", "", "", fmt.Errorf("无法从教务系统获取学生信息，请检查教务密码是否正确")
	}
	return realName, grade, major, nil
}

// countUsersByField 计数辅助函数
func countUsersByField(field, value string) int {
	var count int
	DB().QueryRow(fmt.Sprintf("SELECT COUNT(*) FROM users WHERE %s = ?", field), value).Scan(&count)
	return count
}

// getNullableInt 从 sql.NullInt64 获取 *int
func getNullableInt(n sql.NullInt64) *int {
	if n.Valid {
		v := int(n.Int64)
		return &v
	}
	return nil
}
