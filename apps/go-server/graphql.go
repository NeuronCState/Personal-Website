package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"

	"personal-website/tools"
)

// ══════════════════════════════════════════════════════════════
// Lightweight GraphQL Engine — no external dependency
// Supports Query + Mutation with field selection & variables
// ══════════════════════════════════════════════════════════════

// ── Types ──

type GQLRequest struct {
	Query         string                 `json:"query"`
	OperationName string                 `json:"operationName"`
	Variables     map[string]interface{} `json:"variables"`
}

type GQLResponse struct {
	Data   interface{} `json:"data,omitempty"`
	Errors []GQLError  `json:"errors,omitempty"`
}

type GQLError struct {
	Message string   `json:"message"`
	Path    []string `json:"path,omitempty"`
}

// ── Resolver registry ──

type ResolverFunc func(args map[string]interface{}, r *http.Request) (interface{}, error)

var queryResolvers = map[string]ResolverFunc{}
var mutationResolvers = map[string]ResolverFunc{}

func registerQuery(name string, fn ResolverFunc) {
	queryResolvers[name] = fn
}

func registerMutation(name string, fn ResolverFunc) {
	mutationResolvers[name] = fn
}

// ── Parse & Execute ──

func handleGraphQL(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	var req GQLRequest
	if r.Method == "POST" {
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeGQLError(w, "Invalid JSON body: "+err.Error(), http.StatusBadRequest)
			return
		}
	} else if r.Method == "GET" {
		req.Query = r.URL.Query().Get("query")
		req.OperationName = r.URL.Query().Get("operationName")
		if v := r.URL.Query().Get("variables"); v != "" {
			json.Unmarshal([]byte(v), &req.Variables)
		}
	} else {
		writeGQLError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if req.Variables == nil {
		req.Variables = map[string]interface{}{}
	}

	result := executeGQL(req, r)
	json.NewEncoder(w).Encode(result)
}

func executeGQL(req GQLRequest, r *http.Request) GQLResponse {
	query := strings.TrimSpace(req.Query)

	// Determine operation type
	var resolvers map[string]ResolverFunc
	if strings.HasPrefix(query, "mutation") {
		resolvers = mutationResolvers
		query = strings.TrimPrefix(query, "mutation")
	} else {
		query = strings.TrimPrefix(query, "query")
		resolvers = queryResolvers
	}

	// Strip operation name if present: e.g. "GetPosts($limit: Int) { ... }"
	if idx := strings.Index(query, "{"); idx >= 0 {
		query = query[idx:]
	}

	// Parse top-level fields from "{ fieldName(...) { ... }, fieldName2 ... }"
	fields := parseTopLevelFields(query)

	data := map[string]interface{}{}
	var errors []GQLError

	for _, field := range fields {
		resolver, ok := resolvers[field.Name]
		if !ok {
			errors = append(errors, GQLError{
				Message: fmt.Sprintf("Unknown field: %s", field.Name),
				Path:    []string{field.Name},
			})
			continue
		}

		// Merge inline args with variables
		args := mergeArgs(field.Args, req.Variables)

		result, err := resolver(args, r)
		if err != nil {
			errors = append(errors, GQLError{
				Message: err.Error(),
				Path:    []string{field.Name},
			})
			continue
		}

		// Field selection: if sub-fields requested, filter the result
		if len(field.SubFields) > 0 {
			result = filterFields(result, field.SubFields)
		}

		data[field.Name] = result
	}

	return GQLResponse{Data: data, Errors: errors}
}

// ── Lightweight field parser ──

type GQLField struct {
	Name      string
	Args      map[string]string
	SubFields []string
}

func parseTopLevelFields(query string) []GQLField {
	// Strip outer braces
	query = strings.TrimSpace(query)
	if strings.HasPrefix(query, "{") {
		query = query[1:]
	}
	if strings.HasSuffix(query, "}") {
		query = query[:len(query)-1]
	}

	var fields []GQLField
	remaining := strings.TrimSpace(query)

	for remaining != "" {
		remaining = strings.TrimSpace(remaining)
		if remaining == "" {
			break
		}

		field := GQLField{Args: map[string]string{}}

		// Read field name
		nameEnd := strings.IndexAny(remaining, "({ \n\t,}")
		if nameEnd < 0 {
			field.Name = strings.TrimSpace(remaining)
			if field.Name != "" {
				fields = append(fields, field)
			}
			break
		}
		field.Name = strings.TrimSpace(remaining[:nameEnd])
		remaining = remaining[nameEnd:]

		// Parse args: (key: value, ...)
		if strings.HasPrefix(strings.TrimSpace(remaining), "(") {
			argEnd := findMatchingParen(remaining)
			if argEnd > 0 {
				argsStr := remaining[strings.Index(remaining, "(")+1 : argEnd]
				field.Args = parseArgs(argsStr)
				remaining = remaining[argEnd+1:]
			}
		}

		// Parse sub-fields: { field1 field2 ... }
		trimmed := strings.TrimSpace(remaining)
		if strings.HasPrefix(trimmed, "{") {
			braceEnd := findMatchingBrace(trimmed)
			if braceEnd > 0 {
				inner := trimmed[1:braceEnd]
				for _, sf := range strings.Fields(inner) {
					sf = strings.Trim(sf, ", \t\n")
					if sf != "" {
						field.SubFields = append(field.SubFields, sf)
					}
				}
				remaining = trimmed[braceEnd+1:]
			}
		}

		// Skip comma
		remaining = strings.TrimSpace(remaining)
		remaining = strings.TrimPrefix(remaining, ",")

		if field.Name != "" {
			fields = append(fields, field)
		}
	}

	return fields
}

func parseArgs(s string) map[string]string {
	args := map[string]string{}
	parts := strings.Split(s, ",")
	for _, p := range parts {
		p = strings.TrimSpace(p)
		kv := strings.SplitN(p, ":", 2)
		if len(kv) == 2 {
			key := strings.TrimSpace(kv[0])
			val := strings.TrimSpace(kv[1])
			// Strip $ prefix for variable references
			if strings.HasPrefix(val, "$") {
				val = strings.TrimPrefix(val, "$")
			}
			// Strip quotes
			val = strings.Trim(val, "\"'")
			args[key] = val
		}
	}
	return args
}

func mergeArgs(fieldArgs map[string]string, variables map[string]interface{}) map[string]interface{} {
	result := map[string]interface{}{}
	for k, v := range fieldArgs {
		// Check if value is a variable reference
		if varVal, ok := variables[v]; ok {
			result[k] = varVal
		} else {
			result[k] = v
		}
	}
	return result
}

func findMatchingParen(s string) int {
	start := strings.Index(s, "(")
	if start < 0 {
		return -1
	}
	depth := 0
	for i := start; i < len(s); i++ {
		if s[i] == '(' {
			depth++
		} else if s[i] == ')' {
			depth--
			if depth == 0 {
				return i
			}
		}
	}
	return -1
}

func findMatchingBrace(s string) int {
	depth := 0
	for i := 0; i < len(s); i++ {
		if s[i] == '{' {
			depth++
		} else if s[i] == '}' {
			depth--
			if depth == 0 {
				return i
			}
		}
	}
	return -1
}

func filterFields(data interface{}, fields []string) interface{} {
	if data == nil {
		return nil
	}

	switch v := data.(type) {
	case map[string]interface{}:
		filtered := map[string]interface{}{}
		for _, f := range fields {
			if val, ok := v[f]; ok {
				filtered[f] = val
			}
		}
		return filtered
	case []interface{}:
		var result []interface{}
		for _, item := range v {
			result = append(result, filterFields(item, fields))
		}
		return result
	case []map[string]interface{}:
		var result []interface{}
		for _, item := range v {
			result = append(result, filterFields(item, fields))
		}
		return result
	default:
		return data
	}
}

func writeGQLError(w http.ResponseWriter, msg string, status int) {
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(GQLResponse{
		Errors: []GQLError{{Message: msg}},
	})
}

func argStr(args map[string]interface{}, key, def string) string {
	if v, ok := args[key]; ok {
		switch t := v.(type) {
		case string:
			return t
		case float64:
			return fmt.Sprintf("%v", t)
		}
	}
	return def
}

func argInt(args map[string]interface{}, key string, def int) int {
	if v, ok := args[key]; ok {
		switch t := v.(type) {
		case float64:
			return int(t)
		case string:
			if n, err := strconv.Atoi(t); err == nil {
				return n
			}
		}
	}
	return def
}

// ══════════════════════════════════════════════════════════════
// Register resolvers — maps GraphQL fields to existing handlers
// ══════════════════════════════════════════════════════════════

func initGraphQLResolvers() {
	// ── Blog Queries ──

	registerQuery("posts", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		category := argStr(args, "category", "wall")
		limit := argInt(args, "limit", 20)
		offset := argInt(args, "offset", 0)

		rows, err := DB().Query(`
			SELECT p.id, p.content, p.author_id, p.category, p.media, p.likes, p.created_at,
			       u.username as author_name, u.avatar_url
			FROM posts p LEFT JOIN users u ON p.author_id = u.id
			WHERE p.category = ?
			ORDER BY p.created_at DESC LIMIT ? OFFSET ?`, category, limit, offset)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		var posts []map[string]interface{}
		for rows.Next() {
			var id, authorID, likes int
			var content, cat, media, createdAt, authorName, avatarURL string
			rows.Scan(&id, &content, &authorID, &cat, &media, &likes, &createdAt, &authorName, &avatarURL)
			posts = append(posts, map[string]interface{}{
				"id": id, "content": content, "author_id": authorID,
				"category": cat, "media": media, "likes": likes,
				"created_at": createdAt, "author_name": authorName, "avatar_url": avatarURL,
			})
		}
		if posts == nil {
			posts = []map[string]interface{}{}
		}
		return posts, nil
	})

	registerQuery("post", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		id := argInt(args, "id", 0)
		if id == 0 {
			return nil, fmt.Errorf("id is required")
		}

		row := DB().QueryRow(`
			SELECT p.id, p.content, p.author_id, p.category, p.media, p.likes, p.created_at,
			       u.username as author_name, u.avatar_url
			FROM posts p LEFT JOIN users u ON p.author_id = u.id
			WHERE p.id = ?`, id)

		var pid, authorID, likes int
		var content, cat, media, createdAt, authorName, avatarURL string
		if err := row.Scan(&pid, &content, &authorID, &cat, &media, &likes, &createdAt, &authorName, &avatarURL); err != nil {
			return nil, fmt.Errorf("post not found")
		}
		return map[string]interface{}{
			"id": pid, "content": content, "author_id": authorID,
			"category": cat, "media": media, "likes": likes,
			"created_at": createdAt, "author_name": authorName, "avatar_url": avatarURL,
		}, nil
	})

	registerQuery("comments", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		postID := argInt(args, "postId", 0)
		if postID == 0 {
			return nil, fmt.Errorf("postId is required")
		}

		rows, err := DB().Query(`
			SELECT c.id, c.content, c.author_id, c.created_at,
			       u.username as author_name, u.avatar_url
			FROM comments c LEFT JOIN users u ON c.author_id = u.id
			WHERE c.post_id = ?
			ORDER BY c.created_at ASC`, postID)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		var comments []map[string]interface{}
		for rows.Next() {
			var id, authorID int
			var content, createdAt, authorName, avatarURL string
			rows.Scan(&id, &content, &authorID, &createdAt, &authorName, &avatarURL)
			comments = append(comments, map[string]interface{}{
				"id": id, "content": content, "author_id": authorID,
				"created_at": createdAt, "author_name": authorName, "avatar_url": avatarURL,
			})
		}
		if comments == nil {
			comments = []map[string]interface{}{}
		}
		return comments, nil
	})

	registerQuery("categories", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		rows, err := DB().Query(`SELECT DISTINCT category FROM posts ORDER BY category`)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		var cats []string
		for rows.Next() {
			var c string
			rows.Scan(&c)
			cats = append(cats, c)
		}
		return cats, nil
	})

	registerQuery("categoryStats", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		rows, err := DB().Query(`SELECT category, COUNT(*) as count FROM posts GROUP BY category ORDER BY count DESC`)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		var stats []map[string]interface{}
		for rows.Next() {
			var cat string
			var count int
			rows.Scan(&cat, &count)
			stats = append(stats, map[string]interface{}{"category": cat, "count": count})
		}
		return stats, nil
	})

	registerQuery("articles", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		category := argStr(args, "category", "")
		limit := argInt(args, "limit", 20)
		offset := argInt(args, "offset", 0)

		var rows interface{ Scan(...interface{}) error }
		var err error
		var dbRows interface {
			Next() bool
			Scan(...interface{}) error
			Close() error
		}

		q := `SELECT a.id, a.title, a.summary, a.content, a.category, a.cover_url, a.author_id,
		             a.likes, a.views, a.created_at, u.username as author_name
		      FROM articles a LEFT JOIN users u ON a.author_id = u.id`
		if category != "" {
			q += ` WHERE a.category = ?`
			dbRows2, e := DB().Query(q+` ORDER BY a.created_at DESC LIMIT ? OFFSET ?`, category, limit, offset)
			dbRows = dbRows2
			err = e
		} else {
			dbRows2, e := DB().Query(q+` ORDER BY a.created_at DESC LIMIT ? OFFSET ?`, limit, offset)
			dbRows = dbRows2
			err = e
		}
		_ = rows

		if err != nil {
			return nil, err
		}
		defer dbRows.Close()

		var articles []map[string]interface{}
		for dbRows.Next() {
			var id, authorID, likes, views int
			var title, summary, content, cat, coverURL, createdAt, authorName string
			dbRows.Scan(&id, &title, &summary, &content, &cat, &coverURL, &authorID, &likes, &views, &createdAt, &authorName)
			articles = append(articles, map[string]interface{}{
				"id": id, "title": title, "summary": summary, "content": content,
				"category": cat, "cover_url": coverURL, "author_id": authorID,
				"likes": likes, "views": views, "created_at": createdAt, "author_name": authorName,
			})
		}
		if articles == nil {
			articles = []map[string]interface{}{}
		}
		return articles, nil
	})

	// ── User / Auth Queries ──

	registerQuery("me", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		userID := getUserIDFromRequest(r)
		if userID == 0 {
			return nil, fmt.Errorf("not authenticated")
		}

		row := DB().QueryRow(`SELECT id, username, student_id, avatar_url, role FROM users WHERE id = ?`, userID)
		var id int
		var username, studentID, avatarURL, role string
		if err := row.Scan(&id, &username, &studentID, &avatarURL, &role); err != nil {
			return nil, fmt.Errorf("user not found")
		}
		return map[string]interface{}{
			"id": id, "username": username, "student_id": studentID,
			"avatar_url": avatarURL, "role": role,
		}, nil
	})

	registerQuery("systemStats", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		sysStats.mu.RLock()
		defer sysStats.mu.RUnlock()
		// Return a copy of the latest stats
		result := map[string]interface{}{}
		for k, v := range sysStats.data {
			result[k] = v
		}
		return result, nil
	})

	registerQuery("notifications", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		userID := getUserIDFromRequest(r)
		if userID == 0 {
			return nil, fmt.Errorf("not authenticated")
		}

		rows, err := DB().Query(`
			SELECT id, type, message, is_read, created_at
			FROM notifications WHERE user_id = ?
			ORDER BY created_at DESC LIMIT 50`, userID)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		var notifs []map[string]interface{}
		for rows.Next() {
			var id int
			var nType, message, createdAt string
			var isRead bool
			rows.Scan(&id, &nType, &message, &isRead, &createdAt)
			notifs = append(notifs, map[string]interface{}{
				"id": id, "type": nType, "message": message,
				"is_read": isRead, "created_at": createdAt,
			})
		}
		if notifs == nil {
			notifs = []map[string]interface{}{}
		}
		return notifs, nil
	})

	registerQuery("unreadCount", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		userID := getUserIDFromRequest(r)
		if userID == 0 {
			return 0, nil
		}
		var count int
		DB().QueryRow(`SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0`, userID).Scan(&count)
		return count, nil
	})

	// ── Mutations ──

	registerMutation("likePost", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		id := argInt(args, "id", 0)
		if id == 0 {
			return nil, fmt.Errorf("id is required")
		}
		_, err := DB().Exec(`UPDATE posts SET likes = likes + 1 WHERE id = ?`, id)
		if err != nil {
			return nil, err
		}
		var likes int
		DB().QueryRow(`SELECT likes FROM posts WHERE id = ?`, id).Scan(&likes)
		return map[string]interface{}{"id": id, "likes": likes}, nil
	})

	registerMutation("markNotificationsRead", func(args map[string]interface{}, r *http.Request) (interface{}, error) {
		userID := getUserIDFromRequest(r)
		if userID == 0 {
			return nil, fmt.Errorf("not authenticated")
		}
		_, err := DB().Exec(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, userID)
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"success": true}, nil
	})

	log.Println("[GraphQL] ✓ Resolvers registered")
}

// getUserIDFromRequest extracts user ID from token in the request
func getUserIDFromRequest(r *http.Request) int {
	// Try context first (set by AuthRequired middleware)
	if u := GetAuthUser(r); u != nil {
		return u.ID
	}
	// Fallback: parse token directly
	auth := r.Header.Get("Authorization")
	if auth == "" {
		return 0
	}
	token := strings.TrimPrefix(auth, "Bearer ")
	uid := tools.ResolveToken(token)
	if uid == nil {
		return 0
	}
	return *uid
}
