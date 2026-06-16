import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'

const DB_VERSION = 16

let db: Database.Database

export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialized — call initDb() first')
  return db
}

export function initDb(): void {
  const dbPath = join(app.getPath('userData'), 'billing.db')
  db = new Database(dbPath)

  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  migrate(db)
}

function migrate(db: Database.Database): void {
  const currentVersion = (db.pragma('user_version', { simple: true }) as number) ?? 0

  if (currentVersion < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS llc (
        id      INTEGER PRIMARY KEY,
        name    TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        contact TEXT NOT NULL DEFAULT ''
      );

      INSERT OR IGNORE INTO llc (id, name, address, contact) VALUES (1, '', '', '');

      CREATE TABLE IF NOT EXISTS districts (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        name            TEXT NOT NULL,
        address         TEXT NOT NULL DEFAULT '',
        billing_contact TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS clients (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        name         TEXT NOT NULL,
        district_id  INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
        billing_rate REAL NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS config (
        id                    INTEGER PRIMARY KEY,
        absentee_rate_percent REAL    NOT NULL DEFAULT 50.0,
        last_run_timestamp    TEXT,
        calendar_id           TEXT    NOT NULL DEFAULT 'primary'
      );

      INSERT OR IGNORE INTO config (id, absentee_rate_percent, calendar_id)
        VALUES (1, 50.0, 'primary');

      CREATE TABLE IF NOT EXISTS events (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        google_event_id TEXT UNIQUE NOT NULL,
        date           TEXT NOT NULL,
        start_time     TEXT NOT NULL,
        end_time       TEXT NOT NULL,
        duration_hours REAL NOT NULL DEFAULT 0,
        location       TEXT NOT NULL DEFAULT '',
        client_name    TEXT NOT NULL DEFAULT '',
        client_id      INTEGER REFERENCES clients(id) ON DELETE SET NULL,
        district_id    INTEGER REFERENCES districts(id) ON DELETE SET NULL,
        reason         TEXT NOT NULL DEFAULT '',
        absent         INTEGER NOT NULL DEFAULT 0,
        mileage        REAL NOT NULL DEFAULT 0,
        billed_hours   REAL NOT NULL DEFAULT 0,
        billed_amount  REAL NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_events_date        ON events(date);
      CREATE INDEX IF NOT EXISTS idx_events_client_id   ON events(client_id);
      CREATE INDEX IF NOT EXISTS idx_events_district_id ON events(district_id);
    `)

    db.pragma('user_version = 1')
  }

  if (currentVersion < 2) {
    db.exec('ALTER TABLE districts ADD COLUMN billing_rate REAL NOT NULL DEFAULT 0')
    db.exec('ALTER TABLE clients DROP COLUMN billing_rate')
    db.pragma('user_version = 2')
  }

  if (currentVersion < 3) {
    db.exec('ALTER TABLE config ADD COLUMN mileage_rate REAL NOT NULL DEFAULT 0')
    db.pragma('user_version = 3')
  }

  if (currentVersion < 4) {
    db.exec("ALTER TABLE config ADD COLUMN company_tag TEXT NOT NULL DEFAULT ''")
    db.pragma('user_version = 4')
  }

  if (currentVersion < 5) {
    db.exec("ALTER TABLE config ADD COLUMN maps_api_key TEXT NOT NULL DEFAULT ''")
    db.pragma('user_version = 5')
  }

  if (currentVersion < 6) {
    db.exec("ALTER TABLE config ADD COLUMN office_address TEXT NOT NULL DEFAULT ''")
    db.pragma('user_version = 6')
  }

  if (currentVersion < 7) {
    db.exec('ALTER TABLE llc ADD COLUMN logo_path TEXT')
    db.pragma('user_version = 7')
  }

  if (currentVersion < 8) {
    db.exec('ALTER TABLE llc ADD COLUMN header_image_path TEXT')
    db.pragma('user_version = 8')
  }

  if (currentVersion < 9) {
    db.exec("ALTER TABLE districts ADD COLUMN billing_email TEXT NOT NULL DEFAULT ''")
    db.pragma('user_version = 9')
  }

  if (currentVersion < 10) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS invoice_counter (
        id          INTEGER PRIMARY KEY,
        last_number INTEGER NOT NULL DEFAULT 0
      );
      INSERT OR IGNORE INTO invoice_counter (id, last_number) VALUES (1, 0);
    `)
    db.pragma('user_version = 10')
  }

  if (currentVersion < 11) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS invoices (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_number TEXT    NOT NULL UNIQUE,
        district_id    INTEGER NOT NULL REFERENCES districts(id) ON DELETE RESTRICT,
        period_start   TEXT    NOT NULL,
        period_end     TEXT    NOT NULL,
        total_amount   REAL    NOT NULL DEFAULT 0,
        due_date       TEXT    NOT NULL,
        paid           INTEGER NOT NULL DEFAULT 0,
        paid_date      TEXT,
        pdf_path       TEXT    NOT NULL DEFAULT '',
        created_at     TEXT    NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_invoices_district_id ON invoices(district_id);
      CREATE INDEX IF NOT EXISTS idx_invoices_due_date    ON invoices(due_date);
      CREATE INDEX IF NOT EXISTS idx_invoices_paid        ON invoices(paid);
    `)
    db.pragma('user_version = 11')
  }

  if (currentVersion < 12) {
    db.exec('ALTER TABLE invoices ADD COLUMN reminder_sent_at TEXT')
    db.pragma('user_version = 12')
  }

  if (currentVersion < 13) {
    db.exec('ALTER TABLE invoices ADD COLUMN payment_method TEXT')
    db.pragma('user_version = 13')
  }

  if (currentVersion < 14) {
    db.exec("ALTER TABLE invoices ADD COLUMN misc_charges TEXT NOT NULL DEFAULT '[]'")
    db.pragma('user_version = 14')
  }

  if (currentVersion < 15) {
    // Enforce one ledger entry per (district, period_start, period_end).
    // Any pre-existing duplicates keep the highest id (most recent); older ones are removed first.
    db.exec(`
      DELETE FROM invoices
      WHERE id NOT IN (
        SELECT MAX(id)
        FROM invoices
        GROUP BY district_id, period_start, period_end
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_district_period
        ON invoices(district_id, period_start, period_end);
    `)
    db.pragma('user_version = 15')
  }

  if (currentVersion < 16) {
    db.exec('ALTER TABLE events ADD COLUMN mileage_locked INTEGER NOT NULL DEFAULT 0')
    db.pragma('user_version = 16')
  }
}
