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

function extractJsonObject(text) {
  const cleaned = String(text || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('AI did not return valid JSON.');
  }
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

function getAiKeys() {
  const geminiKey = (process.env.GEMINI_API_KEY || getSetting('gemini_api_key') || '').trim();
  const grokKey = (process.env.XAI_API_KEY || process.env.GROK_API_KEY || getSetting('grok_api_key') || '').trim();
  const preferred = (getSetting('preferred_ai') || 'auto').trim().toLowerCase();
  return { geminiKey, grokKey, preferred };
}

// Lightweight free internet lookup (UPCItemDB + DuckDuckGo HTML snippets) for any barcode/OEM ref
async function searchWebForCode(code, isMercedes) {
  const snippets = [];
  const compact = normalizeCode(code);

  // 1. Try UPCItemDB for retail numeric barcodes
  if (!isMercedes && /^\d{8,14}$/.test(compact)) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const r = await fetch(
        `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(compact)}`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (r.ok) {
        const data = await r.json();
        const hit = data?.items?.[0];
        if (hit?.title) {
          snippets.push(`UPC Database match: ${hit.title}${hit.brand ? ` (Brand: ${hit.brand})` : ''}`);
        }
      }
    } catch {
      // ignore timeout/offline
    }
  }

  // 2. Fetch lightweight DuckDuckGo HTML search snippets for the part code
  try {
    const query = isMercedes ? `Mercedes ${code} recambio part` : `${code} auto part recambio`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const resp = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        },
      }
    );
    clearTimeout(timer);
    if (resp.ok) {
      const html = await resp.text();
      const titleMatches = [...html.matchAll(/class="result__a"[^>]*>([\s\S]*?)<\/a>/gi)]
        .slice(0, 5)
        .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      const snippetMatches = [...html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi)]
        .slice(0, 5)
        .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());

      for (let i = 0; i < titleMatches.length; i++) {
        const line = [titleMatches[i], snippetMatches[i]].filter(Boolean).join(' — ');
        if (line) snippets.push(line);
      }
    }
  } catch {
    // ignore if offline
  }

  return snippets;
}

function getLangName(lang) {
  if (lang === 'es') return 'Spanish';
  if (lang === 'ca') return 'Catalan';
  return 'English';
}

async function callGemini({ geminiKey, prompt, imageBase64, mimeType, useGoogleSearch }) {
  const parts = [{ text: prompt }];
  if (imageBase64) {
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    parts.push({ inline_data: { mime_type: mimeType || 'image/jpeg', data: cleanBase64 } });
  }

  // Try grounded Google Search first if requested, then gracefully fall back to standard free-tier models
  const attempts = useGoogleSearch
    ? [
        { model: 'gemini-2.5-flash', search: true },
        { model: 'gemini-2.5-flash', search: false },
        { model: 'gemini-2.5-flash-lite', search: false },
      ]
    : [
        { model: 'gemini-2.5-flash', search: false },
        { model: 'gemini-2.5-flash-lite', search: false },
      ];

  let lastError = null;
  for (const attempt of attempts) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${attempt.model}:generateContent`;
    const body = {
      contents: [{ parts }],
      generationConfig: { temperature: 0.1 },
    };

    if (attempt.search) {
      body.tools = [{ google_search: {} }];
    } else {
      body.generationConfig.responseMimeType = 'application/json';
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify(body),
    });

    if (resp.ok) {
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '{}';
      const parsed = extractJsonObject(text);
      const searchedWeb = Boolean(data?.candidates?.[0]?.groundingMetadata?.webSearchQueries?.length);
      return {
        provider: searchedWeb ? 'Gemini + Google Search' : `Gemini (${attempt.model})`,
        parsed,
        searchedWeb,
      };
    }

    const errText = await resp.text();
    lastError = new Error(`Gemini API (${resp.status}, ${attempt.model}): ${errText.slice(0, 200)}`);
    // Fall back on 429 (quota on search grounding or model), 403, 404, 400
    if (![400, 403, 404, 429].includes(resp.status)) break;
  }

  throw lastError || new Error('Gemini API call failed.');
}

async function callGrok({ grokKey, prompt, imageBase64, mimeType }) {
  const modelsToTry = imageBase64
    ? ['grok-4', 'grok-2-vision-1212']
    : ['grok-4', 'grok-3-mini', 'grok-3'];

  const content = imageBase64
    ? [
        { type: 'text', text: prompt },
        {
          type: 'image_url',
          image_url: {
            url: imageBase64.startsWith('data:')
              ? imageBase64
              : `data:${mimeType || 'image/jpeg'};base64,${imageBase64}`,
            detail: 'high',
          },
        },
      ]
    : prompt;

  let lastError = null;
  for (const model of modelsToTry) {
    const resp = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${grokKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [{ role: 'user', content }],
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content || '{}';
      return { provider: `Grok (${model})`, parsed: extractJsonObject(text), searchedWeb: true };
    }

    const errText = await resp.text();
    lastError = new Error(`Grok API (${resp.status}, ${model}): ${errText.slice(0, 200)}`);
    // Only retry another model on model-not-found / 404 / 400
    if (resp.status !== 404 && resp.status !== 400) break;
  }

  throw lastError || new Error('Grok API call failed.');
}

async function identifyWithAI({ imageBase64 = '', mimeType = 'image/jpeg', code = '', lang = 'es' }) {
  const { geminiKey, grokKey, preferred } = getAiKeys();
  if (!geminiKey && !grokKey) return null;

  const suppliers = db.prepare('SELECT name FROM suppliers ORDER BY is_mercedes DESC, name ASC').all();
  const supplierNames = suppliers.map((s) => s.name);
  const langName = getLangName(lang);
  const decodedHint = code ? parseMercedesCode(code) : null;

  // Fetch web snippets when we have a code so BOTH Grok and Gemini have live internet data
  const webSnippets = code ? await searchWebForCode(decodedHint?.formattedOem || code, Boolean(decodedHint?.isMercedes)) : [];

  const prompt = `You are an expert automotive & Mercedes-Benz workshop parts identifier.
${imageBase64 ? 'Look carefully at this photo of a car part box, Mercedes-Benz sticker, barcode, or tire label.' : ''}
${code ? `The scanned barcode / part reference code is: "${code}" (formatted: "${decodedHint?.formattedOem || code}").` : ''}
${webSnippets.length > 0 ? `Live web search results for this code:\n${webSnippets.map((s, i) => `${i + 1}. ${s}`).join('\n')}` : ''}

Use Google Search / web knowledge if needed to look up the EXACT real automotive product for this reference or barcode.
Write the "product_name" clearly in ${langName} (keep standard specs like 5W-30, 225/45 R18, OM654, W205).
Respond with ONLY a raw JSON object (no markdown, no explanation) with these exact keys:
{
  "reference": "exact OEM part number, tire size, or barcode (e.g. A 205 885 01 23)",
  "product_name": "exact clear product name in ${langName} (e.g. Filtro de aire motor Mercedes W205 / OM654)",
  "category": "pick the single best matching family from this exact list: ${DEFAULT_FAMILIES.join(', ')}",
  "supplier": "pick best supplier from this list if obvious (MB Motors S.A for Mercedes genuine parts, Nex Tyres S.L for tires, AD BOSCH RECANVIS, S.L. for Bosch), else empty string. List: ${supplierNames.join(', ')}",
  "quantity": 1,
  "notes": "short helpful note (compatible models, viscosity, dimensions, or brand)"
}`;

  const useGrokFirst = preferred === 'grok' || (!geminiKey && Boolean(grokKey));

  if (useGrokFirst && grokKey) {
    try {
      const res = await callGrok({ grokKey, prompt, imageBase64, mimeType });
      return { ...res, webSnippetsCount: webSnippets.length };
    } catch (err) {
      if (geminiKey) {
        const res = await callGemini({ geminiKey, prompt, imageBase64, mimeType, useGoogleSearch: true });
        return { ...res, webSnippetsCount: webSnippets.length };
      }
      throw err;
    }
  }

  if (geminiKey) {
    try {
      const res = await callGemini({ geminiKey, prompt, imageBase64, mimeType, useGoogleSearch: true });
      return { ...res, webSnippetsCount: webSnippets.length };
    } catch (err) {
      if (grokKey) {
        const res = await callGrok({ grokKey, prompt, imageBase64, mimeType });
        return { ...res, webSnippetsCount: webSnippets.length };
      }
      throw err;
    }
  }

  return null;
}

// --- Meta & AI Settings ---
app.get('/api/meta', (req, res) => {
  const port = Number(process.env.PORT) || 3000;
  const { geminiKey, grokKey, preferred } = getAiKeys();
  const providers = [];
  if (geminiKey) providers.push('Gemini');
  if (grokKey) providers.push('Grok');

  res.json({
    port,
    networkUrls: getLocalIPs().map((ip) => `http://${ip}:${port}`),
    aiConfigured: providers.length > 0,
    aiProvider: providers.join(' + ') || null,
    hasGeminiKey: Boolean(geminiKey),
    hasGrokKey: Boolean(grokKey),
    preferredAi: preferred,
    families: DEFAULT_FAMILIES,
  });
});

app.post('/api/settings/ai', (req, res) => {
  const { geminiKey, grokKey, preferredAi } = req.body || {};
  if (geminiKey !== undefined) setSetting('gemini_api_key', geminiKey);
  if (grokKey !== undefined) setSetting('grok_api_key', grokKey);
  if (preferredAi && ['auto', 'gemini', 'grok'].includes(preferredAi)) {
    setSetting('preferred_ai', preferredAi);
  }
  const keys = getAiKeys();
  const providers = [];
  if (keys.geminiKey) providers.push('Gemini');
  if (keys.grokKey) providers.push('Grok');
  res.json({
    ok: true,
    aiConfigured: providers.length > 0,
    aiProvider: providers.join(' + ') || null,
    hasGeminiKey: Boolean(keys.geminiKey),
    hasGrokKey: Boolean(keys.grokKey),
    preferredAi: keys.preferred,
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

// --- Barcode / Code Lookup (Checks Local Stock FIRST, then Internet + Gemini/Grok AI!) ---
app.get('/api/barcode/lookup', async (req, res) => {
  const code = String(req.query.code || '').trim();
  const lang = String(req.query.lang || 'es').trim();
  if (!code) return res.status(400).json({ error: 'Code is required.' });

  const decoded = parseMercedesCode(code);
  const { exactMatches, similarMatches } = findMatchingItems(decoded.cleanedCode);

  let aiResult = null;
  let aiError = '';
  let webFallbackName = '';

  // Only call internet + AI when not already matched in local stock (saves speed & quota!)
  if (exactMatches.length === 0) {
    try {
      aiResult = await identifyWithAI({ code: decoded.formattedOem || code, lang });
    } catch (err) {
      aiError = err instanceof Error ? err.message : 'AI lookup error';
    }

    if (!aiResult) {
      const snippets = await searchWebForCode(decoded.formattedOem || code, decoded.isMercedes);
      if (snippets.length > 0) {
        webFallbackName = snippets[0].split(' — ')[0].replace(/^UPC Database match:\s*/i, '').slice(0, 90);
      }
    }
  }

  const fallbackCategory = decoded.isMercedes
    ? decoded.cleanedCode.startsWith('N')
      ? 'Clips & Fasteners'
      : 'Mercedes OEM Parts'
    : 'General';

  res.json({
    ...decoded,
    reference: aiResult?.parsed?.reference || decoded.formattedOem || code,
    aiUsed: Boolean(aiResult),
    aiProvider: aiResult?.provider || null,
    aiError,
    needsApiKey: Boolean(exactMatches.length === 0 && !aiResult && !aiError),
    product_name:
      aiResult?.parsed?.product_name ||
      webFallbackName ||
      (decoded.isMercedes ? `${decoded.kind} ${decoded.formattedOem}` : ''),
    category: aiResult?.parsed?.category || fallbackCategory,
    supplier: aiResult?.parsed?.supplier || decoded.suggestedSupplier || '',
    quantity: Math.max(1, Number(aiResult?.parsed?.quantity) || 1),
    notes: aiResult?.parsed?.notes || '',
    exactMatches,
    similarMatches,
  });
});

// --- AI Photo / Label Scanner (Reads Box/Label Photo + Searches Internet via Gemini or Grok!) ---
app.post('/api/ai/scan-label', async (req, res) => {
  const {
    imageBase64 = '',
    mimeType = 'image/jpeg',
    detectedBarcode = '',
    lang = 'es',
  } = req.body || {};

  if (!imageBase64 && !detectedBarcode) {
    return res.status(400).json({ error: 'Provide a label photo or barcode.' });
  }

  let aiResult = null;
  let aiError = '';

  try {
    aiResult = await identifyWithAI({
      imageBase64,
      mimeType,
      code: detectedBarcode,
      lang,
    });
  } catch (err) {
    aiError = err instanceof Error ? err.message : 'AI scan failed.';
  }

  const rawRef = aiResult?.parsed?.reference || detectedBarcode || '';
  const decoded = parseMercedesCode(rawRef);
  const searchKey = decoded.cleanedCode || aiResult?.parsed?.product_name || '';
  const { exactMatches, similarMatches } = findMatchingItems(searchKey);

  // If AI wasn't configured yet, still try lightweight web lookup on the decoded barcode
  let webFallbackName = '';
  if (!aiResult && detectedBarcode && exactMatches.length === 0) {
    const snippets = await searchWebForCode(decoded.formattedOem || detectedBarcode, decoded.isMercedes);
    if (snippets.length > 0) {
      webFallbackName = snippets[0].split(' — ')[0].replace(/^UPC Database match:\s*/i, '').slice(0, 90);
    }
  }

  res.json({
    aiUsed: Boolean(aiResult),
    aiProvider: aiResult?.provider || null,
    aiError,
    needsApiKey: Boolean(!aiResult && !aiError),
    reference: decoded.formattedOem || rawRef,
    compactCode: decoded.compactCode,
    isMercedes: decoded.isMercedes,
    product_name:
      aiResult?.parsed?.product_name ||
      webFallbackName ||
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
