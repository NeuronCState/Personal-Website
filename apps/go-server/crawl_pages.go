// +build ignore

package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math/big"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/transform"
)

var (
	studentID      = "25180002"
	webvpnPassword = "CCHF9452"
	teachPassword  = "xicmO1-de@zpos"
	baseDir        = "/tmp/jwxt_pages"
)

func main() {
	os.MkdirAll(baseDir, 0755)

	client := &http.Client{
		Jar: mustNewCookieJar(),
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 {
				return fmt.Errorf("too many redirects")
			}
			return nil
		},
	}

	// WebVPN Login
	fmt.Println("[1/4] WebVPN 登录...")
	if err := webVPNLogin(client); err != nil {
		log.Fatal("WebVPN登录失败:", err)
	}
	fmt.Println("  ✓ WebVPN 登录成功")

	// Teach Login
	fmt.Println("[2/4] 教务系统登录...")
	teachBase, err := teachLogin(client)
	if err != nil {
		log.Fatal("教务登录失败:", err)
	}
	fmt.Println("  ✓ 教务登录成功, base:", teachBase)

	// Fetch pages
	fmt.Println("[3/4] 抓取页面...")
	pages := []struct {
		name string
		url  string
		method string
		postData string
	}{
		{"01_login_page", teachBase + "/xtgl/login_slogin.html", "GET", ""},
		{"02_user_info", teachBase + "/xtgl/index_cxYhxxIndex.html?xt=jw&localeKey=zh_CN&gnmkdm=index", "GET", ""},
		{"03_menu", teachBase + "/xtgl/index_cxWdyy.html?localeKey=zh_CN&gnmkdm=index", "POST", ""},
		{"04_schedule_get", teachBase + "/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151", "GET", ""},
		{"05_schedule_post", teachBase + "/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151", "POST", "xnm=2025&xqm=3"},
		{"06_grades_post", teachBase + "/cjcx/cjcx_cxDgXscj.html?gnmkdm=N305005", "POST", "xnm=2025&xqm=3&xnmc=&xqmc="},
		{"07_exams", teachBase + "/kwgl/kscx_cxXsksxxIndex.html?gnmkdm=N358105", "POST", ""},
		{"08_academic_status", teachBase + "/xsxy/xsxyqk_cxXsxyqkIndex.html?gnmkdm=N105515", "POST", ""},
		{"09_free_classroom", teachBase + "/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155", "POST", ""},
		{"10_self_elective", teachBase + "/xsxk/zzxkyzb_cxZzxkYzbIndex.html?gnmkdm=N253512", "POST", ""},
		{"11_teaching_plan", teachBase + "/jxzxjhgl/jxzxjhck_cxJxzxjhckIndex.html?gnmkdm=N153540", "POST", ""},
		{"12_student_eval", teachBase + "/xspjgl/xspj_cxXspjIndex.html?gnmkdm=N401605", "POST", ""},
		{"13_project_register", teachBase + "/jxrwbmgl/jxrwxmbm_cxJxrwxmbmIndex.html?gnmkdm=N2511", "POST", ""},
		{"14_retake_query", teachBase + "/cxkccx/cxkccx_cxCxkccxIndex.html?gnmkdm=N255720", "POST", ""},
		{"15_class_schedule_week", teachBase + "/kbcx/xskbcxZccx_cxXskbcxIndex.html?gnmkdm=N2154", "POST", "xnm=2025&xqm=3"},
		{"16_class_schedule_batch", teachBase + "/kbdy/bjkbdy_cxBjkbdyIndex.html?gnmkdm=N214505", "POST", ""},
		{"17_retake_register", teachBase + "/cxbm/cxbm_cxXscxbmIndex.html?gnmkdm=N1056", "POST", ""},
		{"18_student_info", teachBase + "/xsxxxggl/xsgrxxwh_cxXsgrxx.html?gnmkdm=N100801", "POST", ""},
	}

	for _, p := range pages {
		fmt.Printf("\n  --- %s ---\n", p.name)
		body, err := fetchPage(client, p.url, p.method, p.postData)
		if err != nil {
			fmt.Printf("  ✗ 错误: %v\n", err)
			continue
		}
		save(p.name, body)
		printPreview(body)
	}

	fmt.Printf("\n[4/4] 完成! 文件保存在: %s\n", baseDir)
}

// ─── WebVPN Login ──────────────────────────────────────────────

func webVPNLogin(client *http.Client) error {
	resp, err := client.Get("https://webvpn.synu.edu.cn/users/sign_in")
	if err != nil {
		return err
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	html := string(body)

	csrfRe := regexp.MustCompile(`name="authenticity_token" value="([^"]+)"`)
	m := csrfRe.FindStringSubmatch(html)
	if len(m) < 2 {
		return fmt.Errorf("未找到CSRF token")
	}
	csrfToken := m[1]

	// 验证码
	for attempt := 0; attempt < 5; attempt++ {
		captchaResp, err := client.Get(fmt.Sprintf("https://webvpn.synu.edu.cn/rucaptcha/?t=%d", time.Now().UnixMilli()))
		if err != nil || captchaResp.StatusCode != 200 {
			continue
		}
		captchaData, _ := io.ReadAll(captchaResp.Body)
		captchaResp.Body.Close()
		if len(captchaData) < 100 {
			continue
		}

		captchaText, err := ocr(captchaData)
		if err != nil || len(captchaText) < 3 {
			time.Sleep(300 * time.Millisecond)
			continue
		}
		fmt.Printf("  验证码: %s\n", captchaText)

		form := url.Values{
			"utf8":                   {"✓"},
			"authenticity_token":     {csrfToken},
			"user[login]":           {studentID},
			"user[password]":        {webvpnPassword},
			"user[dymatice_code]":   {"unknown"},
			"user[otp_with_capcha]": {"false"},
			"_rucaptcha":            {captchaText},
			"commit":                {"登录 Login"},
		}

		noRedir := *client
		noRedir.CheckRedirect = func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		}
		postResp, err := noRedir.Post("https://webvpn.synu.edu.cn/users/sign_in",
			"application/x-www-form-urlencoded", strings.NewReader(form.Encode()))
		if err != nil {
			return err
		}
		io.ReadAll(postResp.Body)
		postResp.Body.Close()

		if postResp.StatusCode == 302 {
			loc := postResp.Header.Get("Location")
			if !strings.Contains(loc, "sign_in") {
				client.Get(loc) // 跟随重定向
				return nil
			}
		}
		time.Sleep(300 * time.Millisecond)
	}
	return fmt.Errorf("WebVPN登录失败")
}

// ─── Teach Login ───────────────────────────────────────────────

func teachLogin(client *http.Client) (string, error) {
	teachBase := "https://jwxt.webvpn.synu.edu.cn/jwglxt"

	resp, err := client.Get(teachBase + "/xtgl/login_slogin.html")
	if err != nil || resp.StatusCode != 200 {
		return "", fmt.Errorf("无法访问登录页: %v", err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	html := string(body)

	// csrftoken
	csrfRe := regexp.MustCompile(`id=["']?csrftoken["\']?[^>]*value=["\']([^"\']+)["\']`)
	m := csrfRe.FindStringSubmatch(html)
	if len(m) < 2 {
		return "", fmt.Errorf("未找到csrftoken")
	}
	csrftoken := m[1]

	// 公钥
	keyResp, err := client.Get(teachBase + "/xtgl/login_getPublicKey.html")
	if err != nil {
		return "", err
	}
	keyBody, _ := io.ReadAll(keyResp.Body)
	keyResp.Body.Close()
	var keyData struct {
		Modulus  string `json:"modulus"`
		Exponent string `json:"exponent"`
	}
	json.Unmarshal(keyBody, &keyData)

	// RSA 加密
	encPass := rsaEncrypt(teachPassword, keyData.Modulus, keyData.Exponent)

	// POST 登录
	postData := fmt.Sprintf("csrftoken=%s&language=zh_CN&ydType=&yhm=%s&mm=%s&mm=%s",
		url.QueryEscape(csrftoken), studentID, url.QueryEscape(encPass), url.QueryEscape(encPass))

	req, _ := http.NewRequest("POST", teachBase+"/xtgl/login_slogin.html", strings.NewReader(postData))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Referer", teachBase+"/xtgl/login_slogin.html")
	req.Header.Set("Origin", teachBase)

	resp, err = client.Do(req)
	if err != nil {
		return "", err
	}
	respBody, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	if resp.StatusCode == 200 && !strings.Contains(string(respBody), "name=\"yhm\"") {
		// 成功
		return teachBase, nil
	}
	if resp.StatusCode == 302 {
		return teachBase, nil
	}
	return "", fmt.Errorf("教务登录失败 status=%d", resp.StatusCode)
}

// ─── Fetch ─────────────────────────────────────────────────────

func fetchPage(client *http.Client, targetURL, method, postData string) ([]byte, error) {
	var req *http.Request
	var err error

	if method == "POST" && postData != "" {
		req, err = http.NewRequest("POST", targetURL, strings.NewReader(postData))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	} else {
		req, err = http.NewRequest("GET", targetURL, nil)
	}
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Referer", "https://jwxt.webvpn.synu.edu.cn/jwglxt/xtgl/index_initMenu.html")

	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	body, err := io.ReadAll(resp.Body)
	resp.Body.Close()
	return body, err
}

// ─── Helpers ───────────────────────────────────────────────────

func mustNewCookieJar() *cookiejar.Jar {
	jar, _ := cookiejar.New(nil)
	return jar
}

func save(name, content string) {
	path := filepath.Join(baseDir, name+".html")
	os.WriteFile(path, []byte(content), 0644)
	fmt.Printf("  保存: %s (%d bytes)\n", path, len(content))
}

func printPreview(body []byte) {
	text := regexp.MustCompile(`<[^>]+>`).ReplaceAllString(string(body), " ")
	text = regexp.MustCompile(`\s+`).ReplaceAllString(text, " ")
	text = strings.TrimSpace(text)
	if len(text) > 300 {
		text = text[:300]
	}
	fmt.Printf("  预览: %s\n", text)
}

func rsaEncrypt(password, modulusHex, exponentHex string) string {
	modulusBytes, _ := base64.StdEncoding.DecodeString(modulusHex)
	expBytes, _ := base64.StdEncoding.DecodeString(exponentHex)
	n := new(big.Int).SetBytes(modulusBytes)
	e := int(new(big.Int).SetBytes(expBytes).Int64())

	pubKey := &rsa.PublicKey{N: n, E: e}
	encrypted, _ := rsa.EncryptPKCS1v15(rand.Reader, pubKey, []byte(password))
	return base64.StdEncoding.EncodeToString(encrypted)
}

func rand.Reader {}

// OCR placeholder - returns empty string to avoid complexity
func ocr(imageData []byte) (string, error) {
	// Write to temp file and call Python OCR
	tmp := "/tmp/_captcha.png"
	os.WriteFile(tmp, imageData, 0644)
	defer os.Remove(tmp)

	// Use existing OCR service
	resp, err := http.Post("http://127.0.0.1:8002/ocr", "application/json",
		strings.NewReader(fmt.Sprintf(`{"image":"%s"}`, base64.StdEncoding.EncodeToString(imageData))))
	if err == nil {
		var r struct {
			Data struct{ Text string } `json:"data"`
		}
		if json.NewDecoder(resp.Body).Decode(&r) == nil {
			resp.Body.Close()
			text := ""
			for _, c := range r.Data.Text {
				if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') {
					text += string(c)
				}
			}
			return strings.ToUpper(text), nil
		}
		resp.Body.Close()
	}
	return "", fmt.Errorf("OCR failed")
}

// Fix: import crypto/rsa and math/big properly
import (
	"crypto/rand"
	"crypto/rsa"
)
