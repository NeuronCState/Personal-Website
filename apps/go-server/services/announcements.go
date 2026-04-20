package services

import (
	"database/sql"
	"time"
)

// Announcement 公告
type Announcement struct {
	ID        int64     `json:"id"`
	Title     string    `json:"title"`
	Content   string    `json:"content"`
	IsPinned  bool      `json:"is_pinned"`
	IsActive  bool      `json:"is_active"`
	AuthorID  *int64    `json:"author_id"`
	AuthorName string   `json:"author_name,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

// ── 公告 CRUD ──

// ListActiveAnnouncements 返回所有激活的公告（置顶优先）
func ListActiveAnnouncements(db *sql.DB) ([]Announcement, error) {
	rows, err := db.Query(`
		SELECT a.id, a.title, a.content, COALESCE(a.is_pinned,0),
			   COALESCE(a.is_active,1), a.author_id,
			   u.nickname, u.username, a.created_at
		FROM announcements a
		LEFT JOIN users u ON a.author_id = u.id
		WHERE COALESCE(a.is_active,1) = 1
		ORDER BY a.is_pinned DESC, a.created_at DESC
		LIMIT 50`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var announcements []Announcement
	for rows.Next() {
		var a Announcement
		var authorNick, authorUsername sql.NullString
		if err := rows.Scan(&a.ID, &a.Title, &a.Content, &a.IsPinned, &a.IsActive,
			&a.AuthorID, &authorNick, &authorUsername, &a.CreatedAt); err != nil {
			continue
		}
		if authorNick.Valid {
			a.AuthorName = authorNick.String
		} else if authorUsername.Valid {
			a.AuthorName = authorUsername.String
		} else {
			a.AuthorName = "管理员"
		}
		announcements = append(announcements, a)
	}
	return announcements, nil
}

// CreateAnnouncement 发布公告
func CreateAnnouncement(db *sql.DB, authorID int64, title, content string, isPinned bool) (int64, error) {
	result, err := db.Exec(`
		INSERT INTO announcements (title, content, is_pinned, is_active, author_id)
		VALUES (?, ?, ?, 1, ?)`,
		title, content, isPinned, authorID)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// DeleteAnnouncement 删除公告
func DeleteAnnouncement(db *sql.DB, authorID int64, announcementID int64) error {
	_, err := db.Exec(`DELETE FROM announcements WHERE id = ? AND author_id = ?`, announcementID, authorID)
	return err
}

// ListAllAnnouncements 后台管理：列出所有公告
func ListAllAnnouncements(db *sql.DB) ([]Announcement, error) {
	rows, err := db.Query(`
		SELECT a.id, a.title, a.content, COALESCE(a.is_pinned,0),
			   COALESCE(a.is_active,1), a.author_id,
			   u.nickname, u.username, a.created_at
		FROM announcements a
		LEFT JOIN users u ON a.author_id = u.id
		ORDER BY a.is_pinned DESC, a.created_at DESC
		LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var announcements []Announcement
	for rows.Next() {
		var a Announcement
		var authorNick, authorUsername sql.NullString
		if err := rows.Scan(&a.ID, &a.Title, &a.Content, &a.IsPinned, &a.IsActive,
			&a.AuthorID, &authorNick, &authorUsername, &a.CreatedAt); err != nil {
			continue
		}
		if authorNick.Valid {
			a.AuthorName = authorNick.String
		} else if authorUsername.Valid {
			a.AuthorName = authorUsername.String
		} else {
			a.AuthorName = "管理员"
		}
		announcements = append(announcements, a)
	}
	return announcements, nil
}
