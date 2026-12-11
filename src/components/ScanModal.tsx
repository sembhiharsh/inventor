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
  const [previewImg, setPreviewImg] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Quick-save form fields (Shelf & Supplier stay remembered between scans)
  const [refCode, setRefCode] = useState('');
  const [productName, setProductName] = useState('');
  const [supplier, setSupplier] = useState('MB Motors S.A');
  const [shelf, setShelf] = useState('MB-1');
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setResult(null);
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
    setRefCode(res.reference || '');
    setProductName(res.product_name || '');
    if (res.supplier) setSupplier(res.supplier);
    setQty(String(res.quantity || 1));
    setNotes(res.notes || '');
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

    try {
      // 1. Try local barcode decode first (works offline too)
      let detectedBarcode = '';
      try {
        const decoder = new Html5Qrcode('hidden-barcode-decoder');
        detectedBarcode = await decoder.scanFile(file, false);
        decoder.clear();
      } catch {
        // Many Mercedes labels have small barcodes — AI vision will read the printed text!
      }

      // 2. Resize photo & send to AI Label Reader endpoint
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
            'Could not read barcode directly and no AI key is set yet. Add a free Gemini API key in Suppliers & AI Setup so AI can read any printed label photo.'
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

  async function handleAdjustExisting(item: Item, delta: number) {
    setBusy(true);
    try {
      const updated = await api.adjustItem(item.id, delta);
      await onSaved();
      setMessage(`Updated "${updated.name}" → Qty: ${updated.quantity} ${updated.unit}`);
      setResult((prev) =>
        prev
          ? {
              ...prev,
              exactMatches: prev.exactMatches.map((m) => (m.id === updated.id ? updated : m)),
            }
          : null
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNew(e: React.FormEvent) {
    e.preventDefault();
    if (!productName.trim()) {
      setError('Enter the product name before saving.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.createItem({
        name: productName.trim(),
        sku: refCode.trim(),
        barcode: result?.compactCode || refCode.trim(),
        supplier: supplier.trim(),
        shelf: shelf.trim().toUpperCase(),
        quantity: Number(qty) || 1,
        min_quantity: 1,
        unit: 'pcs',
        notes: notes.trim(),
      });
      await onSaved();
      setMessage(`Saved "${productName.trim()}" (${refCode || 'no ref'}) to Shelf ${shelf.toUpperCase()}`);
      setResult(null);
      setPreviewImg('');
      setCodeInput('');
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save item.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-gray-300 rounded-md w-full max-w-xl shadow-lg my-auto max-h-[92vh] flex flex-col">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base text-gray-900">
              Scan Label / Barcode
            </h2>
            <p className="text-xs text-gray-500">
              {meta?.aiConfigured
                ? `AI Label Reader active (${meta.aiProvider}) — take a photo of any Mercedes box or barcode.`
                : 'Take a photo of a barcode, or add a free Gemini API key so AI reads printed labels too.'}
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
          {/* AI Key notice if not configured */}
          {meta && !meta.aiConfigured && (
            <div className="bg-blue-50 border border-blue-200 rounded p-2.5 text-xs text-blue-900 flex items-center justify-between gap-2">
              <span>Want AI to read printed Mercedes reference labels from photos?</span>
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
          <div className="flex flex-col sm:flex-row gap-2">
            <label className="flex-1 text-center px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium cursor-pointer">
              {busy ? 'Reading label...' : 'Take Photo of Box / Label (AI + Barcode)'}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoSelected}
                disabled={busy}
                className="hidden"
              />
            </label>
          </div>

          {/* Or USB scanner / manual code */}
          <form onSubmit={handleManualLookup} className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Or scan with USB scanner / type OEM ref (e.g. A2058850123)"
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
              <img src={previewImg} alt="Scanned label" className="h-16 w-16 object-cover rounded border" />
              <div className="text-xs text-gray-600">
                {result?.aiUsed
                  ? `Read by AI (${result.aiProvider})`
                  : 'Photo loaded'}
                {result?.reference && (
                  <div className="font-mono font-semibold text-gray-900 mt-0.5">
                    Ref: {result.reference}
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

          {/* Already in stock */}
          {result && result.exactMatches.length > 0 && (
            <div className="space-y-2">
              {result.exactMatches.map((item) => (
                <div
                  key={item.id}
                  className="bg-green-50 border border-green-400 rounded p-3 space-y-2"
                >
                  <div className="text-xs font-bold text-green-800 uppercase">
                    Already in stock — do not buy again
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-gray-900 text-sm">{item.name}</div>
                      <div className="text-xs text-gray-600 mt-0.5">
                        Ref: <span className="font-mono">{item.sku || '-'}</span> | Shelf:{' '}
                        <strong>{item.shelf || 'None'}</strong> | Supplier: {item.supplier || '-'}
                      </div>
                    </div>
                    <div className="text-lg font-bold font-mono text-green-800">
                      {item.quantity} {item.unit}
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAdjustExisting(item, 1)}
                      className="px-3 py-1 bg-green-700 hover:bg-green-800 text-white rounded text-xs font-medium cursor-pointer"
                    >
                      +1 Add Stock
                    </button>
                    <button
                      type="button"
                      disabled={busy || item.quantity <= 0}
                      onClick={() => handleAdjustExisting(item, -1)}
                      className="px-3 py-1 bg-white border border-gray-300 hover:bg-gray-100 rounded text-xs font-medium cursor-pointer"
                    >
                      -1 Used
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* New item -> save */}
          {result && result.exactMatches.length === 0 && (
            <form
              onSubmit={handleSaveNew}
              className="border border-gray-200 bg-gray-50 rounded p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-700 uppercase">
                  Not in inventory yet — Add it now
                </span>
                {refCode && (
                  <a
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      (result.isMercedes ? 'Mercedes ' : '') + refCode
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-blue-700 underline"
                  >
                    Google this ref
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Detected Reference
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

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Enter product name"
                  className="w-full border border-gray-300 bg-white rounded px-2.5 py-1.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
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
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Qty</label>
                  <input
                    type="number"
                    min={1}
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    className="w-full border border-gray-300 bg-white rounded px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium cursor-pointer"
                >
                  Save Item
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
