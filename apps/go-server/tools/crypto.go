// tools/crypto.go — AES-256-GCM password encryption
package tools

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

var encryptionKey []byte

func init() {
	secret := os.Getenv("TEACH_ENCRYPTION_KEY")
	if secret == "" {
		log.Println("[crypto] WARNING: TEACH_ENCRYPTION_KEY not set; using ephemeral in-memory key")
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
		return "", err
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
	decoded, err := base64.StdEncoding.DecodeString(value)
	if err != nil {
		return false
	}
	return len(decoded) >= 28
}
