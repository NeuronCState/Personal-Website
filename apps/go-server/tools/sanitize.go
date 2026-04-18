// tools/sanitize.go — HTML sanitization for user-generated content
package tools

import (
	"github.com/microcosm-cc/bluemonday"
)

// blogPolicy sanitizes HTML content for blog posts.
// UGCPolicy allows a safe subset of HTML (formatting, links, lists, etc.)
// and automatically strips all event handlers and javascript: URLs.
var blogPolicy = bluemonday.UGCPolicy()

// SanitizeBlogContent returns safely sanitized HTML for blog posts.
// It strips dangerous content like scripts, event handlers, and javascript: links.
func SanitizeBlogContent(html string) string {
	if html == "" {
		return ""
	}
	return blogPolicy.Sanitize(html)
}
