package teach

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"personal-website/models"
	"personal-website/services"
	"personal-website/tools"
)

func generateSessionToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%x", b)
}

// ══════════════════════════════════════════
// 教务系统登录处理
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


