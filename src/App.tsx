import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Search,
  ScanBarcode,
  Plus,
  Settings,
  Download,
  AlertTriangle,
  Pencil,
  Trash2,
  X,
  MapPin,
  History,
  Package,
  Smartphone,
} from 'lucide-react';
import { api } from './api';
import type { Item, MetaInfo, Supplier, Transaction, VehicleBrand } from './types';
import { STRINGS, translateFamily, type Lang } from './i18n';
import { ScanPanel } from './components/ScanPanel';
import { SuppliersPanel } from './components/SuppliersPanel';

type MainTab = 'stock' | 'log' | 'scan';
type BrandFilter = 'all' | 'Mercedes' | 'Toyota' | 'General';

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

function cleanCode(s: string) {
  return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getItemBrand(item: Item): VehicleBrand {
  if (item.brand === 'Mercedes' || item.brand === 'Toyota' || item.brand === 'General') {
    return item.brand;
  }
  const sup = (item.supplier || '').toLowerCase();
  const nm = (item.name || '').toLowerCase();
  const sku = (item.sku || '').toUpperCase();
  if (sup.includes('mb motors') || sup.includes('stern') || nm.includes('mercedes') || /^A\s?\d{3}/.test(sku)) {
    return 'Mercedes';
  }
  if (sup.includes('toyota') || nm.includes('toyota')) {
    return 'Toyota';
  }
  return 'General';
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

  const [activeTab, setActiveTab] = useState<MainTab>('stock');
  const [items, setItems] = useState<Item[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // Stock filters
  const [brandTab, setBrandTab] = useState<BrandFilter>('all');
  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState('all');
  const [lowOnly, setLowOnly] = useState(false);

  // Log filter
  const [logSearch, setLogSearch] = useState('');

  // Gear modal (Suppliers & AI Keys)
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Movement Dialog (- OUT / + IN)
  const [moveDialog, setMoveDialog] = useState<{ item: Item; mode: 'IN' | 'OUT' } | null>(null);
  const [moveQty, setMoveQty] = useState(1);
  const [movePerson, setMovePerson] = useState(
    () => localStorage.getItem('fyloxa_person_name') || ''
  );
  const [moveNote, setMoveNote] = useState('');
  const [moveBusy, setMoveBusy] = useState(false);

  // Quick Add / Edit Part Dialog
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [fName, setFName] = useState('');
  const [fBrand, setFBrand] = useState<VehicleBrand>('Mercedes');
  const [fSku, setFSku] = useState('');
  const [fQty, setFQty] = useState('1');
  const [fMinQty, setFMinQty] = useState('1');
  const [fShelf, setFShelf] = useState('');
  const [fFamily, setFFamily] = useState('Filters');
  const [fSupplier, setFSupplier] = useState('MB Motors S.A');
  const [fBusy, setFBusy] = useState(false);
  const [fDups, setFDups] = useState<Item[]>([]);

  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
  }, []);

  const loadData = useCallback(async () => {
    const [itemsData, supsData, txData, metaData] = await Promise.all([
      api.getItems(),
      api.getSuppliers(),
      api.getTransactions(),
      api.getMeta(),
    ]);
    setItems(itemsData);
    setSuppliers(supsData);
    setTransactions(txData);
    setMeta(metaData);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Live duplicate check (including aliases / equivalent references) while typing in Add Part
  useEffect(() => {
    if (!formOpen) return;
    if (fName.trim().length < 2 && fSku.trim().length < 2) {
      setFDups([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .checkDuplicate(fName.trim(), fSku.trim(), editingItem?.id)
        .then(setFDups)
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [formOpen, fName, fSku, editingItem?.id]);

  const families = useMemo(() => {
    const base = meta?.families && meta.families.length > 0 ? meta.families : DEFAULT_FAMILIES;
    const set = new Set<string>(base);
    for (const i of items) if (i.category) set.add(i.category);
    return Array.from(set);
  }, [meta, items]);

  const brandCounts = useMemo(() => {
    const c = { all: items.length, Mercedes: 0, Toyota: 0, General: 0 };
    for (const i of items) {
      c[getItemBrand(i)]++;
    }
    return c;
  }, [items]);

  // Low count respects active brand tab so numbers always match what you're looking at
  const lowCount = useMemo(() => {
    return items.filter((i) => {
      if (brandTab !== 'all' && getItemBrand(i) !== brandTab) return false;
      return i.quantity <= i.min_quantity;
    }).length;
  }, [items, brandTab]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qCompact = cleanCode(q);

    return items.filter((item) => {
      if (brandTab !== 'all' && getItemBrand(item) !== brandTab) return false;
      if (familyFilter !== 'all' && (item.category || 'General') !== familyFilter) return false;
      if (lowOnly && item.quantity > item.min_quantity) return false;

      if (q) {
        if (
          qCompact.length >= 3 &&
          (cleanCode(item.sku).includes(qCompact) ||
            cleanCode(item.barcode).includes(qCompact) ||
            cleanCode(item.aliases || '').includes(qCompact))
        ) {
          return true;
        }
        const hay = `${item.name} ${item.sku} ${item.barcode} ${item.aliases || ''} ${item.brand || ''} ${item.category} ${item.supplier} ${item.shelf} ${item.notes}`.toLowerCase();
        return q
          .split(/\s+/)
          .filter(Boolean)
          .every((w) => hay.includes(w));
      }
      return true;
    });
  }, [items, brandTab, familyFilter, lowOnly, search]);

  const filteredTransactions = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter((tx) =>
      `${tx.item_name} ${tx.item_sku || ''} ${tx.person_name} ${tx.job_note} ${tx.action}`
        .toLowerCase()
        .includes(q)
    );
  }, [transactions, logSearch]);

  function openMoveDialog(item: Item, mode: 'IN' | 'OUT') {
    setMoveDialog({ item, mode });
    setMoveQty(1);
    setMoveNote('');
  }

  async function submitMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!moveDialog) return;
    const qty = Math.max(1, Math.floor(Number(moveQty) || 1));
    const delta = moveDialog.mode === 'IN' ? qty : -qty;
    const cleanPerson = movePerson.trim();
    if (cleanPerson) {
      localStorage.setItem('fyloxa_person_name', cleanPerson);
    }

    setMoveBusy(true);
    try {
      const updated = await api.adjustItem(moveDialog.item.id, {
        delta,
        person: cleanPerson,
        note: moveDialog.mode === 'OUT' ? moveNote.trim() : '',
      });
      await loadData();
      notify(
        `${updated.name}: ${delta > 0 ? `+${qty}` : `−${qty}`} → ${updated.quantity} ${updated.unit}`
      );
      setMoveDialog(null);
    } finally {
      setMoveBusy(false);
    }
  }

  function openNewForm() {
    setEditingItem(null);
    setFName('');
    const defaultBrand: VehicleBrand = brandTab === 'Toyota' ? 'Toyota' : brandTab === 'General' ? 'General' : 'Mercedes';
    setFBrand(defaultBrand);
    setFSku('');
    setFQty('1');
    setFMinQty('1');
    setFShelf('');
    setFFamily(familyFilter !== 'all' ? familyFilter : 'Filters');
    setFSupplier(defaultBrand === 'Toyota' ? 'Toyota Oficial / Recambios' : 'MB Motors S.A');
    setFDups([]);
    setFormOpen(true);
  }

  function openEditForm(item: Item) {
    setEditingItem(item);
    setFName(item.name || '');
    setFBrand(getItemBrand(item));
    setFSku(item.sku || '');
    setFQty(String(item.quantity));
    setFMinQty(String(item.min_quantity));
    setFShelf(item.shelf || '');
    setFFamily(item.category || 'General');
    setFSupplier(item.supplier || '');
    setFDups([]);
    setFormOpen(true);
  }

  async function submitQuickForm(e: React.FormEvent) {
    e.preventDefault();
    if (!fName.trim()) return;
    setFBusy(true);
    try {
      const payload = {
        name: fName.trim(),
        brand: fBrand,
        sku: fSku.trim(),
        barcode: fSku.trim(),
        quantity: Math.max(0, Number(fQty) || 0),
        min_quantity: Math.max(0, Number(fMinQty) || 0),
        shelf: fShelf.trim().toUpperCase(),
        category: fFamily,
        supplier: fSupplier.trim(),
        person: localStorage.getItem('fyloxa_person_name') || '',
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

  async function handleDelete(item: Item) {
    if (!window.confirm(`${t.confirmDelete} ("${item.name}")`)) return;
    await api.deleteItem(item.id);
    await loadData();
    notify(`${t.deleted}: ${item.name}`);
  }

  function handleExportCsv() {
    const headers = ['Brand', 'Reference', 'Name', 'Family', 'Supplier', 'Shelf', 'Quantity', 'Minimum', 'Unit', 'Equivalents'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredItems.map((i) =>
      [
        esc(getItemBrand(i)),
        esc(i.sku),
        esc(i.name),
        esc(i.category || 'General'),
        esc(i.supplier),
        esc(i.shelf),
        i.quantity,
        i.min_quantity,
        esc(i.unit),
        esc(i.aliases || ''),
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fyloxa-stock-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(t.exportedCsv);
  }

  const outExceedsStock =
    moveDialog?.mode === 'OUT' && moveQty > moveDialog.item.quantity;

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 text-zinc-900">
      {/* Simple Fyloxa Top Bar (Mobile-First, Zero Clutter) */}
      <header className="sticky top-0 z-40 bg-white border-b border-zinc-200">
        <div className="max-w-5xl mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
          {/* Fyloxa Brand */}
          <a
            href="https://www.fyloxa.com/"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 font-bold text-lg sm:text-xl tracking-tight text-zinc-900 shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-sm">
              <Sparkles className="w-4 h-4" />
            </div>
            <span>Fyloxa</span>
          </a>

          {/* Right Controls: ES/CA/EN + Gear (Suppliers & AI) + Big Add Button */}
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 text-xs font-bold">
              {(['es', 'ca', 'en'] as Lang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => changeLang(code)}
                  className={`min-h-9 px-2.5 rounded-md uppercase cursor-pointer ${
                    lang === code ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={t.settingsTooltip}
              aria-label={t.settingsTooltip}
              className="min-h-11 min-w-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-700 cursor-pointer"
            >
              <Settings className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={openNewForm}
              className="min-h-11 px-3.5 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="h-5 w-5" />
              <span>{t.addPart}</span>
            </button>
          </div>
        </div>

        {/* 3 Big Primary Navigation Tabs (min 44px touch targets) */}
        <div className="max-w-5xl mx-auto px-3 sm:px-5 pb-2.5 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('stock')}
            className={`min-h-11 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'stock'
                ? 'bg-zinc-900 text-white'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            <Package className="h-4 w-4" />
            <span>{t.tabStock}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('log')}
            className={`min-h-11 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'log'
                ? 'bg-zinc-900 text-white'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            <History className="h-4 w-4" />
            <span className="truncate">{t.tabLog}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('scan')}
            className={`min-h-11 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'scan'
                ? 'bg-blue-600 text-white'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            <ScanBarcode className="h-4 w-4" />
            <span>{t.tabScan}</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-3 sm:px-5 py-4 flex-1 space-y-4">
        {/* ================= TAB 1: STOCK ================= */}
        {activeTab === 'stock' && (
          <>
            {/* Brand Tabs: All | Mercedes | Toyota | Other */}
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'all', label: t.brandAll, count: brandCounts.all },
                  { id: 'Mercedes', label: t.brandMercedes, count: brandCounts.Mercedes },
                  { id: 'Toyota', label: t.brandToyota, count: brandCounts.Toyota },
                  { id: 'General', label: t.brandOther, count: brandCounts.General },
                ] as { id: BrandFilter; label: string; count: number }[]
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBrandTab(b.id)}
                  className={`min-h-11 px-2 rounded-xl border text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                    brandTab === b.id
                      ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                      : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  {b.label}{' '}
                  <span className={brandTab === b.id ? 'text-blue-100' : 'text-zinc-400'}>
                    ({b.count})
                  </span>
                </button>
              ))}
            </div>

            {/* Big Search Box + Family Dropdown + Low Only Toggle + CSV */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-3 sm:p-4 shadow-xs space-y-3">
              <div className="relative">
                <Search className="h-5 w-5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full min-h-12 rounded-xl border border-zinc-300 pl-11 pr-10 py-2.5 text-base focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center text-zinc-500 hover:text-zinc-900 cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={familyFilter}
                  onChange={(e) => setFamilyFilter(e.target.value)}
                  className="flex-1 min-w-44 min-h-11 rounded-xl border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-800"
                >
                  <option value="all">{t.allFamiliesOption}</option>
                  {families.map((fam) => (
                    <option key={fam} value={fam}>
                      {translateFamily(fam, lang)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setLowOnly((v) => !v)}
                  className={`min-h-11 px-4 rounded-xl border-2 text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                    lowOnly
                      ? 'bg-red-600 border-red-600 text-white'
                      : lowCount > 0
                        ? 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100'
                        : 'bg-white border-zinc-200 text-zinc-700'
                  }`}
                >
                  <AlertTriangle className="h-4 w-4" />
                  <span>
                    {t.lowOnlyToggle} ({lowCount})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="min-h-11 px-3.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>{t.csv}</span>
                </button>
              </div>
            </div>

            {/* Part Cards / Rows with Big - OUT (Red) and + IN (Green) Buttons */}
            {loading ? (
              <div className="py-12 text-center text-sm text-zinc-500">{t.loading}</div>
            ) : filteredItems.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center space-y-2">
                <p className="text-base font-bold text-zinc-800">{t.noItemsMatch}</p>
                <p className="text-sm text-zinc-500">{t.noItemsHint}</p>
                {(search || familyFilter !== 'all' || lowOnly || brandTab !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setFamilyFilter('all');
                      setLowOnly(false);
                      setBrandTab('all');
                    }}
                    className="mt-2 min-h-11 px-4 rounded-xl border border-zinc-300 text-sm font-bold text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                  >
                    {t.resetFilters}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredItems.map((item) => {
                  const isLow = item.quantity <= item.min_quantity;
                  const itemBrand = getItemBrand(item);
                  return (
                    <div
                      key={item.id}
                      className={`bg-white border rounded-2xl p-3.5 sm:p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isLow ? 'border-red-300 bg-red-50/20' : 'border-zinc-200'
                      }`}
                    >
                      {/* Left: Part Info */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-base text-zinc-900 leading-snug">
                            {item.name}
                          </h3>
                          {/* Mobile Edit/Delete */}
                          <div className="flex sm:hidden items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditForm(item)}
                              className="h-9 w-9 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="h-9 w-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          {itemBrand !== 'General' && (
                            <span
                              className={`px-2 py-0.5 rounded-md font-bold ${
                                itemBrand === 'Mercedes'
                                  ? 'bg-zinc-900 text-white'
                                  : 'bg-red-600 text-white'
                              }`}
                            >
                              {itemBrand}
                            </span>
                          )}
                          {item.sku && (
                            <span className="mono font-bold text-zinc-800 bg-zinc-100 px-2 py-0.5 rounded-md">
                              {item.sku}
                            </span>
                          )}
                          {item.shelf && (
                            <span className="inline-flex items-center gap-1 mono font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                              <MapPin className="h-3 w-3" /> {item.shelf}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-600 font-medium">
                            {translateFamily(item.category || 'General', lang)}
                          </span>
                          {item.supplier && (
                            <span className="text-zinc-500 font-medium">{item.supplier}</span>
                          )}
                        </div>

                        {item.aliases && (
                          <div className="mono text-[11px] text-zinc-400 truncate">
                            ≈ {item.aliases}
                          </div>
                        )}
                      </div>

                      {/* Right: Big Qty + Big - OUT (Red) and + IN (Green) Buttons */}
                      <div className="flex items-center justify-between sm:justify-end gap-2.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-zinc-100 shrink-0">
                        <div className="text-left sm:text-right min-w-18 pr-1">
                          <div
                            className={`text-2xl font-black mono leading-none ${
                              isLow ? 'text-red-600' : 'text-zinc-900'
                            }`}
                          >
                            {item.quantity}
                          </div>
                          <div className="text-[11px] font-semibold text-zinc-500 mt-0.5">
                            {item.unit} (mín {item.min_quantity})
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openMoveDialog(item, 'OUT')}
                            className="min-h-12 px-4 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-extrabold text-sm shadow-xs cursor-pointer"
                          >
                            {t.btnOut}
                          </button>

                          <button
                            type="button"
                            onClick={() => openMoveDialog(item, 'IN')}
                            className="min-h-12 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-extrabold text-sm shadow-xs cursor-pointer"
                          >
                            {t.btnIn}
                          </button>

                          <div className="hidden sm:flex items-center gap-0.5 ml-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(item)}
                              title="Edit"
                              className="h-10 w-10 rounded-xl flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              title="Delete"
                              className="h-10 w-10 rounded-xl flex items-center justify-center text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ================= TAB 2: IN / OUT LOG ================= */}
        {activeTab === 'log' && (
          <div className="space-y-3">
            <div className="bg-white border border-zinc-200 rounded-2xl p-3.5 shadow-xs">
              <div className="relative">
                <Search className="h-5 w-5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder={t.logSearchPlaceholder}
                  className="w-full min-h-11 rounded-xl border border-zinc-300 pl-11 pr-3 py-2 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
              {filteredTransactions.length === 0 ? (
                <div className="p-10 text-center text-sm text-zinc-500">{t.logEmpty}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-zinc-50 border-b border-zinc-200 text-xs font-bold text-zinc-500">
                      <tr>
                        <th className="px-4 py-3">{t.colDate}</th>
                        <th className="px-4 py-3">{t.colName}</th>
                        <th className="px-4 py-3 text-center">{t.colChange}</th>
                        <th className="px-4 py-3 text-center">{t.colNewQty}</th>
                        <th className="px-4 py-3">{t.colPerson}</th>
                        <th className="px-4 py-3">{t.colJob}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {filteredTransactions.map((tx) => {
                        const isIn = tx.qty_change > 0;
                        return (
                          <tr key={tx.id} className="hover:bg-zinc-50">
                            <td className="px-4 py-3 text-xs mono text-zinc-500 whitespace-nowrap">
                              {new Date(tx.created_at).toLocaleString()}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-zinc-900">{tx.item_name}</div>
                              {tx.item_sku && (
                                <div className="mono text-[11px] text-zinc-400">{tx.item_sku}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center whitespace-nowrap">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-full mono text-xs font-extrabold ${
                                  isIn
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {isIn ? `+${tx.qty_change}` : tx.qty_change}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center mono font-bold text-zinc-800 whitespace-nowrap">
                              {tx.qty_after}
                            </td>
                            <td className="px-4 py-3 font-medium text-zinc-800 whitespace-nowrap">
                              {tx.person_name || '—'}
                            </td>
                            <td className="px-4 py-3 text-zinc-600">{tx.job_note || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 3: SCAN ================= */}
        {activeTab === 'scan' && (
          <ScanPanel
            lang={lang}
            meta={meta}
            families={families}
            suppliers={suppliers}
            onSaved={loadData}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-zinc-200 bg-white mt-6">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <span className="font-bold text-zinc-900">Fyloxa</span>
            <span>·</span>
            <a
              href="https://www.fyloxa.com/"
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 hover:underline"
            >
              fyloxa.com
            </a>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <Smartphone className="h-3.5 w-3.5" />
            <span className="mono">{meta?.networkUrls?.[0] || 'http://localhost:3000'}</span>
          </div>
        </div>
      </footer>

      {/* ================= MOVEMENT DIALOG (- OUT / + IN) ================= */}
      {moveDialog && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div
              className={`px-5 py-4 flex items-center justify-between text-white ${
                moveDialog.mode === 'OUT' ? 'bg-red-600' : 'bg-emerald-600'
              }`}
            >
              <div>
                <h2 className="font-extrabold text-base">
                  {moveDialog.mode === 'OUT' ? t.moveOutTitle : t.moveInTitle}
                </h2>
                <p className="text-xs text-white/90 mt-0.5 truncate max-w-72">
                  {moveDialog.item.name} (Stock: {moveDialog.item.quantity} {moveDialog.item.unit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoveDialog(null)}
                className="h-10 w-10 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={submitMovement} className="p-5 space-y-4">
              {/* Big Touch Quantity Stepper */}
              <div>
                <label className="block text-xs font-bold text-zinc-600 uppercase mb-2">
                  {t.qtyLabel}
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setMoveQty((q) => Math.max(1, q - 1))}
                    className="h-14 w-16 rounded-xl border-2 border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-2xl font-black cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    value={moveQty}
                    onChange={(e) => setMoveQty(Math.max(1, Number(e.target.value) || 1))}
                    className="flex-1 h-14 rounded-xl border-2 border-zinc-300 text-center text-2xl font-black mono focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setMoveQty((q) => q + 1)}
                    className="h-14 w-16 rounded-xl border-2 border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-2xl font-black cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {outExceedsStock && (
                <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-3 flex items-start gap-2 text-xs font-bold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{t.outExceedsWarning}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  {t.yourNameLabel}
                </label>
                <input
                  type="text"
                  value={movePerson}
                  onChange={(e) => setMovePerson(e.target.value)}
                  placeholder={t.yourNamePlaceholder}
                  className="w-full min-h-12 rounded-xl border border-zinc-300 px-3.5 py-2.5 text-base focus:outline-none focus:border-blue-600"
                />
              </div>

              {moveDialog.mode === 'OUT' && (
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    {t.carJobLabel}
                  </label>
                  <input
                    type="text"
                    value={moveNote}
                    onChange={(e) => setMoveNote(e.target.value)}
                    placeholder={t.carJobPlaceholder}
                    className="w-full min-h-12 rounded-xl border border-zinc-300 px-3.5 py-2.5 text-base focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={moveBusy}
                className={`w-full min-h-14 rounded-xl text-white font-extrabold text-base shadow-sm cursor-pointer ${
                  moveDialog.mode === 'OUT'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {moveBusy
                  ? t.saving
                  : moveDialog.mode === 'OUT'
                    ? `${t.confirmOut} (−${moveQty})`
                    : `${t.confirmIn} (+${moveQty})`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================= QUICK ADD / EDIT PART DIALOG ================= */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between shrink-0">
              <h2 className="font-extrabold text-base text-zinc-900">
                {editingItem ? t.editPartTitle : t.addPartTitle}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="h-10 w-10 rounded-xl hover:bg-zinc-100 flex items-center justify-center text-zinc-500 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={submitQuickForm} className="p-5 space-y-3.5 overflow-y-auto">
              {fDups.length > 0 && (
                <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-3 text-xs space-y-1.5">
                  <div className="font-bold text-amber-950 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    {t.similarExists}
                  </div>
                  {fDups.slice(0, 2).map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-amber-200"
                    >
                      <span className="truncate">
                        <strong>{d.name}</strong> ({d.sku || '—'}) · {d.quantity} {d.unit}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditForm(d)}
                        className="text-blue-600 font-bold hover:underline shrink-0 cursor-pointer"
                      >
                        {t.editInstead}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Brand Toggle: Mercedes / Toyota / Other */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                  {t.vehicleBrandLabel}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'Mercedes', label: t.brandMercedes },
                      { id: 'Toyota', label: t.brandToyota },
                      { id: 'General', label: t.brandOther },
                    ] as { id: VehicleBrand; label: string }[]
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setFBrand(b.id);
                        if (!editingItem && b.id === 'Toyota') {
                          setFSupplier('Toyota Oficial / Recambios');
                        } else if (!editingItem && b.id === 'Mercedes') {
                          setFSupplier('MB Motors S.A');
                        }
                      }}
                      className={`min-h-11 rounded-xl border text-sm font-bold cursor-pointer ${
                        fBrand === b.id
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white border-zinc-300 text-zinc-700'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">{t.colName} *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  placeholder={t.productNamePlaceholder}
                  className="w-full min-h-11 rounded-xl border border-zinc-300 px-3.5 py-2 text-base font-medium focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">{t.colRef}</label>
                  <input
                    type="text"
                    value={fSku}
                    onChange={(e) => setFSku(e.target.value)}
                    placeholder="A 654 180 11 00"
                    className="w-full min-h-11 rounded-xl border border-zinc-300 px-3 py-2 text-sm mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    {t.shelfLabel}
                  </label>
                  <input
                    type="text"
                    value={fShelf}
                    onChange={(e) => setFShelf(e.target.value)}
                    placeholder="FLT-1 / TOY-1"
                    className="w-full min-h-11 rounded-xl border border-zinc-300 px-3 py-2 text-sm mono uppercase font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">{t.qtyLabel}</label>
                  <input
                    type="number"
                    min={0}
                    value={fQty}
                    onChange={(e) => setFQty(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-zinc-300 px-3 py-2 text-base mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    {t.minStockLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fMinQty}
                    onChange={(e) => setFMinQty(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-zinc-300 px-3 py-2 text-base mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    {t.familyField}
                  </label>
                  <select
                    value={fFamily}
                    onChange={(e) => setFFamily(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-medium"
                  >
                    {families.map((fam) => (
                      <option key={fam} value={fam}>
                        {translateFamily(fam, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    {t.supplierField}
                  </label>
                  <select
                    value={fSupplier}
                    onChange={(e) => setFSupplier(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-medium"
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

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="flex-1 min-h-12 rounded-xl border border-zinc-300 text-zinc-700 font-bold text-sm cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={fBusy}
                  className="flex-1 min-h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm cursor-pointer"
                >
                  {fBusy ? t.saving : editingItem ? t.saveChanges : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= GEAR MODAL: SUPPLIERS & AI KEYS ================= */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-zinc-50 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-zinc-200">
            <div className="px-5 py-4 bg-white border-b border-zinc-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-extrabold text-base text-zinc-900">
                <Settings className="h-5 w-5 text-blue-600" />
                <span>{t.suppliersTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="h-10 w-10 rounded-xl hover:bg-zinc-100 flex items-center justify-center text-zinc-500 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto">
              <SuppliersPanel
                lang={lang}
                suppliers={suppliers}
                meta={meta}
                onSelectSupplier={(supName) => {
                  setSearch(supName);
                  setSettingsOpen(false);
                  setActiveTab('stock');
                }}
                onChanged={loadData}
              />
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-zinc-900 text-white text-sm font-bold px-4 py-3 rounded-xl shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
