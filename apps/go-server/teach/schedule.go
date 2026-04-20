package teach

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/transform"
)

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


