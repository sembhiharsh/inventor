import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, AlertTriangle, Camera, ScanBarcode, CheckCircle2 } from 'lucide-react';
import type { Item, Supplier } from '../types';
import { api } from '../api';
import { STRINGS, translateFamily, type Lang } from '../i18n';

interface ItemFormProps {
  open: boolean;
  lang: Lang;
  item: Item | null;
  initialName?: string;
  families: string[];
  suppliers: Supplier[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onEditExisting: (existing: Item) => void;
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

export function ItemForm({
  open,
  lang,
  item,
  initialName = '',
  families,
  suppliers,
  onClose,
  onSaved,
  onEditExisting,
}: ItemFormProps) {
  const t = STRINGS[lang];
  const [sku, setSku] = useState('');
  const [aliases, setAliases] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Filters');
  const [supplier, setSupplier] = useState('MB Motors S.A');
  const [shelf, setShelf] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [minQty, setMinQty] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [notes, setNotes] = useState('');
  const [duplicates, setDuplicates] = useState<Item[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const qtyInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (item) {
      setSku(item.sku || '');
      setAliases(item.aliases || '');
      setName(item.name || '');
      setCategory(item.category || 'General');
      setSupplier(item.supplier || '');
      setShelf(item.shelf || '');
      setQuantity(String(item.quantity));
      setMinQty(String(item.min_quantity));
      setUnit(item.unit || 'pcs');
      setNotes(item.notes || '');
    } else {
      setSku('');
      setAliases('');
      setName(initialName);
      setCategory('Filters');
      setSupplier('MB Motors S.A');
      setShelf('');
      setQuantity('1');
      setMinQty('1');
      setUnit('pcs');
      setNotes('');
    }
    setDuplicates([]);
    setScanNote('');
    setError('');
  }, [open, item, initialName]);

  useEffect(() => {
    if (!open) return;
    const q = name.trim();
    const s = sku.trim();
    if (q.length < 3 && s.length < 3) {
      setDuplicates([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .checkDuplicate(q, s, item?.id)
        .then(setDuplicates)
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [open, name, sku, item?.id]);

  if (!open) return null;

  async function handleDetectFromCode() {
    if (!sku.trim()) return;
    setScanning(true);
    setScanNote('');
    setError('');
    try {
      const res = await api.lookupBarcode(sku.trim(), lang);
      if (res.reference) setSku(res.reference);
      if (res.cross_refs && res.cross_refs.length > 0) {
        setAliases(res.cross_refs.join(', '));
      }
      const existingList = [...(res.exactMatches || []), ...(res.equivalentMatches || [])];
      if (existingList.length > 0 && !item) {
        setDuplicates(existingList);
        setScanNote(
          `${t.alreadyInStockScan} ${existingList[0].name} (${existingList[0].sku || '—'} · ${existingList[0].quantity} ${existingList[0].unit})`
        );
      } else {
        if (res.product_name) setName(res.product_name);
        if (res.category) setCategory(res.category);
        if (res.supplier) setSupplier(res.supplier);
        if (res.notes && !notes) setNotes(res.notes);
        setScanNote(
          res.aiProvider
            ? `${res.aiProvider}: ${res.product_name || res.reference}`
            : res.product_name || res.reference || 'Checked'
        );
        qtyInputRef.current?.focus();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Detection failed.');
    } finally {
      setScanning(false);
    }
  }

  async function handleScanPhotoInForm(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    setScanNote('');
    setError('');
    try {
      let detectedBarcode = '';
      try {
        const decoder = new Html5Qrcode('form-barcode-decoder');
        detectedBarcode = await decoder.scanFile(file, false);
        decoder.clear();
      } catch {
        // Fallback to AI vision reading printed text
      }

      const { base64, mimeType } = await resizePhotoToBase64(file);
      const res = await api.scanLabelWithAi({
        imageBase64: base64,
        mimeType,
        detectedBarcode,
        lang,
      });

      if (res.reference) setSku(res.reference);
      if (res.cross_refs && res.cross_refs.length > 0) {
        setAliases(res.cross_refs.join(', '));
      }
      if (res.product_name) setName(res.product_name);
      if (res.category) setCategory(res.category);
      if (res.supplier) setSupplier(res.supplier);
      if (res.quantity && res.quantity > 0) setQuantity(String(res.quantity));
      if (res.notes && !notes) setNotes(res.notes);

      const existingList = [...(res.exactMatches || []), ...(res.equivalentMatches || [])];
      if (existingList.length > 0 && !item) {
        setDuplicates(existingList);
        setScanNote(
          `${t.alreadyInStockScan} ${existingList[0].name} (${existingList[0].sku || '—'} · ${existingList[0].quantity} ${existingList[0].unit})`
        );
      } else if (res.aiUsed) {
        setScanNote(`AI (${res.aiProvider}): ${res.reference || res.product_name}`);
        qtyInputRef.current?.focus();
      } else if (detectedBarcode) {
        setScanNote(`Barcode: ${res.reference || detectedBarcode}`);
        qtyInputRef.current?.focus();
      } else if (res.needsApiKey) {
        setError('No barcode found in photo — add a Gemini API key in Suppliers & AI to read printed text.');
      } else if (res.aiError) {
        setError(res.aiError);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed.');
    } finally {
      setScanning(false);
      e.target.value = '';
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a product name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        sku: sku.trim(),
        aliases: aliases.trim(),
        barcode: sku.trim(),
        name: name.trim(),
        category: category.trim() || 'General',
        supplier: supplier.trim(),
        shelf: shelf.trim().toUpperCase(),
        quantity: Number(quantity) || 0,
        min_quantity: Number(minQty) || 0,
        unit: unit.trim() || 'pcs',
        notes: notes.trim(),
      };
      if (item) {
        await api.updateItem(item.id, payload);
      } else {
        await api.createItem(payload);
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl my-auto max-h-[93vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-semibold text-base text-slate-900">
              {item ? t.editPartTitle : t.addPartTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.formSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 overflow-y-auto">
          {/* Built-in Barcode / Photo Scanner right inside Add Part */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-2">
            <label className="flex items-center justify-center gap-2 w-full px-3 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer shadow-xs">
              <Camera className="h-4 w-4" />
              <span>{scanning ? t.scanningLabel : t.scanBarcodeBtn}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleScanPhotoInForm}
                disabled={scanning}
                className="hidden"
              />
            </label>
            <div id="form-barcode-decoder" className="hidden" />
            {scanNote && (
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">{scanNote}</span>
              </div>
            )}
          </div>

          {duplicates.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 text-xs space-y-1.5">
              <div className="font-semibold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                {t.similarExists}
              </div>
              {duplicates.slice(0, 2).map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded px-2.5 py-1.5"
                >
                  <span className="truncate">
                    <strong className="text-slate-900">{d.name}</strong>{' '}
                    <span className="mono text-slate-500">({d.sku || '—'})</span> —{' '}
                    <strong>{d.quantity}</strong> {d.shelf ? `· ${d.shelf}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEditExisting(d)}
                    className="text-blue-700 font-semibold hover:underline shrink-0 cursor-pointer"
                  >
                    {t.editInstead}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Reference / Barcode with quick Detect button (great for USB barcode guns!) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.refLabel}</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !name.trim() && sku.trim()) {
                      e.preventDefault();
                      handleDetectFromCode();
                    }
                  }}
                  placeholder={t.refPlaceholder}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
                <button
                  type="button"
                  disabled={scanning || !sku.trim()}
                  onClick={handleDetectFromCode}
                  title="Auto-detect reference & check stock"
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  <ScanBarcode className="h-3.5 w-3.5" />
                  {t.detectBtn}
                </button>
              </div>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.shelfLabel}
              </label>
              <input
                type="text"
                value={shelf}
                onChange={(e) => setShelf(e.target.value)}
                placeholder={t.shelfPlaceholder}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm mono uppercase focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t.productNameLabel}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.productNamePlaceholder}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.familyField}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-600"
              >
                {families.map((fam) => (
                  <option key={fam} value={fam}>
                    {translateFamily(fam, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.supplierField}
              </label>
              <select
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-600"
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
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.qtyLabel}</label>
              <input
                ref={qtyInputRef}
                type="number"
                min={0}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm mono font-bold focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.minStockLabel}
              </label>
              <input
                type="number"
                min={0}
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.unitLabel}</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'es'
                ? 'Referencias Equivalentes (OEM / Bosch / Mann...)'
                : lang === 'ca'
                  ? 'Referències Equivalents (OEM / Bosch / Mann...)'
                  : 'Equivalent / Cross-References (OEM / Bosch / Mann...)'}
            </label>
            <input
              type="text"
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              placeholder="e.g. A 654 180 11 00, F 026 407 268, HU 6020 z"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs mono focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t.notesLabel}</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t.notesPlaceholder}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
            />
          </div>

          {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-medium cursor-pointer"
            >
              {saving ? t.saving : item ? t.saveChanges : t.addPart}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
