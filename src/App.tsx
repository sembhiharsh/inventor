import { useCallback, useEffect, useMemo, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  FileText,
  Search,
  ScanBarcode,
  Building2,
  AlertTriangle,
  Download,
  RefreshCw,
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Plus,
  Camera,
  Sparkles,
  Filter,
  Droplets,
  CircleDot,
  Info,
  Package,
} from 'lucide-react';
import { api } from './api';
import type { Item, MetaInfo, Supplier } from './types';
import { STRINGS, translateFamily, type Lang } from './i18n';
import { ScanPanel } from './components/ScanPanel';
import { SuppliersPanel } from './components/SuppliersPanel';

type ErpTab = 'form' | 'locate' | 'scan' | 'low' | 'suppliers';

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

  const [activeTab, setActiveTab] = useState<ErpTab>('locate');
  const [items, setItems] = useState<Item[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // Locate Grid Filters
  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState('all');
  const [supplierFilter, setSupplierFilter] = useState('all');

  // Active Record in "Formularios" tab (exact ERP record editor)
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Filters');
  const [supplier, setSupplier] = useState('MB Motors S.A');
  const [shelf, setShelf] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [minQty, setMinQty] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [unitCost, setUnitCost] = useState('0');
  const [aliases, setAliases] = useState('');
  const [notes, setNotes] = useState('');

  const [formDuplicates, setFormDuplicates] = useState<Item[]>([]);
  const [formBusy, setFormBusy] = useState(false);
  const [statusBar, setStatusBar] = useState('');

  const notify = useCallback((msg: string) => {
    setStatusBar(msg);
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

  function loadItemIntoForm(item: Item) {
    setSelectedId(item.id);
    setSku(item.sku || '');
    setBarcode(item.barcode || item.sku || '');
    setName(item.name || '');
    setCategory(item.category || 'General');
    setSupplier(item.supplier || '');
    setShelf(item.shelf || '');
    setQuantity(String(item.quantity));
    setMinQty(String(item.min_quantity));
    setUnit(item.unit || 'pcs');
    setUnitCost(String(item.unit_cost || 0));
    setAliases(item.aliases || '');
    setNotes(item.notes || '');
    setFormDuplicates([]);
    setActiveTab('form');
  }

  function clearForm() {
    setSelectedId(null);
    setSku('');
    setBarcode('');
    setName('');
    setCategory('Filters');
    setSupplier('MB Motors S.A');
    setShelf('');
    setQuantity('1');
    setMinQty('1');
    setUnit('pcs');
    setUnitCost('0');
    setAliases('');
    setNotes('');
    setFormDuplicates([]);
    setActiveTab('form');
    notify(lang === 'es' ? 'Formulario listo para nuevo artículo' : 'Ready for new item');
  }

  // Live duplicate check while typing in Formularios
  useEffect(() => {
    if (activeTab !== 'form') return;
    if (sku.trim().length < 3 && name.trim().length < 3) {
      setFormDuplicates([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .checkDuplicate(name.trim(), sku.trim(), selectedId || undefined)
        .then(setFormDuplicates)
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [activeTab, sku, name, selectedId]);

  const families = useMemo(() => {
    const base = meta?.families && meta.families.length > 0 ? meta.families : DEFAULT_FAMILIES;
    const set = new Set<string>(base);
    for (const i of items) {
      if (i.category) set.add(i.category);
    }
    return Array.from(set);
  }, [meta, items]);

  const familyCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const i of items) {
      const f = i.category || 'General';
      map[f] = (map[f] || 0) + 1;
    }
    return map;
  }, [items]);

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
          .every((w) => hay.includes(w));
      }
      return true;
    });
  }, [items, activeTab, search, familyFilter, supplierFilter]);

  const lowStockCount = useMemo(
    () => items.filter((i) => i.quantity <= i.min_quantity).length,
    [items]
  );

  // Record index for ERP |< < > >| navigation
  const currentIndex = useMemo(
    () => (selectedId ? items.findIndex((i) => i.id === selectedId) : -1),
    [items, selectedId]
  );

  function goToIndex(idx: number) {
    if (items.length === 0) return;
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    loadItemIntoForm(items[clamped]);
  }

  async function handleSaveForm() {
    if (!name.trim()) {
      notify(lang === 'es' ? 'Falta el Nombre del Producto*' : 'Product Name is required*');
      setActiveTab('form');
      return;
    }
    setFormBusy(true);
    try {
      const payload = {
        sku: sku.trim(),
        barcode: (barcode || sku).trim(),
        name: name.trim(),
        category: category.trim() || 'General',
        supplier: supplier.trim(),
        shelf: shelf.trim().toUpperCase(),
        quantity: Math.max(0, Number(quantity) || 0),
        min_quantity: Math.max(0, Number(minQty) || 0),
        unit: unit.trim() || 'pcs',
        unit_cost: Math.max(0, Number(unitCost) || 0),
        aliases: aliases.trim(),
        notes: notes.trim(),
      };
      let saved: Item;
      if (selectedId) {
        saved = await api.updateItem(selectedId, payload);
        notify(`${t.partUpdated}: ${saved.name}`);
      } else {
        saved = await api.createItem(payload);
        setSelectedId(saved.id);
        notify(`${t.partAdded}: ${saved.name}`);
      }
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error');
    } finally {
      setFormBusy(false);
    }
  }

  async function handleDuplicateCurrent() {
    if (!selectedId) return;
    setSelectedId(null);
    setSku('');
    setBarcode('');
    setName(`${name} (Copia)`);
    notify(lang === 'es' ? 'Artículo duplicado — edita y pulsa Guardar' : 'Duplicated — edit & Save');
  }

  async function handleDeleteCurrent() {
    if (!selectedId) return;
    if (!window.confirm(`${t.confirmDelete} ("${name}")`)) return;
    await api.deleteItem(selectedId);
    await loadData();
    clearForm();
    notify(`${t.deleted}: ${name}`);
  }

  async function handleAiLookupInForm() {
    const code = (sku || barcode).trim();
    if (!code) {
      notify(lang === 'es' ? 'Escribe una referencia primero' : 'Enter a reference first');
      return;
    }
    setFormBusy(true);
    notify(lang === 'es' ? 'Buscando referencia y equivalencias en internet...' : 'Searching internet...');
    try {
      const res = await api.lookupBarcode(code, lang);
      if (res.reference) setSku(res.reference);
      if (res.product_name) setName(res.product_name);
      if (res.category) setCategory(res.category);
      if (res.supplier) setSupplier(res.supplier);
      if (res.cross_refs && res.cross_refs.length > 0) setAliases(res.cross_refs.join(', '));
      if (res.notes && !notes) setNotes(res.notes);

      const matches = [...(res.exactMatches || []), ...(res.equivalentMatches || [])];
      if (matches.length > 0 && !selectedId) {
        setFormDuplicates(matches);
        notify(`¡Atención! Ya existe en stock: ${matches[0].name} (${matches[0].quantity} ${matches[0].unit})`);
      } else {
        notify(`${res.aiProvider || 'Web'}: ${res.product_name || res.reference}`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lookup error');
    } finally {
      setFormBusy(false);
    }
  }

  async function handlePhotoScanInForm(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormBusy(true);
    notify(lang === 'es' ? 'Leyendo foto con IA...' : 'Reading label photo with AI...');
    try {
      let detectedBarcode = '';
      try {
        const decoder = new Html5Qrcode('erp-form-photo-decoder');
        detectedBarcode = await decoder.scanFile(file, false);
        decoder.clear();
      } catch {
        // Vision AI fallback
      }
      const { base64, mimeType } = await resizePhotoToBase64(file);
      const res = await api.scanLabelWithAi({ imageBase64: base64, mimeType, detectedBarcode, lang });
      if (res.reference) {
        setSku(res.reference);
        setBarcode(res.compactCode || res.reference);
      }
      if (res.product_name) setName(res.product_name);
      if (res.category) setCategory(res.category);
      if (res.supplier) setSupplier(res.supplier);
      if (res.cross_refs && res.cross_refs.length > 0) setAliases(res.cross_refs.join(', '));
      if (res.quantity) setQuantity(String(res.quantity));
      if (res.notes && !notes) setNotes(res.notes);

      const matches = [...(res.exactMatches || []), ...(res.equivalentMatches || [])];
      if (matches.length > 0 && !selectedId) {
        setFormDuplicates(matches);
        notify(`¡Ya existe en stock! ${matches[0].name} [${matches[0].shelf || '-'}]`);
      } else {
        notify(`${res.aiProvider || 'Escaneado'}: ${res.product_name || res.reference}`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Photo scan error');
    } finally {
      setFormBusy(false);
      e.target.value = '';
    }
  }

  async function handleQuickGridQty(item: Item, delta: number) {
    const updated = await api.adjustItem(item.id, delta);
    await loadData();
    notify(`${updated.name} → ${updated.quantity} ${updated.unit}`);
  }

  function handleExportCsv() {
    const headers = [
      'Referencia',
      'Producto',
      'Familia',
      'Proveedor',
      'Estanteria',
      'Stock',
      'Minimo',
      'Unidad',
      'Equivalencias',
      'Notas',
    ];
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
    a.download = `almacen-taller-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`${t.exportedCsv} (${filteredItems.length})`);
  }

  const formQtyNum = Number(quantity) || 0;
  const formMinNum = Number(minQty) || 0;
  const formStockStatus =
    formQtyNum <= 0
      ? { label: t.outOfStock.toUpperCase(), cls: 'bg-red-600 text-white' }
      : formQtyNum <= formMinNum
        ? { label: t.lowStock.toUpperCase(), cls: 'bg-amber-500 text-white' }
        : { label: t.inStock.toUpperCase(), cls: 'bg-green-700 text-white' };

  const hasSampleItems = useMemo(() => items.some((i) => i.is_sample === 1), [items]);

  return (
    <div className="min-h-screen flex flex-col bg-[#dce6f2] select-none">
      {/* 1. Classic Dark Charcoal Top Menu Bar + Colored Quick Action Squares */}
      <header className="bg-[#3b3f44] text-white h-10 px-2 flex items-center justify-between gap-2 border-b border-[#232629] shrink-0">
        <div className="flex items-center gap-0.5 overflow-x-auto">
          <span className="font-bold text-xs px-2.5 py-1 bg-[#2b2f33] border border-[#52575d] mr-1 tracking-wide shrink-0">
            ALMACÉN TALLER
          </span>
          <button
            type="button"
            onClick={() => setActiveTab('locate')}
            className={`px-2.5 py-1 text-xs hover:bg-[#4f555c] cursor-pointer shrink-0 ${
              activeTab === 'locate' ? 'bg-[#4f555c] font-semibold' : ''
            }`}
          >
            {t.menuWarehouse} ▾
          </button>
          <button
            type="button"
            onClick={clearForm}
            className={`px-2.5 py-1 text-xs hover:bg-[#4f555c] cursor-pointer shrink-0 ${
              activeTab === 'form' ? 'bg-[#4f555c] font-semibold' : ''
            }`}
          >
            {t.tabForm} ▾
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scan')}
            className={`px-2.5 py-1 text-xs hover:bg-[#4f555c] cursor-pointer shrink-0 ${
              activeTab === 'scan' ? 'bg-[#4f555c] font-semibold' : ''
            }`}
          >
            {t.tabScanner} ▾
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            className={`px-2.5 py-1 text-xs hover:bg-[#4f555c] cursor-pointer shrink-0 ${
              activeTab === 'suppliers' ? 'bg-[#4f555c] font-semibold' : ''
            }`}
          >
            {t.menuSuppliers} ▾
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('low')}
            className={`px-2.5 py-1 text-xs hover:bg-[#4f555c] cursor-pointer shrink-0 ${
              activeTab === 'low' ? 'bg-[#4f555c] font-semibold' : ''
            }`}
          >
            {t.menuReports} ({lowStockCount}) ▾
          </button>
        </div>

        {/* Right Square Action Buttons (Matching ERP Screenshot) + ES/CA/EN */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="inline-flex border border-[#5a6068] bg-[#2a2d31] text-[11px] font-bold mr-1">
            {(['es', 'ca', 'en'] as Lang[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => changeLang(code)}
                className={`px-1.5 py-0.5 uppercase cursor-pointer ${
                  lang === code ? 'bg-[#1b75d0] text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              loadData();
              notify('Actualizado');
            }}
            title="Refrescar"
            className="w-7 h-7 bg-[#e65100] hover:bg-[#f57c00] flex items-center justify-center rounded-xs cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-white" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            title={meta?.aiConfigured ? `IA Activa: ${meta.aiProvider}` : 'Configurar IA'}
            className="w-7 h-7 bg-[#2e7d32] hover:bg-[#388e3c] flex items-center justify-center rounded-xs cursor-pointer"
          >
            <Info className="h-3.5 w-3.5 text-white" />
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            title={t.btnExport}
            className="w-7 h-7 bg-[#00897b] hover:bg-[#009688] flex items-center justify-center rounded-xs cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-white" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scan')}
            title={t.tabScanner}
            className="w-7 h-7 bg-[#0288d1] hover:bg-[#039be5] flex items-center justify-center rounded-xs cursor-pointer"
          >
            <ScanBarcode className="h-3.5 w-3.5 text-white" />
          </button>
          <button
            type="button"
            onClick={clearForm}
            title={t.addPart}
            className="w-7 h-7 bg-[#1565c0] hover:bg-[#1976d2] flex items-center justify-center rounded-xs cursor-pointer"
          >
            <Plus className="h-4 w-4 text-white" />
          </button>
        </div>
      </header>

      {/* Main Shell: Left Color-Coded Icon Rail + Main ERP Blue Window */}
      <div className="flex flex-1 min-h-0">
        {/* 2. Left Vertical Icon Rail (Blue / Green / Orange blocks just like screenshot) */}
        <aside className="w-10 bg-[#eef3f8] border-r border-[#9db4ce] py-1.5 flex flex-col items-center gap-1 shrink-0">
          {/* Blue group: Core Inventory */}
          <button
            type="button"
            onClick={() => setActiveTab('locate')}
            title={t.tabLocate}
            className={`w-8 h-8 rounded-xs flex items-center justify-center text-white cursor-pointer ${
              activeTab === 'locate'
                ? 'bg-[#0d47a1] ring-2 ring-amber-400'
                : 'bg-[#1976d2] hover:bg-[#1e88e5]'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            title={t.tabForm}
            className={`w-8 h-8 rounded-xs flex items-center justify-center text-white cursor-pointer ${
              activeTab === 'form'
                ? 'bg-[#0d47a1] ring-2 ring-amber-400'
                : 'bg-[#1976d2] hover:bg-[#1e88e5]'
            }`}
          >
            <FileText className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scan')}
            title={t.tabScanner}
            className={`w-8 h-8 rounded-xs flex items-center justify-center text-white cursor-pointer ${
              activeTab === 'scan'
                ? 'bg-[#0d47a1] ring-2 ring-amber-400'
                : 'bg-[#0288d1] hover:bg-[#039be5]'
            }`}
          >
            <ScanBarcode className="h-4 w-4" />
          </button>

          {/* Green group: Families & Suppliers */}
          <div className="w-6 border-t border-[#b8cbe0] my-0.5" />
          <button
            type="button"
            onClick={() => {
              setFamilyFilter(familyFilter === 'Filters' ? 'all' : 'Filters');
              setActiveTab('locate');
            }}
            title={translateFamily('Filters', lang)}
            className={`w-8 h-8 rounded-xs flex items-center justify-center text-white cursor-pointer ${
              familyFilter === 'Filters' ? 'bg-[#1b5e20] ring-2 ring-amber-400' : 'bg-[#2e7d32] hover:bg-[#388e3c]'
            }`}
          >
            <Filter className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFamilyFilter(familyFilter === 'Oils & Fluids' ? 'all' : 'Oils & Fluids');
              setActiveTab('locate');
            }}
            title={translateFamily('Oils & Fluids', lang)}
            className={`w-8 h-8 rounded-xs flex items-center justify-center text-white cursor-pointer ${
              familyFilter === 'Oils & Fluids'
                ? 'bg-[#1b5e20] ring-2 ring-amber-400'
                : 'bg-[#2e7d32] hover:bg-[#388e3c]'
            }`}
          >
            <Droplets className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFamilyFilter(familyFilter === 'Tires' ? 'all' : 'Tires');
              setActiveTab('locate');
            }}
            title={translateFamily('Tires', lang)}
            className={`w-8 h-8 rounded-xs flex items-center justify-center text-white cursor-pointer ${
              familyFilter === 'Tires' ? 'bg-[#1b5e20] ring-2 ring-amber-400' : 'bg-[#2e7d32] hover:bg-[#388e3c]'
            }`}
          >
            <CircleDot className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            title={t.tabSuppliers}
            className={`w-8 h-8 rounded-xs flex items-center justify-center text-white cursor-pointer ${
              activeTab === 'suppliers'
                ? 'bg-[#1b5e20] ring-2 ring-amber-400'
                : 'bg-[#2e7d32] hover:bg-[#388e3c]'
            }`}
          >
            <Building2 className="h-4 w-4" />
          </button>

          {/* Orange group: Low Stock & New */}
          <div className="w-6 border-t border-[#b8cbe0] my-0.5" />
          <button
            type="button"
            onClick={() => setActiveTab('low')}
            title={`${t.tabLowStock} (${lowStockCount})`}
            className={`w-8 h-8 rounded-xs flex items-center justify-center text-white cursor-pointer ${
              activeTab === 'low' ? 'bg-[#bf360c] ring-2 ring-amber-300' : 'bg-[#e65100] hover:bg-[#f57c00]'
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={clearForm}
            title={t.btnClear}
            className="w-8 h-8 rounded-xs bg-[#ef6c00] hover:bg-[#fb8c00] flex items-center justify-center text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        </aside>

        {/* 3. Main ERP Window Container */}
        <div className="flex-1 flex flex-col min-w-0 p-1.5">
          <div className="flex-1 flex flex-col border border-[#5a84b5] bg-[#b8cbe0] shadow-xs overflow-hidden">
            {/* Royal-Blue Window Title Bar */}
            <div className="bg-[#1b75d0] text-white px-3 py-1.5 flex items-center justify-between border-b border-[#125ca8]">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Package className="h-4 w-4" />
                <span>{t.windowTitle}</span>
                <span className="text-xs font-normal text-blue-100 ml-1">
                  ({items.length} {t.parts}
                  {selectedId && currentIndex >= 0 ? ` · #${currentIndex + 1}` : ''})
                </span>
              </div>
              <div className="text-[11px] text-blue-100 hidden sm:block mono">
                Wi-Fi: {meta?.networkUrls?.[0] || 'http://localhost:3000'}
              </div>
            </div>

            {/* Classic Blue Action Toolbar (|< < > >| Guardar | Limpiar | Duplicar | Eliminar | Imprimir) */}
            <div className="bg-[#1972cc] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#12559b]">
              <div className="text-xs text-white/95 truncate max-w-md">
                {statusBar || (meta?.aiConfigured ? `IA Activa: ${meta.aiProvider}` : t.appSubtitle)}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {/* Record Navigation */}
                <button
                  type="button"
                  onClick={() => goToIndex(0)}
                  disabled={items.length === 0}
                  title="First"
                  className="erp-nav-btn"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => goToIndex(currentIndex <= 0 ? 0 : currentIndex - 1)}
                  disabled={items.length === 0}
                  title="Previous"
                  className="erp-nav-btn"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => goToIndex(currentIndex < 0 ? 0 : currentIndex + 1)}
                  disabled={items.length === 0}
                  title="Next"
                  className="erp-nav-btn"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => goToIndex(items.length - 1)}
                  disabled={items.length === 0}
                  title="Last"
                  className="erp-nav-btn mr-1"
                >
                  <ChevronsRight className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  disabled={formBusy}
                  onClick={handleSaveForm}
                  className="erp-toolbar-btn"
                >
                  {t.btnSave}
                </button>
                <button type="button" onClick={clearForm} className="erp-toolbar-btn">
                  {t.btnClear}
                </button>
                <button
                  type="button"
                  disabled={!selectedId}
                  onClick={handleDuplicateCurrent}
                  className="erp-toolbar-btn"
                >
                  {t.btnDuplicate}
                </button>
                <button
                  type="button"
                  disabled={!selectedId}
                  onClick={handleDeleteCurrent}
                  className="erp-toolbar-btn"
                >
                  {t.btnDelete}
                </button>
                <button type="button" onClick={handleExportCsv} className="erp-toolbar-btn">
                  {t.btnExport}
                </button>
              </div>
            </div>

            {/* Classic Horizontal Tab Strip (Formularios | Localizar | Escáner IA | Stock Bajo | Proveedores) */}
            <div className="bg-[#c9d9eb] border-b border-[#8ca7c7] px-2 pt-1 flex items-center gap-0.5 overflow-x-auto">
              {(
                [
                  { id: 'form', label: t.tabForm },
                  { id: 'locate', label: `${t.tabLocate} (${items.length})` },
                  { id: 'scan', label: t.tabScanner },
                  { id: 'low', label: `${t.tabLowStock} (${lowStockCount})` },
                  { id: 'suppliers', label: `${t.tabSuppliers} (${suppliers.length})` },
                ] as { id: ErpTab; label: string }[]
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-4 py-1.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer shrink-0 ${
                      active
                        ? 'border-[#5e35b1] text-[#111827] bg-[#b8cbe0]'
                        : 'border-transparent text-[#3d536b] hover:text-[#111827] hover:bg-[#dbe6f2]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Active Tab Body (Classic #b8cbe0 steel-blue ERP surface) */}
            <div className="flex-1 overflow-y-auto bg-[#b8cbe0] select-text">
              {/* TAB 1: FORMULARIOS (Matches Screenshot Field Layout) */}
              {activeTab === 'form' && (
                <div className="space-y-2.5 pb-4">
                  {/* Top Fields Block */}
                  <div className="p-3 space-y-2.5">
                    {formDuplicates.length > 0 && (
                      <div className="bg-amber-50 border border-amber-500 px-3 py-2 text-xs space-y-1">
                        <div className="font-bold text-amber-950">{t.similarExists}</div>
                        {formDuplicates.slice(0, 2).map((d) => (
                          <div key={d.id} className="flex items-center justify-between gap-2">
                            <span>
                              <strong>{d.name}</strong> (<span className="mono">{d.sku || '—'}</span>) —{' '}
                              <strong>
                                {d.quantity} {d.unit}
                              </strong>{' '}
                              [{d.shelf || '-'}]
                            </span>
                            <button
                              type="button"
                              onClick={() => loadItemIntoForm(d)}
                              className="text-blue-800 underline font-semibold cursor-pointer"
                            >
                              {t.editInstead}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Row 1: Código / Referencia + Nombre* + Código Barras */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                      <div className="md:col-span-3">
                        <label className="erp-label">{t.colRef}</label>
                        <div className="flex">
                          <input
                            type="text"
                            value={sku}
                            onChange={(e) => setSku(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !name.trim() && sku.trim()) {
                                e.preventDefault();
                                handleAiLookupInForm();
                              }
                            }}
                            placeholder="A 654 180 11 00"
                            className="erp-input mono font-semibold"
                          />
                          <button
                            type="button"
                            disabled={formBusy}
                            onClick={handleAiLookupInForm}
                            title={t.findWithAiBtn}
                            className="px-2 bg-[#e8eff7] border border-l-0 border-[#9db4ce] hover:bg-blue-100 text-slate-700 cursor-pointer"
                          >
                            <Search className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="md:col-span-6">
                        <label className="erp-label">{t.colName}*</label>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder={t.productNamePlaceholder}
                          className="erp-input erp-input-required font-semibold"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label className="erp-label">Código Barras / Foto IA</label>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={barcode}
                            onChange={(e) => setBarcode(e.target.value)}
                            placeholder="EAN / OEM"
                            className="erp-input mono"
                          />
                          <label
                            title={t.scanBarcodeBtn}
                            className="px-2 bg-[#1b75d0] hover:bg-[#1565c0] text-white flex items-center justify-center rounded-xs cursor-pointer shrink-0"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={handlePhotoScanInForm}
                              disabled={formBusy}
                              className="hidden"
                            />
                          </label>
                        </div>
                        <div id="erp-form-photo-decoder" className="hidden" />
                      </div>
                    </div>

                    {/* Row 2: Familia + Proveedor + Estantería + Unidad */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                      <div className="md:col-span-3">
                        <label className="erp-label">{t.familyField}</label>
                        <select
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          className="erp-input"
                        >
                          {families.map((fam) => (
                            <option key={fam} value={fam}>
                              {translateFamily(fam, lang)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-5">
                        <label className="erp-label">{t.supplierField}</label>
                        <select
                          value={supplier}
                          onChange={(e) => setSupplier(e.target.value)}
                          className="erp-input"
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

                      <div className="md:col-span-2">
                        <label className="erp-label">{t.shelfLabel}</label>
                        <input
                          type="text"
                          value={shelf}
                          onChange={(e) => setShelf(e.target.value)}
                          placeholder="FLT-1 / TIR-1"
                          className="erp-input mono uppercase font-bold"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="erp-label">{t.unitLabel}</label>
                        <input
                          type="text"
                          value={unit}
                          onChange={(e) => setUnit(e.target.value)}
                          className="erp-input"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Blue Section: Control de Stock y Precios */}
                  <div className="erp-section-bar">{t.secStock}</div>
                  <div className="px-3 grid grid-cols-2 md:grid-cols-12 gap-2.5 items-end">
                    <div className="md:col-span-3">
                      <label className="erp-label">{t.qtyLabel}*</label>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setQuantity(String(Math.max(0, (Number(quantity) || 0) - 1)))}
                          className="erp-toolbar-btn !px-2.5 !h-[27px]"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                          className="erp-input mono font-bold text-center"
                        />
                        <button
                          type="button"
                          onClick={() => setQuantity(String((Number(quantity) || 0) + 1))}
                          className="erp-toolbar-btn !px-2.5 !h-[27px]"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="md:col-span-2">
                      <label className="erp-label">{t.minStockLabel}</label>
                      <input
                        type="number"
                        min={0}
                        value={minQty}
                        onChange={(e) => setMinQty(e.target.value)}
                        className="erp-input mono text-right"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="erp-label">{t.unitCostLabel}</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={unitCost}
                        onChange={(e) => setUnitCost(e.target.value)}
                        className="erp-input mono text-right"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="erp-label">{t.statusLabel}</label>
                      <div
                        className={`h-[27px] flex items-center justify-center text-[11px] font-bold rounded-xs ${formStockStatus.cls}`}
                      >
                        {formStockStatus.label}
                      </div>
                    </div>

                    <div className="col-span-2 md:col-span-3 flex justify-end">
                      <button
                        type="button"
                        disabled={formBusy}
                        onClick={handleSaveForm}
                        className="erp-toolbar-btn erp-toolbar-btn-primary !h-[27px] w-full justify-center"
                      >
                        {formBusy ? t.saving : t.btnSave}
                      </button>
                    </div>
                  </div>

                  {/* Blue Section: Equivalencias y Referencias Cruzadas */}
                  <div className="erp-section-bar">{t.secCrossRefs}</div>
                  <div className="px-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                    <div className="md:col-span-9">
                      <label className="erp-label">{t.crossRefsField}</label>
                      <input
                        type="text"
                        value={aliases}
                        onChange={(e) => setAliases(e.target.value)}
                        placeholder="A 654 180 11 00, F 026 407 268, HU 6020 z, OX 1143D"
                        className="erp-input mono"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <button
                        type="button"
                        disabled={formBusy}
                        onClick={handleAiLookupInForm}
                        className="erp-toolbar-btn erp-toolbar-btn-primary w-full justify-center !h-[27px]"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span className="truncate">{t.findWithAiBtn}</span>
                      </button>
                    </div>
                  </div>

                  {/* Blue Section: Observaciones y Campos de Usuario */}
                  <div className="erp-section-bar">{t.secUserFields}</div>
                  <div className="px-3">
                    <label className="erp-label">{t.tireSpecLabel} / {t.notesLabel}</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t.notesPlaceholder}
                      className="erp-input"
                    />
                  </div>
                </div>
              )}

              {/* TAB 2 & TAB 4: LOCALIZAR (Full Stock Grid) / STOCK BAJO */}
              {(activeTab === 'locate' || activeTab === 'low') && (
                <div className="p-2.5 space-y-2">
                  {/* Search & Filter Row */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                    <div className="md:col-span-5">
                      <label className="erp-label">{t.searchPlaceholder}</label>
                      <div className="flex">
                        <input
                          type="text"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="A205... · HU 6020 z · AdBlue · 225/45 R18 · FLT-1"
                          className="erp-input"
                        />
                        {search && (
                          <button
                            type="button"
                            onClick={() => setSearch('')}
                            className="px-2 bg-white border border-l-0 border-[#9db4ce] text-xs font-bold text-slate-600 cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-3">
                      <label className="erp-label">{t.familyField}</label>
                      <select
                        value={familyFilter}
                        onChange={(e) => setFamilyFilter(e.target.value)}
                        className="erp-input"
                      >
                        <option value="all">
                          {t.all} ({items.length})
                        </option>
                        {families.map((fam) => (
                          <option key={fam} value={fam}>
                            {translateFamily(fam, lang)} ({familyCounts[fam] || 0})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-3">
                      <label className="erp-label">{t.supplierField}</label>
                      <select
                        value={supplierFilter}
                        onChange={(e) => setSupplierFilter(e.target.value)}
                        className="erp-input"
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
                    </div>

                    <div className="md:col-span-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setFamilyFilter('all');
                          setSupplierFilter('all');
                        }}
                        className="erp-toolbar-btn w-full justify-center !h-[27px]"
                      >
                        {t.all}
                      </button>
                    </div>
                  </div>

                  {/* Quick Family Strip */}
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => setFamilyFilter('all')}
                      className={`px-2 py-0.5 text-[11px] font-semibold border rounded-xs cursor-pointer shrink-0 ${
                        familyFilter === 'all'
                          ? 'bg-[#1b75d0] text-white border-[#12559b]'
                          : 'bg-[#e8f0f8] text-[#1a2b3c] border-[#8ca7c7] hover:bg-white'
                      }`}
                    >
                      {t.all} ({items.length})
                    </button>
                    {families
                      .filter((f) => (familyCounts[f] || 0) > 0 || DEFAULT_FAMILIES.slice(0, 8).includes(f))
                      .map((fam) => (
                        <button
                          key={fam}
                          type="button"
                          onClick={() => setFamilyFilter(familyFilter === fam ? 'all' : fam)}
                          className={`px-2 py-0.5 text-[11px] font-semibold border rounded-xs cursor-pointer shrink-0 ${
                            familyFilter === fam
                              ? 'bg-[#1b75d0] text-white border-[#12559b]'
                              : 'bg-[#e8f0f8] text-[#1a2b3c] border-[#8ca7c7] hover:bg-white'
                          }`}
                        >
                          {translateFamily(fam, lang)} ({familyCounts[fam] || 0})
                        </button>
                      ))}
                  </div>

                  {/* Live Check-Before-Buying Banner */}
                  {search.trim() && (
                    <div
                      className={`px-3 py-1.5 border text-xs font-semibold ${
                        filteredItems.some((i) => i.quantity > 0)
                          ? 'bg-green-100 border-green-500 text-green-950'
                          : 'bg-amber-50 border-amber-400 text-amber-950'
                      }`}
                    >
                      {filteredItems.some((i) => i.quantity > 0)
                        ? `✓ ${t.alreadyInStockVerdict} ${filteredItems.length} ${t.checkShelvesBeforeBuying}`
                        : `${t.nothingMatching} "${search.trim()}" ${t.safeToOrder}`}
                    </div>
                  )}

                  {/* Crisp Classic ERP Data Grid */}
                  <div className="bg-white border border-[#8ca7c7] overflow-x-auto">
                    {loading ? (
                      <div className="p-8 text-center text-xs text-slate-500">{t.loading}</div>
                    ) : filteredItems.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-600">{t.noItemsMatch}</div>
                    ) : (
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-[#dce7f4] border-b border-[#8ca7c7] text-[#1a2b3c]">
                          <tr>
                            <th className="px-2.5 py-1.5 border-r border-[#b8cbe0]">{t.colRef}</th>
                            <th className="px-2.5 py-1.5 border-r border-[#b8cbe0]">{t.colName}</th>
                            <th className="px-2.5 py-1.5 border-r border-[#b8cbe0]">{t.colFamily}</th>
                            <th className="px-2.5 py-1.5 border-r border-[#b8cbe0]">{t.colSupplier}</th>
                            <th className="px-2.5 py-1.5 border-r border-[#b8cbe0]">{t.colShelf}</th>
                            <th className="px-2.5 py-1.5 border-r border-[#b8cbe0] text-center">
                              {t.colStock}
                            </th>
                            <th className="px-2.5 py-1.5 text-right">{t.colActions}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {filteredItems.map((item) => {
                            const isOut = item.quantity <= 0;
                            const isLow = item.quantity > 0 && item.quantity <= item.min_quantity;
                            return (
                              <tr
                                key={item.id}
                                onDoubleClick={() => loadItemIntoForm(item)}
                                className={`hover:bg-[#e8f2fc] cursor-pointer ${
                                  selectedId === item.id ? 'bg-[#d4e6fa]' : ''
                                }`}
                              >
                                <td className="px-2.5 py-1.5 border-r border-slate-100 whitespace-nowrap">
                                  <div className="mono font-semibold text-slate-900">
                                    {item.sku || '—'}
                                  </div>
                                  {item.aliases && (
                                    <div className="mono text-[10px] text-slate-500 max-w-40 truncate">
                                      ≈ {item.aliases}
                                    </div>
                                  )}
                                </td>
                                <td
                                  className="px-2.5 py-1.5 border-r border-slate-100"
                                  onClick={() => loadItemIntoForm(item)}
                                >
                                  <div className="font-semibold text-slate-900">{item.name}</div>
                                  {item.notes && (
                                    <div className="text-[11px] text-slate-500 truncate max-w-sm">
                                      {item.notes}
                                    </div>
                                  )}
                                </td>
                                <td className="px-2.5 py-1.5 border-r border-slate-100 whitespace-nowrap">
                                  <span className="px-1.5 py-0.5 bg-[#e8f0f8] border border-[#b8cbe0] text-[#1a2b3c] font-medium rounded-xs">
                                    {translateFamily(item.category || 'General', lang)}
                                  </span>
                                </td>
                                <td className="px-2.5 py-1.5 border-r border-slate-100 whitespace-nowrap text-slate-800">
                                  {item.supplier || '—'}
                                </td>
                                <td className="px-2.5 py-1.5 border-r border-slate-100 whitespace-nowrap mono font-bold text-slate-900">
                                  {item.shelf || '—'}
                                </td>
                                <td className="px-2.5 py-1.5 border-r border-slate-100 whitespace-nowrap">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      disabled={item.quantity <= 0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickGridQty(item, -1);
                                      }}
                                      className="w-6 h-5 border border-[#8ca7c7] bg-[#f3f6fa] hover:bg-white font-bold disabled:opacity-35 cursor-pointer"
                                    >
                                      −
                                    </button>
                                    <span
                                      className={`min-w-16 text-center mono font-bold px-1.5 py-0.5 rounded-xs ${
                                        isOut
                                          ? 'bg-red-100 text-red-800'
                                          : isLow
                                            ? 'bg-amber-100 text-amber-900'
                                            : 'bg-green-100 text-green-900'
                                      }`}
                                    >
                                      {item.quantity} {item.unit}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickGridQty(item, 1);
                                      }}
                                      className="w-6 h-5 border border-[#8ca7c7] bg-[#f3f6fa] hover:bg-white font-bold cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </td>
                                <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      loadItemIntoForm(item);
                                    }}
                                    className="text-blue-700 hover:underline font-semibold cursor-pointer"
                                  >
                                    Abrir
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: ESCÁNER IA / CÓDIGO */}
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

              {/* TAB 5: PROVEEDORES E IA */}
              {activeTab === 'suppliers' && (
                <SuppliersPanel
                  lang={lang}
                  suppliers={suppliers}
                  meta={meta}
                  onSelectSupplier={(supName) => {
                    setSupplierFilter(supName);
                    setActiveTab('locate');
                  }}
                  onChanged={loadData}
                />
              )}
            </div>

            {/* Bottom ERP Status Bar */}
            <div className="bg-[#dce7f4] border-t border-[#8ca7c7] px-3 py-1 text-[11px] text-[#1a2b3c] flex flex-wrap items-center justify-between gap-2">
              <div>
                {t.showing} <strong>{filteredItems.length}</strong> {t.of}{' '}
                <strong>{items.length}</strong> {t.parts} · {t.tabLowStock}:{' '}
                <strong className="text-amber-800">{lowStockCount}</strong>
              </div>
              <div className="flex items-center gap-3">
                {hasSampleItems && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(t.confirmClearSamples)) return;
                      await api.clearSample();
                      await loadData();
                    }}
                    className="text-red-700 hover:underline font-semibold cursor-pointer"
                  >
                    {t.clearSamples}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
