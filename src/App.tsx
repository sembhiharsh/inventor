import { useCallback, useEffect, useMemo, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Sparkles,
  Search,
  ScanBarcode,
  Plus,
  Building2,
  Download,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  Trash2,
  X,
  Camera,
  Smartphone,
  MapPin,
} from 'lucide-react';
import { api } from './api';
import type { Item, MetaInfo, Supplier } from './types';
import { STRINGS, translateFamily, type Lang } from './i18n';
import { ScanPanel } from './components/ScanPanel';
import { SuppliersPanel } from './components/SuppliersPanel';

type TabId = 'stock' | 'scan' | 'low' | 'suppliers';

const DEFAULT_FAMILIES = [
  'Filters',
  'Oils & Fluids',
  'Tires',
  'Brakes',
  'Wipers & Service',
  'Clips & Fasteners',
  'Electrical & Lighting',
  'Paint & Consumables',
  'Mercedes OEM Parts',
  'General',
];

const FAMILY_BADGE: Record<string, string> = {
  Filters: 'bg-sky-50 text-sky-700 border-sky-200',
  'Oils & Fluids': 'bg-amber-50 text-amber-800 border-amber-200',
  Tires: 'bg-zinc-900 text-white border-zinc-800',
  Brakes: 'bg-rose-50 text-rose-700 border-rose-200',
  'Wipers & Service': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Clips & Fasteners': 'bg-zinc-100 text-zinc-700 border-zinc-200',
  'Electrical & Lighting': 'bg-yellow-50 text-yellow-800 border-yellow-200',
  'Paint & Consumables': 'bg-purple-50 text-purple-700 border-purple-200',
  'Mercedes OEM Parts': 'bg-blue-50 text-blue-700 border-blue-200',
};

function cleanCode(s: string) {
  return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function resizePhotoToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxSide = 1200;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas error'));
        ctx.drawImage(img, 0, 0, width, height);
        resolve({ base64: canvas.toDataURL('image/jpeg', 0.85), mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem('workshop_lang');
    return saved === 'es' || saved === 'ca' || saved === 'en' ? saved : 'es';
  });
  const t = STRINGS[lang];

  function changeLang(next: Lang) {
    setLang(next);
    localStorage.setItem('workshop_lang', next);
  }

  const [activeTab, setActiveTab] = useState<TabId>('stock');
  const [items, setItems] = useState<Item[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState('all');
  const [supplierFilter, setSupplierFilter] = useState('all');

  // Simple Add / Edit Part Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [fSku, setFSku] = useState('');
  const [fName, setFName] = useState('');
  const [fFamily, setFFamily] = useState('Filters');
  const [fSupplier, setFSupplier] = useState('MB Motors S.A');
  const [fShelf, setFShelf] = useState('');
  const [fQty, setFQty] = useState('1');
  const [fMinQty, setFMinQty] = useState('1');
  const [fUnit, setFUnit] = useState('pcs');
  const [fAliases, setFAliases] = useState('');
  const [fNotes, setFNotes] = useState('');
  const [fBusy, setFBusy] = useState(false);
  const [fDups, setFDups] = useState<Item[]>([]);
  const [fNote, setFNote] = useState('');

  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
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

  function openNewForm(prefill = '') {
    setEditingItem(null);
    setFSku('');
    setFName(prefill);
    setFFamily('Filters');
    setFSupplier('MB Motors S.A');
    setFShelf('');
    setFQty('1');
    setFMinQty('1');
    setFUnit('pcs');
    setFAliases('');
    setFNotes('');
    setFDups([]);
    setFNote('');
    setFormOpen(true);
  }

  function openEditForm(item: Item) {
    setEditingItem(item);
    setFSku(item.sku || '');
    setFName(item.name || '');
    setFFamily(item.category || 'General');
    setFSupplier(item.supplier || '');
    setFShelf(item.shelf || '');
    setFQty(String(item.quantity));
    setFMinQty(String(item.min_quantity));
    setFUnit(item.unit || 'pcs');
    setFAliases(item.aliases || '');
    setFNotes(item.notes || '');
    setFDups([]);
    setFNote('');
    setFormOpen(true);
  }

  const families = useMemo(() => {
    const base = meta?.families && meta.families.length > 0 ? meta.families : DEFAULT_FAMILIES;
    const set = new Set<string>(base);
    for (const i of items) if (i.category) set.add(i.category);
    return Array.from(set);
  }, [meta, items]);

  const familyCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const i of items) {
      const f = i.category || 'General';
      counts[f] = (counts[f] || 0) + 1;
    }
    return counts;
  }, [items]);

  const lowCount = useMemo(
    () => items.filter((i) => i.quantity <= i.min_quantity).length,
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qCompact = cleanCode(q);

    return items.filter((item) => {
      if (activeTab === 'low' && item.quantity > item.min_quantity) return false;
      if (familyFilter !== 'all' && (item.category || 'General') !== familyFilter) return false;
      if (
        supplierFilter !== 'all' &&
        (item.supplier || '').toLowerCase() !== supplierFilter.toLowerCase()
      ) {
        return false;
      }

      if (q) {
        if (
          qCompact.length >= 4 &&
          (cleanCode(item.sku).includes(qCompact) ||
            cleanCode(item.barcode).includes(qCompact) ||
            cleanCode(item.aliases || '').includes(qCompact))
        ) {
          return true;
        }
        const hay = `${item.name} ${item.sku} ${item.barcode} ${item.aliases || ''} ${item.category} ${item.supplier} ${item.shelf} ${item.notes}`.toLowerCase();
        return q
          .split(/\s+/)
          .filter(Boolean)
          .every((word) => hay.includes(word));
      }
      return true;
    });
  }, [items, activeTab, search, familyFilter, supplierFilter]);

  async function handleQtyChange(item: Item, delta: number) {
    const updated = await api.adjustItem(item.id, delta);
    await loadData();
    notify(`${updated.name}: ${updated.quantity} ${updated.unit}`);
  }

  async function handleDelete(item: Item) {
    if (!window.confirm(`${t.confirmDelete} ("${item.name}")`)) return;
    await api.deleteItem(item.id);
    await loadData();
    notify(`${t.deleted}: ${item.name}`);
  }

  async function handleFormDetect() {
    if (!fSku.trim()) return;
    setFBusy(true);
    setFNote('');
    try {
      const res = await api.lookupBarcode(fSku.trim(), lang);
      if (res.reference) setFSku(res.reference);
      if (res.cross_refs?.length) setFAliases(res.cross_refs.join(', '));
      const matches = [...(res.exactMatches || []), ...(res.equivalentMatches || [])];
      if (matches.length > 0 && !editingItem) {
        setFDups(matches);
        setFNote(`${t.alreadyInStockScan} ${matches[0].name} (${matches[0].quantity} ${matches[0].unit})`);
      } else {
        if (res.product_name) setFName(res.product_name);
        if (res.category) setFFamily(res.category);
        if (res.supplier) setFSupplier(res.supplier);
        if (res.notes && !fNotes) setFNotes(res.notes);
        setFNote(res.aiProvider ? `${res.aiProvider}: ${res.product_name}` : res.reference);
      }
    } finally {
      setFBusy(false);
    }
  }

  async function handleFormPhotoScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFBusy(true);
    setFNote('');
    try {
      let detectedBarcode = '';
      try {
        const decoder = new Html5Qrcode('fyloxa-form-decoder');
        detectedBarcode = await decoder.scanFile(file, false);
        decoder.clear();
      } catch {
        // Vision AI fallback
      }
      const { base64, mimeType } = await resizePhotoToBase64(file);
      const res = await api.scanLabelWithAi({ imageBase64: base64, mimeType, detectedBarcode, lang });
      if (res.reference) setFSku(res.reference);
      if (res.product_name) setFName(res.product_name);
      if (res.category) setFFamily(res.category);
      if (res.supplier) setFSupplier(res.supplier);
      if (res.cross_refs?.length) setFAliases(res.cross_refs.join(', '));
      if (res.quantity) setFQty(String(res.quantity));
      if (res.notes && !fNotes) setFNotes(res.notes);
      const matches = [...(res.exactMatches || []), ...(res.equivalentMatches || [])];
      if (matches.length > 0 && !editingItem) {
        setFDups(matches);
        setFNote(`${t.alreadyInStockScan} ${matches[0].name} (${matches[0].quantity} ${matches[0].unit})`);
      } else {
        setFNote(res.aiProvider ? `${res.aiProvider}: ${res.product_name}` : res.reference);
      }
    } finally {
      setFBusy(false);
      e.target.value = '';
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fName.trim()) return;
    setFBusy(true);
    try {
      const payload = {
        sku: fSku.trim(),
        barcode: fSku.trim(),
        name: fName.trim(),
        category: fFamily,
        supplier: fSupplier.trim(),
        shelf: fShelf.trim().toUpperCase(),
        quantity: Math.max(0, Number(fQty) || 0),
        min_quantity: Math.max(0, Number(fMinQty) || 0),
        unit: fUnit.trim() || 'pcs',
        aliases: fAliases.trim(),
        notes: fNotes.trim(),
      };
      if (editingItem) {
        await api.updateItem(editingItem.id, payload);
        notify(t.partUpdated);
      } else {
        await api.createItem(payload);
        notify(t.partAdded);
      }
      await loadData();
      setFormOpen(false);
    } finally {
      setFBusy(false);
    }
  }

  function handleExportCsv() {
    const headers = ['Reference', 'Product Name', 'Family', 'Supplier', 'Shelf', 'Quantity', 'Min Stock', 'Unit', 'Equivalents', 'Notes'];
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
        esc(i.aliases || ''),
        esc(i.notes),
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fyloxa-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(t.exportedCsv);
  }

  const matchedTotal = useMemo(
    () => filteredItems.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0),
    [filteredItems]
  );

  const hasSampleItems = useMemo(() => items.some((i) => i.is_sample === 1), [items]);

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 text-zinc-900">
      {/* Fyloxa Branded Sticky Header (Matches fyloxa.com) */}
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200 bg-white/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Fyloxa Brand Mark */}
          <div className="flex items-center gap-6">
            <a
              href="https://www.fyloxa.com/"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2.5 font-bold text-xl tracking-tight text-zinc-900"
            >
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-md">
                <Sparkles className="w-4 h-4" />
              </div>
              <span>Fyloxa</span>
              <span className="hidden sm:inline-block text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                {lang === 'es' ? 'Almacén' : lang === 'ca' ? 'Magatzem' : 'Inventory'}
              </span>
            </a>

            {/* 4 Clean Simple Navigation Tabs */}
            <nav className="hidden md:flex items-center gap-1">
              {(
                [
                  { id: 'stock', label: `Stock (${items.length})` },
                  { id: 'scan', label: t.scanCode },
                  { id: 'low', label: `${t.tabLowStock} (${lowCount})` },
                  { id: 'suppliers', label: t.menuSuppliers },
                ] as { id: TabId; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          {/* Right Controls: ES | CA | EN + Add Part */}
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 text-xs font-semibold">
              {(['es', 'ca', 'en'] as Lang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => changeLang(code)}
                  className={`px-2 py-1 rounded-md uppercase transition-colors cursor-pointer ${
                    lang === code ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('scan')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <ScanBarcode className="h-4 w-4 text-blue-600" />
              <span>{t.scanCode}</span>
            </button>

            <button
              type="button"
              onClick={() => openNewForm('')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{t.addPart}</span>
            </button>
          </div>
        </div>

        {/* Mobile Simple Tab Strip */}
        <div className="md:hidden border-t border-zinc-200 px-3 py-1.5 flex items-center gap-1 overflow-x-auto bg-white">
          {(
            [
              { id: 'stock', label: `Stock (${items.length})` },
              { id: 'scan', label: t.scanCode },
              { id: 'low', label: `${t.tabLowStock} (${lowCount})` },
              { id: 'suppliers', label: t.menuSuppliers },
            ] as { id: TabId; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                activeTab === tab.id ? 'bg-blue-600 text-white' : 'text-zinc-600 bg-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5">
        {(activeTab === 'stock' || activeTab === 'low') && (
          <>
            {/* Simple Search + Filters Card */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="w-full rounded-xl border border-zinc-300 pl-10 pr-9 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <select
                  value={supplierFilter}
                  onChange={(e) => setSupplierFilter(e.target.value)}
                  className="rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-800 sm:w-56 focus:outline-none focus:border-blue-600"
                >
                  <option value="all">
                    {t.allSuppliers} ({suppliers.length})
                  </option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.is_mercedes ? '★ ' : ''}
                      {s.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 text-sm font-medium shrink-0 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>{t.csv}</span>
                </button>
              </div>

              {/* Clean Family Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setFamilyFilter('all')}
                  className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                    familyFilter === 'all'
                      ? 'bg-zinc-900 text-white'
                      : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                  }`}
                >
                  {t.all} ({items.length})
                </button>
                {families
                  .filter((f) => (familyCounts[f] || 0) > 0 || DEFAULT_FAMILIES.slice(0, 8).includes(f))
                  .map((fam) => {
                    const active = familyFilter === fam;
                    return (
                      <button
                        key={fam}
                        type="button"
                        onClick={() => setFamilyFilter(active ? 'all' : fam)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                        }`}
                      >
                        {translateFamily(fam, lang)} ({familyCounts[fam] || 0})
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Instant Check-Before-Buying Banner */}
            {search.trim() && (
              <div
                className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm ${
                  matchedTotal > 0
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-white border-zinc-300 text-zinc-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  {matchedTotal > 0 ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0" />
                  )}
                  {matchedTotal > 0 ? (
                    <span>
                      <strong>{t.alreadyInStockVerdict}</strong> {matchedTotal} {t.totalUnitsAcross}{' '}
                      {filteredItems.length} {t.checkShelvesBeforeBuying}
                    </span>
                  ) : (
                    <span>
                      {t.nothingMatching} <strong>"{search.trim()}"</strong> {t.safeToOrder}
                    </span>
                  )}
                </div>
                {filteredItems.length === 0 && (
                  <button
                    type="button"
                    onClick={() => openNewForm(search.trim())}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    + {t.addPart} "{search.trim()}"
                  </button>
                )}
              </div>
            )}

            {/* Clean Fyloxa Stock Table */}
            <div className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
              {loading ? (
                <div className="p-12 text-center text-sm text-zinc-400">{t.loading}</div>
              ) : filteredItems.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <p className="text-sm font-semibold text-zinc-700">{t.noItemsMatch}</p>
                  <p className="text-xs text-zinc-500">{t.noItemsHint}</p>
                  {(search || familyFilter !== 'all' || supplierFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setFamilyFilter('all');
                        setSupplierFilter('all');
                      }}
                      className="mt-2 px-3.5 py-1.5 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                    >
                      {t.resetFilters}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-zinc-50 border-b border-zinc-200 text-xs font-semibold text-zinc-500">
                        <tr>
                          <th className="px-4 py-3">{t.colRef}</th>
                          <th className="px-4 py-3">{t.colName}</th>
                          <th className="px-4 py-3">{t.colFamily}</th>
                          <th className="px-4 py-3">{t.colSupplier}</th>
                          <th className="px-4 py-3">{t.colShelf}</th>
                          <th className="px-4 py-3 text-center">{t.colStock}</th>
                          <th className="px-4 py-3 text-right">{t.colActions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {filteredItems.map((item) => {
                          const isOut = item.quantity <= 0;
                          const isLow = item.quantity > 0 && item.quantity <= item.min_quantity;
                          return (
                            <tr key={item.id} className="hover:bg-zinc-50/80 transition-colors">
                              <td className="px-4 py-3">
                                {item.sku ? (
                                  <span className="mono text-xs font-semibold text-zinc-800 bg-zinc-100 px-2 py-1 rounded-md inline-block whitespace-nowrap">
                                    {item.sku}
                                  </span>
                                ) : (
                                  <span className="text-zinc-300">—</span>
                                )}
                                {item.aliases && (
                                  <div
                                    className="mono text-[10px] text-zinc-400 mt-1 max-w-44 truncate"
                                    title={item.aliases}
                                  >
                                    ≈ {item.aliases}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-zinc-900">{item.name}</div>
                                {item.notes && (
                                  <div className="text-xs text-zinc-500 mt-0.5 line-clamp-1">
                                    {item.notes}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setFamilyFilter(item.category || 'General')}
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                                    FAMILY_BADGE[item.category || ''] ||
                                    'bg-zinc-100 text-zinc-700 border-zinc-200'
                                  }`}
                                >
                                  {translateFamily(item.category || 'General', lang)}
                                </button>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-zinc-700">
                                {item.supplier ? (
                                  <button
                                    type="button"
                                    onClick={() => setSupplierFilter(item.supplier)}
                                    className="hover:text-blue-600 hover:underline cursor-pointer"
                                  >
                                    {item.supplier}
                                  </button>
                                ) : (
                                  <span className="text-zinc-300">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                {item.shelf ? (
                                  <span className="inline-flex items-center gap-1 mono text-xs font-bold text-zinc-800 bg-zinc-100 px-2 py-0.5 rounded-md">
                                    <MapPin className="h-3 w-3 text-zinc-400" />
                                    {item.shelf}
                                  </span>
                                ) : (
                                  <span className="text-zinc-300">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="flex items-center justify-center gap-2">
                                  <button
                                    type="button"
                                    disabled={item.quantity <= 0}
                                    onClick={() => handleQtyChange(item, -1)}
                                    className="h-7 w-7 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-35 font-semibold cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <span
                                    className={`min-w-20 text-center px-2 py-0.5 rounded-full text-xs font-bold mono border ${
                                      isOut
                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                        : isLow
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    }`}
                                  >
                                    {item.quantity} {item.unit}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleQtyChange(item, 1)}
                                    className="h-7 w-7 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 font-semibold cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditForm(item)}
                                    className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(item)}
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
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

                  {/* Mobile Cards */}
                  <div className="md:hidden divide-y divide-zinc-100">
                    {filteredItems.map((item) => {
                      const isOut = item.quantity <= 0;
                      const isLow = item.quantity > 0 && item.quantity <= item.min_quantity;
                      return (
                        <div key={item.id} className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-zinc-900">{item.name}</div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span
                                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                    FAMILY_BADGE[item.category || ''] ||
                                    'bg-zinc-100 text-zinc-700 border-zinc-200'
                                  }`}
                                >
                                  {translateFamily(item.category || 'General', lang)}
                                </span>
                                {item.sku && (
                                  <span className="mono text-[11px] text-zinc-700 bg-zinc-100 px-1.5 py-0.5 rounded">
                                    {item.sku}
                                  </span>
                                )}
                                {item.shelf && (
                                  <span className="mono text-[11px] font-bold text-zinc-800 bg-zinc-100 px-1.5 py-0.5 rounded">
                                    {item.shelf}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditForm(item)}
                                className="p-1.5 text-zinc-500"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                className="p-1.5 text-zinc-400"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <span
                              className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                isOut
                                  ? 'bg-rose-50 text-rose-700'
                                  : isLow
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {item.supplier || (isOut ? t.outOfStock : t.inStock)}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={item.quantity <= 0}
                                onClick={() => handleQtyChange(item, -1)}
                                className="h-8 w-8 rounded-lg border border-zinc-300 bg-white font-semibold disabled:opacity-35"
                              >
                                −
                              </button>
                              <span className="min-w-14 text-center mono text-sm font-bold">
                                {item.quantity} {item.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleQtyChange(item, 1)}
                                className="h-8 w-8 rounded-lg border border-zinc-300 bg-white font-semibold"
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
          </>
        )}

        {activeTab === 'scan' && (
          <ScanPanel
            lang={lang}
            meta={meta}
            families={families}
            suppliers={suppliers}
            onSaved={loadData}
            onOpenSettings={() => setActiveTab('suppliers')}
          />
        )}

        {activeTab === 'suppliers' && (
          <SuppliersPanel
            lang={lang}
            suppliers={suppliers}
            meta={meta}
            onSelectSupplier={(supName) => {
              setSupplierFilter(supName);
              setActiveTab('stock');
            }}
            onChanged={loadData}
          />
        )}
      </main>

      {/* Fyloxa Footer */}
      <footer className="border-t border-zinc-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-900">© 2026 Fyloxa</span>
            <span>·</span>
            <a
              href="https://www.fyloxa.com/"
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 hover:underline"
            >
              fyloxa.com
            </a>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline-flex items-center gap-1">
              <Smartphone className="h-3.5 w-3.5" />
              <span className="mono">{meta?.networkUrls?.[0] || 'http://localhost:3000'}</span>
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span>
              {t.showing} {filteredItems.length} {t.of} {items.length} {t.parts}
            </span>
            {hasSampleItems && (
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm(t.confirmClearSamples)) return;
                  await api.clearSample();
                  await loadData();
                  notify(t.clearSamples);
                }}
                className="text-rose-600 hover:underline font-medium cursor-pointer"
              >
                {t.clearSamples}
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Simple Add / Edit Part Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-lg shadow-xl my-auto max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between shrink-0">
              <h2 className="font-bold text-base text-zinc-900">
                {editingItem ? t.editPartTitle : t.addPartTitle}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 space-y-3.5 overflow-y-auto">
              {/* Built-in Photo AI / Barcode Scan */}
              <label className="flex items-center justify-center gap-2 w-full px-3.5 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs sm:text-sm font-semibold cursor-pointer">
                <Camera className="h-4 w-4" />
                <span>{fBusy ? t.scanningLabel : t.scanBarcodeBtn}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFormPhotoScan}
                  disabled={fBusy}
                  className="hidden"
                />
              </label>
              <div id="fyloxa-form-decoder" className="hidden" />

              {fNote && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800">
                  {fNote}
                </div>
              )}

              {fDups.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs space-y-1.5">
                  <div className="font-bold text-amber-900">{t.similarExists}</div>
                  {fDups.slice(0, 2).map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-amber-200">
                      <span className="truncate">
                        <strong>{d.name}</strong> ({d.sku || '—'}) · {d.quantity} {d.unit}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditForm(d)}
                        className="text-blue-600 font-semibold hover:underline shrink-0 cursor-pointer"
                      >
                        {t.editInstead}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    {t.refLabel}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={fSku}
                      onChange={(e) => setFSku(e.target.value)}
                      placeholder={t.refPlaceholder}
                      className="flex-1 rounded-xl border border-zinc-300 px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      disabled={fBusy || !fSku.trim()}
                      onClick={handleFormDetect}
                      className="px-3 py-2 rounded-xl border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 disabled:opacity-40 text-xs font-semibold text-zinc-700 cursor-pointer shrink-0"
                    >
                      {t.detectBtn}
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    {t.shelfLabel}
                  </label>
                  <input
                    type="text"
                    value={fShelf}
                    onChange={(e) => setFShelf(e.target.value)}
                    placeholder="FLT-1"
                    className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm mono uppercase font-bold focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  {t.productNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  placeholder={t.productNamePlaceholder}
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm font-medium focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    {t.familyField}
                  </label>
                  <select
                    value={fFamily}
                    onChange={(e) => setFFamily(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
                  >
                    {families.map((fam) => (
                      <option key={fam} value={fam}>
                        {translateFamily(fam, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    {t.supplierField}
                  </label>
                  <select
                    value={fSupplier}
                    onChange={(e) => setFSupplier(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
                  >
                    <option value="">{t.selectSupplier}</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.is_mercedes ? '★ ' : ''}
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    {t.qtyLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fQty}
                    onChange={(e) => setFQty(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm mono font-bold focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    {t.minStockLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fMinQty}
                    onChange={(e) => setFMinQty(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    {t.unitLabel}
                  </label>
                  <input
                    type="text"
                    value={fUnit}
                    onChange={(e) => setFUnit(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  {t.crossRefsField}
                </label>
                <input
                  type="text"
                  value={fAliases}
                  onChange={(e) => setFAliases(e.target.value)}
                  placeholder="A 654 180 11 00, F 026 407 268, HU 6020 z"
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs mono focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  {t.notesLabel}
                </label>
                <input
                  type="text"
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                  placeholder={t.notesPlaceholder}
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-zinc-200 text-zinc-700 text-sm font-semibold hover:bg-zinc-50 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={fBusy}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {fBusy ? t.saving : editingItem ? t.saveChanges : t.addPart}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-zinc-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
