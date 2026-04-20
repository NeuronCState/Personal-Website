// models/db.go — database connection for the personal-website module
package models

import (
	"database/sql"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"
)

var DB *sql.DB

// InitDB opens the SQLite database and runs migrations.
func InitDB(projectRoot string) error {
	dbDir := filepath.Join(projectRoot, "instance")
	os.MkdirAll(dbDir, 0755)
	dbPath := filepath.Join(dbDir, "personal_website.db")

	var err error
	DB, err = sql.Open("sqlite", dbPath+"?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)")
	if err != nil {
		return fmt.Errorf("open db: %w", err)
	}
	DB.SetMaxOpenConns(4)
	DB.SetMaxIdleConns(2)
	DB.SetConnMaxLifetime(24 * time.Hour)

	if err = DB.Ping(); err != nil {
		return err
	}

	tables := `
	CREATE TABLE IF NOT EXISTS users (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		username VARCHAR(80) UNIQUE NOT NULL,
		real_name VARCHAR(80) DEFAULT '',
		nickname VARCHAR(80) DEFAULT '',
		email VARCHAR(120) UNIQUE NOT NULL,
		password_hash VARCHAR(255) NOT NULL DEFAULT '',
		webvpn_password_plain VARCHAR(255) DEFAULT '',
		teach_password_plain VARCHAR(255) DEFAULT '',
		grade VARCHAR(20) DEFAULT '',
		major VARCHAR(120) DEFAULT '',
		avatar_url VARCHAR(255) DEFAULT '',
		bio TEXT DEFAULT '',
		location VARCHAR(120) DEFAULT '',
		gender VARCHAR(30) DEFAULT '未设定',
		github_url VARCHAR(255) DEFAULT '',
		linkedin_url VARCHAR(255) DEFAULT '',
		contact VARCHAR(120) DEFAULT '',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		is_active BOOLEAN DEFAULT 1,
		is_verified BOOLEAN DEFAULT 0
	);

	CREATE TABLE IF NOT EXISTS posts (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		content TEXT NOT NULL,
		category VARCHAR(50) NOT NULL,
		post_type VARCHAR(20) DEFAULT 'wall',
		title VARCHAR(200) DEFAULT '',
		html_content TEXT DEFAULT '',
		attachments TEXT DEFAULT '',
		author_id INTEGER REFERENCES users(id),
		is_anonymous BOOLEAN DEFAULT 0,
		device VARCHAR(100) DEFAULT '',
		likes INTEGER DEFAULT 0,
		views INTEGER DEFAULT 0,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS comments (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		post_id INTEGER NOT NULL REFERENCES posts(id),
		content TEXT NOT NULL,
		author_id INTEGER REFERENCES users(id),
		is_anonymous BOOLEAN DEFAULT 0,
		reply_to_id INTEGER,
		reply_to_name VARCHAR(100) DEFAULT '',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS notifications (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id),
		type VARCHAR(30) DEFAULT 'reply',
		content TEXT DEFAULT '',
		source_user_name VARCHAR(100) DEFAULT '',
		post_id INTEGER,
		comment_id INTEGER,
		is_read BOOLEAN DEFAULT 0,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS feedbacks (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id),
		content TEXT NOT NULL,
		device VARCHAR(100) DEFAULT '',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category);
	CREATE INDEX IF NOT EXISTS idx_posts_post_type ON posts(post_type);
	CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at);
	CREATE INDEX IF NOT EXISTS idx_comments_post_id ON comments(post_id);
	CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
	CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);
	CREATE INDEX IF NOT EXISTS idx_feedbacks_user_id ON feedbacks(user_id);

	-- RSS 订阅聚合器
	CREATE TABLE IF NOT EXISTS rss_sources (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER REFERENCES users(id),
		title VARCHAR(200) DEFAULT '',
		url VARCHAR(500) NOT NULL,
		category VARCHAR(50) DEFAULT 'other',
		last_fetch DATETIME,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS rss_items (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		source_id INTEGER REFERENCES rss_sources(id),
		title VARCHAR(200) DEFAULT '',
		link VARCHAR(500) DEFAULT '',
		description TEXT DEFAULT '',
		pub_date DATETIME,
		is_read BOOLEAN DEFAULT 0,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	-- 站内公告
	CREATE TABLE IF NOT EXISTS announcements (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		title VARCHAR(200) NOT NULL,
		content TEXT NOT NULL,
		is_pinned BOOLEAN DEFAULT 0,
		is_active BOOLEAN DEFAULT 1,
		author_id INTEGER REFERENCES users(id),
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE INDEX IF NOT EXISTS idx_rss_sources_user_id ON rss_sources(user_id);
	CREATE INDEX IF NOT EXISTS idx_rss_items_source_id ON rss_items(source_id);
	CREATE INDEX IF NOT EXISTS idx_rss_items_pub_date ON rss_items(pub_date);
	CREATE INDEX IF NOT EXISTS idx_announcements_is_active ON announcements(is_active);
	`
	if _, err = DB.Exec(tables); err != nil {
		return fmt.Errorf("create tables: %w", err)
	}

	runMigrations()

	log.Println("[DB] SQLite initialized:", dbPath)
	return nil
}

func runMigrations() {
	migrate := func(table, column, ddl string) {
		cols := getTableColumns(table)
		if _, exists := cols[column]; !exists {
			if _, err := DB.Exec(ddl); err != nil {
				log.Printf("[DB] 迁移警告 %s.%s: %v", table, column, err)
			} else {
				log.Printf("[DB] 迁移成功: %s.%s", table, column)
			}
		}
	}
	migrate("posts", "post_type", "ALTER TABLE posts ADD COLUMN post_type VARCHAR(20) DEFAULT 'wall'")
	migrate("posts", "title", "ALTER TABLE posts ADD COLUMN title VARCHAR(200) DEFAULT ''")
	migrate("posts", "html_content", "ALTER TABLE posts ADD COLUMN html_content TEXT DEFAULT ''")
	migrate("posts", "attachments", "ALTER TABLE posts ADD COLUMN attachments TEXT DEFAULT ''")
	migrate("posts", "device", "ALTER TABLE posts ADD COLUMN device VARCHAR(100) DEFAULT ''")
	migrate("users", "gender", "ALTER TABLE users ADD COLUMN gender VARCHAR(30) DEFAULT '未设定'")
	migrate("comments", "reply_to_id", "ALTER TABLE comments ADD COLUMN reply_to_id INTEGER")
	migrate("comments", "reply_to_name", "ALTER TABLE comments ADD COLUMN reply_to_name VARCHAR(100) DEFAULT ''")
}

func getTableColumns(table string) map[string]bool {
	cols := make(map[string]bool)
	rows, err := DB.Query(fmt.Sprintf("PRAGMA table_info(%s)", table))
	if err != nil {
		return cols
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull int
		var dflt *string
		var pk int
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err == nil {
			cols[name] = true
		}
	}
	return cols
}

// Close closes the database connection.
func Close() {
	if DB != nil {
		DB.Close()
	}
}
