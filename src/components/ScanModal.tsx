import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  X,
  Camera,
  ScanBarcode,
  CheckCircle2,
  Sparkles,
  ExternalLink,
  Search,
} from 'lucide-react';
import type { Item, MetaInfo, ScanResult, Supplier } from '../types';
import { api } from '../api';

interface ScanModalProps {
  open: boolean;
  meta: MetaInfo | null;
  families: string[];
  suppliers: Supplier[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onOpenSettings: () => void;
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
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({ base64: dataUrl, mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ScanModal({
  open,
  meta,
  families,
  suppliers,
  onClose,
  onSaved,
  onOpenSettings,
}: ScanModalProps) {
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [matchedItem, setMatchedItem] = useState<Item | null>(null);
  const [previewImg, setPreviewImg] = useState('');
  const [error, setError] = useState('');
  const [sessionHistory, setSessionHistory] = useState<string[]>([]);

  // Editable fields for BOTH new and existing scanned parts
  const [refCode, setRefCode] = useState('');
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState('Filters');
  const [supplier, setSupplier] = useState('MB Motors S.A');
  const [shelf, setShelf] = useState('MB-1');
  const [qtyInput, setQtyInput] = useState('1');
  const [qtyMode, setQtyMode] = useState<'add' | 'set'>('add');
  const [notes, setNotes] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setResult(null);
      setMatchedItem(null);
      setPreviewImg('');
      setError('');
      setCodeInput('');
    } else {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open]);

  if (!open) return null;

  function applyScanResult(res: ScanResult) {
    setResult(res);
    const existing = res.exactMatches?.[0] || null;
    setMatchedItem(existing);

    if (existing) {
      setRefCode(existing.sku || res.reference || '');
      setProductName(existing.name || '');
      setCategory(existing.category || res.category || 'General');
      setSupplier(existing.supplier || res.supplier || 'MB Motors S.A');
      setShelf(existing.shelf || shelf || 'MB-1');
      setQtyInput(String(res.quantity || 1));
      setQtyMode('add');
      setNotes(existing.notes || '');
    } else {
      setRefCode(res.reference || '');
      setProductName(res.product_name || '');
      if (res.category) setCategory(res.category);
      if (res.supplier) setSupplier(res.supplier);
      setQtyInput(String(res.quantity || 1));
      setQtyMode('set');
      setNotes(res.notes || '');
    }
  }

  async function handleManualLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.lookupBarcode(codeInput.trim());
      applyScanResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    setResult(null);
    setMatchedItem(null);

    try {
      let detectedBarcode = '';
      try {
        const decoder = new Html5Qrcode('hidden-barcode-decoder');
        detectedBarcode = await decoder.scanFile(file, false);
        decoder.clear();
      } catch {
        // AI vision reads the printed label text when barcode is too small/glossy
      }

      const { base64, mimeType } = await resizePhotoToBase64(file);
      setPreviewImg(base64);

      const res = await api.scanLabelWithAi({
        imageBase64: base64,
        mimeType,
        detectedBarcode,
      });

      if (res.reference) setCodeInput(res.reference);
      applyScanResult(res);

      if (!res.aiUsed && !detectedBarcode) {
        if (res.needsApiKey) {
          setError(
            'Could not read barcode directly and no AI key is set yet. Click "Enable AI" above to read any printed Mercedes label photo.'
          );
        } else if (res.aiError) {
          setError(res.aiError);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan photo.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function handleTakeOneOut() {
    if (!matchedItem) return;
    setBusy(true);
    setError('');
    try {
      const nextQty = Math.max(0, matchedItem.quantity - 1);
      const updated = await api.updateItem(matchedItem.id, {
        name: productName.trim() || matchedItem.name,
        sku: refCode.trim(),
        supplier: supplier.trim(),
        shelf: shelf.trim().toUpperCase(),
        quantity: nextQty,
        notes: notes.trim(),
      });
      await onSaved();
      setMatchedItem(updated);
      setSessionHistory((prev) =>
        [`Used 1 × ${updated.name} (left: ${updated.quantity})`, ...prev].slice(0, 6)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveScanned(e: React.FormEvent) {
    e.preventDefault();
    if (!productName.trim()) {
      setError('Enter a product name.');
      return;
    }

    const enteredNum = Math.max(0, Number(qtyInput) || 0);
    setBusy(true);
    setError('');
    try {
      if (matchedItem) {
        const finalQty =
          qtyMode === 'add' ? matchedItem.quantity + enteredNum : enteredNum;
        const updated = await api.updateItem(matchedItem.id, {
          name: productName.trim(),
          sku: refCode.trim(),
          barcode: result?.compactCode || matchedItem.barcode || refCode.trim(),
          category: category.trim() || 'General',
          supplier: supplier.trim(),
          shelf: shelf.trim().toUpperCase(),
          quantity: finalQty,
          notes: notes.trim(),
        });
        await onSaved();
        setSessionHistory((prev) =>
          [`${updated.name} → ${updated.quantity} ${updated.unit} (${updated.shelf || '-'})`, ...prev].slice(0, 6)
        );
      } else {
        const created = await api.createItem({
          name: productName.trim(),
          sku: refCode.trim(),
          barcode: result?.compactCode || refCode.trim(),
          category: category.trim() || 'General',
          supplier: supplier.trim(),
          shelf: shelf.trim().toUpperCase(),
          quantity: enteredNum,
          min_quantity: 1,
          unit: 'pcs',
          notes: notes.trim(),
        });
        await onSaved();
        setSessionHistory((prev) =>
          [`+${created.quantity} ${created.name} (${created.shelf || '-'})`, ...prev].slice(0, 6)
        );
      }

      setResult(null);
      setMatchedItem(null);
      setPreviewImg('');
      setCodeInput('');
      setQtyInput('1');
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save item.');
    } finally {
      setBusy(false);
    }
  }

  const enteredQtyNum = Math.max(0, Number(qtyInput) || 0);
  const previewNewTotal = matchedItem
    ? qtyMode === 'add'
      ? matchedItem.quantity + enteredQtyNum
      : enteredQtyNum
    : enteredQtyNum;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl shadow-xl my-auto max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <ScanBarcode className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-slate-900">Scan Code & Add Parts</h2>
              <p className="text-xs text-slate-500">
                Scan box label or barcode, set how many, and rename if needed.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {meta?.aiConfigured ? (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-200">
                <Sparkles className="h-3 w-3" /> AI Ready
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold cursor-pointer"
              >
                <Sparkles className="h-3 w-3" /> Enable AI
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Step 1: Photo or Scanner Input */}
          <div className="space-y-2.5">
            <label className="flex items-center justify-center gap-2.5 w-full px-4 py-3.5 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/60 hover:bg-blue-50 text-blue-700 font-semibold text-sm cursor-pointer transition-colors">
              <Camera className="h-5 w-5" />
              <span>{busy ? 'Reading label...' : 'Take Photo of Box / Barcode Label'}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoSelected}
                disabled={busy}
                className="hidden"
              />
            </label>

            <form onSubmit={handleManualLookup} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="Or scan with USB scanner / type OEM ref (e.g. A2058850123)"
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !codeInput.trim()}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-medium cursor-pointer"
              >
                Check
              </button>
            </form>
          </div>

          <div id="hidden-barcode-decoder" className="hidden" />

          {previewImg && (
            <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              <img
                src={previewImg}
                alt="Scanned label"
                className="h-14 w-14 object-cover rounded-md border border-slate-200"
              />
              <div className="text-xs text-slate-600 min-w-0">
                <div className="font-medium text-slate-800">
                  {result?.aiUsed ? `Read by AI (${result.aiProvider})` : 'Label photo loaded'}
                </div>
                {refCode && <div className="mono text-slate-500 mt-0.5 truncate">Ref: {refCode}</div>}
              </div>
            </div>
          )}

          {error && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Step 2: Editable Form for Both Existing & New Parts */}
          {result && (
            <form
              onSubmit={handleSaveScanned}
              className={`rounded-xl border p-4 space-y-3.5 ${
                matchedItem
                  ? 'bg-emerald-50/60 border-emerald-300'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {matchedItem ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Already in stock: {matchedItem.quantity} {matchedItem.unit} (Shelf{' '}
                    {matchedItem.shelf || '-'})
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-slate-700">
                    New part — verify name & quantity
                  </span>
                )}

                {refCode && (
                  <a
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      (result.isMercedes ? 'Mercedes ' : '') + refCode
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline font-medium"
                  >
                    Google ref <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Product Name * <span className="text-slate-400 font-normal">(edit to rename)</span>
                </label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Enter or fix the product name..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Reference / Code
                  </label>
                  <input
                    type="text"
                    value={refCode}
                    onChange={(e) => setRefCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Family</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:outline-none focus:border-blue-600"
                  >
                    {families.map((fam) => (
                      <option key={fam} value={fam}>
                        {fam}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Shelf / Bin
                  </label>
                  <input
                    type="text"
                    value={shelf}
                    onChange={(e) => setShelf(e.target.value)}
                    placeholder="e.g. FLT-1"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm mono uppercase focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">
                      {matchedItem
                        ? qtyMode === 'add'
                          ? 'How many to add'
                          : 'Set exact total'
                        : 'How many (Qty)'}
                    </label>
                    {matchedItem && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextMode = qtyMode === 'add' ? 'set' : 'add';
                          setQtyMode(nextMode);
                          setQtyInput(nextMode === 'set' ? String(matchedItem.quantity) : '1');
                        }}
                        className="text-[11px] text-blue-700 hover:underline font-medium cursor-pointer"
                      >
                        {qtyMode === 'add' ? 'Set exact' : 'Add to stock'}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="number"
                      min={0}
                      value={qtyInput}
                      onChange={(e) => setQtyInput(e.target.value)}
                      className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm mono font-bold focus:outline-none focus:border-blue-600"
                    />
                    {matchedItem && (
                      <span className="text-xs text-slate-600">
                        New total: <strong className="mono text-slate-900">{previewNewTotal}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
                  <select
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
                  >
                    <option value="">-- Select Supplier --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.is_mercedes ? '★ ' : ''}
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/10">
                {matchedItem ? (
                  <button
                    type="button"
                    disabled={busy || matchedItem.quantity <= 0}
                    onClick={handleTakeOneOut}
                    className="px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    −1 Used
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer shadow-xs"
                >
                  {busy
                    ? 'Saving...'
                    : matchedItem
                      ? qtyMode === 'add'
                        ? `Add +${enteredQtyNum} & Save`
                        : `Set Qty to ${enteredQtyNum} & Save`
                      : `Add Part (Qty: ${enteredQtyNum})`}
                </button>
              </div>
            </form>
          )}

          {/* Session Saved Pills */}
          {sessionHistory.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Saved this session ({sessionHistory.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sessionHistory.map((entry, idx) => (
                  <span
                    key={`${entry}-${idx}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium"
                  >
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    {entry}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
