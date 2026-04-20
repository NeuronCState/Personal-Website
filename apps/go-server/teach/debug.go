package teach

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"

	"github.com/PuerkitoBio/goquery"
)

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


