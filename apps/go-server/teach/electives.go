package teach

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
)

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


