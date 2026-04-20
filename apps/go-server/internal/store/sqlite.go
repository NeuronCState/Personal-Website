// internal/store/sqlite.go — SQLite connection management
package store

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"
)

// DB is the global database connection.
var DB *sql.DB

// Open opens (or creates) the SQLite database and applies pragmas.
func Open(projectRoot string) (*sql.DB, error) {
	dbDir := filepath.Join(projectRoot, "instance")
	os.MkdirAll(dbDir, 0755)
	dbPath := filepath.Join(dbDir, "personal_website.db")

	db, err := sql.Open("sqlite", dbPath+"?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)&_pragma=foreign_keys(ON)")
	if err != nil {
		return nil, fmt.Errorf("open db: %w", err)
	}
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(2)
	db.SetConnMaxLifetime(24 * time.Hour)

	if err = db.Ping(); err != nil {
		return nil, err
	}

	DB = db
	return db, nil
}

// Close closes the database connection.
func Close() {
	if DB != nil {
		DB.Close()
	}
}
