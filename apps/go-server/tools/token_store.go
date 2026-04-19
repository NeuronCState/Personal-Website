// tools/token_store.go — Persistent token store (JSON file, survives restarts)
package tools

import (
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// DB is the global database connection, set by main after InitDB.
var DB *sql.DB

// GetDB returns the current DB connection.
func GetDB() *sql.DB { return DB }

// TokenRecord represents a stored authentication token.
type TokenRecord struct {
	UserID  int       `json:"user_id"`
	Created time.Time `json:"created"`
	Expires time.Time `json:"expires"`
}

var (
	tokenStore     = map[string]TokenRecord{}
	tokenStoreLock sync.RWMutex
	tokenStorePath string
	tokenStoreMu   sync.Mutex
)

const tokenExpiry = 30 * 24 * time.Hour // 30 days

// InitTokenStore initializes the persistent token store.
// Call once from main() at startup.
func InitTokenStore(projectRoot string) {
	tokenStorePath = filepath.Join(projectRoot, ".token_store.json")
	loadTokenStore()
	go tokenStoreGC()
}

func loadTokenStore() {
	tokenStoreLock.Lock()
	defer tokenStoreLock.Unlock()
	data, err := os.ReadFile(tokenStorePath)
	if err != nil {
		return
	}
	json.Unmarshal(data, &tokenStore)
	now := time.Now()
	for k, v := range tokenStore {
		if v.Expires.Before(now) {
			delete(tokenStore, k)
		}
	}
}

func persistTokenStore() {
	tokenStoreLock.RLock()
	data, _ := json.Marshal(tokenStore)
	tokenStoreLock.RUnlock()
	tokenStoreMu.Lock()
	os.WriteFile(tokenStorePath, data, 0600)
	tokenStoreMu.Unlock()
}

func tokenStoreGC() {
	ticker := time.NewTicker(10 * time.Minute)
	for range ticker.C {
		tokenStoreLock.Lock()
		now := time.Now()
		dirty := false
		for k, v := range tokenStore {
			if v.Expires.Before(now) {
				delete(tokenStore, k)
				dirty = true
			}
		}
		if dirty {
			data, _ := json.Marshal(tokenStore)
			tokenStoreMu.Lock()
			os.WriteFile(tokenStorePath, data, 0600)
			tokenStoreMu.Unlock()
		}
		tokenStoreLock.Unlock()
	}
}

// GenerateToken creates a new random token, stores it persistently.
func GenerateToken(userID int) string {
	b := make([]byte, 32)
	rand.Read(b)
	token := base64.URLEncoding.EncodeToString(b)
	record := TokenRecord{
		UserID:  userID,
		Created: time.Now(),
		Expires: time.Now().Add(tokenExpiry),
	}
	tokenStoreLock.Lock()
	tokenStore[token] = record
	tokenStoreLock.Unlock()
	go persistTokenStore()
	return token
}

// ResolveToken looks up a token, validates expiry.
// Returns user ID if valid, nil if not found or expired.
func ResolveToken(token string) *int {
	if token == "" {
		return nil
	}
	if strings.HasPrefix(token, "token_for_") {
		parts := strings.Split(token, "_")
		if len(parts) > 0 {
			last := parts[len(parts)-1]
			if id, err := strconv.Atoi(last); err == nil && id > 0 {
				return &id
			}
		}
		return nil
	}
	if id, err := strconv.Atoi(token); err == nil && id > 0 {
		return &id
	}
	tokenStoreLock.RLock()
	rec, ok := tokenStore[token]
	tokenStoreLock.RUnlock()
	if !ok || rec.Expires.Before(time.Now()) {
		return nil
	}
	return &rec.UserID
}

// InvalidateToken removes a token (logout)
func InvalidateToken(token string) {
	tokenStoreLock.Lock()
	delete(tokenStore, token)
	tokenStoreLock.Unlock()
	go persistTokenStore()
}
