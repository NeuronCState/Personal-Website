-- 000001_init.up.sql
-- Initial schema for personal-website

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