// +build ignore

package main

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"regexp"
	"strings"
	"time"
)

func main() {
	studentID := "YOUR_STUDENT_ID"    // 替换为你的学号
	teachPassword := "YOUR_PASSWORD" // 替换为你的密码
	teachURL := "https://webvpn.lixin.edu.cn" // 替换为实际URL

	jar, _ := cookiejar.New(nil)
	client := &http.Client{Jar: jar}
	
	// 1. GET login page
	fmt.Println("=== Step 1: GET login page ===")
	req, _ := http.NewRequest("GET", teachURL+"/xtgl/login_slogin.html", nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
	resp, err := client.Do(req)
	if err != nil {
		fmt.Printf("GET error: %v\n", err)
		return
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	loginHTML := string(body)
	
	fmt.Printf("Status: %d\n", resp.StatusCode)
	fmt.Printf("Cookies: %v\n", resp.Cookies())
	
	// 2. Extract csrftoken
	csrfRe := regexp.MustCompile(`id=["']csrftoken["'][^>]*value=["']([^"']+)["']`)
	csrftoken := ""
	if m := csrfRe.FindStringSubmatch(loginHTML); len(m) >= 2 {
		csrftoken = m[1]
		fmt.Printf("csrftoken from HTML: %s\n", csrftoken)
	}
	if csrftoken == "" {
		for _, c := range resp.Cookies() {
			if c.Name == "csrftoken" {
				csrftoken = c.Value
				fmt.Printf("csrftoken from cookie: %s\n", csrftoken)
			}
		}
	}
	
	// Print all form fields in the login page
	fmt.Println("\n=== Form fields found ===")
	formFieldRe := regexp.MustCompile(`<input[^>]*name=["']([^"']+)["'][^>]*>`)
	fields := formFieldRe.FindAllStringSubmatch(loginHTML, -1)
	for _, f := range fields {
		fmt.Printf("  Field: %s\n", f[1])
	}
	
	// Print hidden fields
	hiddenRe := regexp.MustCompile(`<input[^>]*type=["']hidden["'][^>]*>`)
	hiddenFields := hiddenRe.FindAllString(loginHTML, -1)
	fmt.Printf("Hidden fields: %d\n", len(hiddenFields))
	for _, hf := range hiddenFields {
		nameRe := regexp.MustCompile(`name=["']([^"']+)["']`)
		valRe := regexp.MustCompile(`value=["']([^"']*)["']`)
		name := nameRe.FindStringSubmatch(hf)
		val := valRe.FindStringSubmatch(hf)
		if len(name) > 1 {
			fmt.Printf("  %s = %s\n", name[1], val[1] if len(val) > 1 else "(empty)")
		}
	}

	// 3. POST login
	fmt.Println("\n=== Step 2: POST login ===")
	form := url.Values{}
	form.Set("csrftoken", csrftoken)
	form.Set("language", "zh_CN")
	form.Set("yhm", studentID)
	form.Set("mm", teachPassword)
	form.Set("ydType", "webvpn")
	
	fmt.Printf("Form data: %s\n", form.Encode())
	
	loginReq, _ := http.NewRequest("POST", teachURL+"/xtgl/login_slogin.html", strings.NewReader(form.Encode()))
	loginReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	loginReq.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
	loginReq.Header.Set("Referer", teachURL+"/xtgl/login_slogin.html")
	
	// Don't follow redirects to see the actual response
	noRedir := &http.Client{Jar: jar}
	noRedir.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		return http.ErrUseLastResponse
	}
	
	loginResp, err := noRedir.Do(loginReq)
	if err != nil {
		fmt.Printf("POST error: %v\n", err)
		return
	}
	
	loginBody, _ := io.ReadAll(loginResp.Body)
	loginResp.Body.Close()
	
	fmt.Printf("Status: %d\n", loginResp.StatusCode)
	fmt.Printf("Location: %s\n", loginResp.Header.Get("Location"))
	fmt.Printf("Cookies after POST: %v\n", loginResp.Cookies())
	fmt.Printf("Response body length: %d\n", len(loginBody))
	
	// If 200, print error message
	if loginResp.StatusCode == 200 {
		fmt.Printf("Response body (first 2000 chars):\n%s\n", string(loginBody[:min(2000, len(loginBody))]))
		
		// Try to find error message
		alertRe := regexp.MustCompile(`alert\(['\"]([^'\"]+)['\"]\)`)
		if m := alertRe.FindStringSubmatch(string(loginBody)); len(m) >= 2 {
			fmt.Printf("Alert message: %s\n", m[1])
		}
	}
	
	// If redirect, follow it
	if loginResp.StatusCode == 302 || loginResp.StatusCode == 303 {
		redirectURL := loginResp.Header.Get("Location")
		fmt.Printf("Redirecting to: %s\n", redirectURL)
		
		// Follow with the original client (with redirect)
		mainReq, _ := http.NewRequest("GET", redirectURL, nil)
		mainReq.Header.Set("User-Agent", "Mozilla/5.0")
		mainResp, err := client.Do(mainReq)
		if err != nil {
			fmt.Printf("Redirect error: %v\n", err)
			return
		}
		mainBody, _ := io.ReadAll(mainResp.Body)
		mainResp.Body.Close()
		fmt.Printf("Main page status: %d\n", mainResp.StatusCode)
		
		// Extract name
		nameRe := regexp.MustCompile(`id=["']?xhxm["']?[^>]*>([^<]+)</span>`)
		if m := nameRe.FindStringSubmatch(string(mainBody)); len(m) >= 2 {
			fmt.Printf("Student name: %s\n", m[1])
		}
	}
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
