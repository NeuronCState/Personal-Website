package services

import (
	"database/sql"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/mmcdole/gofeed"
)

// ── RSS 服务 ──

var (
	rssParser     = gofeed.NewParser()
	rssFetchMutex sync.Mutex
)

// RSSSource RSS订阅源
type RSSSource struct {
	ID        int64     `json:"id"`
	UserID    int64     `json:"user_id"`
	Title     string    `json:"title"`
	URL       string    `json:"url"`
	Category  string    `json:"category"`
	LastFetch *string   `json:"last_fetch"`
	CreatedAt time.Time `json:"created_at"`
}

// RSSItem RSS文章条目
type RSSItem struct {
	ID        int64     `json:"id"`
	SourceID  int64     `json:"source_id"`
	Title     string    `json:"title"`
	Link      string    `json:"link"`
	Description string  `json:"description"`
	PubDate   *string   `json:"pub_date"`
	IsRead    bool      `json:"is_read"`
	CreatedAt time.Time `json:"created_at"`
}

// ── 数据库操作 ──

// ListSources 返回用户的所有订阅源
func ListRSSSources(db *sql.DB, userID int64) ([]RSSSource, error) {
	rows, err := db.Query(`
		SELECT id, user_id, COALESCE(title,''), url, COALESCE(category,'other'), last_fetch, created_at
		FROM rss_sources WHERE user_id = ? ORDER BY created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var sources []RSSSource
	for rows.Next() {
		var s RSSSource
		if err := rows.Scan(&s.ID, &s.UserID, &s.Title, &s.URL, &s.Category, &s.LastFetch, &s.CreatedAt); err != nil {
			return nil, err
		}
		sources = append(sources, s)
	}
	return sources, nil
}

// AddSource 添加订阅源
func AddRSSSource(db *sql.DB, userID int64, title, feedURL, category string) (int64, error) {
	result, err := db.Exec(`
		INSERT INTO rss_sources (user_id, title, url, category) VALUES (?, ?, ?, ?)`,
		userID, title, feedURL, category)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// DeleteSource 删除订阅源
func DeleteRSSSource(db *sql.DB, userID int64, sourceID int64) error {
	_, err := db.Exec(`DELETE FROM rss_sources WHERE id = ? AND user_id = ?`, sourceID, userID)
	return err
}

// FetchAndStoreItems 抓取 RSS 并存储条目
func FetchAndStoreItems(db *sql.DB, sourceID int64, feedURL string) (int, error) {
	rssFetchMutex.Lock()
	defer rssFetchMutex.Unlock()

	feed, err := rssParser.ParseURL(feedURL)
	if err != nil {
		// 更新最后抓取时间（即使失败也记录）
		db.Exec(`UPDATE rss_sources SET last_fetch = CURRENT_TIMESTAMP WHERE id = ?`, sourceID)
		return 0, fmt.Errorf("RSS 解析失败: %w", err)
	}

	now := time.Now()
	added := 0

	for _, item := range feed.Items {
		// 跳过无标题或无链接的条目
		title := strings.TrimSpace(item.Title)
		link := strings.TrimSpace(item.Link)
		if title == "" && link == "" {
			continue
		}

		description := ""
		if item.Description != "" {
			description = item.Description
		} else if item.Content != "" {
			description = item.Content
		}
		// 截断过长的描述
		if len(description) > 2000 {
			description = description[:2000]
		}

		pubDate := ""
		if item.PublishedParsed != nil {
			pubDate = item.PublishedParsed.Format("2006-01-02 15:04:05")
		}

		// 尝试插入（忽略重复链接）
		result, err := db.Exec(`
			INSERT INTO rss_items (source_id, title, link, description, pub_date)
			SELECT ?, ?, ?, ?, ?
			WHERE NOT EXISTS (
				SELECT 1 FROM rss_items WHERE source_id = ? AND link = ?
			)`,
			sourceID, title, link, description, pubDate, sourceID, link)
		if err != nil {
			continue
		}
		rowsAff, _ := result.RowsAffected()
		if rowsAff > 0 {
			added++
		}
	}

	// 更新最后抓取时间
	db.Exec(`UPDATE rss_sources SET last_fetch = ? WHERE id = ?`, now, sourceID)

	return added, nil
}

// ListItems 返回聚合内容（分页）
func ListRSSItems(db *sql.DB, userID int64, page, pageSize int, onlyUnread bool) ([]map[string]interface{}, int, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 || pageSize > 100 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	// 构建 WHERE 子句
	whereClause := `WHERE rs.user_id = ?`
	args := []interface{}{userID}
	if onlyUnread {
		whereClause += ` AND COALESCE(ri.is_read, 0) = 0`
	}

	// 总数
	var total int
	countSQL := fmt.Sprintf(`SELECT COUNT(*) FROM rss_items ri
		JOIN rss_sources rs ON ri.source_id = rs.id %s`, whereClause)
	if err := db.QueryRow(countSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	// 分页数据
	rows, err := db.Query(fmt.Sprintf(`
		SELECT ri.id, ri.source_id, COALESCE(ri.title,''), COALESCE(ri.link,''),
			   COALESCE(ri.description,''), ri.pub_date, COALESCE(ri.is_read,0),
			   ri.created_at, rs.title AS source_title, rs.category
		FROM rss_items ri
		JOIN rss_sources rs ON ri.source_id = rs.id
		%s
		ORDER BY ri.pub_date DESC, ri.created_at DESC
		LIMIT ? OFFSET ?`, whereClause),
		append(args, pageSize, offset)...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var items []map[string]interface{}
	for rows.Next() {
		var (
			id, sourceID int64
			title, link, description, pubDate, createdAtStr string
			isRead                                            bool
			sourceTitle, category                             string
		)
		if err := rows.Scan(&id, &sourceID, &title, &link, &description, &pubDate, &isRead, &createdAtStr, &sourceTitle, &category); err != nil {
			continue
		}
		items = append(items, map[string]interface{}{
			"id":           id,
			"source_id":    sourceID,
			"title":        title,
			"link":         link,
			"description":  description,
			"pub_date":     pubDate,
			"is_read":      isRead,
			"created_at":   createdAtStr,
			"source_title": sourceTitle,
			"category":     category,
		})
	}

	return items, total, nil
}

// MarkItemRead 标记已读
func MarkRSSItemRead(db *sql.DB, itemID int64, isRead bool) error {
	_, err := db.Exec(`UPDATE rss_items SET is_read = ? WHERE id = ?`, isRead, itemID)
	return err
}

// MarkAllRead 标记所有已读
func MarkAllRSSRead(db *sql.DB, userID int64) (int64, error) {
	result, err := db.Exec(`
		UPDATE rss_items SET is_read = 1
		WHERE source_id IN (SELECT id FROM rss_sources WHERE user_id = ?)`, userID)
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}

// ── HTTP 处理器 ──

// Prepend RSS routes to main.go mux in init
func init() {
	// 这个函数在包导入时运行，但实际的路由注册在 main.go 中
}

// FetchFeed 主动刷新所有订阅源（可由定时任务调用）
func RefreshAllFeeds(db *sql.DB) {
	rows, err := db.Query(`SELECT id, url FROM rss_sources`)
	if err != nil {
		return
	}
	defer rows.Close()

	for rows.Next() {
		var sourceID int64
		var feedURL string
		if err := rows.Scan(&sourceID, &feedURL); err != nil {
			continue
		}
		FetchAndStoreItems(db, sourceID, feedURL)
	}
}

// ValidateFeedURL 验证并获取 RSS 标题
func ValidateFeedURL(feedURL string) (string, error) {
	parsed, err := url.Parse(feedURL)
	if err != nil || !parsed.IsAbs() {
		return "", fmt.Errorf("无效的 URL")
	}

	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Get(feedURL)
	if err != nil {
		return "", fmt.Errorf("无法访问该地址: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		return "", fmt.Errorf("HTTP %d", resp.StatusCode)
	}

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	feed, err := rssParser.ParseString(string(body))
	if err != nil {
		return "", fmt.Errorf("不是有效的 RSS/Atom 订阅源: %w", err)
	}

	title := strings.TrimSpace(feed.Title)
	if title == "" {
		title = "未命名订阅源"
	}
	return title, nil
}
