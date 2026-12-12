export type VehicleBrand = 'Mercedes' | 'Toyota' | 'General';

export interface Supplier {
  id: number;
  code: string;
  name: string;
  is_mercedes: number;
  notes: string;
  item_count?: number;
}

export interface Item {
  id: number;
  name: string;
  aliases?: string;
  sku: string;
  barcode: string;
  brand?: VehicleBrand;
  category: string;
  shelf: string;
  supplier: string;
  quantity: number;
  min_quantity: number;
  unit: string;
  unit_cost: number;
  notes: string;
  is_sample?: number;
  updated_at?: string;
}

export interface Transaction {
  id: number;
  item_id: number | null;
  item_name: string;
  item_sku?: string;
  item_shelf?: string;
  item_brand?: string;
  item_unit?: string;
  action: 'IN' | 'OUT' | string;
  qty_change: number;
  qty_after: number;
  person_name: string;
  job_note: string;
  created_at: string;
}

export interface MetaInfo {
  port: number;
  networkUrls: string[];
  aiConfigured: boolean;
  aiProvider: string | null;
  hasGeminiKey?: boolean;
  hasGrokKey?: boolean;
  preferredAi?: 'auto' | 'gemini' | 'grok';
  storageMode?: 'postgres' | 'sqlite-local' | 'sqlite-ephemeral';
  families?: string[];
}

export interface ScanResult {
  aiUsed?: boolean;
  aiProvider?: string | null;
  aiError?: string;
  needsApiKey?: boolean;
  reference: string;
  compactCode: string;
  vehicle_brand?: VehicleBrand;
  brand?: string;
  cross_refs?: string[];
  isMercedes: boolean;
  product_name: string;
  category?: string;
  supplier: string;
  quantity?: number;
  notes?: string;
  exactMatches: Item[];
  equivalentMatches?: Item[];
  similarMatches: Item[];
}
