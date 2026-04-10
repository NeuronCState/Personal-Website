package main

import (
	"compress/gzip"
	"crypto/tls"
	"fmt"
	"io"
	"log"
	"net/http"
	"regexp"
	"strings"
)

// ══════════════════════════════════════════
// Yooc.me 反向代理
// ══════════════════════════════════════════

const yoocHost = "www.yooc.me"

// Yooc 注入的前端 JS 脚本
const yoocInjectScript = `<script>
(function(){
  // Yooc proxy helper — rewrite dynamic navigation
  var _origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url){
    if(typeof url === 'string' && url.startsWith('/') && !url.startsWith('/yooc/')){
      url = '/yooc' + url;
    }
    return _origOpen.apply(this, [method, url].concat([].slice.call(arguments, 2)));
  };
  // Intercept fetch
  var _origFetch = window.fetch;
  window.fetch = function(input, init){
    if(typeof input === 'string' && input.startsWith('/') && !input.startsWith('/yooc/')){
      input = '/yooc' + input;
    }
    return _origFetch.call(this, input, init);
  };
})();
</script>`

func handleYoocProxy(w http.ResponseWriter, r *http.Request) {
	rawPath := strings.TrimPrefix(r.URL.Path, "/yooc")
	if rawPath == "" || rawPath[0] != '/' {
		rawPath = "/" + rawPath
	}

	pathPart := rawPath
	qs := ""
	if idx := strings.Index(rawPath, "?"); idx >= 0 {
		pathPart = rawPath[:idx]
		qs = rawPath[idx+1:]
	}

	// 特殊端点: /_clear
	if pathPart == "/_clear" {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		// 清除 cookies
		cookieHdr := r.Header.Get("Cookie")
		for _, pair := range strings.Split(cookieHdr, ";") {
			cname := strings.TrimSpace(strings.SplitN(pair, "=", 2)[0])
			if cname != "" {
				for _, cp := range []string{"/yooc", "/yooc/", "/"} {
					http.SetCookie(w, &http.Cookie{
						Name:   cname,
						Value:  "",
						Path:   cp,
						MaxAge: -1,
					})
				}
			}
		}
		w.Write([]byte("ok"))
		return
	}

	// _reset 模式
	stripCookies := false
	if strings.Contains(qs, "_reset=1") {
		stripCookies = true
		parts := []string{}
		for _, p := range strings.Split(qs, "&") {
			if p != "_reset=1" {
				parts = append(parts, p)
			}
		}
		qs = strings.Join(parts, "&")
	}

	targetPath := pathPart
	if qs != "" {
		targetPath += "?" + qs
	}

	// 构建上游请求
	targetURL := "https://" + yoocHost + targetPath
	var bodyReader io.Reader
	if r.Method == "POST" || r.Method == "PUT" {
		bodyReader = r.Body
	}

	upReq, err := http.NewRequest(r.Method, targetURL, bodyReader)
	if err != nil {
		http.Error(w, "Yooc proxy error", 502)
		return
	}

	upReq.Header.Set("Host", yoocHost)
	upReq.Header.Set("User-Agent", r.Header.Get("User-Agent"))
	upReq.Header.Set("Accept", r.Header.Get("Accept"))
	upReq.Header.Set("Accept-Language", r.Header.Get("Accept-Language"))

	// 转发重要 headers
	for _, h := range []string{"Cookie", "Content-Type", "X-Requested-With", "X-CSRFToken"} {
		if h == "Cookie" && stripCookies {
			continue
		}
		if v := r.Header.Get(h); v != "" {
			upReq.Header.Set(h, v)
		}
	}

	// 重写 Referer
	ref := r.Header.Get("Referer")
	if strings.Contains(ref, "/yooc/") {
		parts := strings.SplitN(ref, "/yooc/", 2)
		if len(parts) == 2 {
			upReq.Header.Set("Referer", "https://"+yoocHost+"/"+parts[1])
		}
	} else if ref != "" {
		upReq.Header.Set("Referer", "https://"+yoocHost+"/")
	}

	if r.Header.Get("Origin") != "" {
		upReq.Header.Set("Origin", "https://"+yoocHost)
	}

	// 发送请求
	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	}
	client := &http.Client{
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	resp, err := client.Do(upReq)
	if err != nil {
		log.Printf("[Yooc Proxy Error] %v", err)
		http.Error(w, fmt.Sprintf("Yooc proxy error: %v", err), 502)
		return
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)

	// 解压 gzip
	ce := resp.Header.Get("Content-Encoding")
	if strings.Contains(strings.ToLower(ce), "gzip") {
		reader, err := gzip.NewReader(strings.NewReader(string(respBody)))
		if err == nil {
			decompressed, err := io.ReadAll(reader)
			if err == nil {
				respBody = decompressed
			}
			reader.Close()
		}
	}

	// 跳过的 headers
	skipHeaders := map[string]bool{
		"x-frame-options": true, "content-security-policy": true,
		"content-security-policy-report-only": true,
		"transfer-encoding": true, "content-encoding": true, "connection": true,
		"content-length": true, "strict-transport-security": true, "expect-ct": true,
	}

	ct := ""
	for k, vv := range resp.Header {
		kl := strings.ToLower(k)
		if skipHeaders[kl] {
			continue
		}
		for _, v := range vv {
			if kl == "location" {
				v = yoocRewriteURL(v)
			} else if kl == "set-cookie" {
				v = yoocRewriteCookie(v)
			}
			if kl == "content-type" {
				ct = v
			}
			w.Header().Add(k, v)
		}
	}

	// 重写 body
	if strings.Contains(ct, "text/html") {
		respBody = yoocRewriteHTML(respBody)
	} else if strings.Contains(ct, "json") || strings.Contains(ct, "javascript") {
		respBody = yoocRewriteJSON(respBody)
	}

	w.Header().Set("Content-Length", fmt.Sprintf("%d", len(respBody)))
	w.WriteHeader(resp.StatusCode)
	w.Write(respBody)
}

func yoocRewriteURL(u string) string {
	for _, prefix := range []string{"https://" + yoocHost + "/", "http://" + yoocHost + "/"} {
		if strings.HasPrefix(u, prefix) {
			return "/yooc/" + u[len(prefix):]
		}
	}
	for _, prefix := range []string{"https://" + yoocHost, "http://" + yoocHost} {
		if strings.HasPrefix(u, prefix) {
			return "/yooc" + u[len(prefix):]
		}
	}
	if strings.HasPrefix(u, "/") && !strings.HasPrefix(u, "/yooc/") {
		return "/yooc" + u
	}
	return u
}

func yoocRewriteCookie(c string) string {
	parts := strings.Split(c, ";")
	var out []string
	for _, p := range parts {
		key := strings.ToLower(strings.TrimSpace(strings.SplitN(p, "=", 2)[0]))
		if key == "domain" || key == "secure" || key == "samesite" {
			continue
		}
		if key == "path" && strings.Contains(p, "=") {
			val := strings.TrimSpace(strings.SplitN(p, "=", 2)[1])
			if !strings.HasPrefix(val, "/yooc") {
				p = " Path=/yooc" + val
			}
		}
		out = append(out, p)
	}
	return strings.Join(out, ";")
}

var (
	frameBustRe    = regexp.MustCompile(`if\s*\(\s*window\.location\s*!==?\s*window\.top\.location\s*\)\s*\{[^}]*?window\.top\.location\s*=\s*window\.location\s*;?\s*\}`)
	hrefAttrRe     = regexp.MustCompile(`((?:href|action|src)\s*=\s*["'])/`)
	locationHrefRe = regexp.MustCompile(`(location\.href\s*=\s*["'])/`)
	jsonURLRe      = regexp.MustCompile(`("(?:redirect_url|url|next)"\s*:\s*")/`)
)

// yoocPrefixReplace returns a replacer func that prepends /yooc/ only when the
// match is not already followed by "yooc/".
func yoocPrefixReplace(src string, re *regexp.Regexp) string {
	return re.ReplaceAllStringFunc(src, func(m string) string {
		loc := re.FindStringSubmatchIndex(m)
		if loc == nil {
			return m
		}
		// loc[2]:loc[3] is capture group 1, the trailing "/" starts at loc[3]-1
		afterSlash := len(m) // position right after the matched "/"
		_ = afterSlash
		// Check original string context: if the text right after this match
		// already starts with "yooc/", skip rewriting.
		idx := strings.Index(src, m)
		if idx >= 0 {
			rest := src[idx+len(m):]
			if strings.HasPrefix(rest, "yooc/") {
				return m
			}
		}
		return m + "yooc/"
	})
}

func yoocRewriteHTML(body []byte) []byte {
	t := string(body)
	// 注入代理 helper
	t = strings.Replace(t, "<head>", "<head>"+yoocInjectScript, 1)
	// 移除 frame-busting
	t = frameBustRe.ReplaceAllString(t, "/* frame-bust removed by proxy */")
	// 替换绝对 URL
	t = strings.ReplaceAll(t, "https://www.yooc.me/", "/yooc/")
	t = strings.ReplaceAll(t, "http://www.yooc.me/", "/yooc/")
	// 重写属性中的相对 URL
	t = yoocPrefixReplace(t, hrefAttrRe)
	// 重写 JS location.href
	t = yoocPrefixReplace(t, locationHrefRe)
	// 修复双重前缀
	t = strings.ReplaceAll(t, "/yooc/yooc/", "/yooc/")
	return []byte(t)
}

func yoocRewriteJSON(body []byte) []byte {
	t := string(body)
	t = strings.ReplaceAll(t, "https://www.yooc.me/", "/yooc/")
	t = strings.ReplaceAll(t, "http://www.yooc.me/", "/yooc/")
	t = yoocPrefixReplace(t, jsonURLRe)
	t = strings.ReplaceAll(t, "/yooc/yooc/", "/yooc/")
	return []byte(t)
}
