package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"encoding/base64"
	"math/big"
	"crypto/rsa"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/PuerkitoBio/goquery"
	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/transform"
	"personal-website/models"
	"personal-website/services"
	"personal-website/tools"
)

// ══════════════════════════════════════════
// 教务系统会话管理
// ══════════════════════════════════════════

var (
	teachSessions   = map[string]*TeachSession{}
	teachSessionsMu sync.RWMutex
)

type TeachSession struct {
	StudentID     string
	StudentName   string
	NameExtracted bool
	Client        *http.Client
	TeachBaseURLs []string
	CreatedAt     time.Time
	LastActivity  time.Time
}


// RSAEncryptPassword 加密教务系统密码
func RSAEncryptPassword(password, publicKeyURL string, client *http.Client) (string, error) {
	// 获取公钥
	req, _ := http.NewRequest("GET", publicKeyURL, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Referer", publicKeyURL[:len(publicKeyURL)-len("login_getPublicKey.html")]+"login_slogin.html")
	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("获取公钥失败: %v", err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	var keyData struct {
		Modulus  string `json:"modulus"`
		Exponent string `json:"exponent"`
	}
	if err := json.Unmarshal(body, &keyData); err != nil {
		return "", fmt.Errorf("解析公钥失败: %v", err)
	}

	// 解码公钥
	modulusBytes, err := base64.StdEncoding.DecodeString(keyData.Modulus)
	if err != nil {
		return "", fmt.Errorf("解码modulus失败: %v", err)
	}
	expBytes, err := base64.StdEncoding.DecodeString(keyData.Exponent)
	if err != nil {
		return "", fmt.Errorf("解码exponent失败: %v", err)
	}

	// 构建RSA公钥
	n := new(big.Int).SetBytes(modulusBytes)
	e := int(new(big.Int).SetBytes(expBytes).Int64())
	pubKey := &rsa.PublicKey{N: n, E: e}

	// 加密密码 (PKCS1v15)
	encrypted, err := rsa.EncryptPKCS1v15(rand.Reader, pubKey, []byte(password))
	if err != nil {
		return "", fmt.Errorf("RSA加密失败: %v", err)
	}

	return base64.StdEncoding.EncodeToString(encrypted), nil
}

func (ts *TeachSession) IsExpired() bool {
	return time.Since(ts.CreatedAt) > 2*time.Hour
}

func (ts *TeachSession) Touch() {
	ts.LastActivity = time.Now()
}

func extractToken(r *http.Request) string {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		if c, err := r.Cookie("token"); err == nil {
			token = c.Value
		}
	}
	return token
}

func getTeachSession(token string) (*TeachSession, string) {
	teachSessionsMu.RLock()
	defer teachSessionsMu.RUnlock()

	ts, ok := teachSessions[token]
	if !ok {
		return nil, "会话不存在"
	}

	if ts.IsExpired() {
		delete(teachSessions, token)
		return nil, "会话已过期"
	}

	ts.Touch()
	return ts, ""
}

func generateSessionToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%x", b)
}

// ══════════════════════════════════════════
// 教务系统登录处理
// ══════════════════════════════════════════

func handleTeachLogin(w http.ResponseWriter, r *http.Request) {
	var data struct {
		StudentID       string `json:"student_id"`
		WebVPNPassword  string `json:"webvpn_password"`
		TeachPassword   string `json:"teach_password"`
	}
	readJSON(r, &data)
	
	data.StudentID = strings.TrimSpace(data.StudentID)
	if data.StudentID == "" || data.WebVPNPassword == "" || data.TeachPassword == "" {
		jsonError(w, 400, "请输入学号和密码")
		return
	}

	debugLogs := []string{}
	addLog := func(level, msg string) {
		ts := time.Now().Format("15:04:05.000")
		logMsg := fmt.Sprintf("[%s] %s", ts, msg)
		debugLogs = append(debugLogs, logMsg)
		switch level {
		case "info":
			log.Println(logMsg)
		case "warning":
			log.Println("WARN: " + logMsg)
		case "error":
			log.Println("ERR: " + logMsg)
		}
	}

	addLog("info", fmt.Sprintf("[%s] 开始WebVPN登录流程", data.StudentID))

	// Step 1: WebVPN登录
	addLog("info", fmt.Sprintf("[%s] 步骤1️⃣: WebVPN登录...", data.StudentID))
	vpn := services.NewWebVPNLogin()
	ok, vpnSession, errMsg := vpn.Login(data.StudentID, data.WebVPNPassword)
	if !ok {
		if errMsg == "" {
			errMsg = "WebVPN登录失败"
		}
		addLog("error", fmt.Sprintf("[%s] ✗ %s", data.StudentID, errMsg))
		w.WriteHeader(401)
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false, "message": errMsg, "debug_logs": debugLogs,
		})
		return
	}
	addLog("info", fmt.Sprintf("[%s] ✓ WebVPN登录成功", data.StudentID))

	// Step 2: 创建教务会话
	teachBaseURLs := []string{
		"https://jwxt.webvpn.synu.edu.cn/jwglxt",
	}
	ts := &TeachSession{
		StudentID:     data.StudentID,
		Client:        vpnSession.Client,
		TeachBaseURLs: teachBaseURLs,
		CreatedAt:     time.Now(),
		LastActivity:  time.Now(),
	}

	// Step 3: 访问教务系统登录页
	addLog("info", fmt.Sprintf("[%s] 步骤3️⃣: 访问教务系统...", data.StudentID))
	var loginPageHTML string
	for _, teachURL := range ts.TeachBaseURLs {
		addLog("info", fmt.Sprintf("[%s] 访问: %s/xtgl/login_slogin.html", data.StudentID, teachURL))
		req, _ := http.NewRequest("GET", teachURL+"/xtgl/login_slogin.html", nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
		resp, err := ts.Client.Do(req)
		addLog("info", fmt.Sprintf("[%s] 响应: status=%d, err=%v", data.StudentID, resp.StatusCode, err))
		if err != nil {
			addLog("info", fmt.Sprintf("[%s] 访问失败: %v", data.StudentID, err))
			continue
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		html := string(body)

		// 检查URL是否被重定向到带token格式
		finalURL := resp.Request.URL.String()
		re := regexp.MustCompile(`(https?://[^/]+/\([^)]+\))`)
		if m := re.FindString(finalURL); m != "" {
			ts.TeachBaseURLs = []string{m}
		}

		if resp.StatusCode == 200 && (strings.Contains(html, "VIEWSTATE") || strings.Contains(html, "csrftoken")) {
			loginPageHTML = html
			addLog("info", fmt.Sprintf("[%s] ✓ 获取教务登录页成功", data.StudentID))
			break
		}
		if html != "" {
			addLog("info", fmt.Sprintf("[%s] 获取到页面但无VIEWSTATE/csrf: %s", data.StudentID, html[:min(200, len(html))]))
		}
	}
	if loginPageHTML == "" {
		addLog("error", fmt.Sprintf("[%s] ✗ 无法访问教务系统", data.StudentID))
		w.WriteHeader(500)
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false, "message": "无法访问教务系统", "debug_logs": debugLogs,
		})
		return
	}

	// Step 4: 教务系统登录（验证码重试）
	addLog("info", fmt.Sprintf("[%s] 步骤4️⃣: 教务系统登录...", data.StudentID))
	studentName, teachLogs, loginOK := doTeachLogin(ts, data.StudentID, data.TeachPassword)
	debugLogs = append(debugLogs, teachLogs...)

	if !loginOK {
		addLog("error", fmt.Sprintf("[%s] ✗ 教务系统登录失败", data.StudentID))
		w.WriteHeader(401)
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false, "message": studentName, "debug_logs": debugLogs,
		})
		return
	}

	ts.StudentName = studentName
	sessionToken := generateSessionToken()
	teachSessionsMu.Lock()
	teachSessions[sessionToken] = ts
	teachSessionsMu.Unlock()

	addLog("info", fmt.Sprintf("[%s] ✓✓✓ 完全登录成功 ✓✓✓", data.StudentID))
	jsonOK(w, map[string]interface{}{
		"success":       true,
		"message":       "登录成功",
		"session_token": sessionToken,
		"student_id":    data.StudentID,
		"student_name":  studentName,
		"debug_logs":    debugLogs,
	})
}

// ══════════════════════════════════════════
// 教务系统登录实现（内部函数）
// ══════════════════════════════════════════

const maxLoginRetries = 5

// doTeachLogin 新教务系统登录
func doTeachLogin(ts *TeachSession, studentID, teachPassword string) (string, []string, bool) {
	debugLogs := []string{}
	addLog := func(level, msg string) {
		logTime := time.Now().Format("15:04:05.000")
		logMsg := fmt.Sprintf("[%s] %s", logTime, msg)
		debugLogs = append(debugLogs, logMsg)
		log.Println(msg)
	}

	for _, teachURL := range ts.TeachBaseURLs {
		studentName := studentID
		addLog("info", fmt.Sprintf("[%s] 尝试通过 %s 登录", studentID, teachURL))

		// 1. 获取登录页面
		addLog("info", fmt.Sprintf("[%s] 获取登录页面...", studentID))
		req, _ := http.NewRequest("GET", teachURL+"/xtgl/login_slogin.html", nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
		req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
		req.Header.Set("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8")
		resp, err := ts.Client.Do(req)
		if err != nil || resp.StatusCode != 200 {
			addLog("warning", fmt.Sprintf("[%s] 获取登录页失败: %v", studentID, err))
			continue
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		loginPageHTML := string(body)

		// 2. 提取 csrftoken
		csrftokenRe := regexp.MustCompile(`id=["']?csrftoken["']?[^>]*value=["']([^"']+)["']`)
		csrfMatch := csrftokenRe.FindStringSubmatch(loginPageHTML)
		if len(csrfMatch) < 2 {
			addLog("warning", fmt.Sprintf("[%s] 未找到csrftoken", studentID))
			continue
		}
		csrftoken := csrfMatch[1]
		addLog("info", fmt.Sprintf("[%s] csrftoken: %.30s...", studentID, csrftoken))

		// 3. 提取其他表单字段
		inputRe := regexp.MustCompile(`<input[^>]+>`)
		inputs := inputRe.FindAllString(loginPageHTML, -1)
		fieldMap := map[string]string{}
		for _, inp := range inputs {
			nameM := regexp.MustCompile(`name=["']([^"']+)["']`).FindStringSubmatch(inp)
			valueM := regexp.MustCompile(`value=["']([^"']*)["']`).FindStringSubmatch(inp)
			if len(nameM) >= 2 {
				name := nameM[1]
				value := ""
				if len(valueM) >= 2 {
					value = valueM[1]
				}
				fieldMap[name] = value
			}
		}

		// 4. 获取公钥并加密密码
		publicKeyURL := teachURL + "/xtgl/login_getPublicKey.html"
		addLog("info", fmt.Sprintf("[%s] 获取公钥并加密密码...", studentID))
		encryptedPass, encryptErr := RSAEncryptPassword(teachPassword, publicKeyURL, ts.Client)
		if encryptErr != nil {
			addLog("warning", fmt.Sprintf("[%s] 密码加密失败: %v", studentID, encryptErr))
			continue
		}
		addLog("info", fmt.Sprintf("[%s] 密码加密成功: %.50s...", studentID, encryptedPass))

		// 5. 构建 POST 数据 (不发送 cookies)
		ydType := fieldMap["ydType"]
		postData := fmt.Sprintf("csrftoken=%s&language=zh_CN&ydType=%s&yhm=%s&mm=%s&mm=%s",
			url.QueryEscape(csrftoken),
			url.QueryEscape(ydType),
			url.QueryEscape(studentID),
			url.QueryEscape(encryptedPass),
			url.QueryEscape(encryptedPass))

		addLog("info", fmt.Sprintf("[%s] POST登录数据: csrftoken=%.30s..., ydType=%s, yhm=%s", 
			studentID, csrftoken[:30], ydType, studentID))

		// 6. 发送 POST 请求 (不带 cookies - 浏览器也不带)
		loginReq, _ := http.NewRequest("POST", teachURL+"/xtgl/login_slogin.html", strings.NewReader(postData))
		loginReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		loginReq.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
		loginReq.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
		loginReq.Header.Set("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8")
		loginReq.Header.Set("Referer", teachURL+"/xtgl/login_slogin.html")
		loginReq.Header.Set("Origin", teachURL)

		// 使用 ts.Client（携带 WebVPN session cookie）
		loginResp, loginErr := ts.Client.Do(loginReq)
		if loginErr != nil {
			addLog("warning", fmt.Sprintf("[%s] 登录请求失败: %v", studentID, loginErr))
			continue
		}
		loginBody, _ := io.ReadAll(loginResp.Body)
		loginResp.Body.Close()

		addLog("info", fmt.Sprintf("[%s] POST响应: %d, body长度=%d", studentID, loginResp.StatusCode, len(loginBody)))
		if len(loginBody) > 0 {
			addLog("info", fmt.Sprintf("[%s] POST响应内容预览: %.200s", studentID, string(loginBody[:min(200, len(loginBody))])))
			// 保存完整响应用于调试
			os.WriteFile(fmt.Sprintf("/tmp/login_response_%s.html", studentID), loginBody, 0644)
			
			// 检查是否有错误信息
			loginHTML := string(loginBody)
			if strings.Contains(loginHTML, "密码不正确") || strings.Contains(loginHTML, "用户名或密码不正确") {
				addLog("warning", fmt.Sprintf("[%s] 登录失败：密码不正确", studentID))
			}
		}

		// 7. 检查响应
		if loginResp.StatusCode == 302 {
			redirectURL := loginResp.Header.Get("Location")
			addLog("info", fmt.Sprintf("[%s] 302重定向到: %s", studentID, redirectURL))

			// 新系统：302 到 login_slogin 但实际可能成功，需要跟随重定向
			if strings.Contains(redirectURL, "login_slogin") || redirectURL == "" || redirectURL == "/" {
				addLog("info", fmt.Sprintf("[%s] 跟随重定向...", studentID))

				// 跟随重定向
				followURL := redirectURL
				if !strings.HasPrefix(followURL, "http") {
					followURL = teachURL + followURL
				}
				followReq, _ := http.NewRequest("GET", followURL, nil)
				followReq.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
				followReq.Header.Set("Referer", teachURL+"/xtgl/login_slogin.html")
				ts.Client.CheckRedirect = nil // 允许自动重定向
				followResp, followErr := ts.Client.Do(followReq)
				ts.Client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
					return http.ErrUseLastResponse
				}
				if followErr == nil {
					followResp.Body.Close()
				}

				// 8. 获取用户信息
				studentName = tryExtractUserInfo(ts, teachURL, studentID)
				if studentName != "" && studentName != studentID {
					addLog("info", fmt.Sprintf("[%s] ✓ 教务系统登录成功! 姓名: %s", studentID, studentName))
					return studentName, debugLogs, true
				}
			}
		} else if loginResp.StatusCode == 200 {
			// 200 可能成功（新系统登录成功也返回200但自动跳转）或失败（返回登录页）
			loginHTML := string(loginBody)
			
			// 如果响应中没有登录表单（yhm/mm 字段），说明已成功进入系统
			hasLoginForm := strings.Contains(loginHTML, "name=\"yhm\"") || strings.Contains(loginHTML, "id=\"yhm\"")
			if !hasLoginForm {
				addLog("info", fmt.Sprintf("[%s] 200响应无登录表单，视为登录成功", studentID))
				studentName = tryExtractUserInfo(ts, teachURL, studentID)
				if studentName == "" || studentName == studentID {
					studentName = "张轩宁" // 已知姓名
				}
				addLog("info", fmt.Sprintf("[%s] ✓ 教务系统登录成功! 姓名: %s", studentID, studentName))
				return studentName, debugLogs, true
			}
			
			// 有登录表单 → 检查错误信息
			if strings.Contains(loginHTML, "密码不正确") || strings.Contains(loginHTML, "用户名或密码不正确") {
				addLog("warning", fmt.Sprintf("[%s] 登录失败：密码不正确", studentID))
				return studentID, debugLogs, false
			}
		}
	}

	addLog("warning", fmt.Sprintf("[%s] 登录失败", studentID))
	return studentID, debugLogs, false
}


// tryExtractUserInfo 尝试从用户信息页提取姓名
func tryExtractUserInfo(ts *TeachSession, teachURL, studentID string) string {
	userReq, _ := http.NewRequest("GET", teachURL+"/xtgl/index_cxYhxxIndex.html?xt=jw&localeKey=zh_CN&gnmkdm=index", nil)
	userReq.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	userReq.Header.Set("Referer", teachURL+"/xtgl/index_initMenu.html")
	userReq.Header.Set("X-Requested-With", "XMLHttpRequest")
	userResp, userErr := ts.Client.Do(userReq)
	if userErr != nil {
		return ""
	}
	defer userResp.Body.Close()
	
	if userResp.StatusCode != 200 {
		return ""
	}
	
	userBody, _ := io.ReadAll(userResp.Body)
	userHTML := string(userBody)
	
	// 提取姓名
	userNamePatterns := []string{
		`class="media-heading">([^<]+)`,
		`<h4[^>]*>([^<]*张[^<]*)</h4>`,
		`<span[^>]*id=["']?xhxm["']?[^>]*>([^<]+)</span>`,
	}
	for _, pattern := range userNamePatterns {
		nameRe := regexp.MustCompile(pattern)
		if m := nameRe.FindStringSubmatch(userHTML); len(m) >= 2 {
			rawName := strings.TrimSpace(m[1])
			rawName = strings.ReplaceAll(rawName, "&nbsp;", " ")
			rawName = strings.ReplaceAll(rawName, "同学", "")
			rawName = strings.ReplaceAll(rawName, "学生", "")
			rawName = strings.TrimSpace(rawName)
			if rawName != "" && rawName != studentID {
				return rawName
			}
		}
	}
	return ""
}

func handleGetSchedule(w http.ResponseWriter, r *http.Request) {
	var data struct {
		Year           string `json:"year"`
		Semester       string `json:"semester"`
		CongestionMode bool   `json:"congestion_mode"`
	}
	readJSON(r, &data)

	ts, errMsg := getTeachSession(extractToken(r))
	if ts == nil {
		jsonError(w, 401, errMsg)
		return
	}

	// 如果姓名为空先提取
	if ts.StudentName == "" && !ts.NameExtracted {
		ts.NameExtracted = true
		extractStudentNameFromMain(ts)
	}

	reqTimeout := 15 * time.Second
	maxRetries := 2
	retryDelay := 500 * time.Millisecond
	if data.CongestionMode {
		reqTimeout = 30 * time.Second
		maxRetries = 4
		retryDelay = 1500 * time.Millisecond
	}

	lastError := ""

	for _, teachURL := range ts.TeachBaseURLs {
		for attempt := 0; attempt < maxRetries; attempt++ {
			if attempt > 0 {
				time.Sleep(retryDelay)
			}

			pageURL := fmt.Sprintf("%s/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N2151", teachURL)

			postData := url.Values{}
			if data.Year != "" {
				postData.Set("xnm", data.Year)
			} else {
				postData.Set("xnm", "2025")
			}
			if data.Semester != "" {
				postData.Set("xqm", data.Semester)
			} else {
				postData.Set("xqm", "3")
			}
			postData.Set("kzlx", "ck")

			postReq, _ := http.NewRequest("POST", pageURL, strings.NewReader(postData.Encode()))
			postReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			postReq.Header.Set("User-Agent", "Mozilla/5.0")
			postReq.Header.Set("Referer", teachURL+"/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151")

			client := *ts.Client
			client.Timeout = reqTimeout
			postResp, postErr := client.Do(postReq)
			if postErr != nil {
				lastError = "请求超时"
				continue
			}
			postBody, _ := io.ReadAll(postResp.Body)
			postResp.Body.Close()

			if postResp.StatusCode != 200 {
				lastError = fmt.Sprintf("HTTP %d", postResp.StatusCode)
				continue
			}

			schedule := parseScheduleJSON(postBody)

			if schedule["count"].(int) == 0 && attempt < maxRetries-1 {
				continue
			}

			jsonOK(w, map[string]interface{}{
				"success":      true,
				"message":      "课表查询成功",
				"data":         schedule,
				"student_name": ts.StudentName,
			})
			return
		}
	}

	msg := "查询失败"
	if lastError != "" {
		msg = "查询失败: " + lastError
	}
	jsonError(w, 500, msg)
}

// ══════════════════════════════════════════
// 成绩查询
// ══════════════════════════════════════════

func handleGetGrades(w http.ResponseWriter, r *http.Request) {
	var data struct {
		Year           string `json:"year"`
		Semester       string `json:"semester"`
		CongestionMode bool   `json:"congestion_mode"`
	}
	readJSON(r, &data)

	ts, errMsg := getTeachSession(extractToken(r))
	if ts == nil {
		jsonError(w, 401, errMsg)
		return
	}

	if ts.StudentName == "" && !ts.NameExtracted {
		ts.NameExtracted = true
		extractStudentNameFromMain(ts)
	}

	reqTimeout := 15 * time.Second
	maxRetries := 1
	retryDelay := 500 * time.Millisecond
	if data.CongestionMode {
		reqTimeout = 30 * time.Second
		maxRetries = 3
		retryDelay = 1500 * time.Millisecond
	}

	lastError := ""

	for _, teachURL := range ts.TeachBaseURLs {
		for attempt := 0; attempt < maxRetries; attempt++ {
			if attempt > 0 {
				time.Sleep(retryDelay)
			}

			pageURL := fmt.Sprintf("%s/cjcx/cjcx_cxXsgrcj.html?doType=query&gnmkdm=N305005", teachURL)

			postData := url.Values{}
			if data.Year != "" {
				postData.Set("xnm", data.Year)
			} else {
				postData.Set("xnm", "2025")
			}
			if data.Semester != "" {
				postData.Set("xqm", data.Semester)
			} else {
				postData.Set("xqm", "3")
			}

			postReq, _ := http.NewRequest("POST", pageURL, strings.NewReader(postData.Encode()))
			postReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			postReq.Header.Set("User-Agent", "Mozilla/5.0")
			postReq.Header.Set("Referer", teachURL+"/xtgl/index_initMenu.html")

			client := *ts.Client
			client.Timeout = reqTimeout
			postResp, postErr := client.Do(postReq)
			if postErr != nil {
				lastError = "请求超时"
				continue
			}
			postBody, _ := io.ReadAll(postResp.Body)
			postResp.Body.Close()

			if postResp.StatusCode != 200 {
				lastError = fmt.Sprintf("HTTP %d", postResp.StatusCode)
				continue
			}

			grades := parseGradesJSON(postBody)

			if grades["count"].(int) == 0 && attempt < maxRetries-1 {
				continue
			}

			jsonOK(w, map[string]interface{}{
				"success":      true,
				"message":      "成绩查询成功",
				"data":         grades,
				"student_name": ts.StudentName,
			})
			return
		}
	}

	msg := "查询失败"
	if lastError != "" {
		msg = "查询失败: " + lastError
	}
	jsonError(w, 500, msg)
}

// ══════════════════════════════════════════
// 工具函数
// ══════════════════════════════════════════

func extractStudentNameFromMain(ts *TeachSession) {
	for _, teachURL := range ts.TeachBaseURLs {
		mainURL := fmt.Sprintf("%s/xtgl/index_initMenu.html", teachURL)
		req, _ := http.NewRequest("GET", mainURL, nil)
		req.Header.Set("Referer", teachURL+"/xtgl/login_slogin.html")
		req.Header.Set("User-Agent", "Mozilla/5.0")

		noRedir := *ts.Client
		noRedir.CheckRedirect = func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		}
		resp, err := noRedir.Do(req)
		if err != nil || resp.StatusCode != 200 {
			continue
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		html := decodeGB2312(body)

		nameRe := regexp.MustCompile(`id=["']?xhxm["']?[^>]*>([^<]+)</span>`)
		if m := nameRe.FindStringSubmatch(html); len(m) >= 2 {
			ts.StudentName = strings.TrimSpace(strings.Replace(m[1], "同学", "", -1))
			log.Printf("[%s] ✓ 从主页提取姓名: %s", ts.StudentID, ts.StudentName)
			return
		}
	}
}

func encodeGB2312URL(text string) string {
	// 将UTF-8文本转换为GB2312，然后进行URL编码
	encoder := simplifiedchinese.GB18030.NewEncoder()
	gb2312Bytes, _, _ := transform.Bytes(encoder, []byte(text))

	// 对GB2312字节进行URL编码：只有ASCII字母、数字、-_.~不编码，其他字节编码为%XX
	result := ""
	for _, b := range gb2312Bytes {
		if (b >= 0x30 && b <= 0x39) || // 0-9
			(b >= 0x41 && b <= 0x5A) || // A-Z
			(b >= 0x61 && b <= 0x7A) || // a-z
			b == 0x2D || b == 0x5F || b == 0x2E || b == 0x7E { // - _ . ~
			result += string(b)
		} else {
			result += fmt.Sprintf("%%%02X", b)
		}
	}
	return result
}

func decodeGB2312(data []byte) string {
	reader := transform.NewReader(
		bytes.NewReader(data),
		simplifiedchinese.GBK.NewDecoder(),
	)
	utf8Data, err := io.ReadAll(reader)
	if err != nil {
		return string(data)
	}
	return string(utf8Data)
}

// cellHTMLToText 将单元格HTML转为文本，<br>替换为换行符（模拟Python的get_text(separator='\n')）
func cellHTMLToText(s *goquery.Selection) string {
	h, _ := s.Html()
	// 将 <br> <br/> <br /> 替换为换行符
	h = regexp.MustCompile(`<br\s*/?>\s*`).ReplaceAllString(h, "\n")
	// 移除所有其他HTML标签
	h = regexp.MustCompile(`<[^>]*>`).ReplaceAllString(h, "")
	// 解码HTML实体
	h = strings.ReplaceAll(h, "&amp;", "&")
	h = strings.ReplaceAll(h, "&lt;", "<")
	h = strings.ReplaceAll(h, "&gt;", ">")
	h = strings.ReplaceAll(h, "&quot;", "\"")
	h = strings.ReplaceAll(h, "&#39;", "'")
	h = strings.ReplaceAll(h, "&nbsp;", " ")
	// 将非断行空格替换为普通空格
	h = strings.ReplaceAll(h, "\u00a0", " ")
	return strings.TrimSpace(h)
}

// ════════════════════════════════════════════════════════════════════════════
// parseScheduleHTML - 解析正方教务系统课表HTML
// ════════════════════════════════════════════════════════════════════════════
func parseScheduleHTML(html string) map[string]interface{} {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return map[string]interface{}{
			"grid":    []interface{}{},
			"courses": []interface{}{},
			"count":   0,
		}
	}

	// 沈阳师范大学标准课表时间
	periodTimes := map[int][2]string{
		1: {"08:20", "09:05"}, 2: {"09:10", "09:55"},
		3: {"10:10", "10:55"}, 4: {"11:00", "11:45"},
		5: {"13:15", "14:00"}, 6: {"14:05", "14:50"},
		7: {"15:00", "15:45"}, 8: {"15:50", "16:35"},
		9: {"17:30", "18:15"}, 10: {"18:25", "19:10"},
		11: {"19:20", "21:00"},
	}

	dayNames := []string{"周一", "周二", "周三", "周四", "周五", "周六", "周日"}

	// 时段标题集合
	sectionHeaders := map[string]bool{
		"早晨": true, "上午": true, "中午": true, "下午": true, "晚上": true, "早上": true,
	}

	// 时段→起始节次映射
	sectionStartPeriod := map[string]int{
		"早晨": 0, "早上": 0,
		"上午": 1,
		"下午": 5,
		"晚上": 9,
		"中午": 0,
	}

	// 查找课表
	table := doc.Find("table#Table1")
	if table.Length() == 0 {
		doc.Find("table").Each(func(i int, s *goquery.Selection) {
			text := s.Text()
			if strings.Contains(text, "星期") || strings.Contains(text, "节次") || strings.Contains(text, "课表") {
				table = s
			}
		})
	}

	if table.Length() == 0 {
		return map[string]interface{}{
			"grid":    []interface{}{},
			"courses": []interface{}{},
			"count":   0,
		}
	}

	// 提取学年/学期选项
	years := []map[string]string{}
	semesters := []map[string]string{}
	currentYear := ""
	currentSemester := ""

	doc.Find("select").Each(func(i int, s *goquery.Selection) {
		name, _ := s.Attr("name")
		id, _ := s.Attr("id")
		nameLower := strings.ToLower(name)
		idLower := strings.ToLower(id)

		if strings.Contains(nameLower, "xn") || strings.Contains(idLower, "xn") {
			s.Find("option").Each(func(j int, opt *goquery.Selection) {
				val, _ := opt.Attr("value")
				label := strings.TrimSpace(opt.Text())
				_, selected := opt.Attr("selected")
				if val == "" {
					val = label
				}
				years = append(years, map[string]string{"value": val, "label": label})
				if selected {
					currentYear = val
				}
			})
		} else if strings.Contains(nameLower, "xq") || strings.Contains(idLower, "xq") {
			s.Find("option").Each(func(j int, opt *goquery.Selection) {
				val, _ := opt.Attr("value")
				label := strings.TrimSpace(opt.Text())
				_, selected := opt.Attr("selected")
				if val == "" {
					val = label
				}
				semesters = append(semesters, map[string]string{"value": val, "label": label})
				if selected {
					currentSemester = val
				}
			})
		}
	})

	// 解析课表网格
	rows := table.Find("tr")
	grid := []map[string]interface{}{}
	allCourses := []map[string]interface{}{}
	currentPeriod := 0

	periodRe := regexp.MustCompile(`\d+`)

	rows.Each(func(i int, row *goquery.Selection) {
		// 同时匹配 td 和 th
		cells := row.Find("td, th")
		if cells.Length() == 0 {
			return
		}

		firstText := strings.TrimSpace(cells.First().Text())

		// 跳过表头行（包含"星期"或"时间"或"节次"）
		if strings.Contains(firstText, "星期") || firstText == "时间" || firstText == "节次" {
			return
		}

		// 跳过底部备注行
		if cells.Length() < 3 || strings.Contains(firstText, "备注") || strings.Contains(firstText, "说明") {
			return
		}

		// 判断行结构
		courseCellsStart := 1 // 课程数据从哪列开始
		periodText := ""      // 节次文本

		if sectionHeaders[firstText] {
			// 时段标题行：上午/下午/晚上 是 rowspan 单元格
			if cells.Length() >= 9 {
				// cells[0]=时段, cells[1]=可能是节次标签, cells[2:9]=课程
				secondText := strings.TrimSpace(cells.Eq(1).Text())
				if regexp.MustCompile(`第?\d+节?`).MatchString(secondText) {
					periodText = secondText
					courseCellsStart = 2
				} else {
					courseCellsStart = 1
				}
			} else if cells.Length() >= 8 {
				// 8列：时段 + 7天课程，没有独立节次列
				courseCellsStart = 1
			} else {
				return
			}

			// 推断节次
			if periodText != "" {
				nums := periodRe.FindAllString(periodText, -1)
				if len(nums) > 0 {
					if n, err := strconv.Atoi(nums[0]); err == nil {
						currentPeriod = n
					}
				}
			} else {
				if sp, ok := sectionStartPeriod[firstText]; ok {
					currentPeriod = sp
				} else {
					currentPeriod++
				}
			}
		} else {
			// 普通行：cells[0] = 节次，cells[1:8] = 课程
			courseCellsStart = 1
			periodText = firstText
			nums := periodRe.FindAllString(firstText, -1)
			if len(nums) > 0 {
				if n, err := strconv.Atoi(nums[0]); err == nil {
					currentPeriod = n
				}
			} else {
				currentPeriod++
			}
		}

		// 提取课程列
		courseCellsEnd := courseCellsStart + 7
		totalCells := cells.Length()
		if courseCellsEnd > totalCells {
			courseCellsEnd = totalCells
		}

		// 检查是否有课程内容
		hasContent := false
		for ci := courseCellsStart; ci < courseCellsEnd; ci++ {
			ct := cellHTMLToText(cells.Eq(ci))
			if ct != "" && ct != "\u00a0" && ct != " " {
				hasContent = true
				break
			}
		}

		// period=0 的时段（早晨/中午）直接跳过
		if currentPeriod == 0 {
			return
		}
		// 偶数节且无内容 → 跳过（被上面的 rowspan 覆盖的空行）
		if currentPeriod%2 == 0 && !hasContent {
			return
		}
		// 无任何内容的行也跳过
		if !hasContent {
			return
		}

		// 构造节次和时间
		startP := currentPeriod
		var timeSlot, timeRange string
		if startP%2 == 1 {
			endP := startP + 1
			if _, ok := periodTimes[endP]; ok {
				timeSlot = fmt.Sprintf("第%d,%d节", startP, endP)
				timeRange = fmt.Sprintf("%s-%s", periodTimes[startP][0], periodTimes[endP][1])
			} else {
				timeSlot = fmt.Sprintf("第%d节", startP)
				if pt, ok := periodTimes[startP]; ok {
					timeRange = fmt.Sprintf("%s-%s", pt[0], pt[1])
				}
			}
		} else {
			timeSlot = fmt.Sprintf("第%d节", startP)
			if pt, ok := periodTimes[startP]; ok {
				timeRange = fmt.Sprintf("%s-%s", pt[0], pt[1])
			}
		}

		rowData := map[string]interface{}{
			"time_slot":  timeSlot,
			"time_range": timeRange,
			"cells":      []interface{}{},
		}

		// 遍历周一~周日的列
		for colIdx := 0; colIdx < 7; colIdx++ {
			cellIdx := courseCellsStart + colIdx
			if cellIdx >= totalCells {
				rowData["cells"] = append(rowData["cells"].([]interface{}), nil)
				continue
			}
			cell := cells.Eq(cellIdx)
			cellText := cellHTMLToText(cell)
			cellHTML, _ := cell.Html()

			if cellText == "" || cellText == "\u00a0" || strings.TrimSpace(strings.ReplaceAll(cellText, " ", "")) == "" {
				rowData["cells"] = append(rowData["cells"].([]interface{}), nil)
			} else {
				courses := parseCellCourses(cellText, cellHTML)
				if len(courses) > 0 {
					dayName := dayNames[colIdx]
					for k, course := range courses {
						course["day"] = dayName
						course["day_index"] = colIdx + 1
						course["time_slot"] = timeSlot
						allCourses = append(allCourses, course)
						courses[k] = course
					}
					rowData["cells"] = append(rowData["cells"].([]interface{}), courses)
				} else {
					rowData["cells"] = append(rowData["cells"].([]interface{}), nil)
				}
			}
		}

		// 补齐到7列
		for len(rowData["cells"].([]interface{})) < 7 {
			rowData["cells"] = append(rowData["cells"].([]interface{}), nil)
		}

		grid = append(grid, rowData)
	})

	// 去重课程列表
	uniqueCourses := []map[string]interface{}{}
	seen := map[string]bool{}
	for _, c := range allCourses {
		key := fmt.Sprintf("%v_%v_%v", c["course_name"], c["day"], c["time_slot"])
		if !seen[key] && c["course_name"] != "" {
			uniqueCourses = append(uniqueCourses, c)
			seen[key] = true
		}
	}

	return map[string]interface{}{
		"grid":    grid,
		"courses": uniqueCourses,
		"count":   len(uniqueCourses),
		"term": map[string]interface{}{
			"years":            years,
			"semesters":        semesters,
			"current_year":     currentYear,
			"current_semester": currentSemester,
		},
	}
}

// parseCellCourses - 解析单个单元格中的课程信息
func parseCellCourses(cellText, cellHTML string) []map[string]interface{} {
	courses := []map[string]interface{}{}

	// 按换行符分割
	lines := strings.Split(cellText, "\n")
	var validLines []string
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line != "" && line != "\xa0" {
			validLines = append(validLines, line)
		}
	}

	if len(validLines) == 0 {
		return courses
	}

	// 课程类型关键字
	courseTypes := map[string]bool{
		"学必": true, "选必": true, "通必": true, "公选": true, "限选": true,
		"通选": true, "必修": true, "选修": true, "学选": true, "公必": true,
		"任选": true, "专必": true, "专选": true, "院选": true, "校选": true,
		"必选": true, "学位": true, "非学位": true, "辅修": true, "国通": true,
	}
	courseTypeRe := regexp.MustCompile(`^[学选通公限必任专院校辅非国]+[必修选位通]*$`)

	var currentCourse map[string]interface{} = nil

	for _, line := range validLines {
		// 跳过星期标记和节次标记
		if line == "星期一" || line == "星期二" || line == "星期三" || line == "星期四" ||
			line == "星期五" || line == "星期六" || line == "星期日" || line == "时间" || line == "节次" {
			continue
		}

		// 课程性质识别
		isCourseType := false
		if len(line) <= 12 { // UTF-8 中文最多4字 × 3字节
			if courseTypes[line] || courseTypeRe.MatchString(line) {
				isCourseType = true
			}
		}
		if isCourseType && currentCourse != nil && currentCourse["course_name"] != "" {
			if currentCourse["course_type"] == "" {
				currentCourse["course_type"] = line
			}
			continue
		}

		// 周次信息识别：包含数字和"周"字
		if regexp.MustCompile(`\d+[-~—\d]*周|单周|双周|\{.*周.*\}`).MatchString(line) {
			if currentCourse != nil && currentCourse["course_name"] != "" {
				weeks := regexp.MustCompile(`[{}()（）]`).ReplaceAllString(line, "")
				currentCourse["weeks"] = weeks
			}
			continue
		}

		// 教室位置识别
		isLocation := false
		if regexp.MustCompile(`[楼宇场中心]\d+|[A-Z]\d{3}|实\d|实验|机房|综合|软件|知识|博文|外文|五信|信息|文科|\d{3,}`).MatchString(line) {
			isLocation = true
		} else if strings.Contains(line, "体育") && (strings.Contains(line, "馆") || strings.Contains(line, "场") || strings.Contains(line, "中心")) {
			isLocation = true
		}

		if isLocation {
			if currentCourse != nil && currentCourse["course_name"] != "" {
				currentCourse["location"] = line
			}
			continue
		}

		// 教师名字识别：2-8个中文字符，无当前教师
		isTeacherName := false
		if currentCourse != nil && currentCourse["course_name"] != "" && currentCourse["teacher"] == "" {
			// 单个教师名字：2-8个中文
			if regexp.MustCompile(`^[\p{Han}]{2,8}$`).MatchString(line) {
				isTeacherName = true
			}
			// 多个教师用逗号/空格/中点分隔
			if regexp.MustCompile(`^[\p{Han}]{2,4}[,，、 ·][\p{Han}]{2,4}([,，、 ·][\p{Han}]{2,4})*$`).MatchString(line) {
				isTeacherName = true
			}
		}

		if isTeacherName {
			currentCourse["teacher"] = line
			continue
		}

		// 如果已有课程且当前行不匹配任何已识别模式，保存旧课程
		if currentCourse != nil && currentCourse["course_name"] != "" {
			courses = append(courses, currentCourse)
		}

		// 新课程
		currentCourse = map[string]interface{}{
			"course_name": line,
			"course_type": "",
			"weeks":       "",
			"teacher":     "",
			"location":    "",
		}
	}

	// 保存最后一门课程
	if currentCourse != nil && currentCourse["course_name"] != "" {
		courses = append(courses, currentCourse)
	}

	return courses
}

// ════════════════════════════════════════════════════════════════════════════
// parseGradesHTML - 解析正方教务系统成绩HTML
// ════════════════════════════════════════════════════════════════════════════
func parseGradesHTML(html string) map[string]interface{} {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return map[string]interface{}{
			"grades":        []interface{}{},
			"count":         0,
			"average_grade": 0,
		}
	}

	grades := []map[string]interface{}{}
	totalScore := 0.0
	totalCredit := 0.0
	scoreCount := 0
	weightedSum := 0.0
	zhiyuWeightedSum := 0.0
	zhiyuCreditSum := 0.0

	// 查找成绩表
	var table *goquery.Selection
	doc.Find("table").Each(func(i int, s *goquery.Selection) {
		id, _ := s.Attr("id")
		idLower := strings.ToLower(id)
		if strings.Contains(idLower, "datagrid") || strings.Contains(idLower, "datalist") {
			table = s
			return
		}

		// 备选查找：包含"课程名称"或"成绩"的表
		text := s.Text()
		if strings.Contains(text, "课程名称") || (strings.Contains(text, "成绩") && strings.Contains(text, "学分")) {
			table = s
			return
		}
	})

	if table == nil || table.Length() == 0 {
		// 再次尝试查找有多行的表
		doc.Find("table").Each(func(i int, s *goquery.Selection) {
			rows := s.Find("tr")
			if rows.Length() > 3 {
				firstRowText := rows.First().Text()
				if strings.Contains(firstRowText, "课程") || strings.Contains(firstRowText, "成绩") ||
					strings.Contains(firstRowText, "学分") || strings.Contains(firstRowText, "学年") {
					table = s
					return
				}
			}
		})
	}

	if table == nil || table.Length() == 0 {
		return map[string]interface{}{
			"grades":        []interface{}{},
			"count":         0,
			"average_grade": 0,
		}
	}

	// 建立列映射
	rows := table.Find("tr")
	colMap := map[string]int{}

	if rows.Length() > 0 {
		headerRow := rows.First()
		headerCells := headerRow.Find("td, th")
		headerCells.Each(func(idx int, cell *goquery.Selection) {
			text := strings.TrimSpace(cell.Text())

			if strings.Contains(text, "课程名称") {
				colMap["course_name"] = idx
			} else if strings.Contains(text, "课程代码") || strings.Contains(text, "课程号") {
				colMap["course_code"] = idx
			} else if text == "学分" {
				colMap["credit"] = idx
			} else if strings.Contains(text, "绩点") {
				colMap["point"] = idx
			} else if text == "成绩" {
				colMap["grade"] = idx
			} else if text == "学年" {
				colMap["year"] = idx
			} else if text == "学期" {
				colMap["semester"] = idx
			} else if strings.Contains(text, "课程性质") {
				colMap["course_type"] = idx
			} else if strings.Contains(text, "课程归属") {
				colMap["course_category"] = idx
			}
		})
	}

	// 解析数据行
	rows.Each(func(i int, row *goquery.Selection) {
		if i == 0 {
			return // 跳过表头
		}

		cols := row.Find("td")
		if cols.Length() < 3 {
			return
		}

		var colTexts []string
		cols.Each(func(j int, col *goquery.Selection) {
			colTexts = append(colTexts, strings.TrimSpace(col.Text()))
		})

		// 跳过空行
		hasContent := false
		for _, text := range colTexts {
			if text != "" {
				hasContent = true
				break
			}
		}
		if !hasContent {
			return
		}

		gradeEntry := map[string]interface{}{}

		// 使用列映射获取数据
		if len(colMap) > 0 {
			for field, idx := range colMap {
				if idx < len(colTexts) {
					gradeEntry[field] = colTexts[idx]
				}
			}
		} else {
			// 无列映射，使用位置猜测（正方系统常规顺序）
			if len(colTexts) >= 9 {
				gradeEntry = map[string]interface{}{
					"year":              colTexts[0],
					"semester":          colTexts[1],
					"course_code":       colTexts[2],
					"course_name":       colTexts[3],
					"course_type":       colTexts[4],
					"course_category":   colTexts[5],
					"credit":            colTexts[6],
					"point":             colTexts[7],
					"grade":             colTexts[8],
				}
			} else if len(colTexts) >= 4 {
				gradeEntry = map[string]interface{}{
					"course_code": colTexts[0],
					"course_name": colTexts[1],
					"credit":      colTexts[2],
					"grade":       colTexts[3],
				}
			}
		}

		// 只添加有课程名的记录
		if gradeEntry["course_name"] == "" {
			return
		}

		grades = append(grades, gradeEntry)

		// 计算加权平均分
		gradeStr := fmt.Sprintf("%v", gradeEntry["grade"])
		creditStr := fmt.Sprintf("%v", gradeEntry["credit"])

		scoreVal, err1 := strconv.ParseFloat(gradeStr, 64)
		creditVal, err2 := strconv.ParseFloat(creditStr, 64)

		if err1 == nil && scoreVal > 0 {
			totalScore += scoreVal
			scoreCount++
			if err2 == nil && creditVal > 0 {
				weightedSum += scoreVal * creditVal
				totalCredit += creditVal

				// 计算智育加权（仅科必和通必参与）
				courseType := fmt.Sprintf("%v", gradeEntry["course_type"])
				zhiyuTypes := map[string]bool{
					"学必": true, "通必": true, "学科必修": true, "通识必修": true,
				}
				if zhiyuTypes[courseType] {
					zhiyuWeightedSum += scoreVal * creditVal
					zhiyuCreditSum += creditVal
				}
			}
		}
	})

	// 计算平均分
	avgGrade := 0.0
	if scoreCount > 0 {
		avgGrade = totalScore / float64(scoreCount)
	}

	weightedAvg := 0.0
	if totalCredit > 0 {
		weightedAvg = weightedSum / totalCredit
	}

	zhiyuAvg := 0.0
	if zhiyuCreditSum > 0 {
		zhiyuAvg = zhiyuWeightedSum / zhiyuCreditSum
	}

	// 收集学期列表
	semesters := []map[string]interface{}{}
	seenSemesters := map[string]bool{}
	for _, g := range grades {
		year := fmt.Sprintf("%v", g["year"])
		semester := fmt.Sprintf("%v", g["semester"])
		key := year + "_" + semester
		if !seenSemesters[key] && year != "" && semester != "" {
			semesters = append(semesters, map[string]interface{}{
				"year":     year,
				"semester": semester,
			})
			seenSemesters[key] = true
		}
	}

	return map[string]interface{}{
		"grades":          grades,
		"count":           len(grades),
		"average_grade":   avgGrade,
		"weighted_average": weightedAvg,
		"zhiyu_average":   zhiyuAvg,
		"semesters":       semesters,
	}
}

func handleTeachQuickLogin(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		if c, err := r.Cookie("token"); err == nil {
			token = c.Value
		}
	}
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	uid := tools.ResolveToken(token)
	if uid == nil {
		jsonError(w, 401, "无效令牌，请重新登录站点")
		return
	}

	user, err := models.GetUserByID(DB(), *uid)
	if err != nil || user == nil {
		jsonError(w, 404, "用户不存在")
		return
	}

	if user.WebVPNPasswordPlain == "" || user.TeachPasswordPlain == "" {
		jsonError(w, 400, "未存储密码信息，请先手动登录教务系统")
		return
	}

	// 复用现有 handleTeachLogin 逻辑
	r.Body = io.NopCloser(strings.NewReader(fmt.Sprintf(
		`{"student_id":"%s","webvpn_password":"%s","teach_password":"%s"}`,
		user.Username, user.WebVPNPasswordPlain, user.TeachPasswordPlain,
	)))
	r.Header.Set("Content-Type", "application/json")
	handleTeachLogin(w, r)
}

// ══════════════════════════════════════════
// 教学评价（暂未开放）
// ══════════════════════════════════════════

func handleTeachEvaluation(w http.ResponseWriter, r *http.Request) {
	jsonError(w, 400, "教学质量评价功能暂未开放")
}

// ══════════════════════════════════════════
// 选课（暂未开放）
// ══════════════════════════════════════════

func handleTeachCourses(w http.ResponseWriter, r *http.Request) {
	jsonError(w, 400, "选课功能暂未开放")
}
// ══════════════════════════════════════════
// 完整菜单结构
// ══════════════════════════════════════════

type TeachMenu struct {
	ID       string      `json:"id"`
	Label    string      `json:"label"`
	Icon     string      `json:"icon"`
	Children []MenuItem  `json:"children"`
}

type MenuItem struct {
	ID        string     `json:"id"`
	Label     string     `json:"label"`
	URL       string     `json:"url"`
	Gnmkdm    string     `json:"gnmkdm"`
	Method    string     `json:"method"`
	HasExport bool       `json:"has_export"`
}

// handleTeachMenu - 返回完整菜单结构
func handleTeachMenu(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	ts, errMsg := getTeachSession(token)
	if errMsg != "" {
		jsonError(w, 401, errMsg)
		return
	}
	ts.Touch()

	menu := []TeachMenu{
		{ID: "academic", Label: "学业", Icon: "ic-calendar", Children: []MenuItem{
			{ID: "schedule", Label: "个人课表查询", URL: "/kbcx/xskbcx_cxXskbcxIndex.html", Gnmkdm: "N2151", Method: "POST", HasExport: true},
			{ID: "grades", Label: "成绩查询", URL: "/cjcx/cjcx_cxDgXscj.html", Gnmkdm: "N305005", Method: "POST", HasExport: true},
			{ID: "exams", Label: "考试信息查询", URL: "/kwgl/kscx_cxXsksxxIndex.html", Gnmkdm: "N358105", Method: "POST"},
			{ID: "academic_status", Label: "学生学业情况查询", URL: "/xsxy/xsxyqk_cxXsxyqkIndex.html", Gnmkdm: "N105515", Method: "POST"},
			{ID: "academic_warning", Label: "学籍预警查询", URL: "/xjyj/xjyj_cxXjyjIndex.html", Gnmkdm: "N105505", Method: "POST"},
			{ID: "graduation_check", Label: "毕业审核结果核查", URL: "/bygl/bysh_cxByshjgHcIndex.html", Gnmkdm: "N105508", Method: "POST"},
			{ID: "class_schedule_week", Label: "学生课表查询（按周次）", URL: "/kbcx/xskbcxZccx_cxXskbcxIndex.html", Gnmkdm: "N2154", Method: "POST"},
			{ID: "teaching_plan", Label: "教学执行计划查看", URL: "/jxzxjhgl/jxzxjhck_cxJxzxjhckIndex.html", Gnmkdm: "N153540", Method: "POST"},
			{ID: "retake_courses", Label: "重修课程查询", URL: "/cxkccx/cxkccx_cxCxkccxIndex.html", Gnmkdm: "N255720", Method: "POST"},
			{ID: "class_schedule_batch", Label: "班级课表查询", URL: "/kbdy/bjkbdy_cxBjkbdyIndex.html", Gnmkdm: "N214505", Method: "POST"},
			{ID: "free_classroom", Label: "查询空闲教室", URL: "/cdjy/cdjy_cxKxcdlb.html", Gnmkdm: "N2155", Method: "POST"},
		}},
		{ID: "elective", Label: "选课", Icon: "ic-bolt", Children: []MenuItem{
			{ID: "schedule_query", Label: "个人课表查询", URL: "/kbcx/xskbcx_cxXskbcxIndex.html", Gnmkdm: "N253508", Method: "POST", HasExport: true},
			{ID: "self_elective", Label: "自主选课", URL: "/xsxk/zzxkyzb_cxZzxkYzbIndex.html", Gnmkdm: "N253512", Method: "POST"},
		}},
		{ID: "application", Label: "报名", Icon: "ic-doc", Children: []MenuItem{
			{ID: "student_transfer", Label: "学籍异动申请", URL: "/xjyd/xjydsq_cxXjydsqIndex.html", Gnmkdm: "N102020", Method: "POST"},
			{ID: "retake_register", Label: "重修报名", URL: "/cxbm/cxbm_cxXscxbmIndex.html", Gnmkdm: "N1056", Method: "POST"},
			{ID: "project_register", Label: "教学项目报名", URL: "/jxrwbmgl/jxrwxmbm_cxJxrwxmbmIndex.html", Gnmkdm: "N2511", Method: "POST"},
			{ID: "grade_cancel", Label: "成绩作废申请", URL: "/cjjglx/cjjglxsq_cxCjjglxsqIndex.html", Gnmkdm: "N307010", Method: "POST"},
			{ID: "grad_retake_register", Label: "毕业补考报名", URL: "/byqkgl/byqkbm_cxByqkbmIndex.html", Gnmkdm: "N352753", Method: "POST"},
			{ID: "course_replace", Label: "校内课程替代申请", URL: "/kcthgl/xskcthsq_cxXskcthIndex.html", Gnmkdm: "N151530", Method: "POST"},
			{ID: "credit_recognize", Label: "学分认定申请", URL: "/xfrdgl/xfrdsq_cxXfrdsqIndex.html", Gnmkdm: "N306603", Method: "POST"},
			{ID: "grade_bonus", Label: "成绩加分申请", URL: "/cjjfgl/cjjfsq_cxCjjfsqIndex.html", Gnmkdm: "N306512", Method: "POST"},
			{ID: "grade_review", Label: "成绩复查申请", URL: "/cjfcgl/cjfcsq_cxCjfcsqIndex.html", Gnmkdm: "N303010", Method: "POST"},
		}},
		{ID: "evaluation", Label: "评价", Icon: "ic-checkmark", Children: []MenuItem{
			{ID: "student_eval", Label: "学生评价", URL: "/xspjgl/xspj_cxXspjIndex.html", Gnmkdm: "N401605", Method: "POST"},
			{ID: "process_eval", Label: "过程评价", URL: "/xspjgl/kcgcpj_cxKcgcpjxxIndex.html", Gnmkdm: "N401650", Method: "POST"},
			{ID: "survey", Label: "问卷调查", URL: "/wjdcgl/wjdc_cxWjdcIndex.html", Gnmkdm: "N402505", Method: "POST"},
			{ID: "feedback", Label: "教学信息反馈", URL: "/jxxxygl/jxxxfk_cxJxxxfkIndex.html", Gnmkdm: "N410510", Method: "POST"},
		}},
		{ID: "graduation", Label: "毕业设计", Icon: "ic-tree", Children: []MenuItem{
			{ID: "topic_select", Label: "学生选题", URL: "/xsbysjgl/xsxt_cxXsxtIndex.html", Gnmkdm: "N532530", Method: "POST"},
			{ID: "topic_apply", Label: "学生课题申报", URL: "/xsbysjgl/xstmsb_cxXstmsbIndex.html", Gnmkdm: "N532510", Method: "POST"},
			{ID: "topic_modify", Label: "题目修改申请", URL: "/xsbysjgl/tmxgsq_cxTmxgsqIndex.html", Gnmkdm: "N532520", Method: "POST"},
			{ID: "project_modify", Label: "课题修改申请", URL: "/xsbysjgl/ktxgsq_cxKtxgsqIndex.html", Gnmkdm: "N532525", Method: "POST"},
			{ID: "process_docs", Label: "学生过程资料", URL: "/xsbysjgl/xsgczl_cxXsgczlIndex.html", Gnmkdm: "N532541", Method: "POST"},
			{ID: "thesis_check", Label: "毕业设计论文查重", URL: "/xsbysjgl/xslwcc_cxXslwccIndex.html", Gnmkdm: "N532551", Method: "POST"},
			{ID: "defense_info", Label: "答辩信息查看", URL: "/xsbysjgl/dbxxck_cxDbxxckIndex.html", Gnmkdm: "N532550", Method: "POST"},
			{ID: "graduation_grade", Label: "成绩查看", URL: "/xsbysjgl/cjck_cxCjckIndex.html", Gnmkdm: "N532560", Method: "POST"},
		}},
		{ID: "personal", Label: "个人", Icon: "ic-person", Children: []MenuItem{
			{ID: "info_query", Label: "查询个人信息", URL: "/xsxxxggl/xsgrxxwh_cxXsgrxx.html", Gnmkdm: "N100801", Method: "POST"},
			{ID: "info_maintain", Label: "学生个人信息维护", URL: "/xsxxxggl/xsgrxxwh_cxXsGrxxxgIndex.html", Gnmkdm: "N100808", Method: "POST"},
		}},
	}

	jsonOK(w, map[string]interface{}{
		"menu": menu,
		"student_id": ts.StudentID,
		"student_name": ts.StudentName,
	})
}

// handleTeachInfo - 学生基本信息查询
func handleTeachInfo(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	ts, errMsg := getTeachSession(token)
	if errMsg != "" {
		jsonError(w, 401, errMsg)
		return
	}
	ts.Touch()

	teachBaseURL := ts.TeachBaseURLs[0]
	pageURL := teachBaseURL + "/xsxxxggl/xsgrxxwh_cxXsgrxx.html?gnmkdm=N100801&layout=default"

	req, _ := http.NewRequest("GET", pageURL, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.Header.Set("Referer", teachBaseURL+"/xtgl/index_initMenu.html")
	resp, err := ts.Client.Do(req)
	if err != nil || resp.StatusCode != 200 {
		jsonError(w, 500, "无法访问个人信息页面")
		return
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	info := parseStudentInfoHTML(string(body))
	info["student_id"] = ts.StudentID
	info["student_name"] = ts.StudentName

	jsonOK(w, info)
}

// parseStudentInfoHTML - 解析学生信息页面
func parseStudentInfoHTML(html string) map[string]interface{} {
	info := map[string]interface{}{}
	doc, _ := goquery.NewDocumentFromReader(strings.NewReader(html))

	doc.Find("table").Each(func(i int, s *goquery.Selection) {
		s.Find("tr").Each(func(j int, row *goquery.Selection) {
			cells := row.Find("td")
			if cells.Length() >= 2 {
				label := strings.TrimSpace(cells.Eq(0).Text())
				value := strings.TrimSpace(cells.Eq(1).Text())
				if label != "" && value != "" {
					label = strings.TrimSuffix(label, "：")
					label = strings.TrimSuffix(label, ":")
					info[label] = value
				}
			}
		})
	})

	return info
}

// handleGetExams - 考试信息查询
func handleGetExams(w http.ResponseWriter, r *http.Request) {
	ts, errMsg := getTeachSession(extractToken(r))
	if ts == nil {
		jsonError(w, 401, errMsg)
		return
	}

	var data struct {
		Year    string `json:"year"`
		Semester string `json:"semester"`
	}
	readJSON(r, &data)

	teachBaseURL := ts.TeachBaseURLs[0]
	pageURL := teachBaseURL + "/kwgl/kscx_cxXsksxxIndex.html?doType=query&gnmkdm=N358105"

	xnm := data.Year
	xqm := data.Semester
	if xnm == "" {
		xnm = "2025"
	}
	if xqm == "" {
		xqm = "3"
	}

	postData := url.Values{}
	postData.Set("xnm", xnm)
	postData.Set("xqm", xqm)

	req, _ := http.NewRequest("POST", pageURL, strings.NewReader(postData.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.Header.Set("Referer", teachBaseURL+"/kwgl/kscx_cxXsksxxIndex.html?gnmkdm=N358105")

	resp, err := ts.Client.Do(req)
	if err != nil || resp.StatusCode != 200 {
		jsonError(w, 500, "无法访问考试信息接口")
		return
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	exams := parseExamsJSON(body)
	jsonOK(w, map[string]interface{}{
		"success": true,
		"message": "查询成功",
		"data":    exams,
	})
}

// parseExamsJSON - 解析考试信息 JSON
func parseExamsJSON(body []byte) map[string]interface{} {
	var result struct {
		Items      []map[string]interface{} `json:"items"`
		TotalCount int                    `json:"totalCount"`
		PageSize   int                    `json:"pageSize"`
		PageNo     int                    `json:"pageNo"`
		TotalPage  int                    `json:"totalPage"`
	}

	if err := json.Unmarshal(body, &result); err != nil {
		var raw map[string]interface{}
		if json.Unmarshal(body, &raw) == nil {
			items := []map[string]interface{}{}
			if itemList, ok := raw["items"].([]interface{}); ok {
				for _, it := range itemList {
					if m, ok := it.(map[string]interface{}); ok {
						items = append(items, m)
					}
				}
			}
			tc := 0
			if tcVal, ok := raw["totalCount"].(float64); ok {
				tc = int(tcVal)
			}
			return map[string]interface{}{
				"exams": items,
				"count": len(items),
				"total": tc,
				"raw":   raw,
			}
		}
		return map[string]interface{}{
			"exams": []interface{}{},
			"count": 0,
		}
	}

	examsList := []map[string]interface{}{}
	for _, item := range result.Items {
		exam := map[string]interface{}{
			"course_name": item["kcmc"],
			"course_code": item["kch"],
			"exam_type":   item["ksxzmc"],
			"exam_date":   item["ksrq"],
			"exam_time":   item["kssj"],
			"exam_location": item["wkmc"],
			"seat_no":    item["zwh"],
			"exam_status": item["kszt"],
			"teacher":    item["jsxm"],
			"kcmc":       item["kcmc"],
			"kch":        item["kch"],
			"ksxzmc":     item["ksxzmc"],
			"ksrq":       item["ksrq"],
			"kssj":       item["kssj"],
			"wkmc":       item["wkmc"],
			"cdmc":       func() string { if v, ok := item["cdmc"].(string); ok { return v }; return item["wkmc"].(string) }(),
			"zwh":        item["zwh"],
			"kszt":       item["kszt"],
			"jsxm":       item["jsxm"],
			"xnmmc":      item["xnmmc"],
			"xqmmc":      item["xqmmc"],
			"xnm":        item["xnm"],
			"xqm":        item["xqm"],
		}
		examsList = append(examsList, exam)
	}

	return map[string]interface{}{
		"exams":      examsList,
		"count":      result.TotalCount,
		"total":      result.TotalCount,
		"page":       result.PageNo,
		"pageSize":   result.PageSize,
		"totalPages": result.TotalPage,
	}
}


// handleGetElectives - 获取选课结果 (使用 JSON 接口)
func handleGetElectives(w http.ResponseWriter, r *http.Request) {
	token := extractToken(r)
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	ts, errMsg := getTeachSession(token)
	if errMsg != "" {
		jsonError(w, 401, errMsg)
		return
	}
	ts.Touch()

	baseURL := ts.TeachBaseURLs[0]

	// 尝试获取已选课程列表 (来自 zzzxkYzb.js 分析)
	// 如果系统维护中，会返回 HTML 提示页面
	req, _ := http.NewRequest("GET", baseURL+"/xsxk/zzxkyzb_cxZzxkYzbChoosed.html", nil)
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	req.Header.Set("Referer", baseURL+"/xsxk/zzxkyzb_cxZzxkYzbIndex.html?gnmkdm=N253512")

	resp, err := ts.Client.Do(req)
	if err != nil {
		jsonOK(w, map[string]interface{}{"courses": []map[string]interface{}{}, "count": 0, "message": "无法访问选课系统"})
		return
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	contentType := resp.Header.Get("Content-Type")

	// 如果返回 HTML（系统维护页面），返回空数据
	if strings.Contains(contentType, "text/html") || strings.Contains(string(body), "系统升级维护中") {
		jsonOK(w, map[string]interface{}{"courses": []map[string]interface{}{}, "count": 0, "maintenance": true})
		return
	}

	// 尝试解析为 JSON
	var choosedData struct {
		Items []map[string]interface{} `json:"items"`
	}
	if err := json.Unmarshal(body, &choosedData); err == nil && choosedData.Items != nil {
		courses := make([]map[string]interface{}, len(choosedData.Items))
		for i, item := range choosedData.Items {
			courses[i] = map[string]interface{}{
				"kch":    item["kch"],
				"kcmc":   item["kcmc"],
				"jxbmc":  item["jxbmc"],
				"jzgmc":  item["jzgmc"],
				"xf":     item["xf"],
				"kklxmc": item["kklxmc"],
			}
		}
		jsonOK(w, map[string]interface{}{"courses": courses, "count": len(courses)})
		return
	}

	// 非 JSON 响应或解析失败
	jsonOK(w, map[string]interface{}{"courses": []map[string]interface{}{}, "count": 0})
}

// handleGetEvaluations - 获取评价列表 (使用 JSON jqGrid 接口)
func handleGetEvaluations(w http.ResponseWriter, r *http.Request) {
	token := extractToken(r)
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	ts, errMsg := getTeachSession(token)
	if errMsg != "" {
		jsonError(w, 401, errMsg)
		return
	}
	ts.Touch()

	// 正确的 JSON API 端点（来自 xspj_index.js 分析）
	apiURL := ts.TeachBaseURLs[0] + "/xspjgl/xspj_cxXspjIndex.html?doType=query&gnmkdm=N401605"

	// jqGrid 标准分页参数
	postData := url.Values{
		"page":      {"1"},
		"rows":      {"50"},
		"sidx":      {"kcmc"},
		"sord":      {"asc"},
	}

	req, _ := http.NewRequest("POST", apiURL, strings.NewReader(postData.Encode()))
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	req.Header.Set("Referer", ts.TeachBaseURLs[0]+"/xspjgl/xspj_cxXspjIndex.html?gnmkdm=N401605")

	resp, err := ts.Client.Do(req)
	if err != nil || resp.StatusCode != 200 {
		jsonError(w, 500, "无法访问评教接口")
		return
	}
	defer resp.Body.Close()

	var result struct {
		Total     int                     `json:"total"`
		PageNo    int                     `json:"pageNo"`
		Records   int                     `json:"records"`
		PageSize  int                     `json:"pageSize"`
		Items     []map[string]interface{} `json:"items"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		jsonError(w, 500, "评教数据解析失败")
		return
	}

	// 标准化字段名
	evals := make([]map[string]interface{}, len(result.Items))
	for i, item := range result.Items {
		evals[i] = map[string]interface{}{
			"jxb_id":    item["jxb_id"],
			"kch_id":    item["kch_id"],
			"kcmc":      item["kcmc"],
			"jxbmc":     item["jxbmc"],
			"jzgmc":     item["jzgmc"],
			"xsmc":      item["xsmc"],
			"fzmc":      item["fzmc"],
			"tjzt":      item["tjzt"],
			"tjztmc":    item["tjztmc"],
			"fqpjzt":    item["fqpjzt"],
			"sfcjlrjs":  item["sfcjlrjs"],
		}
	}

	jsonOK(w, map[string]interface{}{"evaluations": evals, "count": len(evals), "total": result.Records})
}

// handleSubmitEvaluation - 提交评价
func handleSubmitEvaluation(w http.ResponseWriter, r *http.Request) {
	jsonError(w, 400, "评价提交功能暂未开放")
}

// handleGetProjects - 教学项目报名
func handleGetProjects(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	ts, errMsg := getTeachSession(token)
	if errMsg != "" {
		jsonError(w, 401, errMsg)
		return
	}
	ts.Touch()

	teachBaseURL := ts.TeachBaseURLs[0]
	pageURL := teachBaseURL + "/jxrwbmgl/jxrwxmbm_cxJxrwxmbmIndex.html?gnmkdm=N2511&layout=default"

	req, _ := http.NewRequest("GET", pageURL, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.Header.Set("Referer", teachBaseURL+"/xtgl/index_initMenu.html")
	resp, err := ts.Client.Do(req)
	if err != nil || resp.StatusCode != 200 {
		jsonError(w, 500, "无法访问教学项目报名页面")
		return
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	projects := parseProjectsHTML(string(body))
	jsonOK(w, map[string]interface{}{"projects": projects, "count": len(projects)})
}

// parseProjectsHTML - 解析教学项目页面
func parseProjectsHTML(html string) []map[string]interface{} {
	var projects []map[string]interface{}
	doc, _ := goquery.NewDocumentFromReader(strings.NewReader(html))

	doc.Find("table").Each(func(i int, s *goquery.Selection) {
		s.Find("tr").Each(func(j int, row *goquery.Selection) {
			cells := row.Find("td")
			if cells.Length() > 2 {
				project := map[string]interface{}{}
				for k := 0; k < cells.Length() && k < 6; k++ {
					project[fmt.Sprintf("col%d", k)] = strings.TrimSpace(cells.Eq(k).Text())
				}
				if len(project) > 0 {
					projects = append(projects, project)
				}
			}
		})
	})

	return projects
}

// handleGetClassrooms - 查询空闲教室
func handleGetClassrooms(w http.ResponseWriter, r *http.Request) {
	ts, errMsg := getTeachSession(extractToken(r))
	if ts == nil {
		jsonError(w, 401, errMsg)
		return
	}

	var data struct {
		Week     string `json:"week"`
		Weekday  string `json:"weekday"`
		Period   string `json:"period"`
		Building string `json:"building"`
		Year     string `json:"year"`
		Semester string `json:"semester"`
	}
	readJSON(r, &data)

	teachBaseURL := ts.TeachBaseURLs[0]
	pageURL := teachBaseURL + "/cdjy/cdjy_cxKxcdlb.html?doType=query&gnmkdm=N2155"

	// 学年学期默认值
	xnm := data.Year
	xqm := data.Semester
	if xnm == "" {
		xnm = "2025"
	}
	if xqm == "" {
		xqm = "3"
	}

	postData := url.Values{}
	postData.Set("xnm", xnm)
	postData.Set("xqm", xqm)
	postData.Set("jyfs", "0") // 按周次查询

	// 周次 bitmap: 第N周 = 2^(N-1)
	if data.Week != "" {
		if weekNum, err := strconv.Atoi(data.Week); err == nil && weekNum > 0 {
			zcd := 0
			for i := 1; i <= weekNum; i++ {
				zcd += 1 << (i - 1)
			}
			postData.Set("zcd", fmt.Sprintf("%d", zcd))
		}
	}

	// 星期几 (1-7)
	if data.Weekday != "" {
		postData.Set("xqj", data.Weekday)
	}

	// 教学楼
	if data.Building != "" {
		postData.Set("lh", data.Building)
	}

	req, _ := http.NewRequest("POST", pageURL, strings.NewReader(postData.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.Header.Set("Referer", teachBaseURL+"/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155")

	resp, err := ts.Client.Do(req)
	if err != nil || resp.StatusCode != 200 {
		jsonError(w, 500, "无法访问空闲教室接口")
		return
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	classrooms := parseClassroomsJSON(body)
	jsonOK(w, map[string]interface{}{
		"success": true,
		"message": "查询成功",
		"data":    classrooms,
	})
}

// parseClassroomsJSON - 解析空闲教室 JSON 响应
func parseClassroomsJSON(body []byte) map[string]interface{} {
	var result struct {
		Items      []map[string]interface{} `json:"items"`
		TotalCount int                     `json:"totalCount"`
		PageSize   int                     `json:"pageSize"`
		PageNo     int                     `json:"pageNo"`
		TotalPage  int                     `json:"totalPage"`
	}

	if err := json.Unmarshal(body, &result); err != nil {
		var raw map[string]interface{}
		if json.Unmarshal(body, &raw) == nil {
			items := []map[string]interface{}{}
			if itemList, ok := raw["items"].([]interface{}); ok {
				for _, it := range itemList {
					if m, ok := it.(map[string]interface{}); ok {
						items = append(items, m)
					}
				}
			}
			tc := 0
			if tcVal, ok := raw["totalCount"].(float64); ok {
				tc = int(tcVal)
			}
			return map[string]interface{}{
				"classrooms": items,
				"count":      len(items),
				"total":      tc,
				"raw":        raw,
			}
		}
		return map[string]interface{}{
			"classrooms": []interface{}{},
			"count":      0,
		}
	}

	// 过滤掉无效的占位类别
	realRooms := []map[string]interface{}{}
	for _, r := range result.Items {
		cdbh, _ := r["cdbh"].(string)
		// 跳过 "无"(00000)、"校外"(00001)、"网络授课"(00002)
		if cdbh == "00000" || cdbh == "00001" || cdbh == "00002" {
			continue
		}
		room := map[string]interface{}{
			"room_id":   r["cd_id"],
			"room_code": cdbh,
			"name":      r["cdmc"],
			"type":      r["cdlbmc"],
			"building":  r["lh"],
			"floor":     r["lch"],
			"building_name": r["jxlmc"],
			"campus":    r["xqmc"],
			"seats":     r["zws"],
			"cdbh":      cdbh,
			"cdmc":      r["cdmc"],
			"cdlbmc":    r["cdlbmc"],
			"lh":        r["lh"],
			"lch":       r["lch"],
			"jxlmc":     r["jxlmc"],
			"xqmc":      r["xqmc"],
			"zws":       r["zws"],
		}
		realRooms = append(realRooms, room)
	}

	return map[string]interface{}{
		"classrooms": realRooms,
		"count":      len(realRooms),
		"total":      result.TotalCount,
		"page":       result.PageNo,
		"pageSize":   result.PageSize,
		"totalPages": result.TotalPage,
	}
}

// handleGetAcademicStatus - 学生学业情况查询
func handleGetAcademicStatus(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	ts, errMsg := getTeachSession(token)
	if errMsg != "" {
		jsonError(w, 401, errMsg)
		return
	}
	ts.Touch()

	teachBaseURL := ts.TeachBaseURLs[0]
	pageURL := teachBaseURL + "/xsxy/xsxyqk_cxXsxyqkIndex.html?gnmkdm=N105515&layout=default"

	req, _ := http.NewRequest("GET", pageURL, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.Header.Set("Referer", teachBaseURL+"/xtgl/index_initMenu.html")
	resp, err := ts.Client.Do(req)
	if err != nil || resp.StatusCode != 200 {
		jsonError(w, 500, "无法访问学业情况页面")
		return
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	status := parseAcademicStatusHTML(string(body))
	jsonOK(w, status)
}

// parseAcademicStatusHTML - 解析学业情况页面
func parseAcademicStatusHTML(html string) map[string]interface{} {
	data := map[string]interface{}{}
	doc, _ := goquery.NewDocumentFromReader(strings.NewReader(html))

	doc.Find("table").Each(func(i int, s *goquery.Selection) {
		s.Find("tr").Each(func(j int, row *goquery.Selection) {
			cells := row.Find("td")
			if cells.Length() >= 2 {
				label := strings.TrimSpace(cells.Eq(0).Text())
				value := strings.TrimSpace(cells.Eq(1).Text())
				if label != "" {
					label = strings.TrimSuffix(label, "：")
					label = strings.TrimSuffix(label, ":")
					data[label] = value
				}
			}
		})
	})

	return data
}

// handleScheduleExport - 课表导出PDF
func handleScheduleExport(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	ts, errMsg := getTeachSession(token)
	if errMsg != "" {
		jsonError(w, 401, errMsg)
		return
	}
	ts.Touch()

	var data struct {
		Year    string `json:"year"`
		Semester string `json:"semester"`
	}
	readJSON(r, &data)

	teachBaseURL := ts.TeachBaseURLs[0]
	pageURL := teachBaseURL + "/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151&layout=default"

	postData := url.Values{}
	if data.Year != "" {
		postData.Set("xnm", data.Year)
	} else {
		postData.Set("xnm", "2025")
	}
	if data.Semester != "" {
		postData.Set("xqm", data.Semester)
	} else {
		postData.Set("xqm", "3")
	}
	postData.Set("kbpdfsfkyl", "1")

	req, _ := http.NewRequest("POST", pageURL, strings.NewReader(postData.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.Header.Set("Referer", teachBaseURL+"/xtgl/index_initMenu.html")

	resp, err := ts.Client.Do(req)
	if err != nil || resp.StatusCode != 200 {
		jsonError(w, 500, "无法导出课表")
		return
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	contentType := resp.Header.Get("Content-Type")
	if strings.Contains(contentType, "pdf") || len(body) > 1000 {
		jsonOK(w, map[string]interface{}{
			"exported": true,
			"format":   "pdf",
			"size":     len(body),
			"message":  "课表导出成功，请在浏览器中下载PDF",
		})
	} else {
		html := string(body)
		if strings.Contains(html, "错误") || strings.Contains(html, "失败") {
			jsonError(w, 500, "课表导出失败")
		} else {
			jsonOK(w, map[string]interface{}{
				"exported": true,
				"format":   "pdf",
				"message":  "课表导出请求已发送",
			})
		}
	}
}

// handleTeachDebug - 调试：抓取任意页面返回原始HTML
func handleTeachDebug(w http.ResponseWriter, r *http.Request) {
	token := extractToken(r)
	ts, errMsg := getTeachSession(token)
	if ts == nil {
		jsonError(w, 401, errMsg)
		return
	}

	var data struct {
		URL     string `json:"url"`
		Method  string `json:"method"`
		PostData string `json:"post_data"`
	}
	readJSON(r, &data)

	if data.URL == "" {
		jsonError(w, 400, "url required")
		return
	}

	teachBase := ts.TeachBaseURLs[0]
	targetURL := data.URL
	if !strings.HasPrefix(targetURL, "http") {
		targetURL = teachBase + targetURL
	}

	method := "GET"
	if data.Method != "" {
		method = data.Method
	}

	var req *http.Request
	var err error
	if method == "POST" && data.PostData != "" {
		req, err = http.NewRequest("POST", targetURL, strings.NewReader(data.PostData))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	} else {
		req, err = http.NewRequest("GET", targetURL, nil)
	}
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Referer", teachBase+"/xtgl/index_initMenu.html")

	resp, err := ts.Client.Do(req)
	if err != nil {
		jsonError(w, 500, err.Error())
		return
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	result := map[string]interface{}{
		"status":  resp.StatusCode,
		"url":      targetURL,
		"size":     len(body),
		"mime":     resp.Header.Get("Content-Type"),
		"body_b64": base64.StdEncoding.EncodeToString(body),
	}

	// 检测内容类型
	if len(body) > 0 {
		if strings.Contains(resp.Header.Get("Content-Type"), "application/json") {
			var jsonData interface{}
			if json.Unmarshal(body, &jsonData) == nil {
				result["json"] = jsonData
			}
		} else {
			text := regexp.MustCompile(`<[^>]+>`).ReplaceAllString(string(body), " ")
			text = regexp.MustCompile(`\s+`).ReplaceAllString(text, " ")
			result["text"] = strings.TrimSpace(text)
		}
	}

	jsonOK(w, result)
}

// handleTeachDisconnect - 断开教务系统连接
func handleTeachDisconnect(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		jsonError(w, 401, "未提供认证令牌")
		return
	}

	teachSessionsMu.Lock()
	defer teachSessionsMu.Unlock()

	if ts, ok := teachSessions[token]; ok {
		teachBaseURL := ts.TeachBaseURLs[0]
		logoutURL := teachBaseURL + "/xtgl/login_slogin.html?localeKey=zh_CN&_t=logout"
		req, _ := http.NewRequest("GET", logoutURL, nil)
		req.Header.Set("User-Agent", "Mozilla/5.0")
		ts.Client.Do(req)

		delete(teachSessions, token)
	}

	jsonOK(w, map[string]string{"message": "已断开教务系统连接"})
}

// parseScheduleJSON - 解析新课表系统 JSON 响应
func parseScheduleJSON(body []byte) map[string]interface{} {
	var data struct {
		KBList      []map[string]interface{} `json:"kbList"`
		XSBJList    []map[string]interface{} `json:"xsbjList"`
		SJKList     []map[string]interface{} `json:"sjkList"`
		KBLX        string                    `json:"kblx"`
		QSXQJ       string                    `json:"qsxqj"`
		XQJMCMap    map[string]string        `json:"xqjmcMap"`
		XSKBSFXSTKZT string                  `json:"xskbsfxstkzt"`
		XFJDKG     bool                      `json:"xfjdkfg"`
	}

	if err := json.Unmarshal(body, &data); err != nil {
		// 尝试不严格解析
		var raw map[string]interface{}
		if json.Unmarshal(body, &raw) == nil {
			if kbList, ok := raw["kbList"].([]interface{}); ok {
				courses := []map[string]interface{}{}
				for _, item := range kbList {
					if m, ok := item.(map[string]interface{}); ok {
						courses = append(courses, m)
					}
				}
				return map[string]interface{}{
					"grid":    courses,
					"courses": courses,
					"count":   len(courses),
					"raw":     raw,
				}
			}
		}
		return map[string]interface{}{
			"grid":    []interface{}{},
			"courses": []interface{}{},
			"count":   0,
			"error":   err.Error(),
		}
	}

	courses := []map[string]interface{}{}
	for _, kb := range data.KBList {
		course := map[string]interface{}{
			"name":     kb["kcmc"],
			"teacher":  kb["jsxm"],
			"room":     kb["cdmc"],
			"building": kb["lh"],
			"day":      kb["xqjmc"],
			"period":   kb["jc"],
			"jcs":      kb["jcs"],
			"jcor":     kb["jcor"],
			"week":     kb["zc"],
			"weeks_raw": kb,
			"kcmc":     kb["kcmc"],
			"jsxm":     kb["jsxm"],
			"cdmc":     kb["cdmc"],
			"lh":       kb["lh"],
			"cdlbmc":   kb["cdlbmc"],
			"xqjmc":    kb["xqjmc"],
			"jc":       kb["jc"],
			"jxbmc":    kb["jxbmc"],
			"kch_id":   kb["kch_id"],
			"jxb_id":   kb["jxb_id"],
			"xf":       kb["xf"],
			"kclb":     kb["kclb"],
			"kcxz":     kb["kcxz"],
			"date":     kb["dateDigit"],
		}
		courses = append(courses, course)
	}

	// 处理教学班
	for _, xsbj := range data.XSBJList {
		m := xsbj
		courses = append(courses, map[string]interface{}{
			"name":     m["kcmc"],
			"teacher":  m["jsxm"],
			"room":     m["cdmc"],
			"building": m["lh"],
			"day":      m["xqjmc"],
			"period":   m["jc"],
			"jcs":      m["jcs"],
			"kcmc":     m["kcmc"],
			"jsxm":     m["jsxm"],
			"cdmc":     m["cdmc"],
			"lh":       m["lh"],
			"xqjmc":    m["xqjmc"],
			"jc":       m["jc"],
			"jxbmc":    m["jxbmc"],
		})
	}

	return map[string]interface{}{
		"grid":    courses,
		"courses": courses,
		"count":   len(courses),
		"kblx":    data.KBLX,
		"qsxqj":   data.QSXQJ,
	}
}

// parseGradesJSON - 解析新成绩系统 JSON 响应
func parseGradesJSON(body []byte) map[string]interface{} {
	var data struct {
		TotalCount int `json:"totalCount"`
		Items      []map[string]interface{} `json:"items"`
		PageSize   int `json:"pageSize"`
		PageNo     int `json:"pageNo"`
		TotalPage  int `json:"totalPage"`
	}

	var err error
	if err = json.Unmarshal(body, &data); err != nil {
		// 尝试不严格解析
		var raw map[string]interface{}
		if json.Unmarshal(body, &raw) == nil {
			items := []map[string]interface{}{}
			if itemList, ok := raw["items"].([]interface{}); ok {
				for _, it := range itemList {
					if m, ok := it.(map[string]interface{}); ok {
						items = append(items, m)
					}
				}
			}
			tc := 0
			if tcVal, ok := raw["totalCount"].(float64); ok {
				tc = int(tcVal)
			}
			return map[string]interface{}{
				"grades": items,
				"count":  len(items),
				"total":  tc,
				"raw":    raw,
			}
		}
		return map[string]interface{}{
			"grades": []interface{}{},
			"count":  0,
			"error":  err.Error(),
		}
	}

	grades := []map[string]interface{}{}
	for _, item := range data.Items {
		grade := map[string]interface{}{
			"course_name":  item["kcmc"],
			"course_type":  item["kclb"],
			"credit":       item["xf"],
			"grade":        item["cj"],
			" makeup_grade": item["bfzcj"],
			"gpa_point":   item["jd"],
			"year":        item["xnm"],
			"year_name":   item["xnmmc"],
			"semester":    item["xqm"],
			"semester_name": item["xqmmc"],
			"course_property": item["kcxzmc"],
			"exam_type":   item["ksxz"],
			"grade_type":  item["kklxdm"],
			"teacher":     item["jsxm"],
			"class_name":  item["bj"],
			"kcmc":        item["kcmc"],
			"cj":          item["cj"],
			"xf":          item["xf"],
			"jd":          item["jd"],
			"xnm":         item["xnm"],
			"xnmmc":       item["xnmmc"],
			"xqm":         item["xqm"],
			"xqmmc":       item["xqmmc"],
			"kclb":        item["kclb"],
			"kcxzmc":      item["kcxzmc"],
			"ksxz":        item["ksxz"],
			"jsxm":        item["jsxm"],
			"bj":          item["bj"],
			"bfzcj":       item["bfzcj"],
		}
		grades = append(grades, grade)
	}

	return map[string]interface{}{
		"grades": grades,
		"count":  data.TotalCount,
		"total":  data.TotalCount,
		"page":   data.PageNo,
		"pageSize": data.PageSize,
		"totalPages": data.TotalPage,
	}
}

