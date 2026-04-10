package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/PuerkitoBio/goquery"
	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/transform"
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

func (ts *TeachSession) IsExpired() bool {
	return time.Since(ts.CreatedAt) > 2*time.Hour
}

func (ts *TeachSession) Touch() {
	ts.LastActivity = time.Now()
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
	vpn := NewWebVPNLogin()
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
		"https://210-30-208-200.webvpn.synu.edu.cn",
		"https://210-30-208-218.webvpn.synu.edu.cn",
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
		addLog("info", fmt.Sprintf("[%s] 访问: %s/default2.aspx", data.StudentID, teachURL))
		req, _ := http.NewRequest("GET", teachURL+"/default2.aspx", nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
		resp, err := ts.Client.Do(req)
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

		if resp.StatusCode == 200 && strings.Contains(html, "VIEWSTATE") {
			loginPageHTML = html
			addLog("info", fmt.Sprintf("[%s] ✓ 获取教务登录页成功", data.StudentID))
			break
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

func doTeachLogin(ts *TeachSession, studentID, teachPassword string) (string, []string, bool) {
	debugLogs := []string{}
	addLog := func(level, msg string) {
		logTime := time.Now().Format("15:04:05.000")
		logMsg := fmt.Sprintf("[%s] %s", logTime, msg)
		debugLogs = append(debugLogs, logMsg)
		log.Println(msg)
	}

	for _, teachURL := range ts.TeachBaseURLs {
		addLog("info", fmt.Sprintf("[%s] 尝试通过 %s 登录", studentID, teachURL))

		for attempt := 0; attempt < maxLoginRetries; attempt++ {
			addLog("info", fmt.Sprintf("[%s] 验证码尝试 %d/%d", studentID, attempt+1, maxLoginRetries))

			// 1. 获取登录页面（最新VIEWSTATE）
			req, _ := http.NewRequest("GET", teachURL+"/default2.aspx", nil)
			req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
			resp, err := ts.Client.Do(req)
			if err != nil || resp.StatusCode != 200 {
				addLog("warning", fmt.Sprintf("[%s] 获取登录页失败", studentID))
				time.Sleep(500 * time.Millisecond)
				continue
			}
			body, _ := io.ReadAll(resp.Body)
			resp.Body.Close()
			loginPageHTML := string(body)

			if !strings.Contains(loginPageHTML, "__VIEWSTATE") {
				addLog("warning", fmt.Sprintf("[%s] 页面无VIEWSTATE", studentID))
				continue
			}

			// 2. 预刷新验证码2次（清除缓存）
			for refresh := 0; refresh < 2; refresh++ {
				refreshURL := fmt.Sprintf("%s/CheckCode.aspx?rand=%d_%d_%d", teachURL, time.Now().UnixMilli(), attempt, refresh)
				refreshReq, _ := http.NewRequest("GET", refreshURL, nil)
				refreshReq.Header.Set("User-Agent", "Mozilla/5.0")
				ts.Client.Do(refreshReq)
				time.Sleep(200 * time.Millisecond)
			}

			// 3. 获取验证码图片
			vcURL := fmt.Sprintf("%s/CheckCode.aspx?rand=%d_%d_final", teachURL, time.Now().UnixMilli(), attempt)
			vcReq, _ := http.NewRequest("GET", vcURL, nil)
			vcReq.Header.Set("User-Agent", "Mozilla/5.0")
			vcResp, err := ts.Client.Do(vcReq)
			if err != nil || vcResp.StatusCode != 200 {
				addLog("warning", fmt.Sprintf("[%s] 获取验证码失败", studentID))
				continue
			}
			vcData, _ := io.ReadAll(vcResp.Body)
			vcResp.Body.Close()

			if len(vcData) < 100 {
				addLog("warning", fmt.Sprintf("[%s] 验证码图片过小", studentID))
				continue
			}

			// 4. OCR识别
			verifyCode, ocrErr := OCRClassify(vcData)
			if ocrErr != nil || len(verifyCode) < 3 {
				addLog("warning", fmt.Sprintf("[%s] OCR失败或过短: '%s', %v", studentID, verifyCode, ocrErr))
				time.Sleep(500 * time.Millisecond)
				continue
			}
			addLog("info", fmt.Sprintf("[%s] 验证码识别: '%s'", studentID, verifyCode))

			// 5. 提取表单字段
			doc, _ := goquery.NewDocumentFromReader(strings.NewReader(loginPageHTML))
			viewstate, _ := doc.Find(`input[name="__VIEWSTATE"]`).Attr("value")
			eventval, _ := doc.Find(`input[name="__EVENTVALIDATION"]`).Attr("value")

			if viewstate == "" {
				addLog("warning", fmt.Sprintf("[%s] 无法解析VIEWSTATE", studentID))
				continue
			}

			// 6. 构建登录表单（与正方教务系统字段一致）
			form := url.Values{}
			form.Set("__VIEWSTATE", viewstate)
			if eventval != "" {
				form.Set("__EVENTVALIDATION", eventval)
			}
			form.Set("txtUserName", studentID)
			form.Set("TextBox2", teachPassword)      // 密码字段是 TextBox2
			form.Set("txtSecretCode", verifyCode)     // 验证码字段
			form.Set("RadioButtonList1", "学生")       // 登录身份
			form.Set("Button1", "")
			form.Set("lbLanguage", "")
			form.Set("hidPdrs", "")
			form.Set("hidsc", "")

			addLog("info", fmt.Sprintf("[%s] 提交登录 (验证码=%s)", studentID, verifyCode))

			// 7. POST登录，禁止自动重定向
			loginURL := teachURL + "/default2.aspx"
			loginReq, _ := http.NewRequest("POST", loginURL, strings.NewReader(form.Encode()))
			loginReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			loginReq.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
			loginReq.Header.Set("Referer", loginURL)

			noRedir := *ts.Client
			noRedir.CheckRedirect = func(req *http.Request, via []*http.Request) error {
				return http.ErrUseLastResponse
			}
			loginResp, err := noRedir.Do(loginReq)
			if err != nil {
				addLog("warning", fmt.Sprintf("[%s] 登录请求失败: %v", studentID, err))
				continue
			}
			loginBody, _ := io.ReadAll(loginResp.Body)
			loginResp.Body.Close()

			// 8. 判断结果
			if loginResp.StatusCode == 302 {
				redirectURL := loginResp.Header.Get("Location")
				if strings.Contains(redirectURL, "xs_main.aspx") {
					addLog("info", fmt.Sprintf("[%s] ✓ 302 → xs_main.aspx，登录成功！", studentID))

					// 跟随重定向访问 xs_main.aspx 提取姓名
					studentName := studentID
					mainURL := redirectURL
					if !strings.HasPrefix(mainURL, "http") {
						mainURL = teachURL + "/" + strings.TrimLeft(mainURL, "/")
					}
					mainReq, _ := http.NewRequest("GET", mainURL, nil)
					mainReq.Header.Set("Referer", teachURL+"/default2.aspx")
					mainReq.Header.Set("User-Agent", "Mozilla/5.0")
					mainReq.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")

					// 使用原始 Client（带重定向）
					mainResp, err := ts.Client.Do(mainReq)
					if err == nil && mainResp.StatusCode == 200 {
						mainBody, _ := io.ReadAll(mainResp.Body)
						mainResp.Body.Close()
						mainHTML := decodeGB2312(mainBody)

						nameRe := regexp.MustCompile(`id=["']?xhxm["']?[^>]*>([^<]+)</span>`)
						if m := nameRe.FindStringSubmatch(mainHTML); len(m) >= 2 {
							rawName := strings.TrimSpace(m[1])
							studentName = strings.Replace(rawName, "同学", "", -1)
							studentName = strings.TrimSpace(studentName)
							addLog("info", fmt.Sprintf("[%s] ✓ 提取姓名: %s", studentID, studentName))
						}
					} else if mainResp != nil {
						mainResp.Body.Close()
					}

					return studentName, debugLogs, true
				}
				addLog("warning", fmt.Sprintf("[%s] 302重定向到非预期URL: %s", studentID, redirectURL))

			} else if loginResp.StatusCode == 200 {
				// 200 = 登录失败（页面未跳转）
				respText := string(loginBody)
				alertRe := regexp.MustCompile(`alert\(['"]([^'"]+)['"]\)`)
				alertMsg := ""
				if m := alertRe.FindStringSubmatch(respText); len(m) >= 2 {
					alertMsg = m[1]
					addLog("info", fmt.Sprintf("[%s] 页面提示: %s", studentID, alertMsg))
				}

				// 只根据 alert 弹窗内容区分错误
				captchaKeywords := []string{"验证码", "随机码", "随机令牌", "CheckCode", "不正确"}
				isCaptchaError := false
				if alertMsg != "" {
					for _, kw := range captchaKeywords {
						if strings.Contains(alertMsg, kw) {
							isCaptchaError = true
							break
						}
					}
				}

				if isCaptchaError {
					addLog("warning", fmt.Sprintf("[%s] 验证码相关错误: %s，重试...", studentID, alertMsg))
					time.Sleep(500 * time.Millisecond)
					continue
				} else if alertMsg != "" {
					// 非验证码错误（密码错误等）→ 立即停止
					addLog("error", fmt.Sprintf("[%s] ✗ 教务系统: %s", studentID, alertMsg))
					return "教务系统登录失败: " + alertMsg, debugLogs, false
				} else {
					// 无alert，未知原因 → 重试
					addLog("warning", fmt.Sprintf("[%s] 登录失败（页面无alert提示），重试...", studentID))
					time.Sleep(500 * time.Millisecond)
					continue
				}
			} else {
				addLog("warning", fmt.Sprintf("[%s] 意外状态码: %d", studentID, loginResp.StatusCode))
				time.Sleep(500 * time.Millisecond)
				continue
			}
		}
		addLog("warning", fmt.Sprintf("[%s] 通过 %s 登录失败", studentID, teachURL))
	}

	addLog("error", fmt.Sprintf("[%s] 教务系统登录失败: 验证码识别多次失败，请重试", studentID))
	return "教务系统登录失败: 验证码识别多次失败，请重试", debugLogs, false
}

// ══════════════════════════════════════════
// 课表查询
// ══════════════════════════════════════════

func handleGetSchedule(w http.ResponseWriter, r *http.Request) {
	var data struct {
		SessionToken   string `json:"session_token"`
		Year           string `json:"year"`
		Semester       string `json:"semester"`
		CongestionMode bool   `json:"congestion_mode"`
	}
	readJSON(r, &data)

	ts, errMsg := getTeachSession(data.SessionToken)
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

	encodedName := encodeGB2312URL(ts.StudentName)
	lastError := ""

	for _, teachURL := range ts.TeachBaseURLs {
		for attempt := 0; attempt < maxRetries; attempt++ {
			if attempt > 0 {
				time.Sleep(retryDelay)
			}

			pageURL := fmt.Sprintf("%s/xskbcx.aspx?xh=%s&xm=%s&gnmkdm=N121603",
				teachURL, ts.StudentID, encodedName)

			headers := map[string]string{
				"Referer": fmt.Sprintf("%s/xs_main.aspx?xh=%s", teachURL, ts.StudentID),
				"Accept":  "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
			}

			req, _ := http.NewRequest("GET", pageURL, nil)
			req.Header.Set("User-Agent", "Mozilla/5.0")
			for k, v := range headers {
				req.Header.Set(k, v)
			}

			client := *ts.Client
			client.Timeout = reqTimeout
			resp, err := client.Do(req)
			if err != nil {
				lastError = "请求超时"
				continue
			}
			body, _ := io.ReadAll(resp.Body)
			resp.Body.Close()

			if resp.StatusCode != 200 {
				lastError = fmt.Sprintf("HTTP %d", resp.StatusCode)
				continue
			}

			// GB2312解码
			html := decodeGB2312(body)

			// 从页面提取姓名
			if ts.StudentName == "" {
				nameRe := regexp.MustCompile(`id=["']xhxm["'][^>]*>([^<]+)</span>`)
				if m := nameRe.FindStringSubmatch(html); len(m) >= 2 {
					ts.StudentName = strings.TrimSpace(strings.Replace(m[1], "同学", "", -1))
				}
			}

			if strings.Contains(html, "Table1") || strings.Contains(strings.ToLower(html), "kbcx") || strings.Contains(html, "课表") {
				schedule := parseScheduleHTML(html)

				// 如果指定学年/学期或GET没拿到数据，POST
				if (data.Year != "" || data.Semester != "") && strings.Contains(html, "__VIEWSTATE") {
					schedule = postScheduleQuery(ts, teachURL, pageURL, html, headers, data.Year, data.Semester, reqTimeout)
				} else if schedule["count"].(int) == 0 && strings.Contains(html, "__VIEWSTATE") {
					schedule = postScheduleQuery(ts, teachURL, pageURL, html, headers, "", "", reqTimeout)
				}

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
			lastError = "课表页面无预期内容"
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
		SessionToken   string `json:"session_token"`
		CongestionMode bool   `json:"congestion_mode"`
	}
	readJSON(r, &data)

	ts, errMsg := getTeachSession(data.SessionToken)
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

	encodedName := encodeGB2312URL(ts.StudentName)
	lastError := ""

	for _, teachURL := range ts.TeachBaseURLs {
		for attempt := 0; attempt < maxRetries; attempt++ {
			if attempt > 0 {
				time.Sleep(retryDelay)
			}

			pageURL := fmt.Sprintf("%s/xscjcx.aspx?xh=%s&xm=%s&gnmkdm=N121605",
				teachURL, ts.StudentID, encodedName)

			headers := map[string]string{
				"Referer": fmt.Sprintf("%s/xs_main.aspx?xh=%s", teachURL, ts.StudentID),
				"Accept":  "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
			}

			req, _ := http.NewRequest("GET", pageURL, nil)
			req.Header.Set("User-Agent", "Mozilla/5.0")
			for k, v := range headers {
				req.Header.Set(k, v)
			}

			client := *ts.Client
			client.Timeout = reqTimeout
			resp, err := client.Do(req)
			if err != nil {
				lastError = "请求超时"
				continue
			}
			body, _ := io.ReadAll(resp.Body)
			resp.Body.Close()

			if resp.StatusCode != 200 {
				lastError = fmt.Sprintf("HTTP %d", resp.StatusCode)
				continue
			}

			// GB2312解码
			html := decodeGB2312(body)

			if ts.StudentName == "" {
				nameRe := regexp.MustCompile(`id=["']xhxm["'][^>]*>([^<]+)</span>`)
				if m := nameRe.FindStringSubmatch(html); len(m) >= 2 {
					ts.StudentName = strings.TrimSpace(strings.Replace(m[1], "同学", "", -1))
				}
			}

			grades := parseGradesHTML(html)

			if grades["count"].(int) == 0 && strings.Contains(html, "__VIEWSTATE") {
				grades = postGradesQuery(ts, teachURL, pageURL, html, headers)
			}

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
		mainURL := fmt.Sprintf("%s/xs_main.aspx?xh=%s", teachURL, ts.StudentID)
		req, _ := http.NewRequest("GET", mainURL, nil)
		req.Header.Set("Referer", teachURL+"/default2.aspx")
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

func postScheduleQuery(ts *TeachSession, teachURL, pageURL, html string, headers map[string]string, targetYear, targetSemester string, timeout time.Duration) map[string]interface{} {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return map[string]interface{}{"grid": []interface{}{}, "courses": []interface{}{}, "count": 0}
	}

	// 提取VIEWSTATE
	viewstate, _ := doc.Find(`input[name="__VIEWSTATE"]`).Attr("value")
	eventval, _ := doc.Find(`input[name="__EVENTVALIDATION"]`).Attr("value")

	// 查找学年/学期下拉框
	findSelect := func(key string) *goquery.Selection {
		sel := doc.Find(fmt.Sprintf(`select[id*="%s" i]`, key))
		if sel.Length() == 0 {
			sel = doc.Find(fmt.Sprintf(`select[name*="%s" i]`, key))
		}
		return sel
	}

	// 获取默认选中值或匹配用户指定值
	matchOption := func(sel *goquery.Selection, target string) (string, string) {
		if sel.Length() == 0 {
			return "", ""
		}
		selectName, _ := sel.Attr("name")
		if selectName == "" {
			selectName, _ = sel.Attr("id")
		}

		selectedVal := ""
		sel.Find("option").Each(func(i int, opt *goquery.Selection) {
			val, _ := opt.Attr("value")
			label := strings.TrimSpace(opt.Text())
			_, isSelected := opt.Attr("selected")
			if isSelected {
				selectedVal = val
				if selectedVal == "" {
					selectedVal = label
				}
			}
		})

		if target != "" {
			target = strings.TrimSpace(target)
			sel.Find("option").Each(func(i int, opt *goquery.Selection) {
				val, _ := opt.Attr("value")
				label := strings.TrimSpace(opt.Text())
				if target == val || target == label || strings.Contains(val, target) || strings.Contains(label, target) {
					if val != "" {
						selectedVal = val
					} else {
						selectedVal = label
					}
				}
			})
		}

		if selectedVal == "" {
			first := sel.Find("option").First()
			if first.Length() > 0 {
				selectedVal, _ = first.Attr("value")
				if selectedVal == "" {
					selectedVal = strings.TrimSpace(first.Text())
				}
			}
		}
		return selectName, selectedVal
	}

	xnSel := findSelect("xn")
	xqSel := findSelect("xq")
	xnName, xnVal := matchOption(xnSel, targetYear)
	xqName, xqVal := matchOption(xqSel, targetSemester)

	log.Printf("[%s] POST课表查询: 学年=%s, 学期=%s", ts.StudentID, xnVal, xqVal)

	// 构建POST表单
	form := url.Values{}
	form.Set("__VIEWSTATE", viewstate)
	if eventval != "" {
		form.Set("__EVENTVALIDATION", eventval)
	}
	if xnName != "" {
		form.Set(xnName, xnVal)
	}
	if xqName != "" {
		form.Set(xqName, xqVal)
	}

	req, _ := http.NewRequest("POST", pageURL, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
	for k, v := range headers {
		req.Header.Set(k, v)
	}

	client := *ts.Client
	client.Timeout = timeout
	resp, err := client.Do(req)
	if err != nil {
		log.Printf("[%s] POST课表请求失败: %v", ts.StudentID, err)
		return map[string]interface{}{"grid": []interface{}{}, "courses": []interface{}{}, "count": 0}
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	if resp.StatusCode == 200 {
		postHTML := decodeGB2312(body)
		return parseScheduleHTML(postHTML)
	}

	return map[string]interface{}{"grid": []interface{}{}, "courses": []interface{}{}, "count": 0}
}

func postGradesQuery(ts *TeachSession, teachURL, pageURL, html string, headers map[string]string) map[string]interface{} {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return map[string]interface{}{"grades": []interface{}{}, "count": 0, "average_grade": 0}
	}

	// 提取VIEWSTATE
	viewstate, _ := doc.Find(`input[name="__VIEWSTATE"]`).Attr("value")
	eventval, _ := doc.Find(`input[name="__EVENTVALIDATION"]`).Attr("value")

	// 构建POST表单 — 点击"历年成绩"按钮
	form := url.Values{}
	form.Set("__VIEWSTATE", viewstate)
	if eventval != "" {
		form.Set("__EVENTVALIDATION", eventval)
	}
	form.Set("btn_zcj", "历年成绩")

	// 添加所有下拉框字段（保持默认值）
	doc.Find("select").Each(func(i int, sel *goquery.Selection) {
		name, _ := sel.Attr("name")
		if name != "" {
			selected := sel.Find("option[selected]")
			val := ""
			if selected.Length() > 0 {
				val, _ = selected.Attr("value")
			}
			form.Set(name, val)
		}
	})

	log.Printf("[%s] POST成绩查询: %v", ts.StudentID, form.Encode()[:min(200, len(form.Encode()))])

	req, _ := http.NewRequest("POST", pageURL, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
	for k, v := range headers {
		req.Header.Set(k, v)
	}

	client := *ts.Client
	client.Timeout = 15 * time.Second
	resp, err := client.Do(req)
	if err != nil {
		log.Printf("[%s] POST成绩请求失败: %v", ts.StudentID, err)
		return map[string]interface{}{"grades": []interface{}{}, "count": 0, "average_grade": 0}
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	if resp.StatusCode == 200 {
		postHTML := decodeGB2312(body)
		return parseGradesHTML(postHTML)
	}

	return map[string]interface{}{"grades": []interface{}{}, "count": 0, "average_grade": 0}
}

// ══════════════════════════════════════════
// 快捷登录（使用站内存储的密码）
// ══════════════════════════════════════════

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

	uid := ResolveToken(token)
	if uid == nil {
		jsonError(w, 401, "无效令牌，请重新登录站点")
		return
	}

	user, err := GetUserByID(*uid)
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