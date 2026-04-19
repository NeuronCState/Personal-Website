// services/webvpn.go — WebVPN types and identity extraction (no DB dependency)
package services

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// WebVPNSession holds an authenticated WebVPN client session.
type WebVPNSession struct {
	Client  *http.Client
	Cookies map[string]string
}

// WebVPNLogin authenticates against webvpn.synu.edu.cn.
type WebVPNLogin struct {
	client *http.Client
}

// NewWebVPNLogin creates a new WebVPN authenticator.
func NewWebVPNLogin() *WebVPNLogin {
	jar, _ := cookiejar.New(nil)
	return &WebVPNLogin{
		client: &http.Client{
			Jar:     jar,
			Timeout: 15 * time.Second,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) >= 10 {
					return fmt.Errorf("too many redirects")
				}
				return nil
			},
		},
	}
}

// Login authenticates a user and returns a session.
func (v *WebVPNLogin) Login(username, password string) (bool, *WebVPNSession, string) {
	log.Printf("[WebVPN] 开始登录: %s", username)
	maxRetries := 5

	for attempt := 0; attempt < maxRetries; attempt++ {
		log.Printf("[WebVPN] 尝试 %d/%d", attempt+1, maxRetries)

		loginURL := "https://webvpn.synu.edu.cn/users/sign_in"
		req, _ := http.NewRequest("GET", loginURL, nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
		resp, err := v.client.Do(req)
		if err != nil || resp.StatusCode != 200 {
			log.Printf("[WebVPN] 获取登录页失败: %v", err)
			continue
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		html := string(body)

		csrfRe := regexp.MustCompile(`name="authenticity_token" value="([^"]+)"`)
		csrfMatch := csrfRe.FindStringSubmatch(html)
		if len(csrfMatch) < 2 {
			log.Println("[WebVPN] 未找到CSRF token")
			continue
		}
		csrfToken := csrfMatch[1]

		ts := time.Now().UnixMilli()
		captchaURL := fmt.Sprintf("https://webvpn.synu.edu.cn/rucaptcha/?t=%d", ts)
		captchaReq, _ := http.NewRequest("GET", captchaURL, nil)
		captchaReq.Header.Set("User-Agent", "Mozilla/5.0")
		captchaResp, err := v.client.Do(captchaReq)
		if err != nil || captchaResp.StatusCode != 200 {
			log.Println("[WebVPN] 获取验证码失败")
			continue
		}
		captchaData, _ := io.ReadAll(captchaResp.Body)
		captchaResp.Body.Close()

		if len(captchaData) < 100 {
			continue
		}

		captchaText, err := OCRClassify(captchaData)
		if err != nil || len(captchaText) < 3 {
			log.Printf("[WebVPN] OCR失败或过短: %s, %v", captchaText, err)
			continue
		}
		captchaText = strings.TrimSpace(captchaText)

		// 构造登录表单
		loginData := url.Values{}
		loginData.Set("authenticity_token", csrfToken)
		loginData.Set("username", username)
		loginData.Set("password", password)
		loginData.Set("captcha", captchaText)
		loginData.Set("commit", "登录")

		loginReq, _ := http.NewRequest("POST", loginURL,
			strings.NewReader(loginData.Encode()))
		loginReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		loginReq.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
		loginReq.Header.Set("Referer", loginURL)

		resp, err = v.client.Do(loginReq)
		if err != nil {
			log.Printf("[WebVPN] 登录请求失败: %v", err)
			continue
		}
		body, _ = io.ReadAll(resp.Body)
		resp.Body.Close()
		html = string(body)

		if strings.Contains(resp.Request.URL.Path, "sign_in") || strings.Contains(html, "Invalid") {
			log.Printf("[WebVPN] 登录失败（%s），重试", captchaText)
			continue
		}

		cookies := map[string]string{}
		for _, c := range resp.Cookies() {
			cookies[c.Name] = c.Value
		}
		log.Printf("[WebVPN] ✓ 登录成功")
		return true, &WebVPNSession{Client: v.client, Cookies: cookies}, ""
	}
	return false, nil, "登录失败，请稍后重试"
}

func extractWebVPNError(html string) string {
	if strings.Contains(html, "Invalid") {
		return "用户名或密码错误"
	}
	return "登录失败"
}

// ExtractStudentInfo uses a WebVPN session to log into the academic system
// and extract the student's real name, grade, and major.
func ExtractStudentInfo(session *WebVPNSession, studentID, teachPassword string) (realName, grade, major string) {
	teachURLs := []string{
		"https://jwxt.webvpn.synu.edu.cn/jwglxt",
		"https://jwxt.webvpn.synu.edu.cn/jwglxt",
	}

	for _, teachURL := range teachURLs {
		resp, err := session.Client.Get(teachURL + "/xtgl/login_slogin.html")
		if err != nil || resp.StatusCode != 200 {
			continue
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		html := string(body)

		if !strings.Contains(html, "__VIEWSTATE") {
			continue
		}

		actualURL := teachURL
		re := regexp.MustCompile(`(https?://[^/]+/\([^)]+\))`)
		if m := re.FindString(resp.Request.URL.String()); m != "" {
			actualURL = m
		}

		for attempt := 0; attempt < 5; attempt++ {
			if attempt > 0 {
				resp, err = session.Client.Get(actualURL + "/xtgl/login_slogin.html")
				if err != nil {
					continue
				}
				body, _ = io.ReadAll(resp.Body)
				resp.Body.Close()
				html = string(body)
			}

			for i := 0; i < 2; i++ {
				resp, err = session.Client.Get(actualURL + "/xtgl/yzm.html")
				if err != nil {
					continue
				}
				body, _ = io.ReadAll(resp.Body)
				resp.Body.Close()
				if len(body) > 100 {
					break
				}
			}

			body, _ = io.ReadAll(resp.Body)
			resp.Body.Close()

			captchaText, _ := OCRClassify(body)
			if len(captchaText) < 4 {
				continue
			}
			captchaText = strings.TrimSpace(captchaText)

			vsRe := regexp.MustCompile(`id="__VIEWSTATE" value="([^"]+)"`)
			vsMatch := vsRe.FindStringSubmatch(html)
			vsValue := ""
			if len(vsMatch) > 1 {
				vsValue = vsMatch[1]
			}
			vsGenRe := regexp.MustCompile(`id="__VIEWSTATEGENERATOR" value="([^"]+)"`)
			vsGenMatch := vsGenRe.FindStringSubmatch(html)
			vsGenValue := ""
			if len(vsGenMatch) > 1 {
				vsGenValue = vsGenMatch[1]
			}

			loginData := url.Values{}
			loginData.Set("username", studentID)
			loginData.Set("password", teachPassword)
			loginData.Set("captcha", captchaText)
			loginData.Set("__VIEWSTATE", vsValue)
			loginData.Set("__VIEWSTATEGENERATOR", vsGenValue)
			loginData.Set("lan", "zh-CN")

			loginReq, _ := http.NewRequest("POST",
				actualURL+"/xtgl/login_slogin.html?time="+fmt.Sprintf("%d", time.Now().UnixMilli()),
				strings.NewReader(loginData.Encode()))
			loginReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			loginReq.Header.Set("User-Agent", "Mozilla/5.0")
			loginReq.Header.Set("Referer", actualURL+"/xtgl/login_slogin.html")

			resp, err = session.Client.Do(loginReq)
			if err != nil {
				continue
			}
			body, _ = io.ReadAll(resp.Body)
			resp.Body.Close()

			if strings.Contains(resp.Request.URL.Path, "main") ||
				(strings.Contains(string(body), "我的首页") || strings.Contains(string(body), "个人中心")) {
				nameRe := regexp.MustCompile(`【(.+?)】`)
				nameMatch := nameRe.FindStringSubmatch(string(body))
				if len(nameMatch) > 1 {
					realName = nameMatch[1]
				}
				if realName == "" {
					h1Re := regexp.MustCompile(`<h1[^>]*>([^<]+)</h1>`)
					h1Match := h1Re.FindStringSubmatch(string(body))
					if len(h1Match) > 1 {
						realName = strings.TrimSpace(h1Match[1])
					}
				}
				if realName == "" {
					userNameRe := regexp.MustCompile(`(?i)realname[^>]*>([^<]+)<`)
					userMatch := userNameRe.FindStringSubmatch(string(body))
					if len(userMatch) > 1 {
						realName = strings.TrimSpace(userMatch[1])
					}
				}

				gradeRe := regexp.MustCompile(`(?i)(20[2-3]\d)级`)
				gradeMatch := gradeRe.FindStringSubmatch(string(body))
				if len(gradeMatch) > 1 {
					grade = gradeMatch[1]
				}
				if grade == "" {
					xhRe := regexp.MustCompile(`(?i)学号[^>]*>?\s*([2-3]\d{7,9})`)
					xhMatch := xhRe.FindStringSubmatch(string(body))
					if len(xhMatch) > 1 && len(xhMatch[1]) >= 8 {
						grade = xhMatch[1][:4]
					}
				}
				if grade == "" {
					grade = "未知"
				}

				major = "未知"
				majorRe := regexp.MustCompile(`(?i)专业[^>]*>?\s*([^<\n\r]{2,30})`)
				majorMatch := majorRe.FindStringSubmatch(string(body))
				if len(majorMatch) > 1 {
					major = strings.TrimSpace(majorMatch[1])
				}

				return realName, grade, major
			}

			if strings.Contains(string(body), "密码不正确") || strings.Contains(string(body), "不存在") {
				return "", "", ""
			}
		}
	}
	return "", "", ""
}

// ── OCR ────────────────────────────────────────────────────

var ocrPort = 25432

func StartOCRService() {
	exec.Command("lsof", "-i", fmt.Sprintf(":%d", ocrPort)).Run()
	dir, _ := os.Getwd()
	libPath := filepath.Join(dir, "..", "..", "lib", "ddddocr")
	pythonCmd := findPython()
	if pythonCmd == "" {
		return
	}
	cmd := exec.Command(pythonCmd, "-c",
		fmt.Sprintf("import sys; sys.path.insert(0,%q); from ddddocr import DdddOcr; print('READY')",
			libPath))
	cmd.Dir = libPath
	out, err := cmd.Output()
	if err != nil || !strings.Contains(string(out), "READY") {
		return
	}
	go func() {
		exec.Command("lsof", "-i", fmt.Sprintf(":%d", ocrPort)).Run()
		time.Sleep(100 * time.Millisecond)
	}()
}

func findPython() string {
	for _, cmd := range []string{"python3", "python", "/usr/local/bin/python3", "/usr/bin/python3"} {
		if out, err := exec.Command(cmd, "--version").Output(); err == nil {
			if strings.Contains(string(out), "Python 3") {
				return cmd
			}
		}
	}
	return ""
}

// recognizePureGo attempts OCR using a pure Go library.
// Currently a stub — returns error so Python fallback is always used.
// TODO: integrate github.com/otiai10/goke or similar when available.
func recognizePureGo(imageData []byte) (string, error) {
	return "", fmt.Errorf("pure Go OCR not yet implemented")
}

// OCRClassify runs OCR on the given image.
// Tries pure Go OCR first (no dependencies), then Python ddddocr via HTTP, then direct Python exec.
func OCRClassify(imageData []byte) (string, error) {
	// Try pure Go OCR first (fast, no external dependencies)
	text, err := recognizePureGo(imageData)
	if err == nil && len(text) >= 3 {
		log.Printf("[OCR] Pure Go recognized: %s", text)
		return text, nil
	}
	log.Printf("[OCR] Pure Go failed (%v), trying Python HTTP fallback...", err)

	// Fall back to Python ddddocr HTTP service
	if ocrViaHTTP != nil {
		if text, err := ocrViaHTTP(imageData); err == nil {
			return text, nil
		}
	}

	// Last resort: direct Python exec
	return ocrViaPython(imageData)
}

func ocrViaHTTP(imageData []byte) (string, error) {
	bodyReader := bytes.NewReader(imageData)
	req, _ := http.NewRequest("POST", fmt.Sprintf("http://localhost:%d/ocr", ocrPort), bodyReader)
	req.Header.Set("Content-Type", "application/octet-stream")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	var result struct {
		Status string `json:"status"`
		Data   string `json:"data"`
	}
	json.NewDecoder(resp.Body).Decode(&result)
	if result.Status != "success" {
		return "", fmt.Errorf("OCR HTTP error")
	}
	return result.Data, nil
}

func ocrViaPython(imageData []byte) (string, error) {
	libPath := filepath.Join("..", "..", "lib", "ddddocr")
	pythonCmd := findPython()
	if pythonCmd == "" {
		return "", fmt.Errorf("python not found")
	}
	tmpFile := filepath.Join(os.TempDir(), fmt.Sprintf("ocr_%d.png", time.Now().UnixNano()))
	os.WriteFile(tmpFile, imageData, 0644)
	defer os.Remove(tmpFile)

	cmd := exec.Command(pythonCmd, "-c",
		fmt.Sprintf(`import sys; sys.path.insert(0,%q); import base64; from ddddocr import DdddOcr; ocr=DdddOcr(show_ad=False); print(ocr.classify(open(%q,'rb').read()))`, libPath, tmpFile))
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = nil
	err := cmd.Run()
	return strings.TrimSpace(out.String()), err
}

func writeFile(path string, data []byte) error {
	dir := filepath.Dir(path)
	os.MkdirAll(dir, 0755)
	return os.WriteFile(path, data, 0644)
}
