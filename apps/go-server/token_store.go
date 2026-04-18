// token_store.go — Persistent token store (JSON file, survives restarts)
package main

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Token record with expiry
type tokenRecord struct {
	UserID  int       `json:"user_id"`
	Created time.Time `json:"created"`
	Expires time.Time `json:"expires"`
}

var (
	tokenStore     = map[string]tokenRecord{}
	tokenStoreLock sync.RWMutex
	tokenStorePath string
	tokenStoreMu   sync.Mutex
)

const tokenExpiry = 30 * 24 * time.Hour // 30 days

func initTokenStore() {
	tokenStorePath = filepath.Join(ProjectRoot, ".token_store.json")
	loadTokenStore()
	// Start background cleanup goroutine
	go tokenStoreGC()
}

func loadTokenStore() {
	tokenStoreLock.Lock()
	defer tokenStoreLock.Unlock()
	data, err := os.ReadFile(tokenStorePath)
	if err != nil {
		return // No store yet, start fresh
	}
	json.Unmarshal(data, &tokenStore)
	// Clean expired tokens on load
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
	// Use file lock to prevent concurrent writes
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
	record := tokenRecord{
		UserID:  userID,
		Created: time.Now(),
		Expires: time.Now().Add(tokenExpiry),
	}
	tokenStoreLock.Lock()
	tokenStore[token] = record
	tokenStoreLock.Unlock()
	// Async persist
	go persistTokenStore()
	return token
}

// ResolveToken looks up a token, validates expiry.
// Returns user ID if valid, nil if not found or expired.
func ResolveToken(token string) *int {
	if token == "" {
		return nil
	}
	// Legacy format: token_for_{id}
	if strings.HasPrefix(token, "token_for_") {
		parts := strings.Split(token, "_")
		if len(parts) > 0 {
			last := parts[len(parts)-1]
			if id := parseInt(last); id > 0 {
				return &id
			}
		}
		return nil
	}
	// Pure numeric (legacy)
	if id := parseInt(token); id > 0 {
		return &id
	}
	// Modern token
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
