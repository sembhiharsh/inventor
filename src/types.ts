export type ItemType = 'consumable' | 'part' | 'tool';
export type ToolStatus = 'available' | 'checked_out' | 'maintenance';

export interface Supplier {
  id: number;
  code: string;
  name: string;
  is_mercedes: number;
  notes: string;
  item_count?: number;
}

export interface BarcodeLookupResult {
  rawCode: string;
  cleanedCode: string;
  compactCode: string;
  formattedOem: string;
  isMercedes: boolean;
  mercedesKind: string;
  isEanUpc: boolean;
  suggestedSupplier: string;
  suggestedCategory: string;
  exactMatches: InventoryItem[];
  similarMatches: InventoryItem[];
  externalProduct: {
    title: string;
    brand: string;
    category: string;
  } | null;
}

export interface Location {
  id: number;
  code: string;
  zone: string;
  description: string;
  item_count?: number;
  is_sample?: number;
  created_at?: string;
}

export interface InventoryItem {
  id: number;
  name: string;
  aliases: string;
  sku: string;
  barcode?: string;
  item_type: ItemType;
  category: string;
  location_id: number | null;
  location_code?: string | null;
  location_zone?: string | null;
  location_description?: string | null;
  quantity: number;
  min_quantity: number;
  unit: string;
  unit_cost: number;
  status: ToolStatus;
  checked_out_to: string;
  checked_out_note: string;
  checked_out_at: string | null;
  supplier: string;
  photo_data: string;
  notes: string;
  is_sample?: number;
  created_at?: string;
  updated_at?: string;
  matchScore?: number;
}

export interface Transaction {
  id: number;
  item_id: number | null;
  item_name: string;
  action: 'stock_in' | 'stock_out' | 'adjust' | 'checkout' | 'return' | 'maintenance' | 'created' | string;
  qty_change: number;
  qty_after: number;
  person_name: string;
  job_note: string;
  created_at: string;
}

export interface SummaryData {
  totalItems: number;
  locationsCount: number;
  wellStocked: number;
  lowStockCount: number;
  outOfStockCount: number;
  toolsTotal: number;
  toolsCheckedOutCount: number;
  toolsMaintenanceCount: number;
  totalEstimatedValue: number;
  lowStockItems: InventoryItem[];
  checkedOutTools: InventoryItem[];
  maintenanceTools: InventoryItem[];
  recentTransactions: Transaction[];
}

export interface MetaInfo {
  port: number;
  networkUrls: string[];
  hasSampleData: boolean;
}

export type ActiveTab = 'dashboard' | 'inventory' | 'locations' | 'reorder' | 'activity';

export interface QrLabelEntry {
  title: string;
  subtitle: string;
  code: string;
  url: string;
  kind: 'bin' | 'item';
}
