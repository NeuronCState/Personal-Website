package teach

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math/big"
	"net/http"
	"crypto/rsa"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/PuerkitoBio/goquery"
	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/transform"
	"personal-website/models"
	"personal-website/services"
	"personal-website/tools"
)

type TeachSession struct {
	StudentID     string
	StudentName   string
	NameExtracted bool
	Client        *http.Client
	TeachBaseURLs []string
	CreatedAt     time.Time
	LastActivity  time.Time
}


// RSAEncryptPassword 加密教务系统密码


func RSAEncryptPassword(password, publicKeyURL string, client *http.Client) (string, error) {
	// 获取公钥
	req, _ := http.NewRequest("GET", publicKeyURL, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Referer", publicKeyURL[:len(publicKeyURL)-len("login_getPublicKey.html")]+"login_slogin.html")
	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("获取公钥失败: %v", err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	var keyData struct {
		Modulus  string `json:"modulus"`
		Exponent string `json:"exponent"`
	}
	if err := json.Unmarshal(body, &keyData); err != nil {
		return "", fmt.Errorf("解析公钥失败: %v", err)
	}

	// 解码公钥
	modulusBytes, err := base64.StdEncoding.DecodeString(keyData.Modulus)
	if err != nil {
		return "", fmt.Errorf("解码modulus失败: %v", err)
	}
	expBytes, err := base64.StdEncoding.DecodeString(keyData.Exponent)
	if err != nil {
		return "", fmt.Errorf("解码exponent失败: %v", err)
	}

	// 构建RSA公钥
	n := new(big.Int).SetBytes(modulusBytes)
	e := int(new(big.Int).SetBytes(expBytes).Int64())
	pubKey := &rsa.PublicKey{N: n, E: e}

	// 加密密码 (PKCS1v15)
	encrypted, err := rsa.EncryptPKCS1v15(rand.Reader, pubKey, []byte(password))
	if err != nil {
		return "", fmt.Errorf("RSA加密失败: %v", err)
	}

	return base64.StdEncoding.EncodeToString(encrypted), nil
}

func (ts *TeachSession) IsExpired() bool {
	return time.Since(ts.CreatedAt) > 2*time.Hour
}

func (ts *TeachSession) Touch() {
	ts.LastActivity = time.Now()
}



func extractToken(r *http.Request) string {
	token := r.Header.Get("Authorization")
	if strings.HasPrefix(token, "Bearer ") {
		token = token[7:]
	}
	if token == "" {
		if c, err := r.Cookie("token"); err == nil {
			token = c.Value
		}
	}
	return token
}



func getTeachSession(token string) (*TeachSession, string) {
	teachSessionsMu.RLock()
	defer teachSessionsMu.RUnlock()

	ts, ok := teachSessions[token]
	if !ok {
		return nil, "会话不存在"
	}

	if ts.IsExpired() {
		delete(teachSessions, token)
		return nil, "会话已过期"
	}

	ts.Touch()
	return ts, ""
}



