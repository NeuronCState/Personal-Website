// models/user.go — User data model
package models

import (
	"database/sql"
	"personal-website/tools"
	"strings"
	"time"
)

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

func nvl(vals ...string) string {
	for _, v := range vals {
		v = strings.TrimSpace(v)
		if v != "" {
			return v
		}
	}
	return ""
}

// DecryptTeachPassword returns the decrypted teach password.
// If decryption fails (legacy plaintext or wrong key), returns the stored value as-is.
func (u *User) DecryptTeachPassword() string {
	if u.TeachPasswordPlain == "" {
		return ""
	}
	decrypted, err := tools.Decrypt(u.TeachPasswordPlain)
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
	decrypted, err := tools.Decrypt(u.WebVPNPasswordPlain)
	if err != nil {
		return u.WebVPNPasswordPlain
	}
	return decrypted
}

// GetUserByID retrieves a user by their ID.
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
