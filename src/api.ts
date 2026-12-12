import type { Item, MetaInfo, ScanResult, Supplier, Transaction } from './types';

function getClientAiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    const g = localStorage.getItem('fyloxa_gemini_key');
    const x = localStorage.getItem('fyloxa_grok_key');
    const p = localStorage.getItem('fyloxa_preferred_ai');
    if (g && g.length >= 15) headers['x-gemini-api-key'] = g;
    if (x && x.length >= 15) headers['x-grok-api-key'] = x;
    if (p) headers['x-preferred-ai'] = p;
  } catch {
    // ignore storage errors
  }
  return headers;
}

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...getClientAiHeaders(),
      ...(options?.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Error ${res.status}`);
  }
  return data as T;
}

export const api = {
  getMeta: () => apiFetch<MetaInfo>('/api/meta'),
  saveAiKey: (payload: { geminiKey?: string; grokKey?: string; preferredAi?: string }) =>
    apiFetch<{
      ok: boolean;
      aiConfigured: boolean;
      aiProvider: string | null;
      hasGeminiKey: boolean;
      hasGrokKey: boolean;
      preferredAi: string;
    }>('/api/settings/ai', { method: 'POST', body: JSON.stringify(payload) }),

  getSuppliers: () => apiFetch<Supplier[]>('/api/suppliers'),
  addSupplier: (payload: { name: string; code?: string; is_mercedes?: boolean }) =>
    apiFetch<Supplier>('/api/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
  deleteSupplier: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/suppliers/${id}`, { method: 'DELETE' }),

  getItems: () => apiFetch<Item[]>('/api/items'),
  checkDuplicate: (q: string, sku = '', excludeId?: number) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (sku) p.set('sku', sku);
    if (excludeId) p.set('excludeId', String(excludeId));
    return apiFetch<Item[]>(`/api/items/check-duplicate?${p.toString()}`);
  },
  createItem: (payload: Partial<Item> & { person?: string }) =>
    apiFetch<Item>('/api/items', { method: 'POST', body: JSON.stringify(payload) }),
  updateItem: (id: number, payload: Partial<Item>) =>
    apiFetch<Item>(`/api/items/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  adjustItem: (id: number, payload: { delta: number; person?: string; note?: string }) =>
    apiFetch<Item>(`/api/items/${id}/adjust`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteItem: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/items/${id}`, { method: 'DELETE' }),

  getTransactions: () => apiFetch<Transaction[]>('/api/transactions'),

  clearSample: () => apiFetch<{ ok: boolean }>('/api/clear-sample', { method: 'POST' }),
  loadBasics: () => apiFetch<{ ok: boolean }>('/api/load-basics', { method: 'POST' }),

  lookupBarcode: (code: string, lang = 'es') =>
    apiFetch<ScanResult>(
      `/api/barcode/lookup?code=${encodeURIComponent(code)}&lang=${encodeURIComponent(lang)}`
    ),

  scanLabelWithAi: (payload: {
    imageBase64?: string;
    mimeType?: string;
    detectedBarcode?: string;
    lang?: string;
  }) =>
    apiFetch<ScanResult>('/api/ai/scan-label', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
