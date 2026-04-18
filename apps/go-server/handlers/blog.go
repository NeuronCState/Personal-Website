// handlers/blog.go — blog/wall/article handlers
package handlers

import (
	"crypto/rand"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"personal-website/models"
	"personal-website/tools"
)

// ── Categories ─────────────────────────────────────────────

var CATEGORIES = map[string]string{
	"confession": "表白墙", "treehole": "树洞", "help": "学业互助",
	"market": "合租/二手", "food": "吃吃喝喝", "game": "游戏/娱乐",
	"feedback": "吐槽/建议", "lost": "失物招领",
}

var BLOG_CATEGORIES = map[string]string{
	"tech": "技术", "life": "生活", "study": "学习",
	"essay": "随笔", "share": "分享", "other": "其他",
}

// ── Rate limiting state ───────────────────────────────────

var (
	actionTimes     = map[int]time.Time{}
	actionTimesLock sync.Mutex
	cooldownSec     = 5.0
)

func checkCooldown(userID int) float64 {
	actionTimesLock.Lock()
	defer actionTimesLock.Unlock()
	last, ok := actionTimes[userID]
	if !ok {
		return 0
	}
	remaining := cooldownSec - time.Since(last).Seconds()
	if remaining < 0 {
		return 0
	}
	return remaining
}

func markAction(userID int) {
	actionTimesLock.Lock()
	actionTimes[userID] = time.Now()
	actionTimesLock.Unlock()
}

// ── Like records ───────────────────────────────────────────

var (
	likeRecords     = map[string]bool{}
	likeRecordsLock sync.Mutex
)

// ── Feedback state ────────────────────────────────────────

var (
	feedbackLastTime     = map[int]time.Time{}
	feedbackLastTimeLock sync.Mutex
	feedbackCooldown     = 60.0
	feedbackMaxPerUser   = 50
)

// ── Blog upload dir ───────────────────────────────────────

var BLOG_UPLOAD_DIR string

var ALLOWED_UPLOAD_EXT = map[string]bool{
	".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true, ".svg": true,
	".pdf": true, ".doc": true, ".docx": true, ".ppt": true, ".pptx": true, ".xls": true, ".xlsx": true,
	".zip": true, ".rar": true, ".7z": true, ".tar": true, ".gz": true,
	".mp4": true, ".mp3": true, ".wav": true,
	".txt": true, ".md": true, ".csv": true, ".json": true,
}

// ── DetectDevice (mirrors database.go) ───────────────────

func detectDevice(ua string) string {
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

// ── Blog Handlers ─────────────────────────────────────────

// GET /api/blog/categories
func (rt *Root) HandleGetCategories(w http.ResponseWriter, r *http.Request) {
	result := []map[string]interface{}{}
	for key, label := range CATEGORIES {
		var count int
		rt.DB.QueryRow("SELECT COUNT(*) FROM posts WHERE category = ? AND post_type = 'wall'", key).Scan(&count)
		result = append(result, map[string]interface{}{"key": key, "label": label, "count": count})
	}
	rt.JSONOK(w, result)
}

// GET /api/blog/categories/{category}/stats
func (rt *Root) HandleCategoryStats(w http.ResponseWriter, r *http.Request) {
	category := r.PathValue("category")
	label, ok := CATEGORIES[category]
	if !ok {
		rt.JSONError(w, 404, "无效分类")
		return
	}
	var totalPosts, totalLikes, totalViews, todayNew, totalComments int
	rt.DB.QueryRow("SELECT COUNT(*) FROM posts WHERE category = ? AND post_type = 'wall'", category).Scan(&totalPosts)
	rt.DB.QueryRow("SELECT COALESCE(SUM(likes),0) FROM posts WHERE category = ? AND post_type = 'wall'", category).Scan(&totalLikes)
	rt.DB.QueryRow("SELECT COALESCE(SUM(views),0) FROM posts WHERE category = ? AND post_type = 'wall'", category).Scan(&totalViews)
	todayStart := time.Now().UTC().Truncate(24 * time.Hour)
	rt.DB.QueryRow("SELECT COUNT(*) FROM posts WHERE category = ? AND created_at >= ?", category, todayStart).Scan(&todayNew)
	rt.DB.QueryRow(`SELECT COUNT(*) FROM comments c JOIN posts p ON c.post_id = p.id WHERE p.category = ?`, category).Scan(&totalComments)
	rt.JSONOK(w, map[string]interface{}{
		"category":       category,
		"label":          label,
		"total_posts":    totalPosts,
		"total_likes":    totalLikes,
		"total_views":    totalViews,
		"total_comments": totalComments,
		"today_new":      todayNew,
	})
}

// GET /api/blog/posts
func (rt *Root) HandleGetPosts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	category := q.Get("category")
	postType := q.Get("post_type")
	page := rt.parseIntDefault(q.Get("page"), 1)
	perPage := rt.parseIntDefault(q.Get("per_page"), 20)
	if page < 1 {
		page = 1
	}
	if perPage < 1 {
		perPage = 20
	}

	where := "1=1"
	args := []interface{}{}
	if postType != "" {
		where += " AND post_type = ?"
		args = append(args, postType)
	} else if category != "" && category != "all" {
		if _, isWallCat := CATEGORIES[category]; isWallCat {
			where += " AND post_type = 'wall'"
		}
	}
	if category != "" && category != "all" {
		where += " AND category = ?"
		args = append(args, category)
	}
	if searchQ := q.Get("q"); searchQ != "" {
		where += " AND (content LIKE ? OR author_name LIKE ?)"
		args = append(args, "%"+searchQ+"%", "%"+searchQ+"%")
	}

	var total int
	rt.DB.QueryRow("SELECT COUNT(*) FROM posts WHERE "+where, args...).Scan(&total)

	args = append(args, perPage, (page-1)*perPage)
	rows, _ := rt.DB.Query("SELECT id FROM posts WHERE "+where+" ORDER BY created_at DESC LIMIT ? OFFSET ?", args...)

	var ids []int
	for rows.Next() {
		var id int
		rows.Scan(&id)
		ids = append(ids, id)
	}
	rows.Close()

	posts := []map[string]interface{}{}
	for _, id := range ids {
		p, _ := models.GetPostByID(rt.DB, id)
		if p != nil {
			posts = append(posts, models.PostToDict(rt.DB, p))
		}
	}

	pages := (total + perPage - 1) / perPage
	rt.JSONOK(w, map[string]interface{}{
		"posts":        posts,
		"total":        total,
		"pages":        pages,
		"current_page": page,
	})
}

// GET /api/blog/posts/{id}
func (rt *Root) HandleGetPost(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	p, err := models.GetPostByID(rt.DB, id)
	if err != nil {
		rt.JSONError(w, 404, "帖子不存在")
		return
	}
	rt.DB.Exec("UPDATE posts SET views = views + 1 WHERE id = ?", id)
	p.Views++

	d := models.PostToDict(rt.DB, p)

	rows, _ := rt.DB.Query(`SELECT id, post_id, content, author_id, is_anonymous,
		reply_to_id, COALESCE(reply_to_name,''), created_at
		FROM comments WHERE post_id = ? ORDER BY created_at ASC`, id)
	var rawComments []*models.Comment
	for rows.Next() {
		c := &models.Comment{}
		var aid, rtid *int
		rows.Scan(&c.ID, &c.PostID, &c.Content, &aid, &c.IsAnonymous, &rtid, &c.ReplyToName, &c.CreatedAt)
		c.AuthorID = aid
		c.ReplyToID = rtid
		rawComments = append(rawComments, c)
	}
	rows.Close()

	comments := []map[string]interface{}{}
	for _, c := range rawComments {
		comments = append(comments, models.CommentToDict(rt.DB, c))
	}
	d["comments"] = comments
	rt.JSONOK(w, d)
}

// POST /api/blog/posts
func (rt *Root) HandleCreatePost(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	cd := checkCooldown(user.ID)
	if cd > 0 {
		rt.JSONError(w, 429, fmt.Sprintf("操作太频繁，请等待 %.0f 秒", cd))
		return
	}

	data := rt.readJSON(r)
	content := rt.getStr(data, "content")
	category := rt.getStr(data, "category")
	isAnonymous := rt.getBool(data, "is_anonymous")

	if content == "" {
		rt.JSONError(w, 400, "内容不能为空")
		return
	}
	if category == "" {
		category = "treehole"
	}
	if _, ok := CATEGORIES[category]; !ok {
		rt.JSONError(w, 400, "无效分类: "+category)
		return
	}

	device := detectDevice(r.Header.Get("User-Agent"))
	res, err := rt.DB.Exec(`INSERT INTO posts (content, category, author_id, is_anonymous, device, likes, views, created_at)
		VALUES (?, ?, ?, ?, ?, 0, 0, ?)`, content, category, user.ID, isAnonymous, device, time.Now())
	if err != nil {
		rt.JSONError(w, 500, err.Error())
		return
	}
	markAction(user.ID)

	pid, _ := res.LastInsertId()
	p, err := models.GetPostByID(rt.DB, int(pid))
	if err != nil || p == nil {
		rt.JSONOK(w, map[string]interface{}{"message": "发布成功", "post_id": pid})
		return
	}
	rt.JSONOK(w, map[string]interface{}{"message": "发布成功", "post": models.PostToDict(rt.DB, p)})
}

// DELETE /api/blog/posts/{id}
func (rt *Root) HandleDeletePost(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	id, _ := strconv.Atoi(r.PathValue("id"))
	p, err := models.GetPostByID(rt.DB, id)
	if err != nil {
		rt.JSONError(w, 404, "帖子不存在")
		return
	}
	if p.AuthorID == nil || *p.AuthorID != user.ID {
		rt.JSONError(w, 403, "无权删除")
		return
	}
	rt.DB.Exec("DELETE FROM comments WHERE post_id = ?", id)
	rt.DB.Exec("DELETE FROM posts WHERE id = ?", id)
	rt.JSONOK(w, map[string]interface{}{"message": "已删除"})
}

// POST /api/blog/posts/{id}/like
func (rt *Root) HandleLikePost(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	id, _ := strconv.Atoi(r.PathValue("id"))
	p, err := models.GetPostByID(rt.DB, id)
	if err != nil {
		rt.JSONError(w, 404, "帖子不存在")
		return
	}

	key := fmt.Sprintf("%d_%d", user.ID, id)
	likeRecordsLock.Lock()
	if likeRecords[key] {
		likeRecordsLock.Unlock()
		rt.JSONOK(w, map[string]interface{}{"error": "你已经点过赞了", "likes": p.Likes, "liked": true})
		return
	}
	likeRecords[key] = true
	likeRecordsLock.Unlock()

	rt.DB.Exec("UPDATE posts SET likes = likes + 1 WHERE id = ?", id)
	rt.JSONOK(w, map[string]interface{}{"likes": p.Likes + 1, "liked": true})
}

// GET /api/blog/posts/{id}/comments
func (rt *Root) HandleGetComments(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	rows, _ := rt.DB.Query(`SELECT id, post_id, content, author_id, is_anonymous,
		reply_to_id, COALESCE(reply_to_name,''), created_at
		FROM comments WHERE post_id = ? ORDER BY created_at ASC`, id)
	var rawComments []*models.Comment
	for rows.Next() {
		c := &models.Comment{}
		var aid, rtid *int
		rows.Scan(&c.ID, &c.PostID, &c.Content, &aid, &c.IsAnonymous, &rtid, &c.ReplyToName, &c.CreatedAt)
		c.AuthorID = aid
		c.ReplyToID = rtid
		rawComments = append(rawComments, c)
	}
	rows.Close()

	result := []map[string]interface{}{}
	for _, c := range rawComments {
		result = append(result, models.CommentToDict(rt.DB, c))
	}
	rt.JSONOK(w, result)
}

// POST /api/blog/posts/{id}/comments
func (rt *Root) HandleCreateComment(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	cd := checkCooldown(user.ID)
	if cd > 0 {
		rt.JSONError(w, 429, fmt.Sprintf("操作太频繁，请等待 %.0f 秒", cd))
		return
	}

	postID, _ := strconv.Atoi(r.PathValue("id"))
	_, err := models.GetPostByID(rt.DB, postID)
	if err != nil {
		rt.JSONError(w, 404, "帖子不存在")
		return
	}

	data := rt.readJSON(r)
	content := rt.getStr(data, "content")
	isAnonymous := rt.getBool(data, "is_anonymous")

	if content == "" {
		rt.JSONError(w, 400, "评论内容不能为空")
		return
	}

	var replyToID *int
	var replyToName string
	if rtID, ok := data["reply_to_id"]; ok && rtID != nil {
		id := int(rtID.(float64))
		replyToID = &id
		var rAnon bool
		var rAuthorID *int
		err := rt.DB.QueryRow("SELECT is_anonymous, author_id FROM comments WHERE id = ?", id).Scan(&rAnon, &rAuthorID)
		if err == nil {
			if rAnon {
				replyToName = "匿名用户"
			} else if rAuthorID != nil {
				ru, _ := models.GetUserByID(rt.DB, *rAuthorID)
				if ru != nil {
					replyToName = nvl(ru.RealName, ru.Username)
				}
			}
		}
	}

	now := time.Now()
	res, err := rt.DB.Exec(`INSERT INTO comments (post_id, content, author_id, is_anonymous,
		reply_to_id, reply_to_name, created_at) VALUES (?,?,?,?,?,?,?)`,
		postID, content, user.ID, isAnonymous, replyToID, replyToName, now)
	if err != nil {
		rt.JSONError(w, 500, err.Error())
		return
	}
	markAction(user.ID)

	cid, _ := res.LastInsertId()
	comment := &models.Comment{
		ID: int(cid), PostID: postID, Content: content,
		AuthorID: &user.ID, IsAnonymous: isAnonymous,
		ReplyToID: replyToID, ReplyToName: replyToName, CreatedAt: now,
	}

	if replyToID != nil {
		var replyAuthorID *int
		rt.DB.QueryRow("SELECT author_id FROM comments WHERE id = ?", *replyToID).Scan(&replyAuthorID)
		if replyAuthorID != nil && *replyAuthorID != user.ID {
			commenterName := "匿名用户"
			if !isAnonymous {
				commenterName = nvl(user.RealName, user.Username)
			}
			preview := content
			if len(preview) > 50 {
				preview = preview[:50] + "…"
			}
			rt.DB.Exec(`INSERT INTO notifications (user_id, type, content, source_user_name, post_id, comment_id, created_at)
				VALUES (?, 'reply', ?, ?, ?, ?, ?)`,
				*replyAuthorID, preview, commenterName, postID, int(cid), now)
		}
	}

	rt.JSONOK(w, map[string]interface{}{"message": "评论成功", "comment": models.CommentToDict(rt.DB, comment)})
}

// GET /api/blog/articles/categories
func (rt *Root) HandleGetBlogCategories(w http.ResponseWriter, r *http.Request) {
	result := []map[string]interface{}{}
	for key, label := range BLOG_CATEGORIES {
		var count int
		rt.DB.QueryRow("SELECT COUNT(*) FROM posts WHERE post_type = 'blog' AND category = ?", key).Scan(&count)
		result = append(result, map[string]interface{}{"key": key, "label": label, "count": count})
	}
	rt.JSONOK(w, result)
}

// GET /api/blog/articles
func (rt *Root) HandleGetArticles(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	category := q.Get("category")
	page := rt.parseIntDefault(q.Get("page"), 1)
	perPage := rt.parseIntDefault(q.Get("per_page"), 10)
	if page < 1 {
		page = 1
	}
	if perPage < 1 {
		perPage = 10
	}

	where := "post_type = 'blog'"
	args := []interface{}{}
	if category != "" && category != "all" {
		where += " AND category = ?"
		args = append(args, category)
	}

	var total int
	rt.DB.QueryRow("SELECT COUNT(*) FROM posts WHERE "+where, args...).Scan(&total)

	args = append(args, perPage, (page-1)*perPage)
	rows, _ := rt.DB.Query("SELECT id FROM posts WHERE "+where+" ORDER BY created_at DESC LIMIT ? OFFSET ?", args...)

	var ids []int
	for rows.Next() {
		var id int
		rows.Scan(&id)
		ids = append(ids, id)
	}
	rows.Close()

	articles := []map[string]interface{}{}
	for _, id := range ids {
		p, _ := models.GetPostByID(rt.DB, id)
		if p != nil {
			articles = append(articles, models.PostToDict(rt.DB, p))
		}
	}

	pages := (total + perPage - 1) / perPage
	rt.JSONOK(w, map[string]interface{}{
		"articles":     articles,
		"total":        total,
		"pages":        pages,
		"current_page": page,
	})
}

// POST /api/blog/articles
func (rt *Root) HandleCreateArticle(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	cd := checkCooldown(user.ID)
	if cd > 0 {
		rt.JSONError(w, 429, fmt.Sprintf("操作太频繁，请等待 %.0f 秒", cd))
		return
	}

	data := rt.readJSON(r)
	title := rt.getStr(data, "title")
	htmlContent := tools.SanitizeBlogContent(rt.getStr(data, "html_content"))
	category := rt.getStr(data, "category")
	attachments := rt.getStr(data, "attachments")

	if title == "" {
		rt.JSONError(w, 400, "标题不能为空")
		return
	}
	if htmlContent == "" {
		rt.JSONError(w, 400, "内容不能为空")
		return
	}
	if category == "" {
		category = "other"
	}
	if _, ok := BLOG_CATEGORIES[category]; !ok {
		rt.JSONError(w, 400, "无效分类: "+category)
		return
	}
	if attachments == "" {
		attachments = "[]"
	}

	re := regexp.MustCompile(`<[^>]+>`)
	plain := re.ReplaceAllString(htmlContent, "")
	excerpt := plain
	if len(excerpt) > 200 {
		excerpt = excerpt[:200]
	}

	now := time.Now()
	res, err := rt.DB.Exec(`INSERT INTO posts (content, category, post_type, title, html_content,
		attachments, author_id, is_anonymous, likes, views, created_at)
		VALUES (?, ?, 'blog', ?, ?, ?, ?, 0, 0, 0, ?)`,
		excerpt, category, title, htmlContent, attachments, user.ID, now)
	if err != nil {
		rt.JSONError(w, 500, err.Error())
		return
	}
	markAction(user.ID)

	pid, _ := res.LastInsertId()
	p, err := models.GetPostByID(rt.DB, int(pid))
	if err != nil || p == nil {
		rt.JSONOK(w, map[string]interface{}{"message": "文章发布成功", "post_id": pid})
		return
	}
	rt.JSONOK(w, map[string]interface{}{"message": "文章发布成功", "post": models.PostToDict(rt.DB, p)})
}

// GET /api/notifications
func (rt *Root) HandleGetNotifications(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	rows, _ := rt.DB.Query(`SELECT id, user_id, type, content, source_user_name,
		post_id, comment_id, is_read, created_at
		FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`, user.ID)
	defer rows.Close()

	notifs := []map[string]interface{}{}
	for rows.Next() {
		n := &models.Notification{}
		rows.Scan(&n.ID, &n.UserID, &n.Type, &n.Content, &n.SourceUserName,
			&n.PostID, &n.CommentID, &n.IsRead, &n.CreatedAt)
		notifs = append(notifs, map[string]interface{}{
			"id":               n.ID,
			"type":             n.Type,
			"content":          n.Content,
			"source_user_name": n.SourceUserName,
			"post_id":          n.PostID,
			"comment_id":       n.CommentID,
			"is_read":          n.IsRead,
			"created_at":       n.CreatedAt.Format(time.RFC3339),
		})
	}

	var unread int
	rt.DB.QueryRow("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0", user.ID).Scan(&unread)

	rt.JSONOK(w, map[string]interface{}{
		"notifications": notifs,
		"unread_count":  unread,
	})
}

// POST /api/notifications/read
func (rt *Root) HandleMarkNotificationsRead(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	data := rt.readJSON(r)
	if id, ok := data["id"]; ok && id != nil {
		rt.DB.Exec("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?", int(id.(float64)), user.ID)
	} else {
		rt.DB.Exec("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0", user.ID)
	}
	rt.JSONOK(w, map[string]interface{}{"success": true})
}

// GET /api/notifications/unread-count
func (rt *Root) HandleUnreadCount(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	var count int
	rt.DB.QueryRow("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0", user.ID).Scan(&count)
	rt.JSONOK(w, map[string]interface{}{"unread_count": count})
}

// POST /api/blog/upload
func (rt *Root) HandleUploadFile(w http.ResponseWriter, r *http.Request) {
	r.ParseMultipartForm(10 << 20)
	file, handler, err := r.FormFile("file")
	if err != nil {
		rt.JSONError(w, 400, "未选择文件")
		return
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(handler.Filename))
	if !ALLOWED_UPLOAD_EXT[ext] {
		rt.JSONError(w, 400, "不支持的文件类型: "+ext)
		return
	}

	size := handler.Size
	if size > 10*1024*1024 {
		rt.JSONError(w, 413, fmt.Sprintf("文件过大（最大 10MB），当前 %.1fMB", float64(size)/1024/1024))
		return
	}

	os.MkdirAll(BLOG_UPLOAD_DIR, 0755)
	uniqueName := fmt.Sprintf("%s_%s", genUUID(), filepath.Base(handler.Filename))
	savePath := filepath.Join(BLOG_UPLOAD_DIR, uniqueName)
	dst, err := os.Create(savePath)
	if err != nil {
		rt.JSONError(w, 500, "保存文件失败")
		return
	}
	defer dst.Close()
	io.Copy(dst, file)

	rt.JSONOK(w, map[string]interface{}{
		"success": true,
		"url":     "/uploads/blog/" + uniqueName,
		"name":    handler.Filename,
		"size":    size,
		"type":    strings.TrimPrefix(ext, "."),
	})
}

// POST /api/blog/feedback
func (rt *Root) HandleSubmitFeedback(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	uid := user.ID

	feedbackLastTimeLock.Lock()
	last := feedbackLastTime[uid]
	remaining := feedbackCooldown - time.Since(last).Seconds()
	feedbackLastTimeLock.Unlock()

	if remaining > 0 {
		rt.JSONError(w, 429, fmt.Sprintf("提交太频繁，请等待 %.0f 秒", remaining))
		return
	}

	var count int
	rt.DB.QueryRow("SELECT COUNT(*) FROM feedbacks WHERE user_id = ?", uid).Scan(&count)
	if count >= feedbackMaxPerUser {
		rt.JSONError(w, 403, fmt.Sprintf("反馈已达上限（%d 条），感谢你的热心！", feedbackMaxPerUser))
		return
	}

	data := rt.readJSON(r)
	content := rt.getStr(data, "content")
	if content == "" {
		rt.JSONError(w, 400, "反馈内容不能为空")
		return
	}
	if len(content) > 2000 {
		rt.JSONError(w, 400, "反馈内容不能超过 2000 字")
		return
	}

	device := detectDevice(r.Header.Get("User-Agent"))
	now := time.Now()
	res, _ := rt.DB.Exec(`INSERT INTO feedbacks (user_id, content, device, created_at) VALUES (?,?,?,?)`,
		uid, content, device, now)

	feedbackLastTimeLock.Lock()
	feedbackLastTime[uid] = now
	feedbackLastTimeLock.Unlock()

	fbID, _ := res.LastInsertId()
	authorName := nvl(user.RealName, user.Username)
	rt.JSONOK(w, map[string]interface{}{
		"message": "反馈已提交，感谢你的意见！",
		"feedback": map[string]interface{}{
			"id":          fbID,
			"user_id":     uid,
			"author_name": authorName,
			"content":     content,
			"device":      device,
			"created_at":  now.Format(time.RFC3339),
		},
	})
}

// GET /api/blog/feedback/status
func (rt *Root) HandleFeedbackStatus(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	var count int
	rt.DB.QueryRow("SELECT COUNT(*) FROM feedbacks WHERE user_id = ?", user.ID).Scan(&count)

	feedbackLastTimeLock.Lock()
	last := feedbackLastTime[user.ID]
	feedbackLastTimeLock.Unlock()

	remaining := feedbackCooldown - time.Since(last).Seconds()
	if remaining < 0 {
		remaining = 0
	}

	rt.JSONOK(w, map[string]interface{}{
		"count":    count,
		"max":      feedbackMaxPerUser,
		"cooldown": int(remaining),
	})
}

// genUUID generates a simple random hex ID.
func genUUID() string {
	b := make([]byte, 8)
	rand.Read(b)
	return fmt.Sprintf("%x", b)
}
