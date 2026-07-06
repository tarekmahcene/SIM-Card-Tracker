const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.join(__dirname, '..', 'data', 'sim-tracker.db');
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('admin','user')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sim_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    phone_number TEXT,
    serial_number TEXT,
    offer TEXT,
    handover_signed TEXT CHECK(handover_signed IN ('OUI','NON')) DEFAULT 'NON',
    activation_date TEXT,
    signature_date TEXT,
    company TEXT DEFAULT 'Baladna',
    handover_location TEXT,
    side_note TEXT,
    comments TEXT,
    status TEXT NOT NULL CHECK(status IN ('active','resilie')) DEFAULT 'active',
    resiliation_date TEXT,
    fingerprint_given INTEGER NOT NULL DEFAULT 1,
    id_number_given INTEGER NOT NULL DEFAULT 1,
    id_number TEXT,
    nationality TEXT,
    position TEXT,
    it_ticket_ref TEXT,
    signed_decharge_file TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id),
    updated_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS m2m_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    msisdn TEXT,
    offer TEXT,
    serial_number TEXT,
    client_account_number TEXT,
    account_name TEXT,
    usage_note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id),
    updated_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS ihd_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    msisdn TEXT,
    offer TEXT,
    serial_number TEXT,
    client_account_number TEXT,
    account_name TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id),
    updated_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    user_name TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    details TEXT,
    created_at TEXT NOT NULL
  );
`);

// Migration for databases created before id_number/nationality/position/it_ticket_ref/
// signed_decharge_file existed.
const simCardColumns = db.prepare('PRAGMA table_info(sim_cards)').all().map(c => c.name);
for (const col of ['id_number', 'nationality', 'position', 'it_ticket_ref', 'signed_decharge_file']) {
  if (!simCardColumns.includes(col)) {
    db.exec(`ALTER TABLE sim_cards ADD COLUMN ${col} TEXT`);
  }
}

module.exports = db;
