package teach

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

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


