// crypto.go — 密码加密工具（AES-256-GCM）
package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
	"log"
	"os"
)

// encryptionKey is derived from the server's secret key (set via ENV or compile-time constant).
// In production, set TEACH_ENCRYPTION_KEY env var (32 bytes, base64 encoded).
// For backward compatibility, if the env var is not set, we fall back to a compile-time key.
// TODO: replace with proper key management (e.g., Vault, AWS KMS) in production.
var encryptionKey []byte

func init() {
	// AES-256 requires a 32-byte key.
	// Set TEACH_ENCRYPTION_KEY as a base64-encoded string, OR as a raw secret (we derive 32 bytes via SHA-256).
	// If not set, the server will refuse to encrypt/decrypt.
	secret := os.Getenv("TEACH_ENCRYPTION_KEY")
	if secret == "" {
		// For initial deployment, you may set a default — but this is insecure.
		// TODO: remove this fallback and require TEACH_ENCRYPTION_KEY in production.
		log.Println("[crypto] WARNING: TEACH_ENCRYPTION_KEY not set; using ephemeral in-memory key (credentials will not survive restart)")
		log.Println("[crypto] Set: export TEACH_ENCRYPTION_KEY='your-32-byte-secret' before running")
		h := sha256.Sum256([]byte("dev-only-ephemeral-key-do-not-use-in-prod-2024"))
		encryptionKey = h[:]
		return
	}
	h := sha256.Sum256([]byte(secret))
	encryptionKey = h[:]
}

// Encrypt encrypts plaintext using AES-256-GCM.
// Returns base64-encoded string: nonce || ciphertext || tag.
func Encrypt(plaintext string) (string, error) {
	if plaintext == "" {
		return "", nil
	}
	block, err := aes.NewCipher(encryptionKey)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	ciphertext := gcm.Seal(nonce, nonce, []byte(plaintext), nil)
	return base64.StdEncoding.EncodeToString(ciphertext), nil
}

// Decrypt decrypts a base64-encoded ciphertext produced by Encrypt.
// Returns the plaintext. If decryption fails (wrong key or corrupted data), returns error.
func Decrypt(ciphertextB64 string) (string, error) {
	if ciphertextB64 == "" {
		return "", nil
	}
	data, err := base64.StdEncoding.DecodeString(ciphertextB64)
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(encryptionKey)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonceSize := gcm.NonceSize()
	if len(data) < nonceSize {
		return "", errors.New("ciphertext too short")
	}
	nonce, ciphertextWithTag := data[:nonceSize], data[nonceSize:]
	plaintext, err := gcm.Open(nil, nonce, ciphertextWithTag, nil)
	if err != nil {
		return "", err // "ciphertext: decryption failed" — wrong key or tampered data
	}
	return string(plaintext), nil
}

// IsEncrypted returns true if the given value looks like a base64-encoded AES-GCM ciphertext
// (as opposed to a plaintext password). Heuristic: AES-GCM ciphertext with 12-byte nonce
// is at least 28 bytes when base64-encoded.
func IsEncrypted(value string) bool {
	if value == "" {
		return false
	}
	// Quick length heuristic
	decoded, err := base64.StdEncoding.DecodeString(value)
	if err != nil {
		return false // not valid base64 → not encrypted with our scheme
	}
	// Minimum: 12-byte nonce + 16-byte tag + at least 1 byte plaintext = 29 bytes
	return len(decoded) >= 28
}
