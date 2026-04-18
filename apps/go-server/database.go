package main

import (
	"database/sql"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

// ══════════════════════════════════════════
// 数据库全局实例
// ══════════════════════════════════════════

var DB *sql.DB

// ══════════════════════════════════════════
// 模型定义
// ══════════════════════════════════════════

type User struct {
	ID                  int       `json:"id"`
	Username            string    `json:"username"`
	RealName            string    `json:"real_name"`
	Nickname            string    `json:"nickname"`
	Email               string    `json:"email"`
	PasswordHash        string    `json:"-"`
	WebVPNPasswordPlain string    `json:"-"`
	TeachPasswordPlain  string    `json:"-"`
	Grade               string    `json:"grade"`
	Major               string    `json:"major"`
	AvatarURL           string    `json:"avatar_url"`
	Bio                 string    `json:"bio"`
	Location            string    `json:"location"`
	Gender              string    `json:"gender"`
	GithubURL           string    `json:"github_url"`
	LinkedinURL         string    `json:"linkedin_url"`
	Contact             string    `json:"contact"`
	CreatedAt           time.Time `json:"created_at"`
	UpdatedAt           time.Time `json:"updated_at"`
	IsActive            bool      `json:"is_active"`
	IsVerified          bool      `json:"is_verified"`
}

func (u *User) ToDict(includeEmail bool) map[string]interface{} {
	realName := ""
	if u.IsVerified {
		realName = u.RealName
	}
	d := map[string]interface{}{
		"id":           u.ID,
		"username":     u.Username,
		"real_name":    realName,
		"nickname":     u.Nickname,
		"avatar_url":   u.AvatarURL,
		"grade":        nvl(u.Grade, ""),
		"major":        nvl(u.Major, ""),
		"bio":          u.Bio,
		"location":     u.Location,
		"gender":       nvl(u.Gender, "未设定"),
		"contact":      u.Contact,
		"github_url":   u.GithubURL,
		"linkedin_url": u.LinkedinURL,
		"created_at":   u.CreatedAt.Format(time.RFC3339),
		"is_active":    u.IsActive,
		"is_verified":  u.IsVerified,
	}
	if includeEmail {
		d["email"] = u.Email
	}
	return d
}

type Post struct {
	ID          int       `json:"id"`
	Content     string    `json:"content"`
	Category    string    `json:"category"`
	PostType    string    `json:"post_type"`
	Title       string    `json:"title"`
	HTMLContent string    `json:"html_content"`
	Attachments string    `json:"attachments"`
	AuthorID    *int      `json:"author_id"`
	IsAnonymous bool      `json:"is_anonymous"`
	Device      string    `json:"device"`
	Likes       int       `json:"likes"`
	Views       int       `json:"views"`
	CreatedAt   time.Time `json:"created_at"`
}

type Comment struct {
	ID          int       `json:"id"`
	PostID      int       `json:"post_id"`
	Content     string    `json:"content"`
	AuthorID    *int      `json:"author_id"`
	IsAnonymous bool      `json:"is_anonymous"`
	ReplyToID   *int      `json:"reply_to_id"`
	ReplyToName string    `json:"reply_to_name"`
	CreatedAt   time.Time `json:"created_at"`
}

type Notification struct {
	ID             int       `json:"id"`
	UserID         int       `json:"user_id"`
	Type           string    `json:"type"`
	Content        string    `json:"content"`
	SourceUserName string    `json:"source_user_name"`
	PostID         *int      `json:"post_id"`
	CommentID      *int      `json:"comment_id"`
	IsRead         bool      `json:"is_read"`
	CreatedAt      time.Time `json:"created_at"`
}

type Feedback struct {
	ID        int       `json:"id"`
	UserID    int       `json:"user_id"`
	Content   string    `json:"content"`
	Device    string    `json:"device"`
	CreatedAt time.Time `json:"created_at"`
}

// ══════════════════════════════════════════
// 初始化与迁移
// ══════════════════════════════════════════

func InitDB(projectRoot string) error {
	dbDir := filepath.Join(projectRoot, "instance")
	os.MkdirAll(dbDir, 0755)
	dbPath := filepath.Join(dbDir, "personal_website.db")

	var err error
	DB, err = sql.Open("sqlite", dbPath+"?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)")
	if err != nil {
		return fmt.Errorf("open db: %w", err)
	}
	// WAL 模式允许并发读，MaxOpenConns > 1 避免嵌套查询死锁
	DB.SetMaxOpenConns(4)
	DB.SetMaxIdleConns(2)

	// 创建表
	tables := `
	CREATE TABLE IF NOT EXISTS users (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		username VARCHAR(80) UNIQUE NOT NULL,
		real_name VARCHAR(80) DEFAULT '',
		nickname VARCHAR(80) DEFAULT '',
		email VARCHAR(120) UNIQUE NOT NULL,
		password_hash VARCHAR(255) NOT NULL DEFAULT '',
		webvpn_password_plain VARCHAR(255) DEFAULT '',
		teach_password_plain VARCHAR(255) DEFAULT '',
		grade VARCHAR(20) DEFAULT '',
		major VARCHAR(120) DEFAULT '',
		avatar_url VARCHAR(255) DEFAULT '',
		bio TEXT DEFAULT '',
		location VARCHAR(120) DEFAULT '',
		gender VARCHAR(30) DEFAULT '未设定',
		github_url VARCHAR(255) DEFAULT '',
		linkedin_url VARCHAR(255) DEFAULT '',
		contact VARCHAR(120) DEFAULT '',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		is_active BOOLEAN DEFAULT 1,
		is_verified BOOLEAN DEFAULT 0
	);

	CREATE TABLE IF NOT EXISTS posts (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		content TEXT NOT NULL,
		category VARCHAR(50) NOT NULL,
		post_type VARCHAR(20) DEFAULT 'wall',
		title VARCHAR(200) DEFAULT '',
		html_content TEXT DEFAULT '',
		attachments TEXT DEFAULT '',
		author_id INTEGER REFERENCES users(id),
		is_anonymous BOOLEAN DEFAULT 0,
		device VARCHAR(100) DEFAULT '',
		likes INTEGER DEFAULT 0,
		views INTEGER DEFAULT 0,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS comments (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		post_id INTEGER NOT NULL REFERENCES posts(id),
		content TEXT NOT NULL,
		author_id INTEGER REFERENCES users(id),
		is_anonymous BOOLEAN DEFAULT 0,
		reply_to_id INTEGER,
		reply_to_name VARCHAR(100) DEFAULT '',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS notifications (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id),
		type VARCHAR(30) DEFAULT 'reply',
		content TEXT DEFAULT '',
		source_user_name VARCHAR(100) DEFAULT '',
		post_id INTEGER,
		comment_id INTEGER,
		is_read BOOLEAN DEFAULT 0,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS feedbacks (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id),
		content TEXT NOT NULL,
		device VARCHAR(100) DEFAULT '',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category);
	CREATE INDEX IF NOT EXISTS idx_posts_post_type ON posts(post_type);
	CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at);
	CREATE INDEX IF NOT EXISTS idx_comments_post_id ON comments(post_id);
	CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
	CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);
	CREATE INDEX IF NOT EXISTS idx_feedbacks_user_id ON feedbacks(user_id);
	`
	_, err = DB.Exec(tables)
	if err != nil {
		return fmt.Errorf("create tables: %w", err)
	}

	// 运行迁移（安全地添加列）
	runMigrations()

	log.Println("[DB] 数据库初始化完成:", dbPath)
	return nil
}

func runMigrations() {
	migrate := func(table, column, ddl string) {
		cols := getTableColumns(table)
		if _, exists := cols[column]; !exists {
			if _, err := DB.Exec(ddl); err != nil {
				log.Printf("[DB] 迁移警告 %s.%s: %v", table, column, err)
			} else {
				log.Printf("[DB] 迁移成功: %s.%s", table, column)
			}
		}
	}
	migrate("posts", "post_type", "ALTER TABLE posts ADD COLUMN post_type VARCHAR(20) DEFAULT 'wall'")
	migrate("posts", "title", "ALTER TABLE posts ADD COLUMN title VARCHAR(200) DEFAULT ''")
	migrate("posts", "html_content", "ALTER TABLE posts ADD COLUMN html_content TEXT DEFAULT ''")
	migrate("posts", "attachments", "ALTER TABLE posts ADD COLUMN attachments TEXT DEFAULT ''")
	migrate("posts", "device", "ALTER TABLE posts ADD COLUMN device VARCHAR(100) DEFAULT ''")
	migrate("users", "gender", "ALTER TABLE users ADD COLUMN gender VARCHAR(30) DEFAULT '未设定'")
	migrate("comments", "reply_to_id", "ALTER TABLE comments ADD COLUMN reply_to_id INTEGER")
	migrate("comments", "reply_to_name", "ALTER TABLE comments ADD COLUMN reply_to_name VARCHAR(100) DEFAULT ''")
}

func getTableColumns(table string) map[string]bool {
	cols := make(map[string]bool)
	rows, err := DB.Query(fmt.Sprintf("PRAGMA table_info(%s)", table))
	if err != nil {
		return cols
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull int
		var dflt *string
		var pk int
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err == nil {
			cols[name] = true
		}
	}
	return cols
}

// ══════════════════════════════════════════
// 通用查询工具
// ══════════════════════════════════════════

func GetUserByID(id int) (*User, error) {
	u := &User{}
	err := DB.QueryRow(`SELECT id, username, real_name, nickname, email, password_hash,
		COALESCE(webvpn_password_plain,''), COALESCE(teach_password_plain,''),
		COALESCE(grade,''), COALESCE(major,''), COALESCE(avatar_url,''),
		COALESCE(bio,''), COALESCE(location,''), COALESCE(gender,'未设定'),
		COALESCE(github_url,''), COALESCE(linkedin_url,''), COALESCE(contact,''),
		created_at, updated_at, is_active, is_verified
		FROM users WHERE id = ?`, id).Scan(
		&u.ID, &u.Username, &u.RealName, &u.Nickname, &u.Email, &u.PasswordHash,
		&u.WebVPNPasswordPlain, &u.TeachPasswordPlain,
		&u.Grade, &u.Major, &u.AvatarURL,
		&u.Bio, &u.Location, &u.Gender,
		&u.GithubURL, &u.LinkedinURL, &u.Contact,
		&u.CreatedAt, &u.UpdatedAt, &u.IsActive, &u.IsVerified,
	)
	if err != nil {
		return nil, err
	}
	return u, nil
}

func GetUserByUsername(username string) (*User, error) {
	u := &User{}
	err := DB.QueryRow(`SELECT id, username, real_name, nickname, email, password_hash,
		COALESCE(webvpn_password_plain,''), COALESCE(teach_password_plain,''),
		COALESCE(grade,''), COALESCE(major,''), COALESCE(avatar_url,''),
		COALESCE(bio,''), COALESCE(location,''), COALESCE(gender,'未设定'),
		COALESCE(github_url,''), COALESCE(linkedin_url,''), COALESCE(contact,''),
		created_at, updated_at, is_active, is_verified
		FROM users WHERE username = ?`, username).Scan(
		&u.ID, &u.Username, &u.RealName, &u.Nickname, &u.Email, &u.PasswordHash,
		&u.WebVPNPasswordPlain, &u.TeachPasswordPlain,
		&u.Grade, &u.Major, &u.AvatarURL,
		&u.Bio, &u.Location, &u.Gender,
		&u.GithubURL, &u.LinkedinURL, &u.Contact,
		&u.CreatedAt, &u.UpdatedAt, &u.IsActive, &u.IsVerified,
	)
	if err != nil {
		return nil, err
	}
	return u, nil
}

func GetPostByID(id int) (*Post, error) {
	p := &Post{}
	err := DB.QueryRow(`SELECT id, content, category, COALESCE(post_type,'wall'),
		COALESCE(title,''), COALESCE(html_content,''), COALESCE(attachments,''),
		author_id, is_anonymous, COALESCE(device,''), COALESCE(likes,0), COALESCE(views,0), created_at
		FROM posts WHERE id = ?`, id).Scan(
		&p.ID, &p.Content, &p.Category, &p.PostType,
		&p.Title, &p.HTMLContent, &p.Attachments,
		&p.AuthorID, &p.IsAnonymous, &p.Device, &p.Likes, &p.Views, &p.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func PostToDict(p *Post) map[string]interface{} {
	authorName := "匿名用户"
	authorAvatar := ""
	if !p.IsAnonymous && p.AuthorID != nil {
		u, err := GetUserByID(*p.AuthorID)
		if err == nil && u != nil {
			authorName = nvl(u.Nickname, nvl(u.RealName, u.Username))
			authorAvatar = u.AvatarURL
		}
	}
	// 评论数
	var commentCount int
	DB.QueryRow("SELECT COUNT(*) FROM comments WHERE post_id = ?", p.ID).Scan(&commentCount)

	d := map[string]interface{}{
		"id":            p.ID,
		"content":       p.Content,
		"category":      p.Category,
		"post_type":     nvl(p.PostType, "wall"),
		"is_anonymous":  p.IsAnonymous,
		"author_name":   authorName,
		"author_avatar": authorAvatar,
		"likes":         p.Likes,
		"views":         p.Views,
		"comment_count": commentCount,
		"device":        p.Device,
		"created_at":    p.CreatedAt.Format(time.RFC3339),
	}
	if !p.IsAnonymous && p.AuthorID != nil {
		d["author_id"] = *p.AuthorID
	} else {
		d["author_id"] = nil
	}
	if p.PostType == "blog" {
		d["title"] = p.Title
		d["html_content"] = p.HTMLContent
		d["attachments"] = nvl(p.Attachments, "[]")
	}
	return d
}

func CommentToDict(c *Comment) map[string]interface{} {
	authorName := "匿名用户"
	authorAvatar := ""
	if !c.IsAnonymous && c.AuthorID != nil {
		u, err := GetUserByID(*c.AuthorID)
		if err == nil && u != nil {
			authorName = nvl(u.Nickname, nvl(u.RealName, u.Username))
			authorAvatar = u.AvatarURL
		}
	}
	d := map[string]interface{}{
		"id":            c.ID,
		"post_id":       c.PostID,
		"content":       c.Content,
		"is_anonymous":  c.IsAnonymous,
		"author_name":   authorName,
		"author_avatar": authorAvatar,
		"reply_to_id":   c.ReplyToID,
		"reply_to_name": c.ReplyToName,
		"created_at":    c.CreatedAt.Format(time.RFC3339),
	}
	if !c.IsAnonymous && c.AuthorID != nil {
		d["author_id"] = *c.AuthorID
	} else {
		d["author_id"] = nil
	}
	return d
}

// nvl 返回第一个非空字符串
func nvl(vals ...string) string {
	for _, v := range vals {
		v = strings.TrimSpace(v)
		if v != "" {
			return v
		}
	}
	return ""
}

// DetectDevice 从 User-Agent 推断设备名
func DetectDevice(ua string) string {
	ua = strings.ToLower(ua)
	switch {
	case strings.Contains(ua, "iphone"):
		return "iPhone"
	case strings.Contains(ua, "ipad"):
		return "iPad"
	case strings.Contains(ua, "huawei") || strings.Contains(ua, "honor") || strings.Contains(ua, "harmonyos"):
		return "华为"
	case strings.Contains(ua, "xiaomi") || strings.Contains(ua, "redmi") || strings.Contains(ua, "miui"):
		return "小米"
	case strings.Contains(ua, "oppo"):
		return "OPPO"
	case strings.Contains(ua, "vivo"):
		return "vivo"
	case strings.Contains(ua, "samsung"):
		return "三星"
	case strings.Contains(ua, "android"):
		return "Android"
	case strings.Contains(ua, "macintosh") || strings.Contains(ua, "mac os"):
		return "Mac"
	case strings.Contains(ua, "windows"):
		return "Windows"
	case strings.Contains(ua, "linux"):
		return "Linux"
	default:
		return "未知设备"
	}
}

// DecryptTeachPassword returns the decrypted teach password.
// If decryption fails (legacy plaintext or wrong key), returns the stored value as-is.
func (u *User) DecryptTeachPassword() string {
	if u.TeachPasswordPlain == "" {
		return ""
	}
	decrypted, err := Decrypt(u.TeachPasswordPlain)
	if err != nil {
		return u.TeachPasswordPlain // backward compat: likely still plaintext
	}
	return decrypted
}

// DecryptWebVPNPassword returns the decrypted WebVPN password.
func (u *User) DecryptWebVPNPassword() string {
	if u.WebVPNPasswordPlain == "" {
		return ""
	}
	decrypted, err := Decrypt(u.WebVPNPasswordPlain)
	if err != nil {
		return u.WebVPNPasswordPlain
	}
	return decrypted
}
