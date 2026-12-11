import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  X,
  ScanBarcode,
  Camera,
  Image as ImageIcon,
  Search,
  ShieldCheck,
  Plus,
  Minus,
  ExternalLink,
  CheckCircle2,
  MapPin,
  Building2,
  Sparkles,
  StopCircle,
} from 'lucide-react';
import type { BarcodeLookupResult, InventoryItem, ItemType, Location, Supplier } from '../types';
import { api } from '../api';

interface BarcodeScannerModalProps {
  open: boolean;
  locations: Location[];
  suppliers: Supplier[];
  onClose: () => void;
  onDataChanged: () => Promise<void>;
}

export function BarcodeScannerModal({
  open,
  locations,
  suppliers,
  onClose,
  onDataChanged,
}: BarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookup, setLookup] = useState<BarcodeLookupResult | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  // Quick-save form state when barcode is new (Bin & Supplier stay locked across scans!)
  const [newName, setNewName] = useState('');
  const [newSupplier, setNewSupplier] = useState('MB Motors S.A');
  const [customSupplier, setCustomSupplier] = useState('');
  const [newLocationId, setNewLocationId] = useState<string>(locations[0] ? String(locations[0].id) : '');
  const [newQty, setNewQty] = useState('1');
  const [newUnit, setNewUnit] = useState('pcs');
  const [newType, setNewType] = useState<ItemType>('part');
  const [newCategory, setNewCategory] = useState('Mercedes OEM Parts');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup error
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setLookup(null);
      setManualCode('');
      setCameraError('');
      setStatusMsg('');
    } else {
      if (!newLocationId && locations[0]) {
        setNewLocationId(String(locations[0].id));
      }
      setTimeout(() => inputRef.current?.focus(), 100);
    }
    return () => {
      stopCamera();
    };
  }, [open]);

  if (!open) return null;

  async function runLookup(code: string) {
    const trimmed = code.trim();
    if (!trimmed) return;
    setLookingUp(true);
    setCameraError('');
    setStatusMsg('');
    try {
      const result = await api.lookupBarcode(trimmed);
      setLookup(result);
      setManualCode(result.cleanedCode);

      if (result.exactMatches.length === 0) {
        if (result.externalProduct?.title) {
          setNewName(result.externalProduct.title);
        } else if (result.isMercedes) {
          setNewName(`Mercedes Part ${result.formattedOem || result.cleanedCode}`);
        } else {
          setNewName('');
        }
        if (result.suggestedSupplier) {
          setNewSupplier(result.suggestedSupplier);
        }
        if (result.suggestedCategory) {
          setNewCategory(result.suggestedCategory);
        }
        setNewQty('1');
      }
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLookingUp(false);
    }
  }

  async function startLiveCamera() {
    setCameraError('');
    await stopCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Live video camera requires HTTPS on phones. Tap "Snap Barcode Photo" right next to this button — it works on every phone over shop Wi-Fi!'
      );
      return;
    }

    try {
      setCameraActive(true);
      await new Promise((r) => setTimeout(r, 80));
      const html5Qr = new Html5Qrcode('barcode-live-reader');
      scannerRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 280, height: 150 } },
        (decodedText) => {
          stopCamera();
          runLookup(decodedText);
        },
        () => {}
      );
    } catch {
      setCameraActive(false);
      setCameraError(
        'Could not open live camera (common on phones over local http:// Wi-Fi). Use "Snap Barcode Photo" below — it uses your phone camera directly and works 100% of the time!'
      );
    }
  }

  async function handlePhotoBarcodeScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    setStatusMsg('');
    await stopCamera();

    try {
      const tempScanner = new Html5Qrcode('barcode-file-decoder');
      const decoded = await tempScanner.scanFile(file, false);
      tempScanner.clear();
      await runLookup(decoded);
    } catch {
      setCameraError(
        'Could not read a barcode from that photo — try getting closer with good light, or type the last 6 digits of the part number above.'
      );
    } finally {
      e.target.value = '';
    }
  }

  async function handleQuickStockAdjust(item: InventoryItem, delta: number) {
    setSaving(true);
    try {
      const updated = await api.adjustStock(item.id, {
        delta,
        person_name: 'Barcode Scan',
        job_note: delta > 0 ? 'Scanned stock received' : 'Scanned part used',
      });
      await onDataChanged();
      setStatusMsg(
        `Updated "${updated.name}" → now ${updated.quantity} ${updated.unit} in ${updated.location_code || 'Unassigned'}. Ready for next scan!`
      );
      setLookup((prev) =>
        prev
          ? {
              ...prev,
              exactMatches: prev.exactMatches.map((m) => (m.id === updated.id ? updated : m)),
            }
          : null
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveNewScannedItem(e: React.FormEvent) {
    e.preventDefault();
    if (!lookup || !newName.trim()) return;
    setSaving(true);
    setCameraError('');
    try {
      const finalSupplier =
        newSupplier === '__custom__' ? customSupplier.trim() : newSupplier.trim();

      const created = await api.createItem({
        name: newName.trim(),
        sku: lookup.formattedOem || lookup.cleanedCode,
        barcode: lookup.compactCode,
        aliases: lookup.isMercedes ? `${lookup.cleanedCode}, mercedes, mb` : lookup.cleanedCode,
        item_type: newType,
        category: newCategory.trim() || 'General',
        location_id: newLocationId ? Number(newLocationId) : null,
        quantity: Math.max(0, Number(newQty) || 1),
        min_quantity: newType === 'tool' ? 1 : 1,
        unit: newType === 'tool' ? 'unit' : newUnit.trim() || 'pcs',
        supplier: finalSupplier,
        notes: lookup.mercedesKind ? `${lookup.mercedesKind} (scanned)` : 'Added via barcode scan',
      });

      await onDataChanged();
      setStatusMsg(
        `Saved "${created.name}" (${created.quantity} ${created.unit}) from ${finalSupplier || 'No supplier'} → Bin ${created.location_code || 'Unassigned'}. Scan the next box!`
      );
      setLookup(null);
      setManualCode('');
      setNewName('');
      setCustomSupplier('');
      inputRef.current?.focus();
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Failed to save scanned item.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 my-auto max-h-[93vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center">
              <ScanBarcode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-black text-slate-900 text-base sm:text-lg">
                Barcode & Mercedes OEM Scanner
              </h2>
              <p className="text-xs text-slate-500">
                Scan with phone camera, USB barcode gun, or type a Mercedes reference (e.g. A2058850123).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* USB Scanner / Manual Input + Camera Triggers */}
          <div className="rounded-xl bg-slate-900 text-white p-4 space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runLookup(manualCode);
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Scan barcode gun or type OEM ref (e.g. A 205 885 01 23)..."
                  className="w-full rounded-xl bg-white text-slate-900 pl-10 pr-3 py-2.5 text-sm font-mono-code font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp || !manualCode.trim()}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs sm:text-sm shrink-0 cursor-pointer"
              >
                {lookingUp ? 'Checking...' : 'Check'}
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm cursor-pointer shadow-xs">
                <ImageIcon className="h-4 w-4" />
                Snap Barcode Photo (Best for Phones)
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoBarcodeScan}
                  className="hidden"
                />
              </label>

              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startLiveCamera}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs sm:text-sm cursor-pointer"
                >
                  <Camera className="h-4 w-4 text-amber-400" />
                  Start Live Camera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm cursor-pointer"
                >
                  <StopCircle className="h-4 w-4" />
                  Stop Camera
                </button>
              )}
            </div>

            {cameraActive && (
              <div
                id="barcode-live-reader"
                className="rounded-xl overflow-hidden bg-black border border-slate-700"
              />
            )}
            <div id="barcode-file-decoder" className="hidden" />
          </div>

          {cameraError && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs font-semibold text-amber-900">
              {cameraError}
            </div>
          )}

          {statusMsg && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              {statusMsg}
            </div>
          )}

          {/* RESULT: ALREADY IN SHOP */}
          {lookup && lookup.exactMatches.length > 0 && (
            <div className="space-y-3">
              {lookup.exactMatches.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-emerald-50 border-2 border-emerald-400 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-600 text-white text-xs font-black">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        IDENTIFIED — ALREADY IN YOUR WORKSHOP!
                      </span>
                      <h3 className="font-black text-slate-900 text-lg mt-1.5">{item.name}</h3>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                        <span className="inline-flex items-center gap-1 font-mono-code font-black bg-white px-2.5 py-1 rounded-lg border border-emerald-300 text-slate-900">
                          <MapPin className="h-3.5 w-3.5 text-amber-600" />
                          {item.location_code || 'Unassigned'}
                        </span>
                        {item.supplier && (
                          <span className="inline-flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg border border-slate-200 font-semibold text-slate-700">
                            <Building2 className="h-3.5 w-3.5 text-slate-500" />
                            {item.supplier}
                          </span>
                        )}
                        {item.sku && (
                          <span className="font-mono-code text-slate-600">Ref: {item.sku}</span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-code text-3xl font-black text-emerald-700 leading-none">
                        {item.quantity}
                      </div>
                      <div className="text-xs font-semibold text-slate-600 mt-1">{item.unit}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-emerald-200">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleQuickStockAdjust(item, 1)}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" /> +1 Received
                    </button>
                    <button
                      type="button"
                      disabled={saving || item.quantity <= 0}
                      onClick={() => handleQuickStockAdjust(item, -1)}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-900 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Minus className="h-4 w-4" /> -1 Used
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLookup(null);
                        setManualCode('');
                        inputRef.current?.focus();
                      }}
                      className="py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
                    >
                      Scan Next
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* RESULT: NEW BARCODE -> QUICK REGISTER */}
          {lookup && lookup.exactMatches.length === 0 && (
            <form
              onSubmit={handleSaveNewScannedItem}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-bold">
                      NEW BARCODE
                    </span>
                    {lookup.isMercedes && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-amber-400 text-[11px] font-bold">
                        <Sparkles className="h-3 w-3" /> {lookup.mercedesKind}
                      </span>
                    )}
                    {lookup.externalProduct?.title && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                        Auto-identified online!
                      </span>
                    )}
                  </div>
                  <div className="font-mono-code font-black text-base text-slate-900 mt-1">
                    {lookup.formattedOem || lookup.cleanedCode}
                  </div>
                </div>

                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(
                    lookup.isMercedes
                      ? `Mercedes ${lookup.formattedOem || lookup.cleanedCode} part`
                      : `${lookup.cleanedCode} part`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700"
                >
                  Look up name online <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              {lookup.similarMatches.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
                  <strong>Similar items already in shop:</strong>{' '}
                  {lookup.similarMatches.map((m) => `${m.name} (${m.location_code || 'No bin'})`).join(' · ')}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Product Name * (saved forever for this barcode)
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder='e.g. "Mercedes W205 Front Bumper Clip" or "OM654 Oil Filter"'
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Supplier Name
                  </label>
                  <select
                    value={newSupplier}
                    onChange={(e) => setNewSupplier(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">No supplier selected</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.is_mercedes ? '★ ' : ''}
                        {s.name}
                      </option>
                    ))}
                    <option value="__custom__">+ Type a new supplier...</option>
                  </select>
                  {newSupplier === '__custom__' && (
                    <input
                      type="text"
                      value={customSupplier}
                      onChange={(e) => setCustomSupplier(e.target.value)}
                      placeholder="Enter new supplier name..."
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Shelf / Bin (stays locked for next scan)
                  </label>
                  <select
                    value={newLocationId}
                    onChange={(e) => setNewLocationId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">Unassigned</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={String(loc.id)}>
                        {loc.code} — {loc.zone}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Qty</label>
                    <input
                      type="number"
                      min={0}
                      value={newQty}
                      onChange={(e) => setNewQty(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono-code font-bold text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Unit</label>
                    <input
                      type="text"
                      value={newUnit}
                      onChange={(e) => setNewUnit(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Type</label>
                    <select
                      value={newType}
                      onChange={(e) => setNewType(e.target.value as ItemType)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm"
                    >
                      <option value="part">Spare Part</option>
                      <option value="consumable">Consumable</option>
                      <option value="tool">Tool</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving || !newName.trim()}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Barcode & Ready for Next Scan'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
