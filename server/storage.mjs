import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';
import {
  BASIC_TOYOTA_ITEMS,
  BASIC_WORKSHOP_ITEMS,
  DEFAULT_SUPPLIERS,
} from './seedData.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const POSTGRES_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const IS_VERCEL = Boolean(process.env.VERCEL);

export const storageMode = POSTGRES_URL
  ? 'postgres'
  : IS_VERCEL
    ? 'sqlite-ephemeral'
    : 'sqlite-local';

let pgSql = null;
let sqliteDb = null;
let initPromise = null;

async function ensureSqlite() {
  if (sqliteDb) return sqliteDb;
  const { DatabaseSync } = await import('node:sqlite');
  const dbDir = IS_VERCEL ? os.tmpdir() : path.resolve(__dirname, '..', 'data');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const dbFile = path.join(dbDir, 'workshop.db');
  sqliteDb = new DatabaseSync(dbFile);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec('PRAGMA journal_mode = WAL;');

  sqliteDb.exec(`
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
      brand TEXT NOT NULL DEFAULT 'General',
      category TEXT NOT NULL DEFAULT 'General',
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

  const cols = sqliteDb.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
  if (!cols.includes('barcode')) sqliteDb.exec("ALTER TABLE items ADD COLUMN barcode TEXT DEFAULT ''");
  if (!cols.includes('shelf')) {
    sqliteDb.exec("ALTER TABLE items ADD COLUMN shelf TEXT DEFAULT ''");
    sqliteDb.exec("UPDATE items SET shelf = COALESCE((SELECT code FROM locations WHERE locations.id = items.location_id), '') WHERE shelf = ''");
  }
  if (!cols.includes('brand')) sqliteDb.exec("ALTER TABLE items ADD COLUMN brand TEXT NOT NULL DEFAULT 'General'");

  sqliteDb.exec(`
    UPDATE items SET brand = 'Mercedes'
    WHERE (brand IS NULL OR brand = '' OR brand = 'General')
      AND (lower(supplier) LIKE '%mb motors%' OR lower(supplier) LIKE '%stern%' OR lower(name) LIKE '%mercedes%' OR sku LIKE 'A %' OR sku LIKE 'N %')
  `);
  sqliteDb.exec(`
    UPDATE items SET brand = 'Toyota'
    WHERE (brand IS NULL OR brand = '' OR brand = 'General')
      AND (lower(supplier) LIKE '%toyota%' OR lower(name) LIKE '%toyota%')
  `);

  const supStmt = sqliteDb.prepare('INSERT OR IGNORE INTO suppliers (code, name, is_mercedes, notes) VALUES (?, ?, ?, ?)');
  for (const s of DEFAULT_SUPPLIERS) supStmt.run(s.code, s.name, s.is_mercedes, s.notes);

  const total = sqliteDb.prepare('SELECT COUNT(*) AS count FROM items').get().count;
  if (total === 0) {
    seedItemsSqlite([...BASIC_WORKSHOP_ITEMS, ...BASIC_TOYOTA_ITEMS]);
  } else {
    const toy = sqliteDb.prepare("SELECT COUNT(*) AS count FROM items WHERE lower(brand) = 'toyota'").get().count;
    if (toy === 0) seedItemsSqlite(BASIC_TOYOTA_ITEMS);
  }

  return sqliteDb;
}

function seedItemsSqlite(list) {
  const now = new Date().toISOString();
  const stmt = sqliteDb.prepare(`
    INSERT INTO items (name, aliases, sku, barcode, brand, category, shelf, supplier, quantity, min_quantity, unit, notes, is_sample, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  for (const it of list) {
    const ex = sqliteDb
      .prepare("SELECT id FROM items WHERE lower(name) = lower(?) OR (sku != '' AND lower(sku) = lower(?))")
      .get(it.name, it.sku);
    if (!ex) {
      stmt.run(
        it.name,
        it.aliases || '',
        it.sku || '',
        (it.sku || '').replace(/[^A-Za-z0-9]/g, ''),
        it.brand || 'General',
        it.category || 'General',
        it.shelf || '',
        it.supplier || '',
        it.quantity,
        it.min_quantity,
        it.unit || 'pcs',
        it.notes || '',
        now,
        now
      );
    }
  }
}

async function ensurePostgres() {
  if (pgSql) return pgSql;
  pgSql = neon(POSTGRES_URL);

  await pgSql`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT DEFAULT ''
    )
  `;
  await pgSql`
    CREATE TABLE IF NOT EXISTS suppliers (
      id SERIAL PRIMARY KEY,
      code TEXT DEFAULT '',
      name TEXT NOT NULL UNIQUE,
      is_mercedes INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await pgSql`
    CREATE TABLE IF NOT EXISTS items (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      aliases TEXT DEFAULT '',
      sku TEXT DEFAULT '',
      barcode TEXT DEFAULT '',
      brand TEXT NOT NULL DEFAULT 'General',
      category TEXT NOT NULL DEFAULT 'General',
      shelf TEXT DEFAULT '',
      quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
      min_quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'pcs',
      unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
      supplier TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await pgSql`
    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
      item_name TEXT NOT NULL,
      action TEXT NOT NULL,
      qty_change DOUBLE PRECISION DEFAULT 0,
      qty_after DOUBLE PRECISION DEFAULT 0,
      person_name TEXT DEFAULT '',
      job_note TEXT DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  for (const s of DEFAULT_SUPPLIERS) {
    await pgSql`
      INSERT INTO suppliers (code, name, is_mercedes, notes)
      VALUES (${s.code}, ${s.name}, ${s.is_mercedes}, ${s.notes})
      ON CONFLICT (name) DO NOTHING
    `;
  }

  const [{ count }] = await pgSql`SELECT COUNT(*)::int AS count FROM items`;
  if (count === 0) {
    await seedItemsPostgres([...BASIC_WORKSHOP_ITEMS, ...BASIC_TOYOTA_ITEMS]);
  }
  return pgSql;
}

async function seedItemsPostgres(list) {
  for (const it of list) {
    const barcode = (it.sku || '').replace(/[^A-Za-z0-9]/g, '');
    await pgSql`
      INSERT INTO items (name, aliases, sku, barcode, brand, category, shelf, supplier, quantity, min_quantity, unit, notes, is_sample)
      VALUES (${it.name}, ${it.aliases || ''}, ${it.sku || ''}, ${barcode}, ${it.brand || 'General'}, ${it.category || 'General'}, ${it.shelf || ''}, ${it.supplier || ''}, ${it.quantity}, ${it.min_quantity}, ${it.unit || 'pcs'}, ${it.notes || ''}, 1)
    `;
  }
}

export async function initStorage() {
  if (!initPromise) {
    initPromise = POSTGRES_URL ? ensurePostgres() : ensureSqlite();
  }
  await initPromise;
}

export const storage = {
  mode: storageMode,

  async getSetting(key) {
    await initStorage();
    if (POSTGRES_URL) {
      const rows = await pgSql`SELECT value FROM settings WHERE key = ${key}`;
      return rows[0]?.value || '';
    }
    const row = sqliteDb.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : '';
  },

  async setSetting(key, value) {
    await initStorage();
    const val = String(value || '').trim();
    if (POSTGRES_URL) {
      await pgSql`
        INSERT INTO settings (key, value) VALUES (${key}, ${val})
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
      `;
      return;
    }
    sqliteDb
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, val);
  },

  async listSuppliers() {
    await initStorage();
    if (POSTGRES_URL) {
      return await pgSql`
        SELECT s.*, (SELECT COUNT(*)::int FROM items i WHERE lower(i.supplier) = lower(s.name)) AS item_count
        FROM suppliers s
        ORDER BY s.is_mercedes DESC, s.name ASC
      `;
    }
    return sqliteDb
      .prepare(`
        SELECT s.*, (SELECT COUNT(*) FROM items i WHERE lower(i.supplier) = lower(s.name)) AS item_count
        FROM suppliers s
        ORDER BY s.is_mercedes DESC, s.name ASC
      `)
      .all();
  },

  async addSupplier({ name, code = '', is_mercedes = 0, notes = '' }) {
    await initStorage();
    const cleanName = String(name).trim();
    const cleanCode = String(code).trim();
    const cleanNotes = String(notes).trim();
    const isMb = is_mercedes ? 1 : 0;
    if (POSTGRES_URL) {
      const rows = await pgSql`
        INSERT INTO suppliers (code, name, is_mercedes, notes)
        VALUES (${cleanCode}, ${cleanName}, ${isMb}, ${cleanNotes})
        RETURNING *
      `;
      return rows[0];
    }
    const info = sqliteDb
      .prepare('INSERT INTO suppliers (code, name, is_mercedes, notes) VALUES (?, ?, ?, ?)')
      .run(cleanCode, cleanName, isMb, cleanNotes);
    return sqliteDb.prepare('SELECT * FROM suppliers WHERE id = ?').get(info.lastInsertRowid);
  },

  async ensureSupplierName(name) {
    const clean = String(name || '').trim();
    if (!clean) return;
    await initStorage();
    if (POSTGRES_URL) {
      await pgSql`INSERT INTO suppliers (name) VALUES (${clean}) ON CONFLICT (name) DO NOTHING`;
    } else {
      sqliteDb.prepare('INSERT OR IGNORE INTO suppliers (name) VALUES (?)').run(clean);
    }
  },

  async deleteSupplier(id) {
    await initStorage();
    if (POSTGRES_URL) {
      const rows = await pgSql`DELETE FROM suppliers WHERE id = ${id} RETURNING id`;
      return rows.length > 0;
    }
    return sqliteDb.prepare('DELETE FROM suppliers WHERE id = ?').run(id).changes > 0;
  },

  async listItems() {
    await initStorage();
    if (POSTGRES_URL) {
      return await pgSql`SELECT * FROM items ORDER BY updated_at DESC, name ASC`;
    }
    return sqliteDb
      .prepare(`
        SELECT i.*, COALESCE(NULLIF(i.shelf, ''), l.code, '') AS shelf
        FROM items i
        LEFT JOIN locations l ON l.id = i.location_id
        ORDER BY i.updated_at DESC, i.name ASC
      `)
      .all();
  },

  async getItem(id) {
    await initStorage();
    if (POSTGRES_URL) {
      const rows = await pgSql`SELECT * FROM items WHERE id = ${id}`;
      return rows[0] || null;
    }
    return sqliteDb.prepare('SELECT * FROM items WHERE id = ?').get(id) || null;
  },

  async createItem(data, person = 'Taller') {
    await initStorage();
    await this.ensureSupplierName(data.supplier);
    const now = new Date().toISOString();
    if (POSTGRES_URL) {
      const rows = await pgSql`
        INSERT INTO items (name, aliases, sku, barcode, brand, category, shelf, supplier, quantity, min_quantity, unit, unit_cost, notes, is_sample, created_at, updated_at)
        VALUES (${data.name}, ${data.aliases}, ${data.sku}, ${data.barcode}, ${data.brand}, ${data.category}, ${data.shelf}, ${data.supplier}, ${data.quantity}, ${data.min_quantity}, ${data.unit}, ${data.unit_cost}, ${data.notes}, 0, ${now}, ${now})
        RETURNING *
      `;
      const created = rows[0];
      if (created && created.quantity > 0) {
        await pgSql`
          INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
          VALUES (${created.id}, ${created.name}, 'IN', ${created.quantity}, ${created.quantity}, ${person}, 'Alta inicial', ${now})
        `;
      }
      return created;
    }

    const info = sqliteDb
      .prepare(`
        INSERT INTO items (name, aliases, sku, barcode, brand, category, shelf, supplier, quantity, min_quantity, unit, unit_cost, notes, is_sample, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `)
      .run(
        data.name,
        data.aliases,
        data.sku,
        data.barcode,
        data.brand,
        data.category,
        data.shelf,
        data.supplier,
        data.quantity,
        data.min_quantity,
        data.unit,
        data.unit_cost,
        data.notes,
        now,
        now
      );
    const created = sqliteDb.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
    if (created && created.quantity > 0) {
      sqliteDb
        .prepare(`
          INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
          VALUES (?, ?, 'IN', ?, ?, ?, 'Alta inicial', ?)
        `)
        .run(created.id, created.name, created.quantity, created.quantity, person, now);
    }
    return created;
  },

  async updateItem(id, data) {
    await initStorage();
    await this.ensureSupplierName(data.supplier);
    const now = new Date().toISOString();
    if (POSTGRES_URL) {
      const rows = await pgSql`
        UPDATE items SET
          name = ${data.name},
          aliases = ${data.aliases},
          sku = ${data.sku},
          barcode = ${data.barcode},
          brand = ${data.brand},
          category = ${data.category},
          shelf = ${data.shelf},
          supplier = ${data.supplier},
          quantity = ${data.quantity},
          min_quantity = ${data.min_quantity},
          unit = ${data.unit},
          unit_cost = ${data.unit_cost},
          notes = ${data.notes},
          is_sample = 0,
          updated_at = ${now}
        WHERE id = ${id}
        RETURNING *
      `;
      return rows[0] || null;
    }
    sqliteDb
      .prepare(`
        UPDATE items SET
          name = ?, aliases = ?, sku = ?, barcode = ?, brand = ?, category = ?, shelf = ?,
          supplier = ?, quantity = ?, min_quantity = ?, unit = ?, unit_cost = ?, notes = ?,
          is_sample = 0, updated_at = ?
        WHERE id = ?
      `)
      .run(
        data.name,
        data.aliases,
        data.sku,
        data.barcode,
        data.brand,
        data.category,
        data.shelf,
        data.supplier,
        data.quantity,
        data.min_quantity,
        data.unit,
        data.unit_cost,
        data.notes,
        now,
        id
      );
    return sqliteDb.prepare('SELECT * FROM items WHERE id = ?').get(id);
  },

  async adjustItem(id, { delta, person = 'Taller', note = '' }) {
    await initStorage();
    const existing = await this.getItem(id);
    if (!existing) return null;

    const nextQty = Math.max(0, Number(existing.quantity) + (Number(delta) || 0));
    const realDelta = nextQty - Number(existing.quantity);
    const now = new Date().toISOString();

    if (POSTGRES_URL) {
      const rows = await pgSql`
        UPDATE items SET quantity = ${nextQty}, updated_at = ${now}
        WHERE id = ${id}
        RETURNING *
      `;
      if (realDelta !== 0) {
        const action = realDelta > 0 ? 'IN' : 'OUT';
        await pgSql`
          INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
          VALUES (${id}, ${existing.name}, ${action}, ${realDelta}, ${nextQty}, ${person || 'Taller'}, ${note}, ${now})
        `;
      }
      return rows[0];
    }

    sqliteDb.prepare('UPDATE items SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, now, id);
    if (realDelta !== 0) {
      const action = realDelta > 0 ? 'IN' : 'OUT';
      sqliteDb
        .prepare(`
          INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(id, existing.name, action, realDelta, nextQty, person || 'Taller', note, now);
    }
    return sqliteDb.prepare('SELECT * FROM items WHERE id = ?').get(id);
  },

  async deleteItem(id) {
    await initStorage();
    if (POSTGRES_URL) {
      const rows = await pgSql`DELETE FROM items WHERE id = ${id} RETURNING id`;
      return rows.length > 0;
    }
    return sqliteDb.prepare('DELETE FROM items WHERE id = ?').run(id).changes > 0;
  },

  async listTransactions(limit = 300) {
    await initStorage();
    if (POSTGRES_URL) {
      return await pgSql`
        SELECT t.*, i.sku AS item_sku, i.shelf AS item_shelf, i.brand AS item_brand, i.unit AS item_unit
        FROM transactions t
        LEFT JOIN items i ON i.id = t.item_id
        ORDER BY t.created_at DESC, t.id DESC
        LIMIT ${limit}
      `;
    }
    return sqliteDb
      .prepare(`
        SELECT t.*, i.sku AS item_sku, i.shelf AS item_shelf, i.brand AS item_brand, i.unit AS item_unit
        FROM transactions t
        LEFT JOIN items i ON i.id = t.item_id
        ORDER BY t.created_at DESC, t.id DESC
        LIMIT ?
      `)
      .all(limit);
  },

  async clearSample() {
    await initStorage();
    if (POSTGRES_URL) {
      await pgSql`DELETE FROM items WHERE is_sample = 1`;
    } else {
      sqliteDb.prepare('DELETE FROM items WHERE is_sample = 1').run();
    }
  },

  async loadBasics() {
    await initStorage();
    await this.clearSample();
    if (POSTGRES_URL) {
      await seedItemsPostgres([...BASIC_WORKSHOP_ITEMS, ...BASIC_TOYOTA_ITEMS]);
    } else {
      seedItemsSqlite([...BASIC_WORKSHOP_ITEMS, ...BASIC_TOYOTA_ITEMS]);
    }
  },
};
