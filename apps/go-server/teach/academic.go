package teach

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"

	"github.com/PuerkitoBio/goquery"
)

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


