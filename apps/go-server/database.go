// database.go — type aliases for models package (package main)
// All types are defined in models/. This file provides backward-compatible
// wrappers so package main code can use these without importing models directly.
package main

import (
	"personal-website/models"
)

// Type aliases — all actual definitions are in models/
type User = models.User
type Post = models.Post
type Comment = models.Comment
type Notification = models.Notification
type Feedback = models.Feedback

// DB is a package-level alias to models.DB.
// All database operations should use models.DB directly.
var DB = models.DB

// InitDB delegates to models.InitDB (for package main backward compat).
func InitDB(projectRoot string) error {
	return models.InitDB(projectRoot)
}

// GetPostByID delegates to models.GetPostByID.
func GetPostByID(id int) (*Post, error) {
	return models.GetPostByID(DB, id)
}

// PostToDict delegates to models.PostToDict.
func PostToDict(p *Post) map[string]interface{} {
	return models.PostToDict(DB, p)
}

// CommentToDict delegates to models.CommentToDict.
func CommentToDict(c *Comment) map[string]interface{} {
	return models.CommentToDict(DB, c)
}

// DetectDevice delegates to models.DetectDevice.
func DetectDevice(ua string) string {
	return models.DetectDevice(ua)
}

// nvl returns the first non-empty string.
func nvl(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}


