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

export const DEFAULT_FAMILIES = [
  'Filters',
  'Oils & Fluids',
  'Tires',
  'Brakes',
  'Wipers & Service',
  'Clips & Fasteners',
  'Electrical & Lighting',
  'Paint & Consumables',
  'Mercedes OEM Parts',
  'General',
];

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

  const cols = db.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
  if (!cols.includes('barcode')) {
    db.exec("ALTER TABLE items ADD COLUMN barcode TEXT DEFAULT ''");
  }
  if (!cols.includes('shelf')) {
    db.exec("ALTER TABLE items ADD COLUMN shelf TEXT DEFAULT ''");
    db.exec(`
      UPDATE items
      SET shelf = COALESCE((SELECT code FROM locations WHERE locations.id = items.location_id), '')
      WHERE shelf = ''
    `);
  }
  if (!cols.includes('brand')) {
    db.exec("ALTER TABLE items ADD COLUMN brand TEXT NOT NULL DEFAULT 'General'");
  }
  // Safely tag any untagged ('General') Mercedes / Toyota items without deleting any data
  db.exec(`
    UPDATE items
    SET brand = 'Mercedes'
    WHERE (brand IS NULL OR brand = '' OR brand = 'General')
      AND (
        lower(supplier) LIKE '%mb motors%'
        OR lower(supplier) LIKE '%stern%'
        OR lower(name) LIKE '%mercedes%'
        OR lower(name) LIKE '%mb %'
        OR sku LIKE 'A %'
        OR sku LIKE 'N %'
      )
  `);
  db.exec(`
    UPDATE items
    SET brand = 'Toyota'
    WHERE (brand IS NULL OR brand = '' OR brand = 'General')
      AND (
        lower(supplier) LIKE '%toyota%'
        OR lower(name) LIKE '%toyota%'
      )
  `);

  seedDefaultSuppliers();

  const totalItems = db.prepare('SELECT COUNT(*) AS count FROM items').get().count;
  if (totalItems === 0) {
    seedBasicWorkshopCatalog();
  }

  // Ensure Toyota tab has starter basics if user has no Toyota items yet (non-destructive)
  const toyotaCount = db
    .prepare("SELECT COUNT(*) AS count FROM items WHERE lower(brand) = 'toyota'")
    .get().count;
  if (toyotaCount === 0) {
    seedBasicToyotaItems();
  }
}

export function seedDefaultSuppliers() {
  const suppliers = [
    { code: '2', name: 'MB Motors S.A', is_mercedes: 1, notes: 'Mercedes-Benz Official Dealer' },
    { code: '07221', name: 'STERN MOTOR', is_mercedes: 1, notes: 'Mercedes-Benz Official Dealer' },
    { code: 'TOY', name: 'Toyota Oficial / Recambios', is_mercedes: 0, notes: 'Toyota Genuine Parts' },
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

export function seedBasicWorkshopCatalog() {
  const basics = [
    // --- FILTERS ---
    {
      sku: 'A 654 180 11 00',
      name: 'Engine Oil Filter (OM654 / OM651)',
      category: 'Filters',
      supplier: 'MB Motors S.A',
      shelf: 'FLT-1',
      quantity: 8,
      min_quantity: 3,
      unit: 'pcs',
      notes: 'Includes O-ring seal — Mercedes C / E / GLC diesel',
    },
    {
      sku: 'A 654 094 00 04',
      name: 'Engine Air Filter',
      category: 'Filters',
      supplier: 'MB Motors S.A',
      shelf: 'FLT-2',
      quantity: 6,
      min_quantity: 2,
      unit: 'pcs',
      notes: 'Main intake air filter element',
    },
    {
      sku: 'A 205 835 01 47',
      name: 'Cabin / Pollen Filter (Activated Carbon)',
      category: 'Filters',
      supplier: 'MB Motors S.A',
      shelf: 'FLT-3',
      quantity: 5,
      min_quantity: 2,
      unit: 'pcs',
      notes: 'Interior AC dust & odor filter',
    },
    {
      sku: 'A 654 092 02 00',
      name: 'Diesel Fuel Filter',
      category: 'Filters',
      supplier: 'MB Motors S.A',
      shelf: 'FLT-4',
      quantity: 3,
      min_quantity: 2,
      unit: 'pcs',
      notes: 'With water separator sensor port',
    },
    {
      sku: 'A 725 270 37 07',
      name: 'Automatic Gearbox Filter Pan Kit (9G-Tronic)',
      category: 'Filters',
      supplier: 'STERN MOTOR',
      shelf: 'FLT-5',
      quantity: 2,
      min_quantity: 1,
      unit: 'kits',
      notes: '725.0 9-speed transmission service pan + filter',
    },

    // --- OILS & FLUIDS ---
    {
      sku: 'A 000 989 76 02',
      name: 'Engine Oil 5W-30 (MB 229.52 Low SAPS)',
      category: 'Oils & Fluids',
      supplier: 'MB Motors S.A',
      shelf: 'OIL-1',
      quantity: 45,
      min_quantity: 15,
      unit: 'L',
      notes: 'DPF-safe Mercedes genuine oil',
    },
    {
      sku: 'OIL-5W40-2295',
      name: 'Engine Oil 5W-40 (MB 229.5 Synthetic)',
      category: 'Oils & Fluids',
      supplier: 'AD BOSCH RECANVIS, S.L.',
      shelf: 'OIL-1',
      quantity: 25,
      min_quantity: 10,
      unit: 'L',
      notes: 'Petrol & older diesel engines',
    },
    {
      sku: 'ADBLUE-10L',
      name: 'AdBlue (Diesel Exhaust Fluid — 10L Jugs)',
      category: 'Oils & Fluids',
      supplier: 'Euma Pro 2020 S.L.U',
      shelf: 'OIL-2',
      quantity: 12,
      min_quantity: 4,
      unit: 'jugs',
      notes: 'ISO 22241 compliant with pouring spout',
    },
    {
      sku: 'A 000 989 28 25',
      name: 'Antifreeze / Coolant Pink (MB 325.6)',
      category: 'Oils & Fluids',
      supplier: 'MB Motors S.A',
      shelf: 'OIL-3',
      quantity: 18,
      min_quantity: 5,
      unit: 'L',
      notes: 'Concentrate — mix 50/50 with distilled water',
    },
    {
      sku: 'A 000 989 08 07',
      name: 'Brake Fluid DOT 4 Plus (MB 331.0)',
      category: 'Oils & Fluids',
      supplier: 'MB Motors S.A',
      shelf: 'OIL-4',
      quantity: 6,
      min_quantity: 3,
      unit: 'L',
      notes: 'Low viscosity DOT 4+ for ESP/ABS',
    },
    {
      sku: 'A 002 989 06 03',
      name: 'ATF Transmission Oil (MB 236.17 — 9G-Tronic)',
      category: 'Oils & Fluids',
      supplier: 'MB Motors S.A',
      shelf: 'OIL-4',
      quantity: 10,
      min_quantity: 5,
      unit: 'L',
      notes: 'Gold/yellow fluid for 9G-Tronic',
    },
    {
      sku: 'WASH-5L',
      name: 'Windshield Washer Fluid (-10°C)',
      category: 'Oils & Fluids',
      supplier: 'Euma Pro 2020 S.L.U',
      shelf: 'OIL-5',
      quantity: 8,
      min_quantity: 3,
      unit: 'jugs',
      notes: '5L ready-to-use bottles',
    },

    // --- TIRES (NEUMÁTICOS / PNEUMÀTICS) ---
    {
      sku: 'TIR-225-45-18',
      name: 'Tire 225/45 R18 95Y XL (Mercedes Front / W205)',
      category: 'Tires',
      supplier: 'Nex Tyres S.L',
      shelf: 'TIR-1',
      quantity: 4,
      min_quantity: 2,
      unit: 'pcs',
      notes: 'MO Mercedes Original homologated summer/all-season',
    },
    {
      sku: 'TIR-245-40-18',
      name: 'Tire 245/40 R18 97Y XL (Mercedes Rear / W205-W213)',
      category: 'Tires',
      supplier: 'Nex Tyres S.L',
      shelf: 'TIR-1',
      quantity: 4,
      min_quantity: 2,
      unit: 'pcs',
      notes: 'MO rear axle fitment',
    },
    {
      sku: 'TIR-235-55-19',
      name: 'Tire 235/55 R19 101V SUV (Mercedes GLC)',
      category: 'Tires',
      supplier: 'Rodi Motor Services',
      shelf: 'TIR-2',
      quantity: 2,
      min_quantity: 2,
      unit: 'pcs',
      notes: 'SUV fitment — check DOT date',
    },
    {
      sku: 'TIR-VALVE-TR414',
      name: 'Tubeless Tire Valves (TR414) & Adhesive Weights',
      category: 'Tires',
      supplier: 'Euma Pro 2020 S.L.U',
      shelf: 'TIR-3',
      quantity: 60,
      min_quantity: 15,
      unit: 'pcs',
      notes: 'Snap-in rubber valves + 5g/10g balancing strips',
    },

    // --- BRAKES ---
    {
      sku: 'A 000 420 67 00',
      name: 'Front Brake Pads Set (W205 / W213)',
      category: 'Brakes',
      supplier: 'MB Motors S.A',
      shelf: 'BRK-1',
      quantity: 3,
      min_quantity: 1,
      unit: 'sets',
      notes: 'Genuine Mercedes front pads',
    },
    {
      sku: 'A 000 420 82 00',
      name: 'Rear Brake Pads Set (W205 / W213)',
      category: 'Brakes',
      supplier: 'MB Motors S.A',
      shelf: 'BRK-1',
      quantity: 2,
      min_quantity: 1,
      unit: 'sets',
      notes: 'Genuine Mercedes rear pads',
    },
    {
      sku: 'A 169 540 16 17',
      name: 'Brake Pad Wear Sensors',
      category: 'Brakes',
      supplier: 'MB Motors S.A',
      shelf: 'BRK-2',
      quantity: 14,
      min_quantity: 4,
      unit: 'pcs',
      notes: 'Fits most W204 / W205 / W212 / W213 / GLC',
    },
    {
      sku: 'BRK-CLN-500',
      name: 'Brake & Parts Cleaner Spray (500ml)',
      category: 'Brakes',
      supplier: 'Euma Pro 2020 S.L.U',
      shelf: 'BRK-3',
      quantity: 2,
      min_quantity: 6,
      unit: 'cans',
      notes: 'Running low — reorder box of 12',
    },

    // --- WIPERS & SERVICE ---
    {
      sku: 'A 205 820 57 00',
      name: 'Front Wiper Blades Set (Mercedes / Bosch)',
      category: 'Wipers & Service',
      supplier: 'AD BOSCH RECANVIS, S.L.',
      shelf: 'SRV-1',
      quantity: 5,
      min_quantity: 2,
      unit: 'sets',
      notes: 'Aerotwin flat blades',
    },
    {
      sku: 'N 007603 014106',
      name: 'Oil Drain Plug Copper Washers (14mm)',
      category: 'Wipers & Service',
      supplier: 'MB Motors S.A',
      shelf: 'SRV-2',
      quantity: 60,
      min_quantity: 15,
      unit: 'pcs',
      notes: 'Standard sump plug crush rings',
    },
    {
      sku: 'A 001 159 71 01',
      name: 'Diesel Glow Plugs (Mercedes)',
      category: 'Wipers & Service',
      supplier: 'AD BOSCH RECANVIS, S.L.',
      shelf: 'SRV-3',
      quantity: 8,
      min_quantity: 4,
      unit: 'pcs',
      notes: 'Ceramic 4.4V glow plugs',
    },

    // --- CLIPS & FASTENERS ---
    {
      sku: 'A 000 991 39 40',
      name: 'Mercedes Bumper & Wheel Arch Push Clips',
      category: 'Clips & Fasteners',
      supplier: 'MB Motors S.A',
      shelf: 'CLP-1',
      quantity: 95,
      min_quantity: 20,
      unit: 'pcs',
      notes: '8mm black nylon trim rivets',
    },
    {
      sku: 'A 004 994 31 45',
      name: 'Undertray / Engine Shield Screws & U-Nuts',
      category: 'Clips & Fasteners',
      supplier: 'STERN MOTOR',
      shelf: 'CLP-1',
      quantity: 40,
      min_quantity: 15,
      unit: 'pcs',
      notes: '8mm hex splash shield bolts',
    },
    {
      sku: 'ZIP-300-BLK',
      name: 'Heavy Duty Black Zip Ties (300mm)',
      category: 'Clips & Fasteners',
      supplier: 'Euma Pro 2020 S.L.U',
      shelf: 'CLP-2',
      quantity: 250,
      min_quantity: 50,
      unit: 'pcs',
      notes: 'UV resistant nylon cable ties',
    },

    // --- ELECTRICAL & LIGHTING ---
    {
      sku: 'BLB-H7-12V',
      name: 'H7 12V 55W Headlight Bulbs',
      category: 'Electrical & Lighting',
      supplier: 'AD BOSCH RECANVIS, S.L.',
      shelf: 'ELC-1',
      quantity: 12,
      min_quantity: 4,
      unit: 'pcs',
      notes: 'Osram / Bosch halogen H7',
    },
    {
      sku: 'FUSE-ASSORT',
      name: 'Blade Fuses Assortment (5A – 30A)',
      category: 'Electrical & Lighting',
      supplier: 'AICRAG',
      shelf: 'ELC-2',
      quantity: 80,
      min_quantity: 20,
      unit: 'pcs',
      notes: 'Mini & standard ATO fuses',
    },

    // --- PAINT & CONSUMABLES ---
    {
      sku: 'TAP-MSK-38',
      name: 'Bodyshop Masking Tape (38mm)',
      category: 'Paint & Consumables',
      supplier: 'Suministros Del Color Refinish S.L',
      shelf: 'PNT-1',
      quantity: 14,
      min_quantity: 5,
      unit: 'rolls',
      notes: 'High-temp 80°C automotive masking tape',
    },
    {
      sku: 'GLV-NIT-L',
      name: 'Black Nitrile Workshop Gloves (Box 100)',
      category: 'Paint & Consumables',
      supplier: 'Euma Pro 2020 S.L.U',
      shelf: 'CON-1',
      quantity: 6,
      min_quantity: 2,
      unit: 'boxes',
      notes: 'Heavy duty powder-free size L/XL',
    },
    {
      sku: 'WD40-400',
      name: 'WD-40 Penetrating Lubricant Spray (400ml)',
      category: 'Paint & Consumables',
      supplier: 'Euma Pro 2020 S.L.U',
      shelf: 'CON-1',
      quantity: 5,
      min_quantity: 2,
      unit: 'cans',
      notes: 'Multi-use rust & bolt release spray',
    },
  ];

  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO items (
      name, sku, barcode, category, shelf, supplier, quantity, min_quantity, unit, notes, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  for (const item of basics) {
    const existing = db
      .prepare("SELECT id FROM items WHERE lower(name) = lower(?) OR (sku != '' AND lower(sku) = lower(?))")
      .get(item.name, item.sku);
    if (!existing) {
      stmt.run(
        item.name,
        item.sku,
        item.sku.replace(/[^A-Za-z0-9]/g, ''),
        item.category,
        item.shelf,
        item.supplier,
        item.quantity,
        item.min_quantity,
        item.unit,
        item.notes,
        now,
        now
      );
    }
  }
}

export function seedBasicToyotaItems() {
  const toyotaBasics = [
    {
      sku: '90915-YZZD2',
      name: 'Toyota Genuine Oil Filter (Corolla / RAV4 / Yaris Hybrid)',
      category: 'Filters',
      supplier: 'Toyota Oficial / Recambios',
      shelf: 'TOY-1',
      quantity: 6,
      min_quantity: 2,
      unit: 'pcs',
      aliases: '90915-YZZF2, W 68/3, F 026 407 092',
      notes: 'Toyota spin-on / cartridge hybrid oil filter',
    },
    {
      sku: '17801-0D060',
      name: 'Toyota Engine Air Filter (Corolla / C-HR / Auris)',
      category: 'Filters',
      supplier: 'Toyota Oficial / Recambios',
      shelf: 'TOY-2',
      quantity: 4,
      min_quantity: 2,
      unit: 'pcs',
      aliases: 'C 24 005, F 026 400 190',
      notes: 'Standard Toyota petrol/hybrid air filter',
    },
    {
      sku: '87139-0D010',
      name: 'Toyota Cabin / Pollen Filter (Activated Carbon)',
      category: 'Filters',
      supplier: 'Toyota Oficial / Recambios',
      shelf: 'TOY-3',
      quantity: 5,
      min_quantity: 2,
      unit: 'pcs',
      aliases: 'CUK 1919, 1 987 432 190',
      notes: 'Interior AC pollen filter',
    },
    {
      sku: '08880-83885',
      name: 'Toyota Genuine Engine Oil 0W-20 (Hybrid)',
      category: 'Oils & Fluids',
      supplier: 'Toyota Oficial / Recambios',
      shelf: 'OIL-1',
      quantity: 20,
      min_quantity: 10,
      unit: 'L',
      aliases: '0W20, API SP, ILSAC GF-6A',
      notes: 'Synthetic oil for Toyota Hybrid engines',
    },
    {
      sku: '04465-02220',
      name: 'Toyota Front Brake Pads Set (Corolla / Auris)',
      category: 'Brakes',
      supplier: 'Toyota Oficial / Recambios',
      shelf: 'BRK-2',
      quantity: 2,
      min_quantity: 1,
      unit: 'sets',
      aliases: '0 986 494 277, P 83 105',
      notes: 'Front disc brake pad kit',
    },
  ];

  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO items (
      name, aliases, sku, barcode, brand, category, shelf, supplier, quantity, min_quantity, unit, notes, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'Toyota', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  for (const item of toyotaBasics) {
    const existing = db
      .prepare("SELECT id FROM items WHERE lower(name) = lower(?) OR (sku != '' AND lower(sku) = lower(?))")
      .get(item.name, item.sku);
    if (!existing) {
      stmt.run(
        item.name,
        item.aliases,
        item.sku,
        item.sku.replace(/[^A-Za-z0-9]/g, ''),
        item.category,
        item.shelf,
        item.supplier,
        item.quantity,
        item.min_quantity,
        item.unit,
        item.notes,
        now,
        now
      );
    }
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
