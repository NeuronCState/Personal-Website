package teach

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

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


