import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '..', 'data');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const dbPath = path.join(dataDir, 'workshop.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT DEFAULT '',
      name TEXT NOT NULL UNIQUE,
      is_mercedes INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      zone TEXT NOT NULL DEFAULT 'Workshop',
      description TEXT DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      aliases TEXT DEFAULT '',
      sku TEXT DEFAULT '',
      barcode TEXT DEFAULT '',
      item_type TEXT NOT NULL DEFAULT 'part',
      category TEXT NOT NULL DEFAULT 'Mercedes OEM',
      location_id INTEGER REFERENCES locations(id) ON DELETE SET NULL,
      shelf TEXT DEFAULT '',
      quantity REAL NOT NULL DEFAULT 0,
      min_quantity REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'pcs',
      unit_cost REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'available',
      checked_out_to TEXT DEFAULT '',
      checked_out_note TEXT DEFAULT '',
      checked_out_at TEXT DEFAULT NULL,
      supplier TEXT DEFAULT '',
      photo_data TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
      item_name TEXT NOT NULL,
      action TEXT NOT NULL,
      qty_change REAL DEFAULT 0,
      qty_after REAL DEFAULT 0,
      person_name TEXT DEFAULT '',
      job_note TEXT DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Safe migrations for existing workshop.db
  const cols = db.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
  if (!cols.includes('barcode')) {
    db.exec("ALTER TABLE items ADD COLUMN barcode TEXT DEFAULT ''");
  }
  if (!cols.includes('shelf')) {
    db.exec("ALTER TABLE items ADD COLUMN shelf TEXT DEFAULT ''");
    // Copy existing location codes into shelf column for simplicity
    db.exec(`
      UPDATE items
      SET shelf = COALESCE(
        (SELECT code FROM locations WHERE locations.id = items.location_id),
        ''
      )
      WHERE shelf = ''
    `);
  }

  // Always make sure real workshop suppliers exist
  seedDefaultSuppliers();
}

export function seedDefaultSuppliers() {
  const suppliers = [
    { code: '2', name: 'MB Motors S.A', is_mercedes: 1, notes: 'Mercedes-Benz Official Dealer' },
    { code: '07221', name: 'STERN MOTOR', is_mercedes: 1, notes: 'Mercedes-Benz Official Dealer' },
    { code: '139', name: 'AD BOSCH RECANVIS, S.L.', is_mercedes: 0, notes: 'Bosch & Auto Parts' },
    { code: '1', name: 'Euma Pro 2020 S.L.U', is_mercedes: 0, notes: 'Workshop Materials' },
    { code: '07225', name: 'AICRAG', is_mercedes: 0, notes: 'Auto Parts' },
    { code: '28', name: 'Suministros Del Color Refinish S.L', is_mercedes: 0, notes: 'Paint & Refinish' },
    { code: '07261', name: 'SURVENTIS COATINGS S.L.U', is_mercedes: 0, notes: 'Paint & Coatings' },
    { code: '60', name: 'Romacar Abs S.L.U.', is_mercedes: 0, notes: 'Dealer Parts' },
    { code: '58', name: 'Volkswagen Group España Distribucion S.A.', is_mercedes: 0, notes: 'VAG Parts' },
    { code: '133', name: 'Nex Tyres S.L', is_mercedes: 0, notes: 'Tyres' },
    { code: '61', name: 'Quadis Recambios', is_mercedes: 0, notes: 'Multi-brand Parts' },
    { code: '07252', name: 'AUSER CONCEPT 3000 S.A.', is_mercedes: 0, notes: 'Dealer Parts' },
    { code: '65', name: 'Mastertrac', is_mercedes: 0, notes: 'Parts & Equipment' },
    { code: '68', name: 'Servei-Diesel Barcelona 2016 S.L.', is_mercedes: 0, notes: 'Diesel Parts' },
    { code: '41', name: 'Recambios Y Accesorios Gaudí S.L', is_mercedes: 0, notes: 'Auto Parts' },
    { code: '09', name: 'QUADIS MUNICH', is_mercedes: 0, notes: 'BMW / MINI Parts' },
    { code: '52', name: 'CAETANO BARCELONA PREMIUM S.L', is_mercedes: 0, notes: 'Dealer Parts' },
    { code: '134', name: 'MOGADEALER', is_mercedes: 0, notes: 'Dealer Parts' },
    { code: '34', name: 'Rodi Motor Services', is_mercedes: 0, notes: 'Tyres & Service' },
    { code: '78', name: 'Coplast-3', is_mercedes: 0, notes: 'Body Supplies' },
    { code: '160', name: 'Pomma Recambios', is_mercedes: 0, notes: 'Spare Parts' },
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO suppliers (code, name, is_mercedes, notes)
    VALUES (?, ?, ?, ?)
  `);
  for (const s of suppliers) {
    stmt.run(s.code, s.name, s.is_mercedes, s.notes);
  }
}

export function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : '';
}

export function setSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value || '').trim());
}
