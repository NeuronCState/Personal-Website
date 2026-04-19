// internal/model/models.go — data models (merged from models/)
package model

import (
	"database/sql"
	"strings"
	"time"
)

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

// GetUserByID retrieves a user by ID.
func GetUserByID(db *sql.DB, id int) (*User, error) {
	u := &User{}
	err := db.QueryRow(`SELECT id, username, real_name, nickname, email, password_hash,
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

// GetUserByUsername retrieves a user by username.
func GetUserByUsername(db *sql.DB, username string) (*User, error) {
	u := &User{}
	err := db.QueryRow(`SELECT id, username, real_name, nickname, email, password_hash,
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

// GetPostByID retrieves a post by ID.
func GetPostByID(db *sql.DB, id int) (*Post, error) {
	p := &Post{}
	err := db.QueryRow(`SELECT id, content, category, COALESCE(post_type,'wall'),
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

// PostToDict converts a Post to a dict.
func PostToDict(db *sql.DB, p *Post) map[string]interface{} {
	authorName := "匿名用户"
	authorAvatar := ""
	if !p.IsAnonymous && p.AuthorID != nil {
		u, _ := GetUserByID(db, *p.AuthorID)
		if u != nil {
			authorName = nvl(u.Nickname, nvl(u.RealName, u.Username))
			authorAvatar = u.AvatarURL
		}
	}
	var commentCount int
	db.QueryRow("SELECT COUNT(*) FROM comments WHERE post_id = ?", p.ID).Scan(&commentCount)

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

// CommentToDict converts a Comment to a dict.
func CommentToDict(db *sql.DB, c *Comment) map[string]interface{} {
	authorName := "匿名用户"
	authorAvatar := ""
	if !c.IsAnonymous && c.AuthorID != nil {
		u, _ := GetUserByID(db, *c.AuthorID)
		if u != nil {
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

// DetectDevice infers a device name from User-Agent.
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
	case strings.Contains(ua, "oneplus"):
		return "一加"
	case strings.Contains(ua, "realme"):
		return "realme"
	case strings.Contains(ua, "windows"):
		return "Windows"
	case strings.Contains(ua, "macintosh") || strings.Contains(ua, "mac os"):
		return "macOS"
	case strings.Contains(ua, "linux"):
		return "Linux"
	case strings.Contains(ua, "android"):
		return "Android"
	default:
		return "未知设备"
	}
}