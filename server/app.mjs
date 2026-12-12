import express from 'express';
import os from 'node:os';
import { DEFAULT_FAMILIES } from './seedData.mjs';
import { storage } from './storage.mjs';

const app = express();
app.use(express.json({ limit: process.env.VERCEL ? '4mb' : '12mb' }));

function getLocalIPs() {
  if (process.env.VERCEL) return [];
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

function detectBrandFromCode(code, supplier = '', name = '') {
  const c = String(code || '').trim().toUpperCase();
  const sup = String(supplier || '').toLowerCase();
  const nm = String(name || '').toLowerCase();
  if (
    sup.includes('mb motors') ||
    sup.includes('stern') ||
    nm.includes('mercedes') ||
    /^A\s?\d{3}\s?\d{3}/.test(c) ||
    /^N\s?\d{6}/.test(c)
  ) {
    return 'Mercedes';
  }
  if (
    sup.includes('toyota') ||
    nm.includes('toyota') ||
    nm.includes('lexus') ||
    /^(90915|17801|87139|04465|04466|08880|23390|15601)[-\s]?[A-Z0-9]{4,}/i.test(c)
  ) {
    return 'Toyota';
  }
  return 'General';
}

async function findMatchingItems(codeOrQuery, excludeId = null, extraCodes = []) {
  const all = (await storage.listItems()).filter((i) => (excludeId ? i.id !== excludeId : true));
  const q = String(codeOrQuery || '').trim().toLowerCase();
  const codesToCheck = [codeOrQuery, ...(Array.isArray(extraCodes) ? extraCodes : [])]
    .map((c) => normalizeCode(c))
    .filter((c) => c.length >= 4);

  if (!q && codesToCheck.length === 0) {
    return { exactMatches: [], equivalentMatches: [], similarMatches: [] };
  }

  const primaryCompact = normalizeCode(codeOrQuery);

  const exactMatches = all.filter((item) => {
    const skuC = normalizeCode(item.sku);
    const barC = normalizeCode(item.barcode);
    const aliasCodes = String(item.aliases || '')
      .split(/[,;\n]+/)
      .map((a) => normalizeCode(a))
      .filter((a) => a.length >= 4);

    return (
      primaryCompact.length >= 4 &&
      ((skuC && (skuC === primaryCompact || skuC.includes(primaryCompact) || primaryCompact.includes(skuC))) ||
        (barC && (barC === primaryCompact || barC.includes(primaryCompact) || primaryCompact.includes(barC))) ||
        aliasCodes.some((a) => a === primaryCompact))
    );
  });

  const exactIds = new Set(exactMatches.map((i) => i.id));
  const extraCompacts = codesToCheck.filter((c) => c !== primaryCompact);

  const equivalentMatches =
    extraCompacts.length === 0
      ? []
      : all.filter((item) => {
          if (exactIds.has(item.id)) return false;
          const skuC = normalizeCode(item.sku);
          const barC = normalizeCode(item.barcode);
          const aliasCodes = String(item.aliases || '')
            .split(/[,;\n]+/)
            .map((a) => normalizeCode(a))
            .filter((a) => a.length >= 4);
          const itemCodes = [skuC, barC, ...aliasCodes].filter((c) => c.length >= 4);
          return extraCompacts.some((ext) =>
            itemCodes.some((ic) => ic === ext || ic.includes(ext) || ext.includes(ic))
          );
        });

  const matchedIds = new Set([...exactIds, ...equivalentMatches.map((i) => i.id)]);
  const tokens = q.split(/[\s,/\-_]+/).filter((t) => t.length >= 2);

  const similarMatches = all
    .filter((i) => !matchedIds.has(i.id))
    .map((item) => {
      const hay = `${item.name} ${item.sku} ${item.barcode} ${item.aliases || ''} ${item.supplier} ${item.shelf} ${item.notes}`.toLowerCase();
      let score = 0;
      if (q && item.name.toLowerCase() === q) score += 100;
      else if (q && item.name.toLowerCase().includes(q)) score += 60;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 20;
      }
      return { item, score };
    })
    .filter((x) => x.score >= 30)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.item);

  return { exactMatches, equivalentMatches, similarMatches };
}

async function resolveAiKeys(req) {
  const hdrGemini = String(req?.headers?.['x-gemini-api-key'] || '').trim();
  const hdrGrok = String(req?.headers?.['x-grok-api-key'] || '').trim();
  const hdrPref = String(req?.headers?.['x-preferred-ai'] || '').trim().toLowerCase();

  const dbGemini = await storage.getSetting('gemini_api_key');
  const dbGrok = await storage.getSetting('grok_api_key');
  const dbPref = await storage.getSetting('preferred_ai');

  const geminiKey = hdrGemini || (process.env.GEMINI_API_KEY || '').trim() || dbGemini;
  const grokKey = hdrGrok || (process.env.XAI_API_KEY || process.env.GROK_API_KEY || '').trim() || dbGrok;
  const preferred = hdrPref || dbPref || 'auto';

  return { geminiKey, grokKey, preferred };
}

async function searchWebForCode(code, isMercedes) {
  const snippets = [];
  const compact = normalizeCode(code);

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
          snippets.push(`UPC Database: ${hit.title}${hit.brand ? ` (Brand: ${hit.brand})` : ''}`);
        }
      }
    } catch {
      // ignore timeout/offline
    }
  }

  const queries = isMercedes
    ? [`"${code}" Mercedes OEM equivalent Bosch Mann`]
    : [`"${code}" auto part cross reference OEM`];

  for (const query of queries) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      const resp = await fetch('https://lite.duckduckgo.com/lite/', {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        },
        body: `q=${encodeURIComponent(query)}`,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const html = await resp.text();
        const links = [...html.matchAll(/class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>/gi)]
          .slice(0, 5)
          .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
        const texts = [...html.matchAll(/class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi)]
          .slice(0, 5)
          .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
        for (let i = 0; i < links.length; i++) {
          const line = [links[i], texts[i]].filter(Boolean).join(' — ');
          if (line && !snippets.includes(line)) snippets.push(line);
        }
      }
    } catch {
      // ignore
    }
  }

  return snippets;
}

function getLangName(lang) {
  if (lang === 'es') return 'Spanish';
  if (lang === 'ca') return 'Catalan';
  return 'English';
}

async function callGemini({ geminiKey, prompt, imageBase64, mimeType }) {
  const parts = [{ text: prompt }];
  if (imageBase64) {
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    parts.push({ inline_data: { mime_type: mimeType || 'image/jpeg', data: cleanBase64 } });
  }

  const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  let lastError = null;

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '{}';
      return { provider: `Gemini (${model})`, parsed: extractJsonObject(text) };
    }

    const errText = await resp.text();
    lastError = new Error(`Gemini API (${resp.status}, ${model}): ${errText.slice(0, 200)}`);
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
      return { provider: `Grok (${model})`, parsed: extractJsonObject(text) };
    }

    const errText = await resp.text();
    lastError = new Error(`Grok API (${resp.status}, ${model}): ${errText.slice(0, 200)}`);
    if (resp.status !== 404 && resp.status !== 400) break;
  }

  throw lastError || new Error('Grok API call failed.');
}

async function identifyWithAI({ req, imageBase64 = '', mimeType = 'image/jpeg', code = '', lang = 'es' }) {
  const { geminiKey, grokKey, preferred } = await resolveAiKeys(req);
  if (!geminiKey && !grokKey) return null;

  const suppliers = await storage.listSuppliers();
  const supplierNames = suppliers.map((s) => s.name);
  const langName = getLangName(lang);
  const decodedHint = code ? parseMercedesCode(code) : null;
  const webSnippets = code
    ? await searchWebForCode(decodedHint?.formattedOem || code, Boolean(decodedHint?.isMercedes))
    : [];

  const prompt = `You are an expert multi-brand automotive workshop parts & cross-reference specialist (Mercedes-Benz, Toyota, Bosch, Mann-Filter, Mahle, Brembo, TRW, Valeo, Febi, SKF, Michelin, Pirelli, etc.).
${imageBase64 ? 'CAREFULLY READ ALL VISIBLE TEXT on this photo (brand, part number, English/Spanish/German/Japanese product description like "Luftfilter", "Filtro de aire", "Oil Filter", "AdBlue", "5W-30", "225/45 R18", "Mercedes-Benz", "Toyota", "Bosch", etc.). Even if there is NO barcode or only part of a label, read the printed product name OR visually identify the car part/bottle/filter/tire in the photo!' : ''}
${code ? `The scanned barcode / part reference code is: "${code}"${decodedHint?.isMercedes ? ` (Mercedes OEM format: "${decodedHint.formattedOem}")` : ''}.` : ''}
${webSnippets.length > 0 ? `Live internet search results for this code:\n${webSnippets.map((s, i) => `${i + 1}. ${s}`).join('\n')}` : ''}

IMPORTANT RULES:
1. ALWAYS return a clear, specific "product_name" in ${langName} — NEVER leave "product_name" blank! Translate German/English/Japanese label text into natural ${langName} (keeping specs like 5W-30, 225/45 R18, OM654, W205, Hybrid).
2. Classify "vehicle_brand" as strictly one of: "Mercedes", "Toyota", or "General".
3. Find EQUIVALENT / CROSS-REFERENCE numbers across brands (e.g. Bosch/Mann/Mahle/Brembo <-> Mercedes or Toyota OEM) in "cross_refs".
4. Pick the right supplier ONLY when it matches the brand:
   - Genuine Mercedes-Benz OEM -> "MB Motors S.A"
   - Genuine Toyota OEM -> "Toyota Oficial / Recambios"
   - Bosch aftermarket -> "AD BOSCH RECANVIS, S.L."
   - Tires -> "Nex Tyres S.L"
   - Paint / refinish -> "Suministros Del Color Refinish S.L"
   - General aftermarket -> "AICRAG"
   - Oils / AdBlue / consumables -> "Euma Pro 2020 S.L.U"
   Available suppliers: ${supplierNames.join(', ')}

Respond with ONLY a raw JSON object (no markdown) with these exact keys:
{
  "reference": "exact primary reference code / OEM number / tire size / barcode visible on label",
  "vehicle_brand": "Mercedes" | "Toyota" | "General",
  "brand": "manufacturer name",
  "product_name": "REQUIRED clear product name in ${langName}",
  "cross_refs": ["1 to 6 real equivalent OEM / aftermarket codes if known, else []"],
  "category": "pick one from: ${DEFAULT_FAMILIES.join(', ')}",
  "supplier": "best matching supplier from list above or empty string",
  "quantity": 1,
  "notes": "short helpful note (compatible cars/engines, viscosity, dimensions)"
}`;

  const useGrokFirst = preferred === 'grok' || (!geminiKey && Boolean(grokKey));

  if (useGrokFirst && grokKey) {
    try {
      return await callGrok({ grokKey, prompt, imageBase64, mimeType });
    } catch (err) {
      if (geminiKey) return await callGemini({ geminiKey, prompt, imageBase64, mimeType });
      throw err;
    }
  }

  if (geminiKey) {
    try {
      return await callGemini({ geminiKey, prompt, imageBase64, mimeType });
    } catch (err) {
      if (grokKey) return await callGrok({ grokKey, prompt, imageBase64, mimeType });
      throw err;
    }
  }

  return null;
}

// --- Routes ---
app.get('/api/meta', async (req, res) => {
  try {
    const port = Number(process.env.PORT) || 3000;
    const { geminiKey, grokKey, preferred } = await resolveAiKeys(req);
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
      storageMode: storage.mode,
      families: DEFAULT_FAMILIES,
    });
  } catch (err) {
    console.error('GET /api/meta failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/settings/ai', async (req, res) => {
  try {
    const { geminiKey, grokKey, preferredAi } = req.body || {};
    if (geminiKey !== undefined) {
      const clean = String(geminiKey).trim();
      if (clean.length > 0 && clean.length < 15) {
        return res.status(400).json({ error: 'Gemini API key looks too short/invalid.' });
      }
      await storage.setSetting('gemini_api_key', clean);
    }
    if (grokKey !== undefined) {
      const clean = String(grokKey).trim();
      if (clean.length > 0 && clean.length < 15) {
        return res.status(400).json({ error: 'Grok API key looks too short/invalid.' });
      }
      await storage.setSetting('grok_api_key', clean);
    }
    if (preferredAi && ['auto', 'gemini', 'grok'].includes(preferredAi)) {
      await storage.setSetting('preferred_ai', preferredAi);
    }

    const keys = await resolveAiKeys(req);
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
  } catch (err) {
    console.error('POST /api/settings/ai failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/suppliers', async (req, res) => {
  try {
    res.json(await storage.listSuppliers());
  } catch (err) {
    console.error('GET /api/suppliers failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/suppliers', async (req, res) => {
  try {
    const { name, code = '', is_mercedes = 0, notes = '' } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Supplier name is required.' });
    }
    const created = await storage.addSupplier({ name, code, is_mercedes, notes });
    res.status(201).json(created);
  } catch (err) {
    if (String(err.message).includes('UNIQUE') || String(err.message).includes('unique')) {
      return res.status(409).json({ error: 'Supplier already exists.' });
    }
    console.error('POST /api/suppliers failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/suppliers/:id', async (req, res) => {
  try {
    const ok = await storage.deleteSupplier(Number(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Supplier not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/suppliers failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/barcode/lookup', async (req, res) => {
  try {
    const code = String(req.query.code || '').trim();
    const lang = String(req.query.lang || 'es').trim();
    if (!code) return res.status(400).json({ error: 'Code is required.' });

    const decoded = parseMercedesCode(code);
    let { exactMatches, equivalentMatches, similarMatches } = await findMatchingItems(
      decoded.cleanedCode
    );

    let aiResult = null;
    let aiError = '';
    let webFallbackName = '';
    let crossRefs = [];

    if (exactMatches.length === 0) {
      try {
        aiResult = await identifyWithAI({ req, code: decoded.formattedOem || code, lang });
      } catch (err) {
        console.error('Barcode AI lookup error:', err);
        aiError = err instanceof Error ? err.message : 'AI lookup error';
      }

      if (Array.isArray(aiResult?.parsed?.cross_refs)) {
        crossRefs = aiResult.parsed.cross_refs
          .map((c) => String(c || '').trim())
          .filter((c) => c.length >= 3);
      }

      if (crossRefs.length > 0 || aiResult?.parsed?.reference) {
        const recheck = await findMatchingItems(
          aiResult?.parsed?.reference || decoded.cleanedCode,
          null,
          crossRefs
        );
        exactMatches = recheck.exactMatches;
        equivalentMatches = recheck.equivalentMatches;
        similarMatches = recheck.similarMatches;
      }

      if (!aiResult) {
        const snippets = await searchWebForCode(decoded.formattedOem || code, decoded.isMercedes);
        if (snippets.length > 0) {
          webFallbackName = snippets[0].split(' — ')[0].replace(/^UPC Database:\s*/i, '').slice(0, 90);
        }
      }
    }

    const fallbackCategory = decoded.isMercedes
      ? decoded.cleanedCode.startsWith('N')
        ? 'Clips & Fasteners'
        : 'Mercedes OEM Parts'
      : 'General';

    const detectedVehicleBrand = ['Mercedes', 'Toyota', 'General'].includes(
      aiResult?.parsed?.vehicle_brand
    )
      ? aiResult.parsed.vehicle_brand
      : detectBrandFromCode(
          aiResult?.parsed?.reference || decoded.formattedOem || code,
          aiResult?.parsed?.supplier || decoded.suggestedSupplier,
          aiResult?.parsed?.product_name || ''
        );

    res.json({
      ...decoded,
      reference: aiResult?.parsed?.reference || decoded.formattedOem || code,
      vehicle_brand: detectedVehicleBrand,
      brand: aiResult?.parsed?.brand || (decoded.isMercedes ? 'Mercedes-Benz' : ''),
      cross_refs: crossRefs,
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
      equivalentMatches,
      similarMatches,
    });
  } catch (err) {
    console.error('GET /api/barcode/lookup failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ai/scan-label', async (req, res) => {
  try {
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
        req,
        imageBase64,
        mimeType,
        code: detectedBarcode,
        lang,
      });
    } catch (err) {
      console.error('AI scan-label error:', err);
      aiError = err instanceof Error ? err.message : 'AI scan failed.';
    }

    const rawRef = aiResult?.parsed?.reference || detectedBarcode || '';
    const decoded = parseMercedesCode(rawRef);
    const crossRefs = Array.isArray(aiResult?.parsed?.cross_refs)
      ? aiResult.parsed.cross_refs.map((c) => String(c || '').trim()).filter((c) => c.length >= 3)
      : [];

    const searchKey = decoded.cleanedCode || aiResult?.parsed?.product_name || '';
    const { exactMatches, equivalentMatches, similarMatches } = await findMatchingItems(
      searchKey,
      null,
      crossRefs
    );

    let webFallbackName = '';
    if (!aiResult && detectedBarcode && exactMatches.length === 0) {
      const snippets = await searchWebForCode(
        decoded.formattedOem || detectedBarcode,
        decoded.isMercedes
      );
      if (snippets.length > 0) {
        webFallbackName = snippets[0].split(' — ')[0].replace(/^UPC Database:\s*/i, '').slice(0, 90);
      }
    }

    const detectedVehicleBrand = ['Mercedes', 'Toyota', 'General'].includes(
      aiResult?.parsed?.vehicle_brand
    )
      ? aiResult.parsed.vehicle_brand
      : detectBrandFromCode(
          decoded.formattedOem || rawRef,
          aiResult?.parsed?.supplier || decoded.suggestedSupplier,
          aiResult?.parsed?.product_name || ''
        );

    res.json({
      aiUsed: Boolean(aiResult),
      aiProvider: aiResult?.provider || null,
      aiError,
      needsApiKey: Boolean(!aiResult && !aiError),
      reference: decoded.formattedOem || rawRef,
      compactCode: decoded.compactCode,
      vehicle_brand: detectedVehicleBrand,
      brand: aiResult?.parsed?.brand || (decoded.isMercedes ? 'Mercedes-Benz' : ''),
      cross_refs: crossRefs,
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
      equivalentMatches,
      similarMatches,
    });
  } catch (err) {
    console.error('POST /api/ai/scan-label failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/items', async (req, res) => {
  try {
    res.json(await storage.listItems());
  } catch (err) {
    console.error('GET /api/items failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/items/check-duplicate', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const sku = String(req.query.sku || '').trim();
    const excludeId = req.query.excludeId ? Number(req.query.excludeId) : null;
    const { exactMatches, equivalentMatches, similarMatches } = await findMatchingItems(
      sku || q,
      excludeId
    );
    res.json([...exactMatches, ...equivalentMatches, ...similarMatches].slice(0, 5));
  } catch (err) {
    console.error('GET /api/items/check-duplicate failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/items', async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.name || !String(b.name).trim()) {
      return res.status(400).json({ error: 'Product name is required.' });
    }
    const supplier = String(b.supplier || '').trim();
    const vehicleBrand = ['Mercedes', 'Toyota', 'General'].includes(b.brand)
      ? b.brand
      : detectBrandFromCode(b.sku, supplier, b.name);

    const created = await storage.createItem(
      {
        name: String(b.name).trim(),
        aliases: String(b.aliases || '').trim(),
        sku: String(b.sku || '').trim(),
        barcode: String(b.barcode || b.sku || '').trim(),
        brand: vehicleBrand,
        category: String(b.category || 'General').trim() || 'General',
        shelf: String(b.shelf || '').trim().toUpperCase(),
        supplier,
        quantity: Math.max(0, Number(b.quantity) || 0),
        min_quantity: Math.max(0, Number(b.min_quantity) || 0),
        unit: String(b.unit || 'pcs').trim() || 'pcs',
        unit_cost: Math.max(0, Number(b.unit_cost) || 0),
        notes: String(b.notes || '').trim(),
      },
      String(b.person || b.person_name || '').trim() || 'Taller'
    );
    res.status(201).json(created);
  } catch (err) {
    console.error('POST /api/items failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/items/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await storage.getItem(id);
    if (!existing) return res.status(404).json({ error: 'Item not found.' });

    const b = req.body || {};
    const name = b.name !== undefined ? String(b.name).trim() : existing.name;
    if (!name) return res.status(400).json({ error: 'Product name is required.' });

    const supplier = b.supplier !== undefined ? String(b.supplier).trim() : existing.supplier;
    const vehicleBrand =
      b.brand !== undefined && ['Mercedes', 'Toyota', 'General'].includes(b.brand)
        ? b.brand
        : existing.brand || detectBrandFromCode(b.sku ?? existing.sku, supplier, name);

    const updated = await storage.updateItem(id, {
      name,
      aliases: b.aliases !== undefined ? String(b.aliases).trim() : existing.aliases || '',
      sku: b.sku !== undefined ? String(b.sku).trim() : existing.sku,
      barcode: b.barcode !== undefined ? String(b.barcode).trim() : existing.barcode,
      brand: vehicleBrand,
      category:
        b.category !== undefined ? String(b.category).trim() || 'General' : existing.category || 'General',
      shelf: b.shelf !== undefined ? String(b.shelf).trim().toUpperCase() : existing.shelf,
      supplier,
      quantity: b.quantity !== undefined ? Math.max(0, Number(b.quantity) || 0) : existing.quantity,
      min_quantity:
        b.min_quantity !== undefined ? Math.max(0, Number(b.min_quantity) || 0) : existing.min_quantity,
      unit: b.unit !== undefined ? String(b.unit).trim() || 'pcs' : existing.unit,
      unit_cost: b.unit_cost !== undefined ? Math.max(0, Number(b.unit_cost) || 0) : existing.unit_cost,
      notes: b.notes !== undefined ? String(b.notes).trim() : existing.notes,
    });
    res.json(updated);
  } catch (err) {
    console.error('PUT /api/items/:id failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/items/:id/adjust', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const updated = await storage.adjustItem(id, {
      delta: Number(b.delta) || 0,
      person: String(b.person ?? b.person_name ?? '').trim() || 'Taller',
      note: String(b.note ?? b.job_note ?? '').trim(),
    });
    if (!updated) return res.status(404).json({ error: 'Item not found.' });
    res.json(updated);
  } catch (err) {
    console.error('POST /api/items/:id/adjust failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/transactions', async (req, res) => {
  try {
    res.json(await storage.listTransactions(300));
  } catch (err) {
    console.error('GET /api/transactions failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/items/:id', async (req, res) => {
  try {
    const ok = await storage.deleteItem(Number(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Item not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/items/:id failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/clear-sample', async (req, res) => {
  try {
    await storage.clearSample();
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/clear-sample failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/load-basics', async (req, res) => {
  try {
    await storage.loadBasics();
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/load-basics failed:', err);
    res.status(500).json({ error: err.message });
  }
});

export default app;
