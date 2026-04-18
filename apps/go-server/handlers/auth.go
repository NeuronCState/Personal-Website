// handlers/auth.go — authentication & user handlers
package handlers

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

// Package-level Root reference (initialized by main.go)
var h *Root

// Register attaches the DB dependency to this package.
// Call once from main.go after models.InitDB().
func Register(root *Root) { h = root }

// nvl returns the first non-empty string.
func nvl(vals ...string) string {
	for _, v := range vals {
		v = strings.TrimSpace(v)
		if v != "" {
			return v
		}
	}
	return ""
}

// ── Auth Handlers ──────────────────────────────────────────

func HandleRegister(w http.ResponseWriter, r *http.Request) {
	data := h.readJSON(r)
	studentID := h.getStr(data, "student_id")
	webvpnPassword := h.getStr(data, "webvpn_password")
	teachPassword := h.getStr(data, "teach_password")

	if studentID == "" || webvpnPassword == "" || teachPassword == "" {
		h.JSONError(w, 400, "请填写学号、WebVPN密码和教务密码")
		return
	}

	existing, _ := models.GetUserByUsername(h.DB, studentID)
	if existing != nil {
		h.JSONError(w, 400, "该学号已注册，请直接登录")
		return
	}

	realName, grade, major, err := services.VerifyStudentIdentity(studentID, webvpnPassword, teachPassword)
	if err != nil {
		h.JSONError(w, 401, err.Error())
		return
	}
	if realName == "" {
		h.JSONError(w, 401, "无法从教务系统获取学生信息，请检查教务密码是否正确")
		return
	}

	displayName := realName
	var sameCount int
	h.DB.QueryRow("SELECT COUNT(*) FROM users WHERE real_name = ?", realName).Scan(&sameCount)
	if sameCount > 0 {
		displayName = fmt.Sprintf("%s#%d", realName, sameCount+1)
	}

	hash, _ := bcrypt.GenerateFromPassword([]byte(webvpnPassword), bcrypt.DefaultCost)
	encWebVPN, _ := tools.Encrypt(webvpnPassword)
	encTeach, _ := tools.Encrypt(teachPassword)

	now := time.Now()
	res, err := h.DB.Exec(`INSERT INTO users (username, email, real_name, password_hash,
		webvpn_password_plain, teach_password_plain, grade, major, is_verified,
		created_at, updated_at, is_active, gender)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1, '未设定')`,
		studentID, studentID+"@stu.synu.edu.cn", displayName, string(hash),
		encWebVPN, encTeach, grade, major, now, now,
	)
	if err != nil {
		h.JSONError(w, 500, err.Error())
		return
	}
	uid64, _ := res.LastInsertId()
	uid := int(uid64)
	user, _ := models.GetUserByID(h.DB, uid)
	token := tools.GenerateToken(uid)

	h.JSONOK(w, map[string]interface{}{
		"success": true,
		"message": "注册成功",
		"name":    realName,
		"user":    user.ToDict(true),
		"token":   token,
	})
}

func HandleLogin(w http.ResponseWriter, r *http.Request) {
	data := h.readJSON(r)
	studentID := nvl(h.getStr(data, "student_id"), h.getStr(data, "username"))
	teachPassword := nvl(h.getStr(data, "teach_password"), h.getStr(data, "password"))

	if studentID == "" || teachPassword == "" {
		h.JSONError(w, 400, "请输入学号和教务密码")
		return
	}

	user, err := models.GetUserByUsername(h.DB, studentID)
	if err != nil || user == nil {
		h.JSONError(w, 401, "该学号未注册，请先注册")
		return
	}

	storedPassword := user.DecryptTeachPassword()
	if storedPassword == "" || storedPassword != teachPassword {
		h.JSONError(w, 401, "教务密码错误")
		return
	}

	token := tools.GenerateToken(user.ID)
	h.JSONOK(w, map[string]interface{}{
		"success": true,
		"message": "登录成功",
		"name":    nvl(user.RealName, user.Username),
		"user":    user.ToDict(true),
		"token":   token,
	})
}

func HandleLogout(w http.ResponseWriter, r *http.Request) {
	h.JSONOK(w, map[string]interface{}{"success": true, "message": "已登出"})
}

func HandleMe(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	h.JSONOK(w, map[string]interface{}{
		"success": true,
		"user":    user.ToDict(true),
		"name":    nvl(user.RealName, user.Username),
	})
}

func HandleGetProfile(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	h.JSONOK(w, map[string]interface{}{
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

func HandleUpdateProfile(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	data := h.readJSON(r)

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
				err := h.DB.QueryRow("SELECT id FROM users WHERE nickname = ? AND id != ?", v, user.ID).Scan(&dupID)
				if err == nil {
					h.JSONError(w, 409, fmt.Sprintf("昵称「%s」已被使用，请换一个", v))
					return
				}
			}
			_, err := h.DB.Exec(fmt.Sprintf("UPDATE users SET %s = ?, updated_at = ? WHERE id = ?", field), v, time.Now(), user.ID)
			if err == nil {
				updated = append(updated, field)
			}
		}
	}

	if len(updated) == 0 {
		h.JSONError(w, 400, "没有可更新的字段")
		return
	}

	user, _ = models.GetUserByID(h.DB, user.ID)
	h.JSONOK(w, map[string]interface{}{
		"success": true,
		"message": "资料已更新",
		"name":    nvl(user.RealName, user.Username),
	})
}

func HandleUploadAvatar(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	r.ParseMultipartForm(10 << 20)
	file, handler, err := r.FormFile("avatar")
	if err != nil {
		h.JSONError(w, 400, "未选择文件")
		return
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(handler.Filename))
	allowed := map[string]bool{".png": true, ".jpg": true, ".jpeg": true, ".gif": true, ".webp": true}
	if !allowed[ext] {
		h.JSONError(w, 400, "不支持的文件格式")
		return
	}

	uploadDir := filepath.Join(ProjectRoot, "frontend", "images", "avatars")
	os.MkdirAll(uploadDir, 0755)

	filename := fmt.Sprintf("avatar_%d%s", user.ID, ext)
	dst, err := os.Create(filepath.Join(uploadDir, filename))
	if err != nil {
		h.JSONError(w, 500, "保存文件失败")
		return
	}
	defer dst.Close()
	io.Copy(dst, file)

	avatarURL := "/images/avatars/" + filename
	h.DB.Exec("UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?", avatarURL, time.Now(), user.ID)

	h.JSONOK(w, map[string]interface{}{
		"success":    true,
		"avatar_url": avatarURL,
		"message":    "头像已更新",
	})
}

func HandleUserPublicInfo(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		h.JSONError(w, 400, "无效用户ID")
		return
	}
	user, err := models.GetUserByID(h.DB, id)
	if err != nil || user == nil {
		h.JSONError(w, 404, "用户不存在")
		return
	}

	var postCount, commentCount int
	h.DB.QueryRow("SELECT COUNT(*) FROM posts WHERE author_id = ?", id).Scan(&postCount)
	h.DB.QueryRow("SELECT COUNT(*) FROM comments WHERE author_id = ?", id).Scan(&commentCount)

	h.JSONOK(w, map[string]interface{}{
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

func HandleGetUser(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	user, err := models.GetUserByID(h.DB, id)
	if err != nil {
		h.JSONError(w, 404, "用户不存在")
		return
	}
	h.JSONOK(w, user.ToDict(false))
}

func HandleUpdateUser(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	user, err := models.GetUserByID(h.DB, id)
	if err != nil || user == nil {
		h.JSONError(w, 404, "用户不存在")
		return
	}
	data := h.readJSON(r)
	for _, field := range []string{"bio", "location", "github_url", "linkedin_url", "avatar_url"} {
		if val, ok := data[field]; ok {
			h.DB.Exec(fmt.Sprintf("UPDATE users SET %s = ? WHERE id = ?", field), val, id)
		}
	}
	user, _ = models.GetUserByID(h.DB, id)
	h.JSONOK(w, map[string]interface{}{
		"message": "用户信息已更新",
		"user":    user.ToDict(false),
	})
}

func HandleDeleteUser(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	_, err := models.GetUserByID(h.DB, id)
	if err != nil {
		h.JSONError(w, 404, "用户不存在")
		return
	}
	h.DB.Exec("DELETE FROM users WHERE id = ?", id)
	h.JSONOK(w, map[string]interface{}{"message": "用户已删除"})
}

func HandleListUsers(w http.ResponseWriter, r *http.Request) {
	page := h.parseIntDefault(r.URL.Query().Get("page"), 1)
	perPage := h.parseIntDefault(r.URL.Query().Get("per_page"), 10)
	if page < 1 {
		page = 1
	}
	if perPage < 1 {
		perPage = 10
	}
	offset := (page - 1) * perPage

	var total int
	h.DB.QueryRow("SELECT COUNT(*) FROM users").Scan(&total)

	rows, err := h.DB.Query("SELECT id FROM users ORDER BY id LIMIT ? OFFSET ?", perPage, offset)
	if err != nil {
		h.JSONError(w, 500, err.Error())
		return
	}
	var uids []int
	for rows.Next() {
		var uid int
		rows.Scan(&uid)
		uids = append(uids, uid)
	}
	rows.Close()

	users := []map[string]interface{}{}
	for _, uid := range uids {
		u, _ := models.GetUserByID(h.DB, uid)
		if u != nil {
			users = append(users, u.ToDict(false))
		}
	}

	pages := (total + perPage - 1) / perPage
	h.JSONOK(w, map[string]interface{}{
		"users":        users,
		"total":        total,
		"pages":        pages,
		"current_page": page,
	})
}

// ── Business Logic ────────────────────────────────────────

// VerifyStudentIdentity 通过 WebVPN + 教务系统验证学生身份


// getNullableInt from sql.NullInt64
func getNullableInt(n sql.NullInt64) *int {
	if n.Valid {
		v := int(n.Int64)
		return &v
	}
	return nil
}
