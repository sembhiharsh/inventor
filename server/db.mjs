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
      zone TEXT NOT NULL,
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
      item_type TEXT NOT NULL CHECK(item_type IN ('consumable', 'part', 'tool')) DEFAULT 'consumable',
      category TEXT NOT NULL DEFAULT 'General',
      location_id INTEGER REFERENCES locations(id) ON DELETE SET NULL,
      quantity REAL NOT NULL DEFAULT 0,
      min_quantity REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'pcs',
      unit_cost REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('available', 'checked_out', 'maintenance')) DEFAULT 'available',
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

    CREATE INDEX IF NOT EXISTS idx_items_location ON items(location_id);
    CREATE INDEX IF NOT EXISTS idx_items_type ON items(item_type);
    CREATE INDEX IF NOT EXISTS idx_tx_item ON transactions(item_id);
    CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions(created_at);
  `);

  // Safe migration for existing databases without the barcode column
  const itemCols = db.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
  if (!itemCols.includes('barcode')) {
    db.exec("ALTER TABLE items ADD COLUMN barcode TEXT DEFAULT ''");
  }

  // Seed workshop suppliers (including real suppliers from purchase export)
  const supCount = db.prepare('SELECT COUNT(*) AS count FROM suppliers').get().count;
  if (supCount === 0) {
    seedDefaultSuppliers();
  }

  const locCount = db.prepare('SELECT COUNT(*) AS count FROM locations').get().count;
  const itemCount = db.prepare('SELECT COUNT(*) AS count FROM items').get().count;

  if (locCount === 0 && itemCount === 0) {
    seedSampleData();
  }
}

export function seedDefaultSuppliers() {
  const defaultSuppliers = [
    { code: '2', name: 'MB Motors S.A', is_mercedes: 1, notes: 'Official Mercedes-Benz Dealer (Main)' },
    { code: '07221', name: 'STERN MOTOR', is_mercedes: 1, notes: 'Official Mercedes-Benz Dealer' },
    { code: '139', name: 'AD BOSCH RECANVIS, S.L.', is_mercedes: 0, notes: 'Aftermarket & Bosch parts' },
    { code: '1', name: 'Euma Pro 2020 S.L.U', is_mercedes: 0, notes: 'Workshop supplies & materials' },
    { code: '07225', name: 'AICRAG', is_mercedes: 0, notes: 'Auto spare parts' },
    { code: '28', name: 'Suministros Del Color Refinish S.L', is_mercedes: 0, notes: 'Paint & bodyshop refinish' },
    { code: '07261', name: 'SURVENTIS COATINGS S.L.U', is_mercedes: 0, notes: 'Coatings & paint' },
    { code: '60', name: 'Romacar Abs S.L.U.', is_mercedes: 0, notes: 'Dealer parts' },
    { code: '58', name: 'Volkswagen Group España Distribucion S.A.', is_mercedes: 0, notes: 'VAG genuine parts' },
    { code: '133', name: 'Nex Tyres S.L', is_mercedes: 0, notes: 'Tyres' },
    { code: '61', name: 'Quadis Recambios', is_mercedes: 0, notes: 'Multi-brand dealer parts' },
    { code: '07252', name: 'AUSER CONCEPT 3000 S.A.', is_mercedes: 0, notes: 'Dealer parts' },
    { code: '65', name: 'Mastertrac', is_mercedes: 0, notes: 'Parts & equipment' },
    { code: '68', name: 'Servei-Diesel Barcelona 2016 S.L.', is_mercedes: 0, notes: 'Diesel injection & parts' },
    { code: '41', name: 'Recambios Y Accesorios Gaudí S.L', is_mercedes: 0, notes: 'Auto parts & accessories' },
    { code: '09', name: 'QUADIS MUNICH', is_mercedes: 0, notes: 'BMW / MINI dealer parts' },
    { code: '52', name: 'CAETANO BARCELONA PREMIUM S.L', is_mercedes: 0, notes: 'Dealer parts' },
    { code: '134', name: 'MOGADEALER', is_mercedes: 0, notes: 'Dealer parts' },
    { code: '34', name: 'Rodi Motor Services', is_mercedes: 0, notes: 'Tyres & service' },
    { code: '78', name: 'Coplast-3', is_mercedes: 0, notes: 'Plastics & body supplies' },
    { code: '160', name: 'Pomma Recambios', is_mercedes: 0, notes: 'Spare parts' },
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO suppliers (code, name, is_mercedes, notes)
    VALUES (?, ?, ?, ?)
  `);
  for (const s of defaultSuppliers) {
    stmt.run(s.code, s.name, s.is_mercedes, s.notes);
  }
}

export function seedSampleData() {
  const sampleLocations = [
    { code: 'A-1-1', zone: 'Fastener Rack', description: 'Top shelf, Bin 1 — Metric hex bolts & nuts' },
    { code: 'A-1-2', zone: 'Fastener Rack', description: 'Top shelf, Bin 2 — Wood & sheet metal screws' },
    { code: 'A-2-1', zone: 'Fastener Rack', description: 'Middle shelf, Bin 1 — Zip ties, clamps & clips' },
    { code: 'B-1-1', zone: 'Abrasives & Tape Shelf', description: 'Grinding discs, cut-off wheels & sandpaper' },
    { code: 'B-2-1', zone: 'Abrasives & Tape Shelf', description: 'Electrical, masking, PTFE & duct tapes' },
    { code: 'C-1-1', zone: 'Fluids & Lubricants Cabinet', description: 'Sprays, penetrating oils, grease & adhesives' },
    { code: 'D-1-1', zone: 'Spare Parts Drawer', description: 'Bearings, seals, belts & filters' },
    { code: 'D-2-1', zone: 'Electrical Bench', description: 'Fuses, wire connectors, heat shrink & relays' },
    { code: 'T-WALL-1', zone: 'Power Tool Wall', description: 'Cordless drills, grinders & saws pegboard' },
    { code: 'T-CAB-2', zone: 'Tool Cabinet', description: 'Drawer 2 — Precision measuring & torque tools' },
  ];

  const insertLoc = db.prepare(`
    INSERT OR IGNORE INTO locations (code, zone, description, is_sample)
    VALUES (?, ?, ?, 1)
  `);

  for (const loc of sampleLocations) {
    insertLoc.run(loc.code, loc.zone, loc.description);
  }

  const getLocId = (code) => {
    const row = db.prepare('SELECT id FROM locations WHERE code = ?').get(code);
    return row ? row.id : null;
  };

  const sampleItems = [
    {
      name: 'M8 x 40mm Stainless Hex Bolts',
      aliases: '8mm bolt, hex screw, stainless fastener, M8',
      sku: 'FST-M8-40',
      item_type: 'consumable',
      category: 'Fasteners',
      location: 'A-1-1',
      quantity: 145,
      min_quantity: 30,
      unit: 'pcs',
      unit_cost: 0.25,
      supplier: 'Local Hardware Depot',
      notes: 'Grade A2-70 stainless steel. Matching nuts in same bin.',
    },
    {
      name: 'M6 Flat Washers & Lock Nuts Kit',
      aliases: '6mm nut, nyloc, washer, M6',
      sku: 'FST-M6-KIT',
      item_type: 'consumable',
      category: 'Fasteners',
      location: 'A-1-1',
      quantity: 220,
      min_quantity: 50,
      unit: 'pcs',
      unit_cost: 0.1,
      supplier: 'Local Hardware Depot',
      notes: 'Zinc plated.',
    },
    {
      name: '#8 x 1-1/2" Coarse Wood Screws',
      aliases: 'wood screw, drywall screw, phillips screw',
      sku: 'SCR-W8-15',
      item_type: 'consumable',
      category: 'Fasteners',
      location: 'A-1-2',
      quantity: 18,
      min_quantity: 50,
      unit: 'pcs',
      unit_cost: 0.08,
      supplier: 'Local Hardware Depot',
      notes: 'Running low after shelf build.',
    },
    {
      name: 'Heavy Duty Black Zip Ties (300mm)',
      aliases: 'cable ties, tie wraps, wire ties, nylon ties',
      sku: 'ZIP-300-BLK',
      item_type: 'consumable',
      category: 'Fasteners',
      location: 'A-2-1',
      quantity: 320,
      min_quantity: 50,
      unit: 'pcs',
      unit_cost: 0.05,
      supplier: 'ElectroSupply',
      notes: 'UV resistant — 3 full packs already opened in bin.',
    },
    {
      name: '4.5" (115mm) Metal Cutting Discs',
      aliases: 'cutoff wheel, grinder disc, angle grinder blade, thin disc',
      sku: 'ABR-115-CUT',
      item_type: 'consumable',
      category: 'Abrasives',
      location: 'B-1-1',
      quantity: 4,
      min_quantity: 10,
      unit: 'pcs',
      unit_cost: 1.5,
      supplier: 'WeldPro Supply',
      notes: '1.2mm thin discs for steel & stainless.',
    },
    {
      name: '120-Grit Orbital Sanding Discs (5")',
      aliases: 'sandpaper, hook and loop, sander pad, 120 grit',
      sku: 'ABR-120-5IN',
      item_type: 'consumable',
      category: 'Abrasives',
      location: 'B-1-1',
      quantity: 65,
      min_quantity: 15,
      unit: 'pcs',
      unit_cost: 0.45,
      supplier: 'WoodCraft Co',
      notes: '8-hole dust extraction pattern.',
    },
    {
      name: '3M Black Vinyl Electrical Tape',
      aliases: 'insulation tape, wire tape, black tape, scotch 33',
      sku: 'TAP-ELC-BLK',
      item_type: 'consumable',
      category: 'Tapes & Adhesives',
      location: 'B-2-1',
      quantity: 9,
      min_quantity: 3,
      unit: 'rolls',
      unit_cost: 3.5,
      supplier: 'ElectroSupply',
      notes: 'Stop buying more — full sleeve is in B-2-1!',
    },
    {
      name: 'PTFE Thread Seal Tape (Plumber Tape)',
      aliases: 'teflon tape, white tape, pipe tape, plumbing tape',
      sku: 'TAP-PTFE-12',
      item_type: 'consumable',
      category: 'Tapes & Adhesives',
      location: 'B-2-1',
      quantity: 11,
      min_quantity: 2,
      unit: 'rolls',
      unit_cost: 1.2,
      supplier: 'Local Hardware Depot',
      notes: '12mm width, blue spools.',
    },
    {
      name: 'WD-40 Multi-Use Lubricant Spray (400ml)',
      aliases: 'wd40, penetrating oil, rust spray, lube spray',
      sku: 'FLU-WD40-400',
      item_type: 'consumable',
      category: 'Fluids & Chemicals',
      location: 'C-1-1',
      quantity: 5,
      min_quantity: 2,
      unit: 'cans',
      unit_cost: 7.5,
      supplier: 'AutoZone / Hardware',
      notes: '4 unopened cans on the back row of cabinet C-1-1.',
    },
    {
      name: 'Brake & Parts Cleaner Spray',
      aliases: 'degreaser, carb cleaner, brake clean, solvent spray',
      sku: 'FLU-BRK-500',
      item_type: 'consumable',
      category: 'Fluids & Chemicals',
      location: 'C-1-1',
      quantity: 0,
      min_quantity: 3,
      unit: 'cans',
      unit_cost: 5.5,
      supplier: 'AutoZone / Hardware',
      notes: 'Completely empty — need to restock.',
    },
    {
      name: '6204-2RS Sealed Ball Bearings',
      aliases: 'bearing, 20mm bearing, motor bearing, 6204',
      sku: 'PRT-6204-2RS',
      item_type: 'part',
      category: 'Bearings & Mechanical',
      location: 'D-1-1',
      quantity: 8,
      min_quantity: 2,
      unit: 'pcs',
      unit_cost: 4.8,
      supplier: 'BearingDirect',
      notes: '20x47x14mm double rubber sealed.',
    },
    {
      name: 'Assorted Automotive Blade Fuses (5A–30A)',
      aliases: 'fuse, 10a fuse, 15a fuse, 20a fuse, ato fuse',
      sku: 'ELC-FUSE-AST',
      item_type: 'part',
      category: 'Electrical',
      location: 'D-2-1',
      quantity: 85,
      min_quantity: 20,
      unit: 'pcs',
      unit_cost: 0.3,
      supplier: 'ElectroSupply',
      notes: 'Clear organizer box in Electrical Bench drawer.',
    },
    {
      name: 'Heat Shrink Tubing Assortment',
      aliases: 'shrink wrap, wire sleeve, electrical tubing',
      sku: 'ELC-HSK-KIT',
      item_type: 'consumable',
      category: 'Electrical',
      location: 'D-2-1',
      quantity: 3,
      min_quantity: 1,
      unit: 'kits',
      unit_cost: 9.0,
      supplier: 'ElectroSupply',
      notes: '2mm to 13mm black & red sleeves.',
    },
    {
      name: 'DeWalt 20V Cordless Impact Driver',
      aliases: 'impact gun, screw gun, drill driver, dewalt',
      sku: 'TL-DW-IMP01',
      item_type: 'tool',
      category: 'Power Tools',
      location: 'T-WALL-1',
      quantity: 1,
      min_quantity: 1,
      unit: 'unit',
      unit_cost: 165,
      status: 'available',
      supplier: 'ToolMart',
      notes: 'Includes 2x 5Ah batteries on charging station.',
    },
    {
      name: 'Makita 4.5" Angle Grinder',
      aliases: 'grinder, cutoff tool, makita grinder',
      sku: 'TL-MK-GRD01',
      item_type: 'tool',
      category: 'Power Tools',
      location: 'T-WALL-1',
      quantity: 1,
      min_quantity: 1,
      unit: 'unit',
      unit_cost: 110,
      status: 'checked_out',
      checked_out_to: 'Marco',
      checked_out_note: 'Steel gate frame welding — Bay 2',
      checked_out_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      supplier: 'ToolMart',
      notes: 'Guard wrench zip-tied to power cord.',
    },
    {
      name: 'Fluke 117 Digital Multimeter',
      aliases: 'voltmeter, tester, ohm meter, continuity tester, meter',
      sku: 'TL-FLK-117',
      item_type: 'tool',
      category: 'Measuring & Testing',
      location: 'T-CAB-2',
      quantity: 1,
      min_quantity: 1,
      unit: 'unit',
      unit_cost: 210,
      status: 'available',
      supplier: 'ElectroSupply',
      notes: 'Red/black probes & alligator clips inside yellow case.',
    },
    {
      name: '1/2" Drive Click Torque Wrench (20–150 ft-lb)',
      aliases: 'torque wrench, lug wrench, socket wrench',
      sku: 'TL-TRQ-050',
      item_type: 'tool',
      category: 'Hand Tools',
      location: 'T-CAB-2',
      quantity: 1,
      min_quantity: 1,
      unit: 'unit',
      unit_cost: 85,
      status: 'available',
      supplier: 'ToolMart',
      notes: 'Always dial back to lowest setting before storing.',
    },
    {
      name: 'Wagner Industrial Heat Gun',
      aliases: 'heat gun, hot air gun, shrink gun',
      sku: 'TL-HTG-002',
      item_type: 'tool',
      category: 'Power Tools',
      location: 'T-WALL-1',
      quantity: 1,
      min_quantity: 1,
      unit: 'unit',
      unit_cost: 55,
      status: 'maintenance',
      checked_out_to: 'Workshop',
      checked_out_note: 'Power switch intermittent — waiting for replacement switch',
      supplier: 'ToolMart',
      notes: 'Do not buy a new one yet — $4 switch fixes it.',
    },
  ];

  const insertItem = db.prepare(`
    INSERT INTO items (
      name, aliases, sku, item_type, category, location_id,
      quantity, min_quantity, unit, unit_cost, status,
      checked_out_to, checked_out_note, checked_out_at,
      supplier, notes, is_sample
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const insertTx = db.prepare(`
    INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, is_sample, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  for (const item of sampleItems) {
    const res = insertItem.run(
      item.name,
      item.aliases || '',
      item.sku || '',
      item.item_type,
      item.category,
      getLocId(item.location),
      item.quantity,
      item.min_quantity,
      item.unit,
      item.unit_cost || 0,
      item.status || 'available',
      item.checked_out_to || '',
      item.checked_out_note || '',
      item.checked_out_at || null,
      item.supplier || '',
      item.notes || ''
    );

    const itemId = Number(res.lastInsertRowid);
    if (item.status === 'checked_out') {
      insertTx.run(
        itemId,
        item.name,
        'checkout',
        0,
        item.quantity,
        item.checked_out_to,
        item.checked_out_note,
        item.checked_out_at
      );
    } else if (item.sku === 'ABR-115-CUT') {
      insertTx.run(
        itemId,
        item.name,
        'stock_out',
        -6,
        item.quantity,
        'Marco',
        'Cutting angle iron for gate frame',
        new Date(Date.now() - 5 * 3600 * 1000).toISOString()
      );
    } else if (item.sku === 'FLU-WD40-400') {
      insertTx.run(
        itemId,
        item.name,
        'stock_in',
        4,
        item.quantity,
        'Alex',
        'Bulk pack restocked into C-1-1',
        new Date(Date.now() - 24 * 3600 * 1000).toISOString()
      );
    }
  }
}
