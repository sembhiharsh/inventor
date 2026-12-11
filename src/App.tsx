import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  ScanBarcode,
  Plus,
  Building2,
  Download,
  Package,
  CheckCircle2,
  AlertTriangle,
  ArrowUpDown,
  MapPin,
  Pencil,
  Trash2,
  X,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { api } from './api';
import type { Item, MetaInfo, Supplier } from './types';
import { ItemForm } from './components/ItemForm';
import { ScanModal } from './components/ScanModal';
import { SuppliersModal } from './components/SuppliersModal';

function cleanCode(s: string) {
  return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const DEFAULT_FAMILIES = [
  'Filters',
  'Oils & Fluids',
  'Brakes',
  'Wipers & Service',
  'Clips & Fasteners',
  'Electrical & Lighting',
  'Paint & Consumables',
  'Mercedes OEM Parts',
  'General',
];

const FAMILY_STYLES: Record<string, string> = {
  Filters: 'bg-sky-50 text-sky-700 border-sky-200',
  'Oils & Fluids': 'bg-amber-50 text-amber-800 border-amber-200',
  Brakes: 'bg-rose-50 text-rose-700 border-rose-200',
  'Wipers & Service': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Clips & Fasteners': 'bg-slate-100 text-slate-700 border-slate-200',
  'Electrical & Lighting': 'bg-yellow-50 text-yellow-800 border-yellow-200',
  'Paint & Consumables': 'bg-purple-50 text-purple-700 border-purple-200',
  'Mercedes OEM Parts': 'bg-blue-50 text-blue-700 border-blue-200',
};

type StockView = 'all' | 'in_stock' | 'low' | 'mercedes';
type SortField = 'updated' | 'sku' | 'name' | 'category' | 'supplier' | 'shelf' | 'quantity';

export default function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [stockView, setStockView] = useState<StockView>('all');
  const [sortField, setSortField] = useState<SortField>('updated');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [prefillName, setPrefillName] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [suppliersOpen, setSuppliersOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const loadData = useCallback(async () => {
    const [itemsData, supsData, metaData] = await Promise.all([
      api.getItems(),
      api.getSuppliers(),
      api.getMeta(),
    ]);
    setItems(itemsData);
    setSuppliers(supsData);
    setMeta(metaData);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const mercedesSupplierSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of suppliers) {
      if (s.is_mercedes) set.add(s.name.toLowerCase());
    }
    return set;
  }, [suppliers]);

  const stats = useMemo(() => {
    const totalParts = items.length;
    const totalUnits = items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
    const inStock = items.filter((i) => i.quantity > i.min_quantity).length;
    const lowOrOut = items.filter((i) => i.quantity <= i.min_quantity).length;
    const mercedes = items.filter((i) => {
      const sup = (i.supplier || '').toLowerCase();
      const ref = (i.sku || '').trim().toUpperCase();
      return (
        mercedesSupplierSet.has(sup) ||
        sup.includes('mb motors') ||
        sup.includes('stern') ||
        /^A\s?\d{3}/.test(ref) ||
        /^N\s?\d{6}/.test(ref)
      );
    }).length;
    return { totalParts, totalUnits, inStock, lowOrOut, mercedes };
  }, [items, mercedesSupplierSet]);

  const families = useMemo(() => {
    const base = meta?.families && meta.families.length > 0 ? meta.families : DEFAULT_FAMILIES;
    const set = new Set<string>(base);
    for (const i of items) {
      if (i.category) set.add(i.category);
    }
    return Array.from(set);
  }, [meta, items]);

  const familyCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      const fam = item.category || 'General';
      counts[fam] = (counts[fam] || 0) + 1;
    }
    return counts;
  }, [items]);

  const topSupplierChips = useMemo(() => {
    return suppliers.slice(0, 6);
  }, [suppliers]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qCompact = cleanCode(q);

    const list = items.filter((item) => {
      if (familyFilter !== 'all') {
        if ((item.category || 'General').toLowerCase() !== familyFilter.toLowerCase()) return false;
      }
      if (supplierFilter !== 'all') {
        if ((item.supplier || '').toLowerCase() !== supplierFilter.toLowerCase()) return false;
      }

      if (stockView === 'in_stock' && item.quantity <= item.min_quantity) return false;
      if (stockView === 'low' && item.quantity > item.min_quantity) return false;
      if (stockView === 'mercedes') {
        const sup = (item.supplier || '').toLowerCase();
        const ref = (item.sku || '').trim().toUpperCase();
        const isMb =
          mercedesSupplierSet.has(sup) ||
          sup.includes('mb motors') ||
          sup.includes('stern') ||
          /^A\s?\d{3}/.test(ref) ||
          /^N\s?\d{6}/.test(ref);
        if (!isMb) return false;
      }

      if (q) {
        if (
          qCompact.length >= 4 &&
          (cleanCode(item.sku).includes(qCompact) || cleanCode(item.barcode).includes(qCompact))
        ) {
          return true;
        }
        const hay = `${item.name} ${item.sku} ${item.barcode} ${item.category} ${item.supplier} ${item.shelf} ${item.notes}`.toLowerCase();
        return q
          .split(/\s+/)
          .filter(Boolean)
          .every((word) => hay.includes(word));
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'quantity') cmp = a.quantity - b.quantity;
      else if (sortField === 'sku') cmp = (a.sku || '').localeCompare(b.sku || '');
      else if (sortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortField === 'category') cmp = (a.category || '').localeCompare(b.category || '');
      else if (sortField === 'supplier') cmp = (a.supplier || '').localeCompare(b.supplier || '');
      else if (sortField === 'shelf') cmp = (a.shelf || '').localeCompare(b.shelf || '');
      else cmp = (a.updated_at || '').localeCompare(b.updated_at || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [items, search, familyFilter, supplierFilter, stockView, sortField, sortDir, mercedesSupplierSet]);

  const hasSampleItems = useMemo(() => items.some((i) => i.is_sample === 1), [items]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'quantity' ? 'desc' : 'asc');
    }
  }

  async function handleQtyChange(item: Item, delta: number) {
    const updated = await api.adjustItem(item.id, delta);
    await loadData();
    notify(`${updated.name}: ${updated.quantity} ${updated.unit}`);
  }

  async function handleDelete(item: Item) {
    if (!window.confirm(`Delete "${item.name}" from inventory?`)) return;
    await api.deleteItem(item.id);
    await loadData();
    notify(`Deleted ${item.name}`);
  }

  async function handleClearSample() {
    if (!window.confirm('Remove pre-loaded sample items so you can start with your real stock?')) {
      return;
    }
    await api.clearSample();
    await loadData();
    notify('Sample items removed');
  }

  function handleExportCsv() {
    const headers = ['Reference', 'Product Name', 'Family', 'Supplier', 'Shelf', 'Quantity', 'Min Stock', 'Unit', 'Notes'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredItems.map((i) =>
      [
        esc(i.sku),
        esc(i.name),
        esc(i.category || 'General'),
        esc(i.supplier),
        esc(i.shelf),
        i.quantity,
        i.min_quantity,
        esc(i.unit),
        esc(i.notes),
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workshop-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${filteredItems.length} items to CSV`);
  }

  const matchedStockTotal = useMemo(
    () => filteredItems.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0),
    [filteredItems]
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Clean Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Package className="h-4 w-4" />
            </div>
            <div className="truncate">
              <h1 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 leading-tight">
                Workshop Inventory
              </h1>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Parts, Mercedes OEM stock & suppliers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium shadow-xs transition-colors cursor-pointer"
            >
              <ScanBarcode className="h-4 w-4" />
              <span>Scan Code</span>
              {meta?.aiConfigured && (
                <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] bg-blue-500 px-1.5 py-0.5 rounded font-semibold">
                  <Sparkles className="h-2.5 w-2.5" /> AI
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setPrefillName('');
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Add Part</span>
            </button>

            <button
              type="button"
              onClick={() => setSuppliersOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
            >
              <Building2 className="h-4 w-4 text-slate-500" />
              <span className="hidden md:inline">Suppliers & AI</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              title="Export current view to Excel CSV"
              className="inline-flex items-center justify-center p-2 sm:px-3 sm:py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4 text-slate-500" />
              <span className="hidden lg:inline ml-1.5">CSV</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 flex-1 space-y-4">
        {/* Compact At-a-Glance Filter Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setStockView('all')}
            className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
              stockView === 'all'
                ? 'bg-white border-slate-900 ring-1 ring-slate-900 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-medium text-slate-500">All Parts</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold mono text-slate-900">{stats.totalParts}</span>
              <span className="text-xs text-slate-400 mono">{stats.totalUnits} units</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStockView(stockView === 'in_stock' ? 'all' : 'in_stock')}
            className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
              stockView === 'in_stock'
                ? 'bg-emerald-50/60 border-emerald-600 ring-1 ring-emerald-600 shadow-xs'
                : 'bg-white border-slate-200 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>In Stock</span>
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold mono text-slate-900">{stats.inStock}</span>
              <span className="text-xs text-emerald-700 font-medium">ready on shelf</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStockView(stockView === 'low' ? 'all' : 'low')}
            className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
              stockView === 'low'
                ? 'bg-amber-50/70 border-amber-500 ring-1 ring-amber-500 shadow-xs'
                : 'bg-white border-slate-200 hover:border-amber-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Low / Out of Stock</span>
              <span className="h-2 w-2 rounded-full bg-amber-500" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold mono text-slate-900">{stats.lowOrOut}</span>
              <span className="text-xs text-amber-700 font-medium">need to order</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStockView(stockView === 'mercedes' ? 'all' : 'mercedes')}
            className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
              stockView === 'mercedes'
                ? 'bg-blue-50/70 border-blue-600 ring-1 ring-blue-600 shadow-xs'
                : 'bg-white border-slate-200 hover:border-blue-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Mercedes Parts</span>
              <span className="h-2 w-2 rounded-full bg-blue-600" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold mono text-slate-900">{stats.mercedes}</span>
              <span className="text-xs text-slate-500">MB Motors / Stern</span>
            </div>
          </button>
        </div>

        {/* Search + Quick Supplier Filter Panel */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Check before buying: type Mercedes ref (A205...), part name, shelf, or supplier..."
                className="w-full rounded-lg border border-slate-300 pl-10 pr-9 py-2.5 text-sm placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 sm:w-60 focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Suppliers ({suppliers.length})</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.is_mercedes ? '★ ' : ''}
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* 1-Click Family Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
              Family:
            </span>
            <button
              type="button"
              onClick={() => setFamilyFilter('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                familyFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({items.length})
            </button>
            {families
              .filter((f) => (familyCounts[f] || 0) > 0 || DEFAULT_FAMILIES.slice(0, 7).includes(f))
              .map((fam) => {
                const active = familyFilter.toLowerCase() === fam.toLowerCase();
                const count = familyCounts[fam] || 0;
                return (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => setFamilyFilter(active ? 'all' : fam)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {fam}
                    {count > 0 && (
                      <span
                        className={`ml-1.5 mono text-[10px] ${
                          active ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>

          {/* 1-Click Supplier Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 border-t border-slate-100 pt-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
              Supplier:
            </span>
            <button
              type="button"
              onClick={() => setSupplierFilter('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                supplierFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All
            </button>
            {topSupplierChips.map((s) => {
              const active = supplierFilter.toLowerCase() === s.name.toLowerCase();
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSupplierFilter(active ? 'all' : s.name)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {s.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSuppliersOpen(true)}
              className="px-2.5 py-1 rounded-md text-xs font-medium text-blue-700 hover:bg-blue-50 shrink-0 cursor-pointer"
            >
              Manage all →
            </button>
          </div>
        </div>

        {/* Live "Check Before Buying" Verdict Banner */}
        {search.trim() && (
          <div
            className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-sm ${
              matchedStockTotal > 0
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-white border-slate-300 text-slate-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {matchedStockTotal > 0 ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0" />
              )}
              {matchedStockTotal > 0 ? (
                <span>
                  <strong>Already in stock:</strong> {matchedStockTotal} total unit(s) across{' '}
                  {filteredItems.length} matching item(s) below — check your shelves before ordering.
                </span>
              ) : (
                <span>
                  Nothing in stock matching <strong>"{search.trim()}"</strong> — safe to order.
                </span>
              )}
            </div>
            {filteredItems.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setPrefillName(search.trim());
                  setFormOpen(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium shrink-0 cursor-pointer"
              >
                + Add "{search.trim()}"
              </button>
            )}
          </div>
        )}

        {/* Main Inventory Table (Desktop) + Clean Cards (Mobile) */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-400">Loading inventory...</div>
          ) : filteredItems.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No items match your current filter.</p>
              <p className="text-xs text-slate-500">
                Try clearing filters, or click <strong>Scan Code</strong> to add parts directly from a box.
              </p>
              {(search || familyFilter !== 'all' || supplierFilter !== 'all' || stockView !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFamilyFilter('all');
                    setSupplierFilter('all');
                    setStockView('all');
                  }}
                  className="mt-2 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Reset all filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('sku')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Reference <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('name')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Product Name <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('category')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Family <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('supplier')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Supplier <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('shelf')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Shelf <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => toggleSort('quantity')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Stock <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredItems.map((item) => {
                      const isOut = item.quantity <= 0;
                      const isLow = item.quantity > 0 && item.quantity <= item.min_quantity;
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/80 transition-colors group"
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            {item.sku ? (
                              <span className="mono text-xs font-medium text-slate-700 bg-slate-100 px-2 py-1 rounded">
                                {item.sku}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-300">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{item.name}</div>
                            {item.notes && (
                              <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                                {item.notes}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setFamilyFilter(item.category || 'General')}
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                                FAMILY_STYLES[item.category || ''] ||
                                'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {item.category || 'General'}
                            </button>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            {item.supplier ? (
                              <button
                                type="button"
                                onClick={() => setSupplierFilter(item.supplier)}
                                className="text-xs font-medium text-slate-700 hover:text-blue-700 hover:underline cursor-pointer"
                              >
                                {item.supplier}
                              </button>
                            ) : (
                              <span className="text-xs text-slate-300">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            {item.shelf ? (
                              <span className="inline-flex items-center gap-1 mono text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                                <MapPin className="h-3 w-3 text-slate-400" />
                                {item.shelf}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-300">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                disabled={item.quantity <= 0}
                                onClick={() => handleQtyChange(item, -1)}
                                className="h-7 w-7 rounded-md border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 text-slate-700 font-medium cursor-pointer"
                              >
                                −
                              </button>
                              <div className="min-w-20 text-center">
                                <span
                                  className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-semibold mono ${
                                    isOut
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                      : isLow
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  }`}
                                >
                                  {item.quantity} {item.unit}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleQtyChange(item, 1)}
                                className="h-7 w-7 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingItem(item);
                                  setFormOpen(true);
                                }}
                                title="Edit / Rename"
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                title="Delete"
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Clean Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const isOut = item.quantity <= 0;
                  const isLow = item.quantity > 0 && item.quantity <= item.min_quantity;
                  return (
                    <div key={item.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900">{item.name}</div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                FAMILY_STYLES[item.category || ''] ||
                                'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {item.category || 'General'}
                            </span>
                            {item.sku && (
                              <span className="mono text-[11px] text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                                {item.sku}
                              </span>
                            )}
                            {item.shelf && (
                              <span className="mono text-[11px] font-semibold text-slate-800 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                                Shelf {item.shelf}
                              </span>
                            )}
                            {item.supplier && (
                              <span className="text-[11px] text-slate-500">{item.supplier}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(item);
                              setFormOpen(true);
                            }}
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-full mono ${
                            isOut
                              ? 'bg-rose-50 text-rose-700'
                              : isLow
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {isOut ? 'Out of stock' : isLow ? 'Low stock' : 'In stock'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={item.quantity <= 0}
                            onClick={() => handleQtyChange(item, -1)}
                            className="h-8 w-8 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-35"
                          >
                            −
                          </button>
                          <span className="min-w-14 text-center mono text-sm font-bold">
                            {item.quantity} {item.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQtyChange(item, 1)}
                            className="h-8 w-8 rounded-lg border border-slate-300 bg-white font-semibold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </main>

      {/* Subtle Footer */}
      <footer className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5">
          <Smartphone className="h-3.5 w-3.5 text-slate-400" />
          <span>Phone URL on shop Wi-Fi:</span>
          <span className="mono font-medium text-slate-700 select-all">
            {meta?.networkUrls?.[0] || 'http://localhost:3000'}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span>
            Showing {filteredItems.length} of {items.length} parts
          </span>
          {hasSampleItems && (
            <button
              type="button"
              onClick={handleClearSample}
              className="text-rose-600 hover:underline font-medium cursor-pointer"
            >
              Clear sample items
            </button>
          )}
        </div>
      </footer>

      {/* Modals */}
      <ItemForm
        open={formOpen}
        item={editingItem}
        initialName={prefillName}
        families={families}
        suppliers={suppliers}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
          setPrefillName('');
        }}
        onSaved={async () => {
          await loadData();
          notify(editingItem ? 'Part updated' : 'Part added');
        }}
        onEditExisting={(existing) => setEditingItem(existing)}
      />

      <ScanModal
        open={scanOpen}
        meta={meta}
        families={families}
        suppliers={suppliers}
        onClose={() => setScanOpen(false)}
        onSaved={loadData}
        onOpenSettings={() => setSuppliersOpen(true)}
      />

      <SuppliersModal
        open={suppliersOpen}
        suppliers={suppliers}
        meta={meta}
        onClose={() => setSuppliersOpen(false)}
        onSelectSupplier={(name) => setSupplierFilter(name)}
        onChanged={loadData}
      />

      {/* Minimal Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
