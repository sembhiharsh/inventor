import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initDatabase, seedSampleData } from './db.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '..', 'dist');

initDatabase();

const app = express();
app.use(express.json({ limit: '10mb' }));

function getLocalNetworkIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function hydrateItemQuery(whereClause = '', params = []) {
  const sql = `
    SELECT
      i.*,
      l.code AS location_code,
      l.zone AS location_zone,
      l.description AS location_description
    FROM items i
    LEFT JOIN locations l ON l.id = i.location_id
    ${whereClause}
    ORDER BY i.updated_at DESC, i.name ASC
  `;
  return db.prepare(sql).all(...params);
}

function normalizeCode(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function analyzeBarcode(rawInput) {
  const raw = String(rawInput || '').trim();
  const compact = normalizeCode(raw);

  // Detect Mercedes OEM part numbers (handles GS1/Code128 prefixes like P, 1P, 240 before A/N/B/Q)
  let oemCode = '';
  let formattedOem = '';
  let isMercedes = false;
  let mercedesKind = '';

  const mbPatterns = [
    { regex: /(?:^|1P|P|240)(A\d{10}[A-Z0-9]{0,4})$/, kind: 'Mercedes-Benz Genuine Part', cat: 'Mercedes OEM Parts' },
    { regex: /(?:^|1P|P|240)(N\d{12})$/, kind: 'Mercedes-Benz Fastener / Clip / Hardware', cat: 'Fasteners' },
    { regex: /(?:^|1P|P|240)(B\d{9}[A-Z0-9]{0,2})$/, kind: 'Mercedes-Benz Accessory / Fluid', cat: 'Mercedes OEM Parts' },
    { regex: /(?:^|1P|P|240)(Q\d{10}[A-Z0-9]{0,4})$/, kind: 'Mercedes-Benz Exchange Part', cat: 'Mercedes OEM Parts' },
    { regex: /(A\d{10})/, kind: 'Mercedes-Benz Genuine Part', cat: 'Mercedes OEM Parts' },
    { regex: /(N\d{12})/, kind: 'Mercedes-Benz Fastener / Clip / Hardware', cat: 'Fasteners' },
  ];

  let suggestedCategory = 'General';
  for (const pat of mbPatterns) {
    const m = compact.match(pat.regex);
    if (m) {
      oemCode = m[1];
      isMercedes = true;
      mercedesKind = pat.kind;
      suggestedCategory = pat.cat;
      break;
    }
  }

  if (isMercedes && oemCode) {
    if (oemCode.startsWith('A') && oemCode.length >= 11) {
      formattedOem = `${oemCode[0]} ${oemCode.slice(1, 4)} ${oemCode.slice(4, 7)} ${oemCode.slice(7, 9)} ${oemCode.slice(9)}`;
    } else if (oemCode.startsWith('N') && oemCode.length === 13) {
      formattedOem = `${oemCode[0]} ${oemCode.slice(1, 7)} ${oemCode.slice(7)}`;
    } else {
      formattedOem = oemCode;
    }
  }

  const isEanUpc = !isMercedes && /^\d{8,14}$/.test(compact);

  return {
    rawCode: raw,
    cleanedCode: oemCode || raw,
    compactCode: oemCode || compact,
    formattedOem,
    isMercedes,
    mercedesKind,
    isEanUpc,
    suggestedSupplier: isMercedes ? 'MB Motors S.A' : '',
    suggestedCategory,
  };
}

function scoreItemMatch(item, rawQuery, rawSku = '') {
  const q = (rawQuery || '').trim().toLowerCase();
  const qCompact = normalizeCode(rawQuery);
  const sku = (rawSku || '').trim().toLowerCase();
  const skuCompact = normalizeCode(rawSku);
  const itemName = (item.name || '').toLowerCase();
  const itemAliases = (item.aliases || '').toLowerCase();
  const itemSku = (item.sku || '').toLowerCase();
  const itemSkuCompact = normalizeCode(item.sku);
  const itemBarcodeCompact = normalizeCode(item.barcode);
  const itemCategory = (item.category || '').toLowerCase();
  const itemSupplier = (item.supplier || '').toLowerCase();
  const itemNotes = (item.notes || '').toLowerCase();
  const itemLoc = `${item.location_code || ''} ${item.location_zone || ''}`.toLowerCase();

  let score = 0;

  if (skuCompact && (itemSkuCompact === skuCompact || itemBarcodeCompact === skuCompact)) {
    score += 120;
  } else if (sku && itemSku && (itemSku.includes(sku) || sku.includes(itemSku))) {
    score += 65;
  }

  if (!q) return score;

  // Space-insensitive OEM / Barcode matching (e.g., "2058850123" matches "A 205 885 01 23")
  if (qCompact.length >= 4) {
    if (itemBarcodeCompact === qCompact || itemSkuCompact === qCompact) score += 120;
    else if (
      (itemSkuCompact && itemSkuCompact.includes(qCompact)) ||
      (itemBarcodeCompact && itemBarcodeCompact.includes(qCompact))
    ) {
      score += 85;
    }
  }

  if (itemName === q) score += 100;
  else if (itemName.includes(q)) score += 60;
  if (itemAliases.includes(q)) score += 55;
  if (itemSku && itemSku.includes(q)) score += 70;
  if (itemSupplier && itemSupplier.includes(q)) score += 30;
  if (itemLoc.includes(q)) score += 35;

  const tokens = q.split(/[\s,/\-_]+/).filter((t) => t.length >= 2);
  if (tokens.length > 0) {
    const haystack = `${itemName} ${itemAliases} ${itemSku} ${itemSupplier} ${itemCategory} ${itemNotes} ${itemLoc}`;
    let matchedTokens = 0;
    for (const token of tokens) {
      if (itemName.includes(token)) {
        score += 22;
        matchedTokens++;
      } else if (itemAliases.includes(token)) {
        score += 18;
        matchedTokens++;
      } else if (haystack.includes(token)) {
        score += 10;
        matchedTokens++;
      }
    }
    if (matchedTokens === tokens.length && tokens.length > 1) {
      score += 25;
    }
  }

  return score;
}

// --- Network & System Info ---
app.get('/api/meta', (req, res) => {
  const port = Number(process.env.PORT) || 3000;
  const ips = getLocalNetworkIPs();
  const hasSample = db.prepare('SELECT COUNT(*) AS count FROM items WHERE is_sample = 1').get().count > 0;
  res.json({
    port,
    networkUrls: ips.map((ip) => `http://${ip}:${port}`),
    hasSampleData: hasSample,
  });
});

// --- Dashboard Summary ---
app.get('/api/summary', (req, res) => {
  const items = hydrateItemQuery();
  const locationsCount = db.prepare('SELECT COUNT(*) AS count FROM locations').get().count;

  const totalItems = items.length;
  const wellStocked = items.filter(
    (i) => i.item_type !== 'tool' && i.quantity > i.min_quantity
  ).length;
  const lowStock = items.filter(
    (i) => i.item_type !== 'tool' && i.quantity > 0 && i.quantity <= i.min_quantity
  );
  const outOfStock = items.filter(
    (i) => i.item_type !== 'tool' && i.quantity <= 0
  );
  const toolsTotal = items.filter((i) => i.item_type === 'tool').length;
  const toolsCheckedOut = items.filter(
    (i) => i.item_type === 'tool' && i.status === 'checked_out'
  );
  const toolsMaintenance = items.filter(
    (i) => i.item_type === 'tool' && i.status === 'maintenance'
  );

  const totalEstimatedValue = items.reduce(
    (acc, i) => acc + (Number(i.quantity) || 0) * (Number(i.unit_cost) || 0),
    0
  );

  const recentTransactions = db
    .prepare('SELECT * FROM transactions ORDER BY created_at DESC, id DESC LIMIT 12')
    .all();

  res.json({
    totalItems,
    locationsCount,
    wellStocked,
    lowStockCount: lowStock.length,
    outOfStockCount: outOfStock.length,
    toolsTotal,
    toolsCheckedOutCount: toolsCheckedOut.length,
    toolsMaintenanceCount: toolsMaintenance.length,
    totalEstimatedValue: Math.round(totalEstimatedValue * 100) / 100,
    lowStockItems: [...outOfStock, ...lowStock].slice(0, 8),
    checkedOutTools: toolsCheckedOut,
    maintenanceTools: toolsMaintenance,
    recentTransactions,
  });
});

// --- Suppliers CRUD ---
app.get('/api/suppliers', (req, res) => {
  const suppliers = db
    .prepare(`
      SELECT
        s.*,
        (SELECT COUNT(*) FROM items i WHERE lower(i.supplier) = lower(s.name)) AS item_count
      FROM suppliers s
      ORDER BY s.is_mercedes DESC, s.name ASC
    `)
    .all();
  res.json(suppliers);
});

app.post('/api/suppliers', (req, res) => {
  const { name, code = '', is_mercedes = 0, notes = '' } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Supplier name is required.' });
  }
  try {
    const result = db
      .prepare('INSERT INTO suppliers (code, name, is_mercedes, notes) VALUES (?, ?, ?, ?)')
      .run(String(code).trim(), String(name).trim(), is_mercedes ? 1 : 0, String(notes).trim());
    const created = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'This supplier already exists.' });
    }
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/suppliers/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM suppliers WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Supplier not found.' });
  res.json({ ok: true });
});

// --- Barcode & Mercedes OEM Lookup ---
app.get('/api/barcode/lookup', async (req, res) => {
  const rawCode = String(req.query.code || '').trim();
  if (!rawCode) {
    return res.status(400).json({ error: 'Barcode or reference code is required.' });
  }

  const analysis = analyzeBarcode(rawCode);
  const allItems = hydrateItemQuery();

  const exactMatches = allItems.filter((item) => {
    const iBar = normalizeCode(item.barcode);
    const iSku = normalizeCode(item.sku);
    return (
      (iBar && (iBar === analysis.compactCode || iBar === normalizeCode(rawCode))) ||
      (iSku && (iSku === analysis.compactCode || iSku === normalizeCode(rawCode)))
    );
  });

  const exactIds = new Set(exactMatches.map((i) => i.id));
  const similarMatches = allItems
    .filter((i) => !exactIds.has(i.id))
    .map((item) => ({ ...item, matchScore: scoreItemMatch(item, analysis.cleanedCode, analysis.cleanedCode) }))
    .filter((item) => item.matchScore >= 40)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 5);

  // Optional fast public lookup for retail EAN/UPC barcodes (fails silently if offline)
  let externalProduct = null;
  if (exactMatches.length === 0 && analysis.isEanUpc) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const resp = await fetch(
        `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(analysis.compactCode)}`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.items) && data.items.length > 0) {
          const hit = data.items[0];
          externalProduct = {
            title: hit.title || '',
            brand: hit.brand || '',
            category: hit.category || '',
          };
        }
      }
    } catch {
      // Offline or rate-limited — continue smoothly
    }
  }

  res.json({
    ...analysis,
    exactMatches,
    similarMatches,
    externalProduct,
  });
});

// --- Locations CRUD ---
app.get('/api/locations', (req, res) => {
  const locations = db
    .prepare(`
      SELECT
        l.*,
        COUNT(i.id) AS item_count
      FROM locations l
      LEFT JOIN items i ON i.location_id = l.id
      GROUP BY l.id
      ORDER BY l.zone ASC, l.code ASC
    `)
    .all();
  res.json(locations);
});

app.post('/api/locations', (req, res) => {
  const { code, zone, description = '' } = req.body || {};
  if (!code || !String(code).trim() || !zone || !String(zone).trim()) {
    return res.status(400).json({ error: 'Location code and zone are required.' });
  }
  const cleanCode = String(code).trim().toUpperCase();
  const cleanZone = String(zone).trim();
  try {
    const result = db
      .prepare('INSERT INTO locations (code, zone, description, is_sample) VALUES (?, ?, ?, 0)')
      .run(cleanCode, cleanZone, String(description).trim());
    const created = db.prepare('SELECT * FROM locations WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: `Location code "${cleanCode}" already exists.` });
    }
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/locations/:id', (req, res) => {
  const id = Number(req.params.id);
  const { code, zone, description = '' } = req.body || {};
  if (!code || !String(code).trim() || !zone || !String(zone).trim()) {
    return res.status(400).json({ error: 'Location code and zone are required.' });
  }
  const cleanCode = String(code).trim().toUpperCase();
  const cleanZone = String(zone).trim();
  try {
    const info = db
      .prepare('UPDATE locations SET code = ?, zone = ?, description = ?, is_sample = 0 WHERE id = ?')
      .run(cleanCode, cleanZone, String(description).trim(), id);
    if (info.changes === 0) return res.status(404).json({ error: 'Location not found.' });
    const updated = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
    res.json(updated);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: `Location code "${cleanCode}" already exists.` });
    }
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/locations/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM locations WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Location not found.' });
  res.json({ ok: true });
});

// --- Items & Duplicate Check ---
app.get('/api/items', (req, res) => {
  const { q, type, category, locationId, stock } = req.query;
  let items = hydrateItemQuery();

  if (type && type !== 'all') {
    items = items.filter((i) => i.item_type === type);
  }
  if (category && category !== 'all') {
    items = items.filter((i) => i.category === category);
  }
  if (locationId && locationId !== 'all') {
    if (locationId === 'unassigned') {
      items = items.filter((i) => !i.location_id);
    } else {
      items = items.filter((i) => String(i.location_id) === String(locationId));
    }
  }
  if (stock && stock !== 'all') {
    if (stock === 'low') {
      items = items.filter((i) => i.item_type !== 'tool' && i.quantity > 0 && i.quantity <= i.min_quantity);
    } else if (stock === 'out') {
      items = items.filter((i) => i.item_type !== 'tool' && i.quantity <= 0);
    } else if (stock === 'in_stock') {
      items = items.filter((i) => i.item_type !== 'tool' && i.quantity > i.min_quantity);
    } else if (stock === 'checked_out') {
      items = items.filter((i) => i.item_type === 'tool' && i.status === 'checked_out');
    } else if (stock === 'maintenance') {
      items = items.filter((i) => i.item_type === 'tool' && i.status === 'maintenance');
    }
  }

  if (q && String(q).trim()) {
    const queryStr = String(q).trim();
    items = items
      .map((item) => ({ item, score: scoreItemMatch(item, queryStr) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);
  }

  res.json(items);
});

app.get('/api/items/check-duplicate', (req, res) => {
  const q = String(req.query.q || '').trim();
  const sku = String(req.query.sku || '').trim();
  const excludeId = req.query.excludeId ? Number(req.query.excludeId) : null;

  if (!q && !sku) {
    return res.json([]);
  }

  const allItems = hydrateItemQuery();
  const matches = allItems
    .filter((i) => (excludeId ? i.id !== excludeId : true))
    .map((item) => ({ ...item, matchScore: scoreItemMatch(item, q, sku) }))
    .filter((item) => item.matchScore >= 20)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 6);

  res.json(matches);
});

app.get('/api/items/:id', (req, res) => {
  const id = Number(req.params.id);
  const rows = hydrateItemQuery('WHERE i.id = ?', [id]);
  if (rows.length === 0) return res.status(404).json({ error: 'Item not found.' });
  const transactions = db
    .prepare('SELECT * FROM transactions WHERE item_id = ? ORDER BY created_at DESC, id DESC LIMIT 20')
    .all(id);
  res.json({ ...rows[0], transactions });
});

app.post('/api/items', (req, res) => {
  const body = req.body || {};
  if (!body.name || !String(body.name).trim()) {
    return res.status(400).json({ error: 'Item name is required.' });
  }

  const itemType = ['consumable', 'part', 'tool'].includes(body.item_type)
    ? body.item_type
    : 'consumable';
  const quantity = Math.max(0, Number(body.quantity ?? (itemType === 'tool' ? 1 : 0)) || 0);
  const minQuantity = Math.max(0, Number(body.min_quantity ?? (itemType === 'tool' ? 1 : 0)) || 0);
  const unitCost = Math.max(0, Number(body.unit_cost ?? 0) || 0);
  const locationId = body.location_id ? Number(body.location_id) : null;
  const now = new Date().toISOString();

  // Auto-register any custom supplier typed by user
  const cleanSupplier = String(body.supplier || '').trim();
  if (cleanSupplier) {
    db.prepare('INSERT OR IGNORE INTO suppliers (name) VALUES (?)').run(cleanSupplier);
  }

  try {
    const result = db
      .prepare(`
        INSERT INTO items (
          name, aliases, sku, barcode, item_type, category, location_id,
          quantity, min_quantity, unit, unit_cost, status,
          supplier, photo_data, notes, is_sample, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?, ?, 0, ?, ?)
      `)
      .run(
        String(body.name).trim(),
        String(body.aliases || '').trim(),
        String(body.sku || '').trim(),
        String(body.barcode || '').trim(),
        itemType,
        String(body.category || 'General').trim() || 'General',
        locationId,
        quantity,
        minQuantity,
        String(body.unit || (itemType === 'tool' ? 'unit' : 'pcs')).trim(),
        unitCost,
        cleanSupplier,
        String(body.photo_data || ''),
        String(body.notes || '').trim(),
        now,
        now
      );

    const itemId = Number(result.lastInsertRowid);
    db.prepare(`
      INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
      VALUES (?, ?, 'created', ?, ?, ?, ?, ?)
    `).run(
      itemId,
      String(body.name).trim(),
      quantity,
      quantity,
      String(body.person_name || 'Workshop').trim(),
      'Added to inventory',
      now
    );

    const created = hydrateItemQuery('WHERE i.id = ?', [itemId])[0];
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/items/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Item not found.' });

  const body = req.body || {};
  const name = body.name !== undefined ? String(body.name).trim() : existing.name;
  if (!name) return res.status(400).json({ error: 'Item name cannot be empty.' });

  const itemType = ['consumable', 'part', 'tool'].includes(body.item_type)
    ? body.item_type
    : existing.item_type;
  const quantity = body.quantity !== undefined ? Math.max(0, Number(body.quantity) || 0) : existing.quantity;
  const minQuantity =
    body.min_quantity !== undefined ? Math.max(0, Number(body.min_quantity) || 0) : existing.min_quantity;
  const unitCost =
    body.unit_cost !== undefined ? Math.max(0, Number(body.unit_cost) || 0) : existing.unit_cost;
  const locationId =
    body.location_id !== undefined ? (body.location_id ? Number(body.location_id) : null) : existing.location_id;
  const now = new Date().toISOString();

  const cleanSupplier = body.supplier !== undefined ? String(body.supplier).trim() : existing.supplier;
  if (cleanSupplier) {
    db.prepare('INSERT OR IGNORE INTO suppliers (name) VALUES (?)').run(cleanSupplier);
  }

  db.prepare(`
    UPDATE items SET
      name = ?,
      aliases = ?,
      sku = ?,
      barcode = ?,
      item_type = ?,
      category = ?,
      location_id = ?,
      quantity = ?,
      min_quantity = ?,
      unit = ?,
      unit_cost = ?,
      supplier = ?,
      photo_data = ?,
      notes = ?,
      is_sample = 0,
      updated_at = ?
    WHERE id = ?
  `).run(
    name,
    body.aliases !== undefined ? String(body.aliases).trim() : existing.aliases,
    body.sku !== undefined ? String(body.sku).trim() : existing.sku,
    body.barcode !== undefined ? String(body.barcode).trim() : existing.barcode || '',
    itemType,
    body.category !== undefined ? String(body.category).trim() || 'General' : existing.category,
    locationId,
    quantity,
    minQuantity,
    body.unit !== undefined ? String(body.unit).trim() : existing.unit,
    unitCost,
    cleanSupplier,
    body.photo_data !== undefined ? String(body.photo_data) : existing.photo_data,
    body.notes !== undefined ? String(body.notes).trim() : existing.notes,
    now,
    id
  );

  if (quantity !== existing.quantity) {
    const delta = quantity - existing.quantity;
    db.prepare(`
      INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      name,
      delta > 0 ? 'stock_in' : 'stock_out',
      delta,
      quantity,
      String(body.person_name || 'Workshop').trim(),
      'Updated item count',
      now
    );
  }

  const updated = hydrateItemQuery('WHERE i.id = ?', [id])[0];
  res.json(updated);
});

app.delete('/api/items/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM items WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Item not found.' });
  res.json({ ok: true });
});

// --- Fast Stock Adjust (+ / - / restock) ---
app.post('/api/items/:id/adjust', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Item not found.' });

  const { delta, setQuantity, person_name = 'Workshop', job_note = '' } = req.body || {};
  let nextQty = existing.quantity;
  let change = 0;

  if (setQuantity !== undefined && setQuantity !== null) {
    nextQty = Math.max(0, Number(setQuantity) || 0);
    change = nextQty - existing.quantity;
  } else {
    change = Number(delta) || 0;
    nextQty = Math.max(0, existing.quantity + change);
    change = nextQty - existing.quantity;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE items SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, now, id);

  const action = change > 0 ? 'stock_in' : change < 0 ? 'stock_out' : 'adjust';
  db.prepare(`
    INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, existing.name, action, change, nextQty, String(person_name).trim(), String(job_note).trim(), now);

  const updated = hydrateItemQuery('WHERE i.id = ?', [id])[0];
  res.json(updated);
});

// --- Tool Status: Check Out / Return / Maintenance ---
app.post('/api/items/:id/tool-status', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Item not found.' });

  const { status, person_name = '', job_note = '' } = req.body || {};
  if (!['available', 'checked_out', 'maintenance'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  if (status === 'checked_out' && !String(person_name).trim()) {
    return res.status(400).json({ error: 'Please enter who is taking this tool.' });
  }

  const now = new Date().toISOString();
  const checkedOutTo = status === 'available' ? '' : String(person_name).trim() || 'Workshop';
  const checkedOutNote = status === 'available' ? '' : String(job_note).trim();
  const checkedOutAt = status === 'available' ? null : now;

  db.prepare(`
    UPDATE items SET
      status = ?,
      checked_out_to = ?,
      checked_out_note = ?,
      checked_out_at = ?,
      updated_at = ?
    WHERE id = ?
  `).run(status, checkedOutTo, checkedOutNote, checkedOutAt, now, id);

  const action = status === 'checked_out' ? 'checkout' : status === 'available' ? 'return' : 'maintenance';
  db.prepare(`
    INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
    VALUES (?, ?, ?, 0, ?, ?, ?, ?)
  `).run(
    id,
    existing.name,
    action,
    existing.quantity,
    String(person_name).trim() || existing.checked_out_to || 'Workshop',
    String(job_note).trim() || (status === 'available' ? 'Returned to storage' : ''),
    now
  );

  const updated = hydrateItemQuery('WHERE i.id = ?', [id])[0];
  res.json(updated);
});

// --- Activity Log ---
app.get('/api/transactions', (req, res) => {
  const limit = Math.min(250, Math.max(10, Number(req.query.limit) || 100));
  const q = String(req.query.q || '').trim().toLowerCase();
  let rows = db
    .prepare('SELECT * FROM transactions ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(limit);

  if (q) {
    rows = rows.filter((r) =>
      `${r.item_name} ${r.action} ${r.person_name} ${r.job_note}`.toLowerCase().includes(q)
    );
  }
  res.json(rows);
});

// --- Bulk Import (CSV / JSON rows) ---
app.post('/api/import', (req, res) => {
  const { items: incoming = [] } = req.body || {};
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return res.status(400).json({ error: 'No items provided to import.' });
  }

  let imported = 0;
  let updated = 0;
  const now = new Date().toISOString();

  for (const raw of incoming) {
    const name = String(raw.name || '').trim();
    if (!name) continue;

    let locationId = null;
    if (raw.location_code && String(raw.location_code).trim()) {
      const locCode = String(raw.location_code).trim().toUpperCase();
      let loc = db.prepare('SELECT id FROM locations WHERE code = ?').get(locCode);
      if (!loc) {
        const resLoc = db
          .prepare('INSERT INTO locations (code, zone, description, is_sample) VALUES (?, ?, ?, 0)')
          .run(locCode, String(raw.location_zone || 'General Storage').trim(), '');
        locationId = Number(resLoc.lastInsertRowid);
      } else {
        locationId = loc.id;
      }
    }

    // Avoid creating duplicate if exact name or exact SKU already exists
    const existing = raw.sku
      ? db.prepare('SELECT id, quantity FROM items WHERE lower(sku) = lower(?) OR lower(name) = lower(?)').get(String(raw.sku).trim(), name)
      : db.prepare('SELECT id, quantity FROM items WHERE lower(name) = lower(?)').get(name);

    const qty = Math.max(0, Number(raw.quantity) || 0);
    const minQty = Math.max(0, Number(raw.min_quantity) || 0);
    const unitCost = Math.max(0, Number(raw.unit_cost) || 0);
    const itemType = ['consumable', 'part', 'tool'].includes(raw.item_type) ? raw.item_type : 'consumable';

    if (existing) {
      db.prepare(`
        UPDATE items SET
          quantity = ?, min_quantity = ?, location_id = COALESCE(?, location_id),
          aliases = COALESCE(NULLIF(?, ''), aliases), category = COALESCE(NULLIF(?, ''), category),
          unit = COALESCE(NULLIF(?, ''), unit), supplier = COALESCE(NULLIF(?, ''), supplier),
          notes = COALESCE(NULLIF(?, ''), notes), updated_at = ?
        WHERE id = ?
      `).run(
        qty,
        minQty,
        locationId,
        String(raw.aliases || '').trim(),
        String(raw.category || '').trim(),
        String(raw.unit || '').trim(),
        String(raw.supplier || '').trim(),
        String(raw.notes || '').trim(),
        now,
        existing.id
      );
      updated++;
    } else {
      db.prepare(`
        INSERT INTO items (
          name, aliases, sku, item_type, category, location_id,
          quantity, min_quantity, unit, unit_cost, status, supplier, notes, is_sample, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?, 0, ?, ?)
      `).run(
        name,
        String(raw.aliases || '').trim(),
        String(raw.sku || '').trim(),
        itemType,
        String(raw.category || 'General').trim() || 'General',
        locationId,
        qty,
        minQty,
        String(raw.unit || 'pcs').trim() || 'pcs',
        unitCost,
        String(raw.supplier || '').trim(),
        String(raw.notes || '').trim(),
        now,
        now
      );
      imported++;
    }
  }

  res.json({ imported, updated });
});

// --- Fast Bulk Quick-Add (1 Bin at a Time / Multi-line Paste) ---
app.post('/api/items/bulk-quick', (req, res) => {
  const {
    location_id = null,
    new_location_code = '',
    new_location_zone = 'Workshop Storage',
    items: incoming = [],
  } = req.body || {};

  if (!Array.isArray(incoming) || incoming.length === 0) {
    return res.status(400).json({ error: 'Enter at least one item to add.' });
  }

  let resolvedLocationId = location_id ? Number(location_id) : null;

  if (!resolvedLocationId && String(new_location_code).trim()) {
    const cleanCode = String(new_location_code).trim().toUpperCase();
    const existingLoc = db.prepare('SELECT id FROM locations WHERE code = ?').get(cleanCode);
    if (existingLoc) {
      resolvedLocationId = existingLoc.id;
    } else {
      const locRes = db
        .prepare('INSERT INTO locations (code, zone, description, is_sample) VALUES (?, ?, ?, 0)')
        .run(cleanCode, String(new_location_zone || 'Workshop Storage').trim(), '');
      resolvedLocationId = Number(locRes.lastInsertRowid);
    }
  }

  const now = new Date().toISOString();
  let added = 0;
  let merged = 0;

  for (const raw of incoming) {
    const name = String(raw.name || '').trim();
    if (!name) continue;

    const itemType = ['consumable', 'part', 'tool'].includes(raw.item_type)
      ? raw.item_type
      : 'consumable';
    const qty = Math.max(0, Number(raw.quantity ?? 1) || (itemType === 'tool' ? 1 : 0));
    const minQty =
      raw.min_quantity !== undefined
        ? Math.max(0, Number(raw.min_quantity) || 0)
        : itemType === 'tool'
          ? 1
          : Math.max(1, Math.min(5, Math.floor(qty * 0.2)));
    const unit = String(raw.unit || (itemType === 'tool' ? 'unit' : 'pcs')).trim() || 'pcs';
    const category = String(raw.category || 'General').trim() || 'General';
    const aliases = String(raw.aliases || '').trim();
    const supplier = String(raw.supplier || '').trim();
    if (supplier) {
      db.prepare('INSERT OR IGNORE INTO suppliers (name) VALUES (?)').run(supplier);
    }

    // If user explicitly chose to merge into an existing item, add stock to it
    if (raw.merge_into_id) {
      const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(raw.merge_into_id));
      if (existing) {
        const nextQty = existing.quantity + qty;
        db.prepare('UPDATE items SET quantity = ?, updated_at = ? WHERE id = ?').run(
          nextQty,
          now,
          existing.id
        );
        db.prepare(`
          INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
          VALUES (?, ?, 'stock_in', ?, ?, 'Workshop', 'Quick bulk merge', ?)
        `).run(existing.id, existing.name, qty, nextQty, now);
        merged++;
        continue;
      }
    }

    const resItem = db
      .prepare(`
        INSERT INTO items (
          name, aliases, sku, barcode, item_type, category, location_id,
          quantity, min_quantity, unit, unit_cost, status,
          supplier, photo_data, notes, is_sample, created_at, updated_at
        ) VALUES (?, ?, '', '', ?, ?, ?, ?, ?, ?, 0, 'available', ?, '', '', 0, ?, ?)
      `)
      .run(name, aliases, itemType, category, resolvedLocationId, qty, minQty, unit, supplier, now, now);

    const itemId = Number(resItem.lastInsertRowid);
    db.prepare(`
      INSERT INTO transactions (item_id, item_name, action, qty_change, qty_after, person_name, job_note, created_at)
      VALUES (?, ?, 'created', ?, ?, 'Workshop', 'Quick bulk add', ?)
    `).run(itemId, name, qty, qty, now);
    added++;
  }

  res.status(201).json({ added, merged, location_id: resolvedLocationId });
});

// --- Clear / Restore Sample Data ---
app.post('/api/clear-sample', (req, res) => {
  db.prepare('DELETE FROM transactions WHERE is_sample = 1').run();
  db.prepare('DELETE FROM items WHERE is_sample = 1').run();
  db.prepare(`
    DELETE FROM locations
    WHERE is_sample = 1
      AND id NOT IN (SELECT DISTINCT location_id FROM items WHERE location_id IS NOT NULL)
  `).run();
  res.json({ ok: true });
});

app.post('/api/restore-sample', (req, res) => {
  seedSampleData();
  res.json({ ok: true });
});

// --- Export Full Backup JSON ---
app.get('/api/backup', (req, res) => {
  const locations = db.prepare('SELECT * FROM locations ORDER BY id ASC').all();
  const items = hydrateItemQuery();
  const transactions = db.prepare('SELECT * FROM transactions ORDER BY id DESC LIMIT 500').all();
  res.json({
    exportedAt: new Date().toISOString(),
    locations,
    items,
    transactions,
  });
});

// --- Serve Built Frontend ---
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'API route not found.' });
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalNetworkIPs();
  console.log('');
  console.log('=====================================================');
  console.log('  ShopVault — Workshop Inventory Manager is running!');
  console.log(`  PC Browser:     http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`  Phone / Tablet: http://${ip}:${PORT}`);
  }
  console.log('=====================================================');
  console.log('');
});
