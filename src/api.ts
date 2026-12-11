import type {
  BarcodeLookupResult,
  InventoryItem,
  Location,
  MetaInfo,
  SummaryData,
  Supplier,
  Transaction,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getMeta: () => request<MetaInfo>('/api/meta'),
  getSummary: () => request<SummaryData>('/api/summary'),

  getSuppliers: () => request<Supplier[]>('/api/suppliers'),
  createSupplier: (payload: { name: string; code?: string; is_mercedes?: boolean; notes?: string }) =>
    request<Supplier>('/api/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
  deleteSupplier: (id: number) =>
    request<{ ok: boolean }>(`/api/suppliers/${id}`, { method: 'DELETE' }),

  lookupBarcode: (code: string) =>
    request<BarcodeLookupResult>(`/api/barcode/lookup?code=${encodeURIComponent(code)}`),

  getLocations: () => request<Location[]>('/api/locations'),
  createLocation: (payload: { code: string; zone: string; description?: string }) =>
    request<Location>('/api/locations', { method: 'POST', body: JSON.stringify(payload) }),
  updateLocation: (id: number, payload: { code: string; zone: string; description?: string }) =>
    request<Location>(`/api/locations/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteLocation: (id: number) =>
    request<{ ok: boolean }>(`/api/locations/${id}`, { method: 'DELETE' }),

  getItems: (params?: Record<string, string>) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    return request<InventoryItem[]>(`/api/items${qs ? `?${qs}` : ''}`);
  },
  checkDuplicates: (q: string, sku = '', excludeId?: number) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (sku) params.set('sku', sku);
    if (excludeId) params.set('excludeId', String(excludeId));
    return request<InventoryItem[]>(`/api/items/check-duplicate?${params.toString()}`);
  },
  createItem: (payload: Partial<InventoryItem> & { person_name?: string }) =>
    request<InventoryItem>('/api/items', { method: 'POST', body: JSON.stringify(payload) }),
  updateItem: (id: number, payload: Partial<InventoryItem> & { person_name?: string }) =>
    request<InventoryItem>(`/api/items/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteItem: (id: number) =>
    request<{ ok: boolean }>(`/api/items/${id}`, { method: 'DELETE' }),

  adjustStock: (
    id: number,
    payload: { delta?: number; setQuantity?: number; person_name?: string; job_note?: string }
  ) => request<InventoryItem>(`/api/items/${id}/adjust`, { method: 'POST', body: JSON.stringify(payload) }),

  updateToolStatus: (
    id: number,
    payload: { status: 'available' | 'checked_out' | 'maintenance'; person_name?: string; job_note?: string }
  ) =>
    request<InventoryItem>(`/api/items/${id}/tool-status`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTransactions: (q = '') =>
    request<Transaction[]>(`/api/transactions${q ? `?q=${encodeURIComponent(q)}` : ''}`),

  importItems: (items: Record<string, unknown>[]) =>
    request<{ imported: number; updated: number }>('/api/import', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),

  bulkQuickAdd: (payload: {
    location_id?: number | null;
    new_location_code?: string;
    new_location_zone?: string;
    items: {
      name: string;
      quantity: number;
      unit: string;
      item_type: string;
      category: string;
      supplier?: string;
      merge_into_id?: number;
    }[];
  }) =>
    request<{ added: number; merged: number; location_id: number | null }>(
      '/api/items/bulk-quick',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  clearSample: () => request<{ ok: boolean }>('/api/clear-sample', { method: 'POST' }),
  restoreSample: () => request<{ ok: boolean }>('/api/restore-sample', { method: 'POST' }),
  getBackup: () => request<Record<string, unknown>>('/api/backup'),
};
