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


