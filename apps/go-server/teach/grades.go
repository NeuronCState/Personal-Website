package teach

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"github.com/PuerkitoBio/goquery"
)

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



