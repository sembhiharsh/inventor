import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import type { Item, MetaInfo, ScanResult, Supplier } from '../types';
import { api } from '../api';

interface ScanModalProps {
  open: boolean;
  meta: MetaInfo | null;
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
  const [message, setMessage] = useState('');

  // Editable fields for BOTH new and existing scanned parts
  const [refCode, setRefCode] = useState('');
  const [productName, setProductName] = useState('');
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
      setMessage('');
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
      setSupplier(existing.supplier || res.supplier || 'MB Motors S.A');
      setShelf(existing.shelf || shelf || 'MB-1');
      setQtyInput(String(res.quantity || 1));
      setQtyMode('add');
      setNotes(existing.notes || '');
    } else {
      setRefCode(res.reference || '');
      setProductName(res.product_name || '');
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
    setMessage('');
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
    setMessage('');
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
            'Could not read barcode directly and no AI key is set yet. Add a free Gemini API key in Suppliers & AI so AI can read any printed label photo.'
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
      setMessage(`Used 1 of "${updated.name}" → remaining: ${updated.quantity} ${updated.unit}`);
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
          supplier: supplier.trim(),
          shelf: shelf.trim().toUpperCase(),
          quantity: finalQty,
          notes: notes.trim(),
        });
        await onSaved();
        setMessage(
          `Saved "${updated.name}" — Qty is now ${updated.quantity} ${updated.unit} (Shelf ${updated.shelf || '-'})`
        );
      } else {
        const created = await api.createItem({
          name: productName.trim(),
          sku: refCode.trim(),
          barcode: result?.compactCode || refCode.trim(),
          supplier: supplier.trim(),
          shelf: shelf.trim().toUpperCase(),
          quantity: enteredNum,
          min_quantity: 1,
          unit: 'pcs',
          notes: notes.trim(),
        });
        await onSaved();
        setMessage(
          `Added "${created.name}" (${created.quantity} ${created.unit}) to Shelf ${created.shelf || '-'}`
        );
      }

      // Reset for next scan while keeping Shelf & Supplier ready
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
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-gray-300 rounded-md w-full max-w-xl shadow-lg my-auto max-h-[92vh] flex flex-col">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base text-gray-900">
              Scan Code & Add Parts
            </h2>
            <p className="text-xs text-gray-500">
              Scan barcode or take a label photo, set how many you have, and rename if needed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-500 hover:text-gray-800 text-sm px-2 py-1 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {meta && !meta.aiConfigured && (
            <div className="bg-blue-50 border border-blue-200 rounded p-2.5 text-xs text-blue-900 flex items-center justify-between gap-2">
              <span>Add a free Gemini API key so AI reads printed Mercedes labels from photos.</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="underline font-semibold shrink-0 cursor-pointer"
              >
                Add AI Key
              </button>
            </div>
          )}

          {/* Photo upload / Camera button */}
          <label className="block w-full text-center px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium cursor-pointer">
            {busy ? 'Reading label...' : 'Take Photo of Box / Barcode (AI + Barcode)'}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelected}
              disabled={busy}
              className="hidden"
            />
          </label>

          {/* USB scanner / manual OEM code */}
          <form onSubmit={handleManualLookup} className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Scan with USB scanner or type code (e.g. A2058850123)"
              className="flex-1 border border-gray-300 rounded px-3 py-1.5 text-sm font-mono"
            />
            <button
              type="submit"
              disabled={busy || !codeInput.trim()}
              className="px-3.5 py-1.5 border border-gray-300 bg-gray-50 hover:bg-gray-100 rounded text-sm font-medium cursor-pointer"
            >
              Check
            </button>
          </form>

          <div id="hidden-barcode-decoder" className="hidden" />

          {previewImg && (
            <div className="flex items-center gap-3 bg-gray-50 border border-gray-200 rounded p-2">
              <img
                src={previewImg}
                alt="Scanned label"
                className="h-14 w-14 object-cover rounded border"
              />
              <div className="text-xs text-gray-600">
                {result?.aiUsed ? `Detected by AI (${result.aiProvider})` : 'Photo scanned'}
                {refCode && (
                  <div className="font-mono font-semibold text-gray-900 mt-0.5">
                    Ref: {refCode}
                  </div>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded p-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {message && (
            <div className="bg-green-50 border border-green-300 rounded p-2.5 text-xs text-green-800 font-medium">
              {message}
            </div>
          )}

          {/* Unified Editable Form (works for BOTH existing items and brand-new items!) */}
          {result && (
            <form
              onSubmit={handleSaveScanned}
              className={`border rounded p-3.5 space-y-3 ${
                matchedItem
                  ? 'bg-green-50 border-green-400'
                  : 'bg-gray-50 border-gray-300'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {matchedItem ? (
                  <div className="text-xs font-bold text-green-900">
                    ALREADY IN STOCK — Current Qty: {matchedItem.quantity} {matchedItem.unit} (Shelf{' '}
                    {matchedItem.shelf || '-'})
                  </div>
                ) : (
                  <div className="text-xs font-bold text-gray-800 uppercase">
                    New Part — Confirm name & how many
                  </div>
                )}

                {refCode && (
                  <a
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      (result.isMercedes ? 'Mercedes ' : '') + refCode
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-blue-700 underline"
                  >
                    Google ref
                  </a>
                )}
              </div>

              {/* Editable Product Name (Rename anytime if AI/existing name is wrong) */}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Product Name * (edit to rename if incorrect)
                </label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Type or fix the product name..."
                  className="w-full border border-gray-300 bg-white rounded px-2.5 py-1.5 text-sm font-medium"
                />
              </div>

              {/* Reference & Shelf */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Reference / Code
                  </label>
                  <input
                    type="text"
                    value={refCode}
                    onChange={(e) => setRefCode(e.target.value)}
                    className="w-full border border-gray-300 bg-white rounded px-2.5 py-1.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Shelf / Bin
                  </label>
                  <input
                    type="text"
                    value={shelf}
                    onChange={(e) => setShelf(e.target.value)}
                    placeholder="e.g. MB-1"
                    className="w-full border border-gray-300 bg-white rounded px-2.5 py-1.5 text-sm uppercase"
                  />
                </div>
              </div>

              {/* Quantity & Supplier */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-gray-700">
                      {matchedItem
                        ? qtyMode === 'add'
                          ? 'How many to add'
                          : 'Set exact total'
                        : 'How many are there (Qty)'}
                    </label>
                    {matchedItem && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextMode = qtyMode === 'add' ? 'set' : 'add';
                          setQtyMode(nextMode);
                          setQtyInput(nextMode === 'set' ? String(matchedItem.quantity) : '1');
                        }}
                        className="text-[11px] text-blue-700 underline cursor-pointer"
                      >
                        {qtyMode === 'add' ? 'Set exact total instead' : 'Add to stock instead'}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      value={qtyInput}
                      onChange={(e) => setQtyInput(e.target.value)}
                      className="w-24 border border-gray-300 bg-white rounded px-2.5 py-1.5 text-sm font-mono font-semibold"
                    />
                    {matchedItem && (
                      <span className="text-xs text-gray-700">
                        → New total: <strong>{previewNewTotal}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Supplier</label>
                  <select
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    className="w-full border border-gray-300 bg-white rounded px-2.5 py-1.5 text-sm"
                  >
                    <option value="">-- Select Supplier --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/10">
                {matchedItem ? (
                  <button
                    type="button"
                    disabled={busy || matchedItem.quantity <= 0}
                    onClick={handleTakeOneOut}
                    className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-100 rounded text-xs font-medium text-gray-800 cursor-pointer"
                  >
                    -1 Used
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium cursor-pointer"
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
        </div>
      </div>
    </div>
  );
}
