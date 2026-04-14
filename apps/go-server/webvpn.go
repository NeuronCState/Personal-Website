package main

import (
	"bytes"
	"encoding/base64"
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
	"runtime"
	"strings"
	"time"
)

// ══════════════════════════════════════════
// WebVPN 登录器
// ══════════════════════════════════════════

type WebVPNSession struct {
	Client  *http.Client
	Cookies map[string]string
}

type WebVPNLogin struct {
	client *http.Client
}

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

func (v *WebVPNLogin) Login(username, password string) (bool, *WebVPNSession, string) {
	log.Printf("[WebVPN] 开始登录: %s", username)
	maxRetries := 5

	for attempt := 0; attempt < maxRetries; attempt++ {
		log.Printf("[WebVPN] 尝试 %d/%d", attempt+1, maxRetries)

		// 1. 获取登录页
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

		// 2. 提取 CSRF token
		csrfRe := regexp.MustCompile(`name="authenticity_token" value="([^"]+)"`)
		csrfMatch := csrfRe.FindStringSubmatch(html)
		if len(csrfMatch) < 2 {
			log.Println("[WebVPN] 未找到CSRF token")
			continue
		}
		csrfToken := csrfMatch[1]

		// 3. 获取验证码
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

		// 4. OCR 识别
		captchaText, err := OCRClassify(captchaData)
		if err != nil || len(captchaText) < 3 {
			log.Printf("[WebVPN] OCR失败或过短: %s, %v", captchaText, err)
			continue
		}
		log.Printf("[WebVPN] 验证码识别: %s", captchaText)

		// 5. 提交登录
		formData := url.Values{
			"utf8":                   {"✓"},
			"authenticity_token":     {csrfToken},
			"user[login]":           {username},
			"user[password]":        {password},
			"user[dymatice_code]":   {"unknown"},
			"user[otp_with_capcha]": {"false"},
			"_rucaptcha":            {captchaText},
			"commit":                {"登录 Login"},
		}

		postReq, _ := http.NewRequest("POST", loginURL, strings.NewReader(formData.Encode()))
		postReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		postReq.Header.Set("Referer", loginURL)
		postReq.Header.Set("Origin", "https://webvpn.synu.edu.cn")
		postReq.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")

		// 不自动重定向
		noRedirectClient := *v.client
		noRedirectClient.CheckRedirect = func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		}
		postResp, err := noRedirectClient.Do(postReq)
		if err != nil {
			log.Printf("[WebVPN] POST失败: %v", err)
			continue
		}
		postBody, _ := io.ReadAll(postResp.Body)
		postResp.Body.Close()

		if postResp.StatusCode == 302 {
			location := postResp.Header.Get("Location")
			if strings.Contains(location, "/users/sign_in") {
				// 重定向回登录页 = 失败
				errMsg := extractWebVPNError(string(postBody))
				if strings.Contains(errMsg, "验证码") {
					log.Printf("[WebVPN] 验证码错误，重试...")
					time.Sleep(300 * time.Millisecond)
					continue
				}
				if errMsg != "" {
					return false, nil, "WebVPN登录失败: " + errMsg
				}
				continue
			}
			// 登录成功，跟随重定向
			if !strings.HasPrefix(location, "http") {
				location = "https://webvpn.synu.edu.cn" + location
			}
			followReq, _ := http.NewRequest("GET", location, nil)
			followReq.Header.Set("User-Agent", "Mozilla/5.0")
			v.client.Do(followReq)
		} else if postResp.StatusCode == 200 {
			errMsg := extractWebVPNError(string(postBody))
			if strings.Contains(errMsg, "验证码") {
				continue
			}
			if errMsg != "" {
				return false, nil, "WebVPN登录失败: " + errMsg
			}
			continue
		}

		// 检查 cookies
		cookieMap := map[string]string{}
		u, _ := url.Parse("https://webvpn.synu.edu.cn")
		for _, c := range v.client.Jar.Cookies(u) {
			cookieMap[c.Name] = c.Value
		}
		log.Printf("[WebVPN] Cookies on webvpn.synu.edu.cn: %v", cookieMap)
		
		// Also check subdomain
		u2, _ := url.Parse("https://jwxt.webvpn.synu.edu.cn")
		for _, c := range v.client.Jar.Cookies(u2) {
			cookieMap[c.Name] = c.Value
			log.Printf("[WebVPN] Subdomain cookie: %s=%s", c.Name, c.Value[:50])
		}
		
		if _, ok := cookieMap["_webvpn_key"]; ok {
			log.Println("[WebVPN] ✅ 登录成功")
			return true, &WebVPNSession{Client: v.client, Cookies: cookieMap}, ""
		}

		log.Println("[WebVPN] 缺少关键cookie，重试...")
		time.Sleep(500 * time.Millisecond)
	}

	return false, nil, "WebVPN登录失败: 多次尝试均未成功，请稍后重试"
}

func extractWebVPNError(html string) string {
	re := regexp.MustCompile(`alert\(["'](.+?)["']\)`)
	m := re.FindStringSubmatch(html)
	if len(m) >= 2 {
		return m[1]
	}
	re2 := regexp.MustCompile(`class="alert[^"]*"[^>]*>([^<]+)`)
	m2 := re2.FindStringSubmatch(html)
	if len(m2) >= 2 {
		return strings.TrimSpace(m2[1])
	}
	return ""
}

// ExtractStudentInfo 从教务系统提取学生信息
func ExtractStudentInfo(session *WebVPNSession, studentID, teachPassword string) (realName, grade, major string) {
	teachURLs := []string{
		"https://jwxt.webvpn.synu.edu.cn/jwglxt",
		"https://jwxt.webvpn.synu.edu.cn/jwglxt",
	}

	for _, teachURL := range teachURLs {
		// 获取教务登录页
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

		// 教务登录（验证码重试）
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

			// 刷新验证码
			for i := 0; i < 2; i++ {
				session.Client.Get(fmt.Sprintf("%s/CheckCode.aspx?rand=%d_%d_%d", actualURL, time.Now().UnixMilli(), attempt, i))
				time.Sleep(150 * time.Millisecond)
			}

			// 获取验证码
			vcResp, err := session.Client.Get(fmt.Sprintf("%s/CheckCode.aspx?rand=%d_%d_f", actualURL, time.Now().UnixMilli(), attempt))
			if err != nil || vcResp.StatusCode != 200 {
				continue
			}
			vcData, _ := io.ReadAll(vcResp.Body)
			vcResp.Body.Close()

			verifyCode, err := OCRClassify(vcData)
			if err != nil || len(verifyCode) < 3 {
				continue
			}

			// 提取表单字段
			vsRe := regexp.MustCompile(`name="__VIEWSTATE" value="([^"]*)"`)
			evRe := regexp.MustCompile(`name="__EVENTVALIDATION" value="([^"]*)"`)
			vs := ""
			ev := ""
			if m := vsRe.FindStringSubmatch(html); len(m) >= 2 {
				vs = m[1]
			}
			if m := evRe.FindStringSubmatch(html); len(m) >= 2 {
				ev = m[1]
			}

			form := url.Values{
				"__VIEWSTATE":      {vs},
				"txtUserName":      {studentID},
				"TextBox2":         {teachPassword},
				"txtSecretCode":    {verifyCode},
				"RadioButtonList1": {"学生"},
				"Button1":          {""},
				"lbLanguage":       {""},
				"hidPdrs":          {""},
				"hidsc":            {""},
			}
			if ev != "" {
				form.Set("__EVENTVALIDATION", ev)
			}

			noRedir := *session.Client
			noRedir.CheckRedirect = func(req *http.Request, via []*http.Request) error {
				return http.ErrUseLastResponse
			}

			loginReq, _ := http.NewRequest("POST", actualURL+"/xtgl/login_slogin.html", strings.NewReader(form.Encode()))
			loginReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			loginResp, err := noRedir.Do(loginReq)
			if err != nil {
				continue
			}
			loginBody, _ := io.ReadAll(loginResp.Body)
			loginResp.Body.Close()

			if loginResp.StatusCode == 302 {
				loc := loginResp.Header.Get("Location")
				if strings.Contains(loc, "xs_main") {
					// 成功！提取姓名
					mainURL := loc
					if !strings.HasPrefix(mainURL, "http") {
						mainURL = actualURL + "/" + strings.TrimLeft(mainURL, "/")
					}
					mainReq, _ := http.NewRequest("GET", mainURL, nil)
					mainReq.Header.Set("Referer", actualURL+"/xtgl/login_slogin.html")
					mainResp, err := session.Client.Do(mainReq)
					if err == nil && mainResp.StatusCode == 200 {
						mainBody, _ := io.ReadAll(mainResp.Body)
						mainResp.Body.Close()
						mainHTML := decodeGB2312(mainBody)

						nameRe := regexp.MustCompile(`id=["']?xhxm["']?[^>]*>([^<]+)</span>`)
						if m := nameRe.FindStringSubmatch(mainHTML); len(m) >= 2 {
							realName = strings.TrimSpace(strings.Replace(m[1], "同学", "", -1))
						}
					}
					return realName, grade, major
				}
			} else if loginResp.StatusCode == 200 {
				alertRe := regexp.MustCompile(`alert\(['"]([^'"]+)['"]\)`)
				if m := alertRe.FindStringSubmatch(string(loginBody)); len(m) >= 2 {
					if strings.Contains(m[1], "验证码") {
						time.Sleep(300 * time.Millisecond)
						continue
					}
					break // 非验证码错误，停止
				}
			}
		}
	}
	return "", "", ""
}

// ══════════════════════════════════════════
// OCR 验证码识别（优先调用 ddddocr HTTP API，回退到 Python 子进程）
// ══════════════════════════════════════════

var (
	ocrHTTPClient = &http.Client{Timeout: 10 * time.Second}
	ocrServiceReady = false
	ocrProcess      *exec.Cmd
)

// startOCRService 在后台启动 ddddocr FastAPI 服务并等待就绪
func startOCRService() {
	ocrPort := "8002"
	if v := os.Getenv("OCR_PORT"); v != "" {
		ocrPort = v
	}

	// 检查是否已有服务在运行
	if resp, err := ocrHTTPClient.Get("http://127.0.0.1:" + ocrPort + "/status"); err == nil {
		resp.Body.Close()
		log.Printf("[OCR] ✓ ddddocr 服务已在端口 %s 运行", ocrPort)
		ocrServiceReady = true
		return
	}

	// 寻找 Python 解释器
	pythonBin := findPython()

	log.Printf("[OCR] 正在启动 ddddocr 服务 (端口 %s)...", ocrPort)

	// 使用内联 Python 脚本启动 FastAPI 服务
	script := fmt.Sprintf(`
import sys, os
sys.path.insert(0, r'%s')
os.environ['DDDDOCR_PORT'] = '%s'
from ddddocr.api.server import run_server
run_server(port=%s)
`, filepath.Join(ProjectRoot, "lib"), ocrPort, ocrPort)

	ocrProcess = exec.Command(pythonBin, "-c", script)
	ocrProcess.Dir = ProjectRoot
	ocrProcess.Stdout = os.Stdout
	ocrProcess.Stderr = os.Stderr

	if err := ocrProcess.Start(); err != nil {
		log.Printf("[OCR] ⚠ ddddocr 服务启动失败: %v", err)
		return
	}

	// 等待服务就绪（最多 30 秒）
	ready := false
	for i := 0; i < 60; i++ {
		time.Sleep(500 * time.Millisecond)
		if resp, err := ocrHTTPClient.Get("http://127.0.0.1:" + ocrPort + "/status"); err == nil {
			resp.Body.Close()
			ready = true
			break
		}
	}

	if ready {
		ocrServiceReady = true
		log.Printf("[OCR] ✓ ddddocr 服务就绪 (端口 %s)", ocrPort)
	} else {
		log.Printf("[OCR] ⚠ ddddocr 服务启动超时，将回退到 Python 子进程")
	}

	// 等待进程结束（异常退出时记日志）
	if err := ocrProcess.Wait(); err != nil {
		log.Printf("[OCR] ddddocr 进程退出: %v", err)
		ocrServiceReady = false
	}
}

func OCRClassify(imageData []byte) (string, error) {
	// ★ 优先使用 HTTP API（ddddocr 服务已在后台运行，模型已预加载）
	if ocrServiceReady {
		result, err := ocrViaHTTP(imageData)
		if err == nil && len(result) >= 3 {
			return result, nil
		}
		log.Printf("[OCR] HTTP API 失败: %v，回退到 Python 子进程", err)
	}

	// 回退：启动 Python 子进程（慢，每次加载模型 ~5s）
	return ocrViaPython(imageData)
}

func ocrViaHTTP(imageData []byte) (string, error) {
	b64 := base64.StdEncoding.EncodeToString(imageData)
	payload := fmt.Sprintf(`{"image":"%s"}`, b64)

	// 使用 OCR_API_URL 环境变量（ddddocr FastAPI 服务地址），
	// 默认 8002 端口避免与 Go 主服务(8000)和日志服务(8001)冲突
	ocrURL := os.Getenv("OCR_API_URL")
	if ocrURL == "" {
		ocrURL = "http://127.0.0.1:8002/ocr"
	}

	resp, err := ocrHTTPClient.Post(
		ocrURL,
		"application/json",
		strings.NewReader(payload),
	)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	var result struct {
		Success bool   `json:"success"`
		Message string `json:"message"`
		Data    struct {
			Text string `json:"text"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return "", err
	}
	if !result.Success {
		return "", fmt.Errorf("OCR API: %s", result.Message)
	}
	// 只保留字母数字
	cleaned := ""
	for _, c := range result.Data.Text {
		if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') {
			cleaned += string(c)
		}
	}
	return strings.ToUpper(cleaned), nil
}

func ocrViaPython(imageData []byte) (string, error) {
	tmpFile := filepath.Join(ProjectRoot, "instance", "_captcha_tmp.png")
	if err := writeFile(tmpFile, imageData); err != nil {
		return "", err
	}

	pythonScript := fmt.Sprintf(`
import sys
sys.path.insert(0, r'%s')
import ddddocr
try:
    ocr = ddddocr.DdddOcr(show_ad=False)
except TypeError:
    ocr = ddddocr.DdddOcr()
with open(r'%s', 'rb') as f:
    data = f.read()
result = ocr.classification(data)
# 只保留字母数字
result = ''.join(c for c in result if c.isalnum()).upper()
print(result, end='')
`, filepath.Join(ProjectRoot, "lib"), tmpFile)

	cmd := exec.Command(findPython(), "-c", pythonScript)
	var out bytes.Buffer
	var stderr bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &stderr
	err := cmd.Run()
	if err != nil {
		return "", fmt.Errorf("OCR failed: %v, stderr: %s", err, stderr.String())
	}
	return strings.TrimSpace(out.String()), nil
}

// findPython 跨平台查找 Python 解释器
// 优先级：PYTHON_BIN 环境变量 > 项目 venv > 系统 python3 > 系统 python
func findPython() string {
	if v := os.Getenv("PYTHON_BIN"); v != "" {
		return v
	}

	// 优先使用项目 venv（跨平台路径）
	if runtime.GOOS == "windows" {
		venvPython := filepath.Join(ProjectRoot, "venv", "Scripts", "python.exe")
		if _, err := os.Stat(venvPython); err == nil {
			return venvPython
		}
	} else {
		// macOS / Linux: venv/bin/python3
		for _, name := range []string{"python3", "python"} {
			venvPython := filepath.Join(ProjectRoot, "venv", "bin", name)
			if _, err := os.Stat(venvPython); err == nil {
				return venvPython
			}
		}
	}

	// 回退到系统 Python（优先 python3）
	if _, err := exec.LookPath("python3"); err == nil {
		return "python3"
	}
	return "python"
}

func writeFile(path string, data []byte) error {
	return os.WriteFile(path, data, 0644)
}
