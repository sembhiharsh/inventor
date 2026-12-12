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
  Video,
  StopCircle,
  Globe,
} from 'lucide-react';
import type { Item, MetaInfo, ScanResult, Supplier } from '../types';
import { api } from '../api';
import { STRINGS, translateFamily, type Lang } from '../i18n';

interface ScanModalProps {
  open: boolean;
  lang: Lang;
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
  lang,
  meta,
  families,
  suppliers,
  onClose,
  onSaved,
  onOpenSettings,
}: ScanModalProps) {
  const t = STRINGS[lang];
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyStep, setBusyStep] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [matchedItem, setMatchedItem] = useState<Item | null>(null);
  const [previewImg, setPreviewImg] = useState('');
  const [error, setError] = useState('');
  const [sessionHistory, setSessionHistory] = useState<string[]>([]);

  // Editable fields for BOTH new and existing scanned parts
  const [refCode, setRefCode] = useState('');
  const [crossRefsText, setCrossRefsText] = useState('');
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState('Filters');
  const [supplier, setSupplier] = useState('MB Motors S.A');
  const [shelf, setShelf] = useState('MB-1');
  const [qtyInput, setQtyInput] = useState('1');
  const [qtyMode, setQtyMode] = useState<'add' | 'set'>('add');
  const [notes, setNotes] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);
  const liveScannerRef = useRef<Html5Qrcode | null>(null);

  const stopLiveCamera = async () => {
    if (liveScannerRef.current) {
      try {
        if (liveScannerRef.current.isScanning) {
          await liveScannerRef.current.stop();
        }
        liveScannerRef.current.clear();
      } catch {
        // ignore cleanup error
      }
      liveScannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopLiveCamera();
      setResult(null);
      setMatchedItem(null);
      setPreviewImg('');
      setError('');
      setCodeInput('');
      setBusyStep('');
    } else {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
    return () => {
      stopLiveCamera();
    };
  }, [open]);

  if (!open) return null;

  function applyScanResult(res: ScanResult) {
    setResult(res);
    const existing = res.exactMatches?.[0] || null;
    setMatchedItem(existing);

    if (existing) {
      setRefCode(existing.sku || res.reference || '');
      setCrossRefsText(existing.aliases || (res.cross_refs || []).join(', '));
      setProductName(existing.name || '');
      setCategory(existing.category || res.category || 'General');
      setSupplier(existing.supplier || res.supplier || 'MB Motors S.A');
      setShelf(existing.shelf || shelf || 'MB-1');
      setQtyInput(String(res.quantity || 1));
      setQtyMode('add');
      setNotes(existing.notes || '');
    } else {
      setRefCode(res.reference || '');
      setCrossRefsText((res.cross_refs || []).join(', '));
      setProductName(res.product_name || '');
      if (res.category) setCategory(res.category);
      if (res.supplier) setSupplier(res.supplier);
      setQtyInput(String(res.quantity || 1));
      setQtyMode('set');
      setNotes(res.notes || '');
    }
  }

  async function lookupScannedCode(code: string) {
    const clean = code.trim();
    if (!clean) return;
    setBusy(true);
    setBusyStep(
      lang === 'es'
        ? 'Buscando código en taller e internet...'
        : lang === 'ca'
          ? 'Cercant codi al taller i a internet...'
          : 'Searching workshop & internet...'
    );
    setError('');
    setCodeInput(clean);
    try {
      const res = await api.lookupBarcode(clean, lang);
      applyScanResult(res);
      if (res.aiError) setError(res.aiError);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setBusy(false);
      setBusyStep('');
    }
  }

  async function handleManualLookup(e: React.FormEvent) {
    e.preventDefault();
    await lookupScannedCode(codeInput);
  }

  async function startLiveCamera() {
    setError('');
    await stopLiveCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(
        lang === 'es'
          ? 'La cámara en vivo requiere HTTPS en móviles. Usa "Hacer Foto a la Caja" arriba (funciona en cualquier móvil por Wi-Fi).'
          : lang === 'ca'
            ? 'La càmera en directe requereix HTTPS al mòbil. Fes servir "Fer Foto a la Caixa" (funciona a qualsevol mòbil per Wi-Fi).'
            : 'Live video camera requires HTTPS on phones. Use "Take Photo of Box / Barcode" — it works on every phone over Wi-Fi.'
      );
      return;
    }

    try {
      setCameraActive(true);
      await new Promise((r) => setTimeout(r, 80));
      const scanner = new Html5Qrcode('scan-live-camera-box');
      liveScannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 280, height: 150 } },
        (decodedText) => {
          stopLiveCamera();
          lookupScannedCode(decodedText);
        },
        () => {}
      );
    } catch {
      setCameraActive(false);
      setError(
        lang === 'es'
          ? 'No se pudo abrir la cámara en vivo (normal en http:// por Wi-Fi). Usa el botón de Foto de arriba.'
          : lang === 'ca'
            ? 'No s\'ha pogut obrir la càmera en directe (habitual en http:// per Wi-Fi). Fes servir el botó de Foto de dalt.'
            : 'Could not start live camera (normal on http:// LAN Wi-Fi). Use the Photo button above.'
      );
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await stopLiveCamera();
    setBusy(true);
    setBusyStep(
      lang === 'es'
        ? 'Leyendo foto con IA y buscando en internet...'
        : lang === 'ca'
          ? 'Llegint foto amb IA i cercant a internet...'
          : 'Reading photo with AI & searching internet...'
    );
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
        lang,
      });

      if (res.reference) setCodeInput(res.reference);
      applyScanResult(res);

      if (!res.aiUsed && !detectedBarcode) {
        if (res.needsApiKey) {
          setError(
            lang === 'es'
              ? 'No se detectó código de barras y falta clave IA. Añade tu clave de Gemini o Grok en "Proveedores e IA".'
              : lang === 'ca'
                ? 'No s\'ha detectat codi de barres i falta clau IA. Afegeix la teva clau de Gemini o Grok a "Proveïdors i IA".'
                : 'No barcode detected and no AI key configured yet. Add your Gemini or Grok key in "Suppliers & AI".'
          );
        } else if (res.aiError) {
          setError(res.aiError);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan photo.');
    } finally {
      setBusy(false);
      setBusyStep('');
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
          aliases: crossRefsText.trim(),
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
          aliases: crossRefsText.trim(),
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
              <h2 className="font-semibold text-base text-slate-900">{t.scanTitle}</h2>
              <p className="text-xs text-slate-500">{t.scanSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {meta?.aiConfigured ? (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-200">
                <Sparkles className="h-3 w-3" /> {t.aiReady}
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
                <Sparkles className="h-3 w-3" /> {t.enableAi}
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
          {/* Step 1: Photo AI + Live Camera Barcode Scanner + USB/Manual Input */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/70 hover:bg-blue-50 text-blue-700 font-semibold text-xs sm:text-sm cursor-pointer transition-colors text-center">
                <Camera className="h-4 w-4 shrink-0" />
                <span>{busy ? busyStep || t.scanningLabel : t.takePhotoBtn}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoSelected}
                  disabled={busy}
                  className="hidden"
                />
              </label>

              {!cameraActive ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={startLiveCamera}
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-300 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs sm:text-sm cursor-pointer transition-colors"
                >
                  <Video className="h-4 w-4 text-blue-400 shrink-0" />
                  <span>
                    {lang === 'es'
                      ? 'Cámara Código de Barras'
                      : lang === 'ca'
                        ? 'Càmera Codi de Barres'
                        : 'Live Barcode Camera'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopLiveCamera}
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  <StopCircle className="h-4 w-4 shrink-0" />
                  <span>{lang === 'es' ? 'Parar Cámara' : lang === 'ca' ? 'Aturar Càmera' : 'Stop Camera'}</span>
                </button>
              )}
            </div>

            {cameraActive && (
              <div
                id="scan-live-camera-box"
                className="rounded-xl overflow-hidden bg-black border border-slate-300"
              />
            )}

            <form onSubmit={handleManualLookup} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder={t.usbPlaceholder}
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !codeInput.trim()}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-medium cursor-pointer"
              >
                {t.checkBtn}
              </button>
            </form>

            {busy && busyStep && (
              <div className="flex items-center gap-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                <Globe className="h-4 w-4 animate-spin shrink-0" />
                <span>{busyStep}</span>
              </div>
            )}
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

          {/* Equivalent Cross-Ref Match Alert (e.g., Bosch code matches Mercedes part ALREADY in stock!) */}
          {result && !matchedItem && result.equivalentMatches && result.equivalentMatches.length > 0 && (
            <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-3.5 space-y-2">
              <div className="text-xs font-bold text-amber-950">
                {lang === 'es'
                  ? '¡EQUIVALENTE YA EN STOCK! (Otra marca/referencia del mismo recambio):'
                  : lang === 'ca'
                    ? 'EQUIVALENT JA EN ESTOC! (Una altra marca/referència del mateix recanvi):'
                    : 'EQUIVALENT ALREADY IN STOCK! (Another brand/reference for the same part):'}
              </div>
              {result.equivalentMatches.map((eq) => (
                <div
                  key={eq.id}
                  className="bg-white border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900">{eq.name}</div>
                    <div className="text-slate-600 mt-0.5">
                      Ref: <span className="mono font-semibold">{eq.sku}</span> ·{' '}
                      <strong>
                        {eq.quantity} {eq.unit}
                      </strong>{' '}
                      · {t.colShelf} <span className="mono font-bold">{eq.shelf || '-'}</span> (
                      {eq.supplier || '-'})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMatchedItem(eq);
                      setProductName(eq.name);
                      setRefCode(eq.sku);
                      const mergedRefs = [
                        ...(eq.aliases ? eq.aliases.split(',').map((s) => s.trim()) : []),
                        result.reference,
                        ...(result.cross_refs || []),
                      ]
                        .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
                        .join(', ');
                      setCrossRefsText(mergedRefs);
                      setSupplier(eq.supplier || supplier);
                      setShelf(eq.shelf || shelf);
                      setQtyMode('add');
                      setQtyInput('1');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shrink-0 cursor-pointer"
                  >
                    {lang === 'es'
                      ? 'Sumar a este stock'
                      : lang === 'ca'
                        ? 'Sumar a aquest estoc'
                        : 'Update this stock'}
                  </button>
                </div>
              ))}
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
                    {t.alreadyInStockScan} {matchedItem.quantity} {matchedItem.unit} ({t.colShelf}{' '}
                    {matchedItem.shelf || '-'})
                  </span>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-700">{t.newPartScan}</span>
                    {result.aiUsed && result.aiProvider && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-semibold">
                        <Sparkles className="h-2.5 w-2.5" /> {result.aiProvider}
                      </span>
                    )}
                  </div>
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
                    {t.googleRef} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.productNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder={t.productNamePlaceholder}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.colRef}
                  </label>
                  <input
                    type="text"
                    value={refCode}
                    onChange={(e) => setRefCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.familyField}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:outline-none focus:border-blue-600"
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
                    {t.shelfLabel}
                  </label>
                  <input
                    type="text"
                    value={shelf}
                    onChange={(e) => setShelf(e.target.value)}
                    placeholder={t.shelfPlaceholder}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm mono uppercase focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'es'
                    ? 'Referencias Equivalentes (Mercedes OEM / Bosch / Mann / Brembo...)'
                    : lang === 'ca'
                      ? 'Referències Equivalents (Mercedes OEM / Bosch / Mann / Brembo...)'
                      : 'Equivalent / Cross-References (Mercedes OEM / Bosch / Mann / Brembo...)'}
                </label>
                <input
                  type="text"
                  value={crossRefsText}
                  onChange={(e) => setCrossRefsText(e.target.value)}
                  placeholder="e.g. A 654 180 11 00, F 026 407 268, HU 6020 z"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs mono focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">
                      {matchedItem
                        ? qtyMode === 'add'
                          ? t.howManyAdd
                          : t.setExactTotal
                        : t.qtyLabel}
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
                        {qtyMode === 'add' ? t.setExactBtn : t.addToStockBtn}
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
                        {t.newTotal} <strong className="mono text-slate-900">{previewNewTotal}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.supplierField}
                  </label>
                  <select
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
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

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/10">
                {matchedItem ? (
                  <button
                    type="button"
                    disabled={busy || matchedItem.quantity <= 0}
                    onClick={handleTakeOneOut}
                    className="px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    {t.usedOne}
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
                    ? t.saving
                    : matchedItem
                      ? qtyMode === 'add'
                        ? `+${enteredQtyNum} · ${t.save}`
                        : `${enteredQtyNum} · ${t.save}`
                      : `${t.addPart} (${enteredQtyNum})`}
                </button>
              </div>
            </form>
          )}

          {/* Session Saved Pills */}
          {sessionHistory.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t.savedThisSession} ({sessionHistory.length})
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
