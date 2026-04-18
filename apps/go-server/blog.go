package main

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

	"personal-website/tools"
	"personal-website/models"
)

// ── 分类定义 ──

var CATEGORIES = map[string]string{
	"confession": "表白墙", "treehole": "树洞", "help": "学业互助",
	"market": "合租/二手", "food": "吃吃喝喝", "game": "游戏/娱乐",
	"feedback": "吐槽/建议", "lost": "失物招领",
}

var BLOG_CATEGORIES = map[string]string{
	"tech": "技术", "life": "生活", "study": "学习",
	"essay": "随笔", "share": "分享", "other": "其他",
}

// ── 冷却 ──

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

// ── 点赞记录 ──

var (
	likeRecords     = map[string]bool{}
	likeRecordsLock sync.Mutex
)

// ══════════════════════════════════════════
// GET /api/blog/categories
// ══════════════════════════════════════════

func handleGetCategories(w http.ResponseWriter, r *http.Request) {
	result := []map[string]interface{}{}
	for key, label := range CATEGORIES {
		var count int
		DB().QueryRow("SELECT COUNT(*) FROM posts WHERE category = ? AND post_type = 'wall'", key).Scan(&count)
		result = append(result, map[string]interface{}{"key": key, "label": label, "count": count})
	}
	jsonOK(w, result)
}

// ══════════════════════════════════════════
// GET /api/blog/categories/{category}/stats
// ══════════════════════════════════════════

func handleCategoryStats(w http.ResponseWriter, r *http.Request) {
	category := r.PathValue("category")
	label, ok := CATEGORIES[category]
	if !ok {
		jsonError(w, 404, "无效分类")
		return
	}

	var totalPosts, totalLikes, totalViews, todayNew, totalComments int
	DB().QueryRow("SELECT COUNT(*) FROM posts WHERE category = ? AND post_type = 'wall'", category).Scan(&totalPosts)
	DB().QueryRow("SELECT COALESCE(SUM(likes),0) FROM posts WHERE category = ? AND post_type = 'wall'", category).Scan(&totalLikes)
	DB().QueryRow("SELECT COALESCE(SUM(views),0) FROM posts WHERE category = ? AND post_type = 'wall'", category).Scan(&totalViews)

	todayStart := time.Now().UTC().Truncate(24 * time.Hour)
	DB().QueryRow("SELECT COUNT(*) FROM posts WHERE category = ? AND created_at >= ?", category, todayStart).Scan(&todayNew)
	DB().QueryRow(`SELECT COUNT(*) FROM comments c JOIN posts p ON c.post_id = p.id WHERE p.category = ?`, category).Scan(&totalComments)

	jsonOK(w, map[string]interface{}{
		"category":       category,
		"label":          label,
		"total_posts":    totalPosts,
		"total_likes":    totalLikes,
		"total_views":    totalViews,
		"total_comments": totalComments,
		"today_new":      todayNew,
	})
}

// ══════════════════════════════════════════
// GET /api/blog/posts
// ══════════════════════════════════════════

func handleGetPosts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	category := q.Get("category")
	postType := q.Get("post_type")
	page, _ := strconv.Atoi(q.Get("page"))
	perPage, _ := strconv.Atoi(q.Get("per_page"))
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
		// 校园墙板块请求某个分类时，默认只返回 wall 类型帖子
		if _, isWallCat := CATEGORIES[category]; isWallCat {
			where += " AND post_type = 'wall'"
		}
	}
	if category != "" && category != "all" {
		where += " AND category = ?"
		args = append(args, category)
	}
	// 搜索支持：模糊搜索 content 和 author_name 字段
	if searchQ := q.Get("q"); searchQ != "" {
		where += " AND (content LIKE ? OR author_name LIKE ?)"
		args = append(args, "%"+searchQ+"%", "%"+searchQ+"%")
	}

	var total int
	DB().QueryRow("SELECT COUNT(*) FROM posts WHERE "+where, args...).Scan(&total)

	args = append(args, perPage, (page-1)*perPage)
	rows, _ := DB().Query("SELECT id FROM posts WHERE "+where+" ORDER BY created_at DESC LIMIT ? OFFSET ?", args...)

	// 先收集所有 ID，关闭 rows 后再逐个查询，避免嵌套查询死锁
	var ids []int
	for rows.Next() {
		var id int
		rows.Scan(&id)
		ids = append(ids, id)
	}
	rows.Close()

	posts := []map[string]interface{}{}
	for _, id := range ids {
		p, _ := GetPostByID(id)
		if p != nil {
			posts = append(posts, PostToDict(p))
		}
	}

	pages := (total + perPage - 1) / perPage
	jsonOK(w, map[string]interface{}{
		"posts":        posts,
		"total":        total,
		"pages":        pages,
		"current_page": page,
	})
}

// ══════════════════════════════════════════
// GET /api/blog/posts/{id}
// ══════════════════════════════════════════

func handleGetPost(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	p, err := GetPostByID(id)
	if err != nil {
		jsonError(w, 404, "帖子不存在")
		return
	}
	// 浏览量 +1
	DB().Exec("UPDATE posts SET views = views + 1 WHERE id = ?", id)
	p.Views++

	d := PostToDict(p)
	// 附带评论 — 先收集再转换，避免嵌套查询死锁
	rows, _ := DB().Query(`SELECT id, post_id, content, author_id, is_anonymous,
		reply_to_id, COALESCE(reply_to_name,''), created_at
		FROM comments WHERE post_id = ? ORDER BY created_at ASC`, id)
	var rawComments []*Comment
	for rows.Next() {
		c := &Comment{}
		var aid, rtid *int
		rows.Scan(&c.ID, &c.PostID, &c.Content, &aid, &c.IsAnonymous, &rtid, &c.ReplyToName, &c.CreatedAt)
		c.AuthorID = aid
		c.ReplyToID = rtid
		rawComments = append(rawComments, c)
	}
	rows.Close()

	comments := []map[string]interface{}{}
	for _, c := range rawComments {
		comments = append(comments, CommentToDict(c))
	}
	d["comments"] = comments
	jsonOK(w, d)
}

// ══════════════════════════════════════════
// POST /api/blog/posts
// ══════════════════════════════════════════

func handleCreatePost(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	cd := checkCooldown(user.ID)
	if cd > 0 {
		jsonError(w, 429, fmt.Sprintf("操作太频繁，请等待 %.0f 秒", cd))
		return
	}

	data := readJSON(r)
	content := getStr(data, "content")
	category := getStr(data, "category")
	isAnonymous := getBool(data, "is_anonymous")

	if content == "" {
		jsonError(w, 400, "内容不能为空")
		return
	}
	if category == "" {
		category = "treehole"
	}
	if _, ok := CATEGORIES[category]; !ok {
		jsonError(w, 400, "无效分类: "+category)
		return
	}

	device := DetectDevice(r.Header.Get("User-Agent"))
	res, err := DB().Exec(`INSERT INTO posts (content, category, author_id, is_anonymous, device, likes, views, created_at)
		VALUES (?, ?, ?, ?, ?, 0, 0, ?)`, content, category, user.ID, isAnonymous, device, time.Now())
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	markAction(user.ID)

	pid, _ := res.LastInsertId()
	p, err := GetPostByID(int(pid))
	if err != nil || p == nil {
		jsonOK(w, map[string]interface{}{"message": "发布成功", "post_id": pid})
		return
	}
	jsonOK(w, map[string]interface{}{"message": "发布成功", "post": PostToDict(p)})
}

// ══════════════════════════════════════════
// DELETE /api/blog/posts/{id}
// ══════════════════════════════════════════

func handleDeletePost(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	id, _ := strconv.Atoi(r.PathValue("id"))
	p, err := GetPostByID(id)
	if err != nil {
		jsonError(w, 404, "帖子不存在")
		return
	}
	if p.AuthorID == nil || *p.AuthorID != user.ID {
		jsonError(w, 403, "无权删除")
		return
	}
	DB().Exec("DELETE FROM comments WHERE post_id = ?", id)
	DB().Exec("DELETE FROM posts WHERE id = ?", id)
	jsonOK(w, map[string]interface{}{"message": "已删除"})
}

// ══════════════════════════════════════════
// POST /api/blog/posts/{id}/like
// ══════════════════════════════════════════

func handleLikePost(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	id, _ := strconv.Atoi(r.PathValue("id"))
	p, err := GetPostByID(id)
	if err != nil {
		jsonError(w, 404, "帖子不存在")
		return
	}

	key := fmt.Sprintf("%d_%d", user.ID, id)
	likeRecordsLock.Lock()
	if likeRecords[key] {
		likeRecordsLock.Unlock()
		jsonOK(w, map[string]interface{}{"error": "你已经点过赞了", "likes": p.Likes, "liked": true})
		return
	}
	likeRecords[key] = true
	likeRecordsLock.Unlock()

	DB().Exec("UPDATE posts SET likes = likes + 1 WHERE id = ?", id)
	jsonOK(w, map[string]interface{}{"likes": p.Likes + 1, "liked": true})
}

// ══════════════════════════════════════════
// GET /api/blog/posts/{id}/comments
// ══════════════════════════════════════════

func handleGetComments(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	rows, _ := DB().Query(`SELECT id, post_id, content, author_id, is_anonymous,
		reply_to_id, COALESCE(reply_to_name,''), created_at
		FROM comments WHERE post_id = ? ORDER BY created_at ASC`, id)
	// 先收集再转换，避免嵌套查询死锁
	var rawComments []*Comment
	for rows.Next() {
		c := &Comment{}
		var aid, rtid *int
		rows.Scan(&c.ID, &c.PostID, &c.Content, &aid, &c.IsAnonymous, &rtid, &c.ReplyToName, &c.CreatedAt)
		c.AuthorID = aid
		c.ReplyToID = rtid
		rawComments = append(rawComments, c)
	}
	rows.Close()

	result := []map[string]interface{}{}
	for _, c := range rawComments {
		result = append(result, CommentToDict(c))
	}
	jsonOK(w, result)
}

// ══════════════════════════════════════════
// POST /api/blog/posts/{id}/comments
// ══════════════════════════════════════════

func handleCreateComment(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	cd := checkCooldown(user.ID)
	if cd > 0 {
		jsonError(w, 429, fmt.Sprintf("操作太频繁，请等待 %.0f 秒", cd))
		return
	}

	postID, _ := strconv.Atoi(r.PathValue("id"))
	_, err := GetPostByID(postID)
	if err != nil {
		jsonError(w, 404, "帖子不存在")
		return
	}

	data := readJSON(r)
	content := getStr(data, "content")
	isAnonymous := getBool(data, "is_anonymous")

	if content == "" {
		jsonError(w, 400, "评论内容不能为空")
		return
	}

	var replyToID *int
	var replyToName string
	if rtID, ok := data["reply_to_id"]; ok && rtID != nil {
		id := int(rtID.(float64))
		replyToID = &id
		// 查询被回复的评论
		var rAnon bool
		var rAuthorID *int
		err := DB().QueryRow("SELECT is_anonymous, author_id FROM comments WHERE id = ?", id).Scan(&rAnon, &rAuthorID)
		if err == nil {
			if rAnon {
				replyToName = "匿名用户"
			} else if rAuthorID != nil {
				ru, _ := models.GetUserByID(DB(), *rAuthorID)
				if ru != nil {
					replyToName = nvl(ru.RealName, ru.Username)
				}
			}
		}
	}

	now := time.Now()
	res, err := DB().Exec(`INSERT INTO comments (post_id, content, author_id, is_anonymous,
		reply_to_id, reply_to_name, created_at) VALUES (?,?,?,?,?,?,?)`,
		postID, content, user.ID, isAnonymous, replyToID, replyToName, now)
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	markAction(user.ID)

	cid, _ := res.LastInsertId()
	comment := &Comment{
		ID: int(cid), PostID: postID, Content: content,
		AuthorID: &user.ID, IsAnonymous: isAnonymous,
		ReplyToID: replyToID, ReplyToName: replyToName, CreatedAt: now,
	}

	// 通知
	if replyToID != nil {
		var replyAuthorID *int
		DB().QueryRow("SELECT author_id FROM comments WHERE id = ?", *replyToID).Scan(&replyAuthorID)
		if replyAuthorID != nil && *replyAuthorID != user.ID {
			commenterName := "匿名用户"
			if !isAnonymous {
				commenterName = nvl(user.RealName, user.Username)
			}
			preview := content
			if len(preview) > 50 {
				preview = preview[:50] + "…"
			}
			DB().Exec(`INSERT INTO notifications (user_id, type, content, source_user_name, post_id, comment_id, created_at)
				VALUES (?, 'reply', ?, ?, ?, ?, ?)`,
				*replyAuthorID, preview, commenterName, postID, int(cid), now)
		}
	}

	jsonOK(w, map[string]interface{}{"message": "评论成功", "comment": CommentToDict(comment)})
}

// ══════════════════════════════════════════
// Blog Articles
// ══════════════════════════════════════════

func handleGetBlogCategories(w http.ResponseWriter, r *http.Request) {
	result := []map[string]interface{}{}
	for key, label := range BLOG_CATEGORIES {
		var count int
		DB().QueryRow("SELECT COUNT(*) FROM posts WHERE post_type = 'blog' AND category = ?", key).Scan(&count)
		result = append(result, map[string]interface{}{"key": key, "label": label, "count": count})
	}
	jsonOK(w, result)
}

func handleGetArticles(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	category := q.Get("category")
	page, _ := strconv.Atoi(q.Get("page"))
	perPage, _ := strconv.Atoi(q.Get("per_page"))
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
	DB().QueryRow("SELECT COUNT(*) FROM posts WHERE "+where, args...).Scan(&total)

	args = append(args, perPage, (page-1)*perPage)
	rows, _ := DB().Query("SELECT id FROM posts WHERE "+where+" ORDER BY created_at DESC LIMIT ? OFFSET ?", args...)

	// 先收集所有 ID，关闭 rows 后再逐个查询，避免嵌套查询死锁
	var ids []int
	for rows.Next() {
		var id int
		rows.Scan(&id)
		ids = append(ids, id)
	}
	rows.Close()

	articles := []map[string]interface{}{}
	for _, id := range ids {
		p, _ := GetPostByID(id)
		if p != nil {
			articles = append(articles, PostToDict(p))
		}
	}

	pages := (total + perPage - 1) / perPage
	jsonOK(w, map[string]interface{}{
		"articles":     articles,
		"total":        total,
		"pages":        pages,
		"current_page": page,
	})
}

func handleCreateArticle(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	cd := checkCooldown(user.ID)
	if cd > 0 {
		jsonError(w, 429, fmt.Sprintf("操作太频繁，请等待 %.0f 秒", cd))
		return
	}

	data := readJSON(r)
	title := getStr(data, "title")
	htmlContent := tools.SanitizeBlogContent(getStr(data, "html_content"))
	category := getStr(data, "category")
	attachments := getStr(data, "attachments")

	if title == "" {
		jsonError(w, 400, "标题不能为空")
		return
	}
	if htmlContent == "" {
		jsonError(w, 400, "内容不能为空")
		return
	}
	if category == "" {
		category = "other"
	}
	if _, ok := BLOG_CATEGORIES[category]; !ok {
		jsonError(w, 400, "无效分类: "+category)
		return
	}
	if attachments == "" {
		attachments = "[]"
	}

	// 提取纯文本摘要
	re := regexp.MustCompile(`<[^>]+>`)
	plain := re.ReplaceAllString(htmlContent, "")
	excerpt := plain
	if len(excerpt) > 200 {
		excerpt = excerpt[:200]
	}

	now := time.Now()
	res, err := DB().Exec(`INSERT INTO posts (content, category, post_type, title, html_content,
		attachments, author_id, is_anonymous, likes, views, created_at)
		VALUES (?, ?, 'blog', ?, ?, ?, ?, 0, 0, 0, ?)`,
		excerpt, category, title, htmlContent, attachments, user.ID, now)
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	markAction(user.ID)

	pid, _ := res.LastInsertId()
	p, err := GetPostByID(int(pid))
	if err != nil || p == nil {
		jsonOK(w, map[string]interface{}{"message": "文章发布成功", "post_id": pid})
		return
	}
	jsonOK(w, map[string]interface{}{"message": "文章发布成功", "post": PostToDict(p)})
}

// ══════════════════════════════════════════
// Notifications
// ══════════════════════════════════════════

func handleGetNotifications(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	rows, _ := DB().Query(`SELECT id, user_id, type, content, source_user_name,
		post_id, comment_id, is_read, created_at
		FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`, user.ID)
	defer rows.Close()

	notifs := []map[string]interface{}{}
	for rows.Next() {
		n := &Notification{}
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
	DB().QueryRow("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0", user.ID).Scan(&unread)

	jsonOK(w, map[string]interface{}{
		"notifications": notifs,
		"unread_count":  unread,
	})
}

func handleMarkNotificationsRead(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	data := readJSON(r)
	if id, ok := data["id"]; ok && id != nil {
		DB().Exec("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?", int(id.(float64)), user.ID)
	} else {
		DB().Exec("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0", user.ID)
	}
	jsonOK(w, map[string]interface{}{"success": true})
}

func handleUnreadCount(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	var count int
	DB().QueryRow("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0", user.ID).Scan(&count)
	jsonOK(w, map[string]interface{}{"unread_count": count})
}

// ══════════════════════════════════════════
// File Upload & Feedback
// ══════════════════════════════════════════

var BLOG_UPLOAD_DIR string

var ALLOWED_UPLOAD_EXT = map[string]bool{
	".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true, ".svg": true,
	".pdf": true, ".doc": true, ".docx": true, ".ppt": true, ".pptx": true, ".xls": true, ".xlsx": true,
	".zip": true, ".rar": true, ".7z": true, ".tar": true, ".gz": true,
	".mp4": true, ".mp3": true, ".wav": true,
	".txt": true, ".md": true, ".csv": true, ".json": true,
}

func handleUploadFile(w http.ResponseWriter, r *http.Request) {
	r.ParseMultipartForm(10 << 20)
	file, handler, err := r.FormFile("file")
	if err != nil {
		jsonError(w, 400, "未选择文件")
		return
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(handler.Filename))
	if !ALLOWED_UPLOAD_EXT[ext] {
		jsonError(w, 400, "不支持的文件类型: "+ext)
		return
	}

	// 检查大小
	size := handler.Size
	if size > 10*1024*1024 {
		jsonError(w, 413, fmt.Sprintf("文件过大（最大 10MB），当前 %.1fMB", float64(size)/1024/1024))
		return
	}

	os.MkdirAll(BLOG_UPLOAD_DIR, 0755)
	uniqueName := fmt.Sprintf("%s_%s", genUUID(), filepath.Base(handler.Filename))
	savePath := filepath.Join(BLOG_UPLOAD_DIR, uniqueName)
	dst, err := os.Create(savePath)
	if err != nil {
		jsonError(w, 500, "保存文件失败")
		return
	}
	defer dst.Close()
	io.Copy(dst, file)

	jsonOK(w, map[string]interface{}{
		"success": true,
		"url":     "/uploads/blog/" + uniqueName,
		"name":    handler.Filename,
		"size":    size,
		"type":    strings.TrimPrefix(ext, "."),
	})
}

// ── Feedback ──

var (
	feedbackLastTime     = map[int]time.Time{}
	feedbackLastTimeLock sync.Mutex
	feedbackCooldown     = 60.0
	feedbackMaxPerUser   = 50
)

func handleSubmitFeedback(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	uid := user.ID

	feedbackLastTimeLock.Lock()
	last := feedbackLastTime[uid]
	remaining := feedbackCooldown - time.Since(last).Seconds()
	feedbackLastTimeLock.Unlock()

	if remaining > 0 {
		jsonError(w, 429, fmt.Sprintf("提交太频繁，请等待 %.0f 秒", remaining))
		return
	}

	var count int
	DB().QueryRow("SELECT COUNT(*) FROM feedbacks WHERE user_id = ?", uid).Scan(&count)
	if count >= feedbackMaxPerUser {
		jsonError(w, 403, fmt.Sprintf("反馈已达上限（%d 条），感谢你的热心！", feedbackMaxPerUser))
		return
	}

	data := readJSON(r)
	content := getStr(data, "content")
	if content == "" {
		jsonError(w, 400, "反馈内容不能为空")
		return
	}
	if len(content) > 2000 {
		jsonError(w, 400, "反馈内容不能超过 2000 字")
		return
	}

	device := DetectDevice(r.Header.Get("User-Agent"))
	now := time.Now()
	res, _ := DB().Exec(`INSERT INTO feedbacks (user_id, content, device, created_at) VALUES (?,?,?,?)`,
		uid, content, device, now)

	feedbackLastTimeLock.Lock()
	feedbackLastTime[uid] = now
	feedbackLastTimeLock.Unlock()

	fbID, _ := res.LastInsertId()
	authorName := nvl(user.RealName, user.Username)
	jsonOK(w, map[string]interface{}{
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

func handleFeedbackStatus(w http.ResponseWriter, r *http.Request) {
	user := GetAuthUser(r)
	var count int
	DB().QueryRow("SELECT COUNT(*) FROM feedbacks WHERE user_id = ?", user.ID).Scan(&count)

	feedbackLastTimeLock.Lock()
	last := feedbackLastTime[user.ID]
	feedbackLastTimeLock.Unlock()

	remaining := feedbackCooldown - time.Since(last).Seconds()
	if remaining < 0 {
		remaining = 0
	}

	jsonOK(w, map[string]interface{}{
		"count":    count,
		"max":      feedbackMaxPerUser,
		"cooldown": int(remaining),
	})
}

// genUUID 生成简单随机ID
func genUUID() string {
	b := make([]byte, 8)
	rand.Read(b)
	return fmt.Sprintf("%x", b)
}
