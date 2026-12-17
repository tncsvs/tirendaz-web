import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DB_PATH = process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'tirendaz.sqlite');

let instance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (instance) return instance;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initSchema(db);
  instance = db;
  return db;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS authors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT,
      affiliation TEXT,
      bio_tr TEXT DEFAULT '',
      bio_en TEXT DEFAULT '',
      bio_hu TEXT DEFAULT '',
      bio_pl TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id TEXT NOT NULL,
      lang TEXT NOT NULL CHECK(lang IN ('tr', 'en', 'hu', 'pl')),
      slug TEXT NOT NULL,
      legacy_id INTEGER,
      title TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      tldr TEXT DEFAULT '',
      content_md TEXT NOT NULL,
      margin_items_json TEXT DEFAULT '[]',
      cover_image TEXT DEFAULT '',
      cover_caption TEXT DEFAULT '',
      category TEXT DEFAULT 'genel',
      tags_json TEXT DEFAULT '[]',
      author_id INTEGER REFERENCES authors(id) ON DELETE SET NULL,
      focus_keyword TEXT DEFAULT '',
      meta_title TEXT DEFAULT '',
      meta_description TEXT DEFAULT '',
      faq_json TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft', 'published', 'archived', 'trash')),
      published_at TEXT DEFAULT (datetime('now')),
      reading_time_min INTEGER DEFAULT 5,
      pdf_path TEXT DEFAULT '',
      pdf_size_kb INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(lang, slug)
    );

    CREATE INDEX IF NOT EXISTS idx_articles_lang_status ON articles(lang, status, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_articles_group ON articles(group_id);
    CREATE INDEX IF NOT EXISTS idx_articles_legacy ON articles(lang, legacy_id);
    CREATE INDEX IF NOT EXISTS idx_articles_author ON articles(author_id);

    CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
      title,
      subtitle,
      tldr,
      content_md,
      tags_json,
      category,
      content='articles',
      content_rowid='id',
      tokenize='unicode61 remove_diacritics 2'
    );

    CREATE TRIGGER IF NOT EXISTS articles_ai AFTER INSERT ON articles BEGIN
      INSERT INTO articles_fts(rowid, title, subtitle, tldr, content_md, tags_json, category)
      VALUES (new.id, new.title, new.subtitle, new.tldr, new.content_md, new.tags_json, new.category);
    END;

    CREATE TRIGGER IF NOT EXISTS articles_ad AFTER DELETE ON articles BEGIN
      INSERT INTO articles_fts(articles_fts, rowid, title, subtitle, tldr, content_md, tags_json, category)
      VALUES ('delete', old.id, old.title, old.subtitle, old.tldr, old.content_md, old.tags_json, old.category);
    END;

    CREATE TRIGGER IF NOT EXISTS articles_au AFTER UPDATE ON articles BEGIN
      INSERT INTO articles_fts(articles_fts, rowid, title, subtitle, tldr, content_md, tags_json, category)
      VALUES ('delete', old.id, old.title, old.subtitle, old.tldr, old.content_md, old.tags_json, old.category);
      INSERT INTO articles_fts(rowid, title, subtitle, tldr, content_md, tags_json, category)
      VALUES (new.id, new.title, new.subtitle, new.tldr, new.content_md, new.tags_json, new.category);
    END;

    CREATE TABLE IF NOT EXISTS glossary_terms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lang TEXT NOT NULL CHECK(lang IN ('tr', 'en', 'hu', 'pl')),
      term TEXT NOT NULL,
      definition TEXT NOT NULL,
      preferred_seo_term TEXT DEFAULT '',
      replace_from_json TEXT DEFAULT '[]',
      UNIQUE(lang, term)
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      failed_attempts INTEGER DEFAULT 0,
      locked_until TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      ip_hash TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS page_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      article_id INTEGER REFERENCES articles(id) ON DELETE CASCADE,
      lang TEXT NOT NULL,
      visitor_hash TEXT NOT NULL,
      referrer TEXT DEFAULT '',
      country TEXT DEFAULT '',
      scroll_depth INTEGER DEFAULT 0,
      read_seconds INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_views_article_date ON page_views(article_id, created_at);

    CREATE TABLE IF NOT EXISTS pdf_downloads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      lang TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS search_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lang TEXT NOT NULL,
      query TEXT NOT NULL,
      results_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_user_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_type TEXT DEFAULT '',
      target_id TEXT DEFAULT '',
      details TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Ensure default settings
  db.prepare(`INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)`).run('seo_assistant_enabled', 'true');
}

export function normalizeTurkishForFts(q: string): string {
  return q
    .trim()
    .replace(/["'*;()^~:\\/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
