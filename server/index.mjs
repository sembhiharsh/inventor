import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_FAMILIES,
  db,
  getSetting,
  initDatabase,
  seedBasicWorkshopCatalog,
  setSetting,
} from './db.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '..', 'dist');

initDatabase();

const app = express();
app.use(express.json({ limit: '12mb' }));

function getLocalIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

function normalizeCode(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function parseMercedesCode(rawInput) {
  const raw = String(rawInput || '').trim();
  const compact = normalizeCode(raw);
  let oemCode = '';
  let isMercedes = false;
  let kind = '';

  const patterns = [
    { re: /(?:^|1P|P|240)(A\d{10}[A-Z0-9]{0,4})$/, kind: 'Mercedes-Benz Part' },
    { re: /(?:^|1P|P|240)(N\d{12})$/, kind: 'Mercedes-Benz Fastener / Clip' },
    { re: /(?:^|1P|P|240)(B\d{9}[A-Z0-9]{0,2})$/, kind: 'Mercedes-Benz Accessory / Fluid' },
    { re: /(?:^|1P|P|240)(Q\d{10}[A-Z0-9]{0,4})$/, kind: 'Mercedes-Benz Exchange Part' },
    { re: /(A\d{10})/, kind: 'Mercedes-Benz Part' },
    { re: /(N\d{12})/, kind: 'Mercedes-Benz Fastener / Clip' },
  ];

  for (const p of patterns) {
    const m = compact.match(p.re);
    if (m) {
      oemCode = m[1];
      isMercedes = true;
      kind = p.kind;
      break;
    }
  }

  let formatted = raw;
  if (isMercedes && oemCode) {
    if (oemCode.startsWith('A') && oemCode.length >= 11) {
      formatted = `${oemCode[0]} ${oemCode.slice(1, 4)} ${oemCode.slice(4, 7)} ${oemCode.slice(7, 9)} ${oemCode.slice(9)}`;
    } else if (oemCode.startsWith('N') && oemCode.length === 13) {
      formatted = `${oemCode[0]} ${oemCode.slice(1, 7)} ${oemCode.slice(7)}`;
    } else {
      formatted = oemCode;
    }
  }

  return {
    rawCode: raw,
    cleanedCode: oemCode || raw,
    compactCode: oemCode || compact,
    formattedOem: isMercedes ? formatted : raw,
    isMercedes,
    kind,
    suggestedSupplier: isMercedes ? 'MB Motors S.A' : '',
  };
}

function getAllItems() {
  return db
    .prepare(`
      SELECT
        i.*,
        COALESCE(NULLIF(i.shelf, ''), l.code, '') AS shelf
      FROM items i
      LEFT JOIN locations l ON l.id = i.location_id
      ORDER BY i.updated_at DESC, i.name ASC
    `)
    .all();
}

function findMatchingItems(codeOrQuery, excludeId = null) {
  const all = getAllItems().filter((i) => (excludeId ? i.id !== excludeId : true));
  const q = String(codeOrQuery || '').trim().toLowerCase();
  const qCompact = normalizeCode(codeOrQuery);
  if (!q) return { exactMatches: [], similarMatches: [] };

  const exactMatches = all.filter((item) => {
    const skuC = normalizeCode(item.sku);
    const barC = normalizeCode(item.barcode);
    return (
      qCompact.length >= 4 &&
      ((skuC && (skuC === qCompact || skuC.includes(qCompact) || qCompact.includes(skuC))) ||
        (barC && (barC === qCompact || barC.includes(qCompact) || qCompact.includes(barC))))
    );
  });

  const exactIds = new Set(exactMatches.map((i) => i.id));
  const tokens = q.split(/[\s,/\-_]+/).filter((t) => t.length >= 2);

  const similarMatches = all
    .filter((i) => !exactIds.has(i.id))
    .map((item) => {
      const hay = `${item.name} ${item.sku} ${item.barcode} ${item.supplier} ${item.shelf} ${item.notes}`.toLowerCase();
      let score = 0;
      if (item.name.toLowerCase() === q) score += 100;
      else if (item.name.toLowerCase().includes(q)) score += 60;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 20;
      }
      return { item, score };
    })
    .filter((x) => x.score >= 30)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.item);

  return { exactMatches, similarMatches };
}

async function readLabelWithAI(imageBase64, mimeType, supplierNames) {
  const geminiKey = process.env.GEMINI_API_KEY || getSetting('gemini_api_key');
  const openaiKey = process.env.OPENAI_API_KEY || getSetting('openai_api_key');

  const prompt = `You are an automotive workshop parts identifier. Look at this photo of a spare part label, tire sidewall/label, Mercedes-Benz box/bag sticker, or barcode.
Extract the product information and respond with ONLY valid JSON (no markdown, no code fences) with these exact keys:
{
  "reference": "exact OEM part number / reference code / tire size code on the label (e.g. A 205 885 01 23 or 225/45 R18 or barcode number)",
  "product_name": "short clear product name (e.g. Air Filter, Oil Filter, Tire 225/45 R18 95Y, Front Bumper Clip)",
  "category": "pick the single best matching family from this exact list: ${DEFAULT_FAMILIES.join(', ')}",
  "supplier": "pick the best matching supplier from this list if obvious (e.g. MB Motors S.A for Mercedes-Benz genuine labels, Nex Tyres S.L for tires, AD BOSCH RECANVIS, S.L. for Bosch), otherwise empty string. List: ${supplierNames.join(', ')}",
  "quantity": 1,
  "notes": "any useful extra detail printed on the label (viscosity like 5W-30, tire load/speed index, dimensions, model, etc.)"
}`;

  // Strip data URL prefix if sent
  const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');

  if (geminiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType || 'image/jpeg', data: cleanBase64 } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Gemini API error (${resp.status}): ${errText.slice(0, 180)}`);
    }

    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    return { provider: 'gemini', parsed: JSON.parse(text.replace(/```json|```/g, '').trim()) };
  }

  if (openaiKey) {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${cleanBase64}` },
              },
            ],
          },
        ],
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`OpenAI API error (${resp.status}): ${errText.slice(0, 180)}`);
    }

    const data = await resp.json();
    const text = data?.choices?.[0]?.message?.content || '{}';
    return { provider: 'openai', parsed: JSON.parse(text) };
  }

  return null;
}

// --- Meta & AI Settings ---
app.get('/api/meta', (req, res) => {
  const port = Number(process.env.PORT) || 3000;
  const hasGemini = Boolean(process.env.GEMINI_API_KEY || getSetting('gemini_api_key'));
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY || getSetting('openai_api_key'));
  res.json({
    port,
    networkUrls: getLocalIPs().map((ip) => `http://${ip}:${port}`),
    aiConfigured: hasGemini || hasOpenAI,
    aiProvider: hasGemini ? 'Gemini' : hasOpenAI ? 'OpenAI' : null,
    families: DEFAULT_FAMILIES,
  });
});

app.post('/api/settings/ai', (req, res) => {
  const { geminiKey, openaiKey } = req.body || {};
  if (geminiKey !== undefined) setSetting('gemini_api_key', geminiKey);
  if (openaiKey !== undefined) setSetting('openai_api_key', openaiKey);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY || getSetting('gemini_api_key'));
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY || getSetting('openai_api_key'));
  res.json({
    ok: true,
    aiConfigured: hasGemini || hasOpenAI,
    aiProvider: hasGemini ? 'Gemini' : hasOpenAI ? 'OpenAI' : null,
  });
});

// --- Suppliers ---
app.get('/api/suppliers', (req, res) => {
  const rows = db
    .prepare(`
      SELECT
        s.*,
        (SELECT COUNT(*) FROM items i WHERE lower(i.supplier) = lower(s.name)) AS item_count
      FROM suppliers s
      ORDER BY s.is_mercedes DESC, s.name ASC
    `)
    .all();
  res.json(rows);
});

app.post('/api/suppliers', (req, res) => {
  const { name, code = '', is_mercedes = 0, notes = '' } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Supplier name is required.' });
  }
  try {
    const info = db
      .prepare('INSERT INTO suppliers (code, name, is_mercedes, notes) VALUES (?, ?, ?, ?)')
      .run(String(code).trim(), String(name).trim(), is_mercedes ? 1 : 0, String(notes).trim());
    const created = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Supplier already exists.' });
    }
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/suppliers/:id', (req, res) => {
  const info = db.prepare('DELETE FROM suppliers WHERE id = ?').run(Number(req.params.id));
  if (info.changes === 0) return res.status(404).json({ error: 'Supplier not found.' });
  res.json({ ok: true });
});

// --- Barcode Lookup (without image) ---
app.get('/api/barcode/lookup', async (req, res) => {
  const code = String(req.query.code || '').trim();
  if (!code) return res.status(400).json({ error: 'Code is required.' });

  const decoded = parseMercedesCode(code);
  const { exactMatches, similarMatches } = findMatchingItems(decoded.cleanedCode);

  // Optional free EAN/UPC lookup when numeric and not yet in stock
  let externalTitle = '';
  if (exactMatches.length === 0 && !decoded.isMercedes && /^\d{8,14}$/.test(decoded.compactCode)) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      const r = await fetch(
        `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(decoded.compactCode)}`,
        { signal: ctrl.signal }
      );
      clearTimeout(t);
      if (r.ok) {
        const d = await r.json();
        externalTitle = d?.items?.[0]?.title || '';
      }
    } catch {
      // Ignore if offline
    }
  }

  res.json({
    ...decoded,
    product_name: externalTitle || (decoded.isMercedes ? `${decoded.kind} ${decoded.formattedOem}` : ''),
    category: decoded.isMercedes
      ? decoded.cleanedCode.startsWith('N')
        ? 'Clips & Fasteners'
        : 'Mercedes OEM Parts'
      : 'General',
    exactMatches,
    similarMatches,
  });
});

// --- AI Photo / Label Scanner ---
app.post('/api/ai/scan-label', async (req, res) => {
  const { imageBase64 = '', mimeType = 'image/jpeg', detectedBarcode = '' } = req.body || {};

  if (!imageBase64 && !detectedBarcode) {
    return res.status(400).json({ error: 'Provide a label photo or barcode.' });
  }

  const suppliers = db.prepare('SELECT name FROM suppliers ORDER BY is_mercedes DESC, name ASC').all();
  const supplierNames = suppliers.map((s) => s.name);

  let aiResult = null;
  let aiError = '';

  if (imageBase64) {
    try {
      aiResult = await readLabelWithAI(imageBase64, mimeType, supplierNames);
    } catch (err) {
      aiError = err instanceof Error ? err.message : 'AI scan failed.';
    }
  }

  const rawRef = aiResult?.parsed?.reference || detectedBarcode || '';
  const decoded = parseMercedesCode(rawRef);
  const searchKey = decoded.cleanedCode || aiResult?.parsed?.product_name || '';
  const { exactMatches, similarMatches } = findMatchingItems(searchKey);

  res.json({
    aiUsed: Boolean(aiResult),
    aiProvider: aiResult?.provider || null,
    aiError,
    needsApiKey: Boolean(imageBase64 && !aiResult && !aiError),
    reference: decoded.formattedOem || rawRef,
    compactCode: decoded.compactCode,
    isMercedes: decoded.isMercedes,
    product_name:
      aiResult?.parsed?.product_name ||
      (decoded.isMercedes ? `${decoded.kind} ${decoded.formattedOem}` : ''),
    category:
      aiResult?.parsed?.category ||
      (decoded.isMercedes
        ? decoded.cleanedCode.startsWith('N')
          ? 'Clips & Fasteners'
          : 'Mercedes OEM Parts'
        : 'General'),
    supplier: aiResult?.parsed?.supplier || decoded.suggestedSupplier || '',
    quantity: Math.max(1, Number(aiResult?.parsed?.quantity) || 1),
    notes: aiResult?.parsed?.notes || '',
    exactMatches,
    similarMatches,
  });
});

// --- Items CRUD ---
app.get('/api/items', (req, res) => {
  res.json(getAllItems());
});

app.get('/api/items/check-duplicate', (req, res) => {
  const q = String(req.query.q || '').trim();
  const sku = String(req.query.sku || '').trim();
  const excludeId = req.query.excludeId ? Number(req.query.excludeId) : null;
  const { exactMatches, similarMatches } = findMatchingItems(sku || q, excludeId);
  res.json([...exactMatches, ...similarMatches].slice(0, 5));
});

app.post('/api/items', (req, res) => {
  const b = req.body || {};
  if (!b.name || !String(b.name).trim()) {
    return res.status(400).json({ error: 'Product name is required.' });
  }

  const now = new Date().toISOString();
  const supplier = String(b.supplier || '').trim();
  if (supplier) {
    db.prepare('INSERT OR IGNORE INTO suppliers (name) VALUES (?)').run(supplier);
  }

  const info = db
    .prepare(`
      INSERT INTO items (
        name, sku, barcode, category, shelf, supplier, quantity, min_quantity, unit, unit_cost, notes, is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `)
    .run(
      String(b.name).trim(),
      String(b.sku || '').trim(),
      String(b.barcode || b.sku || '').trim(),
      String(b.category || 'General').trim() || 'General',
      String(b.shelf || '').trim().toUpperCase(),
      supplier,
      Math.max(0, Number(b.quantity) || 0),
      Math.max(0, Number(b.min_quantity) || 0),
      String(b.unit || 'pcs').trim() || 'pcs',
      Math.max(0, Number(b.unit_cost) || 0),
      String(b.notes || '').trim(),
      now,
      now
    );

  const created = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.put('/api/items/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Item not found.' });

  const b = req.body || {};
  const name = b.name !== undefined ? String(b.name).trim() : existing.name;
  if (!name) return res.status(400).json({ error: 'Product name is required.' });

  const supplier = b.supplier !== undefined ? String(b.supplier).trim() : existing.supplier;
  if (supplier) {
    db.prepare('INSERT OR IGNORE INTO suppliers (name) VALUES (?)').run(supplier);
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE items SET
      name = ?,
      sku = ?,
      barcode = ?,
      category = ?,
      shelf = ?,
      supplier = ?,
      quantity = ?,
      min_quantity = ?,
      unit = ?,
      unit_cost = ?,
      notes = ?,
      is_sample = 0,
      updated_at = ?
    WHERE id = ?
  `).run(
    name,
    b.sku !== undefined ? String(b.sku).trim() : existing.sku,
    b.barcode !== undefined ? String(b.barcode).trim() : existing.barcode,
    b.category !== undefined ? String(b.category).trim() || 'General' : existing.category || 'General',
    b.shelf !== undefined ? String(b.shelf).trim().toUpperCase() : existing.shelf,
    supplier,
    b.quantity !== undefined ? Math.max(0, Number(b.quantity) || 0) : existing.quantity,
    b.min_quantity !== undefined ? Math.max(0, Number(b.min_quantity) || 0) : existing.min_quantity,
    b.unit !== undefined ? String(b.unit).trim() || 'pcs' : existing.unit,
    b.unit_cost !== undefined ? Math.max(0, Number(b.unit_cost) || 0) : existing.unit_cost,
    b.notes !== undefined ? String(b.notes).trim() : existing.notes,
    now,
    id
  );

  const updated = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  res.json(updated);
});

app.post('/api/items/:id/adjust', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Item not found.' });

  const delta = Number(req.body?.delta) || 0;
  const nextQty = Math.max(0, existing.quantity + delta);
  db.prepare('UPDATE items SET quantity = ?, updated_at = ? WHERE id = ?').run(
    nextQty,
    new Date().toISOString(),
    id
  );
  res.json(db.prepare('SELECT * FROM items WHERE id = ?').get(id));
});

app.delete('/api/items/:id', (req, res) => {
  const info = db.prepare('DELETE FROM items WHERE id = ?').run(Number(req.params.id));
  if (info.changes === 0) return res.status(404).json({ error: 'Item not found.' });
  res.json({ ok: true });
});

app.post('/api/clear-sample', (req, res) => {
  db.prepare('DELETE FROM items WHERE is_sample = 1').run();
  res.json({ ok: true });
});

app.post('/api/load-basics', (req, res) => {
  // Replace old sample items with the automotive/Mercedes basics catalog while keeping user-added items
  db.prepare('DELETE FROM items WHERE is_sample = 1').run();
  seedBasicWorkshopCatalog();
  res.json({ ok: true });
});

// --- Serve Built Frontend ---
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'Not found.' });
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log(`Workshop Inventory running at http://localhost:${PORT}`);
  for (const ip of getLocalIPs()) {
    console.log(`Phone / Wi-Fi URL:            http://${ip}:${PORT}`);
  }
  console.log('');
});
