package handlers

import (
	"net/http"
	"strconv"

	"personal-website/services"
)

// ── RSS 订阅聚合器 ──

// HandleListRSSSources 列出用户订阅源
// GET /api/rss/sources
func (r *Root) HandleListRSSSources(w http.ResponseWriter, req *http.Request) {
	user := GetAuthUser(req)
	if user == nil {
		r.JSONError(w, 401, "请先登录")
		return
	}

	sources, err := services.ListRSSSources(r.DB, int64(user.ID))
	if err != nil {
		r.JSONError(w, 500, "获取订阅源失败")
		return
	}
	if sources == nil {
		sources = []services.RSSSource{}
	}
	r.JSONOK(w, map[string]interface{}{"sources": sources})
}

// HandleAddRSSSource 添加订阅源
// POST /api/rss/sources
func (r *Root) HandleAddRSSSource(w http.ResponseWriter, req *http.Request) {
	user := GetAuthUser(req)
	if user == nil {
		r.JSONError(w, 401, "请先登录")
		return
	}

	data := r.readJSON(req)
	feedURL := r.getStr(data, "url")
	title := r.getStr(data, "title")
	category := r.getStr(data, "category")
	if category == "" {
		category = "other"
	}

	if feedURL == "" {
		r.JSONError(w, 400, "缺少 url 参数")
		return
	}

	// 如果没提供标题，自动获取
	if title == "" {
		autoTitle, err := services.ValidateFeedURL(feedURL)
		if err != nil {
			r.JSONError(w, 400, "无效的订阅源: "+err.Error())
			return
		}
		title = autoTitle
	}

	id, err := services.AddRSSSource(r.DB, int64(user.ID), title, feedURL, category)
	if err != nil {
		r.JSONError(w, 500, "添加失败: "+err.Error())
		return
	}

	// 立即抓取一次
	go services.FetchAndStoreItems(r.DB, id, feedURL)

	r.JSONOK(w, map[string]interface{}{"id": id, "title": title, "url": feedURL, "category": category})
}

// HandleDeleteRSSSource 删除订阅源
// DELETE /api/rss/sources/{id}
func (r *Root) HandleDeleteRSSSource(w http.ResponseWriter, req *http.Request) {
	user := GetAuthUser(req)
	if user == nil {
		r.JSONError(w, 401, "请先登录")
		return
	}

	// 提取路径中的 ID: /api/rss/sources/123
	path := req.URL.Path
	idStr := path[len("/api/rss/sources/"):]
	sourceID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		r.JSONError(w, 400, "无效的订阅源 ID")
		return
	}

	if err := services.DeleteRSSSource(r.DB, int64(user.ID), sourceID); err != nil {
		r.JSONError(w, 500, "删除失败")
		return
	}

	r.JSONOK(w, map[string]string{"message": "已删除"})
}

// HandleGetRSSFeed 获取聚合内容
// GET /api/rss/feed?page=1&page_size=20&unread=false
func (r *Root) HandleGetRSSFeed(w http.ResponseWriter, req *http.Request) {
	user := GetAuthUser(req)
	if user == nil {
		r.JSONError(w, 401, "请先登录")
		return
	}

	page, _ := strconv.Atoi(req.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	pageSize, _ := strconv.Atoi(req.URL.Query().Get("page_size"))
	if pageSize < 1 || pageSize > 100 {
		pageSize = 20
	}
	onlyUnread := req.URL.Query().Get("unread") == "true"

	items, total, err := services.ListRSSItems(r.DB, int64(user.ID), page, pageSize, onlyUnread)
	if err != nil {
		r.JSONError(w, 500, "获取内容失败: "+err.Error())
		return
	}

	r.JSONOK(w, map[string]interface{}{
		"items":      items,
		"total":      total,
		"page":       page,
		"page_size":  pageSize,
		"pages":      (total + pageSize - 1) / pageSize,
	})
}

// HandleMarkRSSItemRead 标记已读
// POST /api/rss/read
func (r *Root) HandleMarkRSSItemRead(w http.ResponseWriter, req *http.Request) {
	user := GetAuthUser(req)
	if user == nil {
		r.JSONError(w, 401, "请先登录")
		return
	}

	data := r.readJSON(req)
	itemIDStr := r.getStr(data, "item_id")
	isRead := r.getBool(data, "is_read")

	if itemIDStr == "all" {
		n, _ := services.MarkAllRSSRead(r.DB, int64(user.ID))
		r.JSONOK(w, map[string]interface{}{"marked": n})
		return
	}

	itemID, _ := strconv.ParseInt(itemIDStr, 10, 64)
	services.MarkRSSItemRead(r.DB, itemID, isRead)
	r.JSONOK(w, map[string]string{"message": "已标记"})
}

// HandleRefreshRSS 刷新订阅源
// POST /api/rss/refresh
func (r *Root) HandleRefreshRSS(w http.ResponseWriter, req *http.Request) {
	user := GetAuthUser(req)
	if user == nil {
		r.JSONError(w, 401, "请先登录")
		return
	}

	sources, err := services.ListRSSSources(r.DB, int64(user.ID))
	if err != nil {
		r.JSONError(w, 500, "获取订阅源失败")
		return
	}

	totalAdded := 0
	for _, s := range sources {
		n, _ := services.FetchAndStoreItems(r.DB, s.ID, s.URL)
		totalAdded += n
	}

	r.JSONOK(w, map[string]interface{}{"refreshed": len(sources), "new_items": totalAdded})
}

// ── 公告 ──

// HandleGetAnnouncements 获取公告列表
// GET /api/announcements
func (r *Root) HandleGetAnnouncements(w http.ResponseWriter, req *http.Request) {
	announcements, err := services.ListActiveAnnouncements(r.DB)
	if err != nil {
		r.JSONError(w, 500, "获取公告失败")
		return
	}
	if announcements == nil {
		announcements = []services.Announcement{}
	}
	r.JSONOK(w, map[string]interface{}{"announcements": announcements})
}

// HandleCreateAnnouncement 发布公告（管理员）
// POST /api/announcements
func (r *Root) HandleCreateAnnouncement(w http.ResponseWriter, req *http.Request) {
	user := GetAuthUser(req)
	if user == nil {
		r.JSONError(w, 401, "请先登录")
		return
	}

	data := r.readJSON(req)
	title := r.getStr(data, "title")
	content := r.getStr(data, "content")
	isPinned := r.getBool(data, "is_pinned")

	if title == "" || content == "" {
		r.JSONError(w, 400, "标题和内容不能为空")
		return
	}

	id, err := services.CreateAnnouncement(r.DB, int64(user.ID), title, content, isPinned)
	if err != nil {
		r.JSONError(w, 500, "发布失败: "+err.Error())
		return
	}

	r.JSONOK(w, map[string]interface{}{"id": id, "title": title, "is_pinned": isPinned})
}

// HandleDeleteAnnouncement 删除公告（管理员）
// DELETE /api/announcements/{id}
func (r *Root) HandleDeleteAnnouncement(w http.ResponseWriter, req *http.Request) {
	user := GetAuthUser(req)
	if user == nil {
		r.JSONError(w, 401, "请先登录")
		return
	}

	path := req.URL.Path
	idStr := path[len("/api/announcements/"):]
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		r.JSONError(w, 400, "无效的公告 ID")
		return
	}

	if err := services.DeleteAnnouncement(r.DB, int64(user.ID), id); err != nil {
		r.JSONError(w, 500, "删除失败")
		return
	}

	r.JSONOK(w, map[string]string{"message": "已删除"})
}
