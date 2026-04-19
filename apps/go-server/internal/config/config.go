// internal/config/config.go — centralized configuration
package config

import (
	"log"
	"os"
)

type Config struct {
	Port            string
	DBPath          string
	JWTSecret       string
	EncryptionKey   string
	LogPort         string
	CORSAllowed     string
	TokenStorePath  string
	SearchIndexPath string
	UploadDir       string
}

func Load() *Config {
	return &Config{
		Port:            getEnv("PORT", "8000"),
		DBPath:          getEnv("DB_PATH", "instance/personal_website.db"),
		JWTSecret:       getEnv("JWT_SECRET", "dev-jwt-secret-change-in-prod"),
		EncryptionKey:   getEnv("TEACH_ENCRYPTION_KEY", ""),
		LogPort:         getEnv("LOG_PORT", "8001"),
		CORSAllowed:     getEnv("CORS_ALLOWED_ORIGINS", ""),
		TokenStorePath:  getEnv("TOKEN_STORE_PATH", ".token_store.json"),
		SearchIndexPath: getEnv("SEARCH_INDEX_PATH", "search_index"),
		UploadDir:       getEnv("UPLOAD_DIR", "uploads/blog"),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func MustLoad() *Config {
	cfg := Load()
	if cfg.Port == "" {
		log.Fatal("PORT not set and no default available")
	}
	return cfg
}