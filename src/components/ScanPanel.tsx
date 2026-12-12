import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  Video,
  StopCircle,
  Search,
  CheckCircle2,
  Sparkles,
  ExternalLink,
  Globe,
  AlertTriangle,
} from 'lucide-react';
import type { Item, MetaInfo, ScanResult, Supplier, VehicleBrand } from '../types';
import { api } from '../api';
import { STRINGS, translateFamily, type Lang } from '../i18n';

interface ScanPanelProps {
  lang: Lang;
  meta: MetaInfo | null;
  families: string[];
  suppliers: Supplier[];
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
        resolve({ base64: canvas.toDataURL('image/jpeg', 0.85), mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ScanPanel({
  lang,
  meta,
  families,
  suppliers,
  onSaved,
  onOpenSettings,
}: ScanPanelProps) {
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

  const [refCode, setRefCode] = useState('');
  const [vehicleBrand, setVehicleBrand] = useState<VehicleBrand>('Mercedes');
  const [crossRefsText, setCrossRefsText] = useState('');
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState('Filters');
  const [supplier, setSupplier] = useState('MB Motors S.A');
  const [shelf, setShelf] = useState('FLT-1');
  const [qtyInput, setQtyInput] = useState('1');
  const [qtyMode, setQtyMode] = useState<'add' | 'set'>('add');
  const [notes, setNotes] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);
  const liveScannerRef = useRef<Html5Qrcode | null>(null);

  const stopLiveCamera = async () => {
    if (liveScannerRef.current) {
      try {
        if (liveScannerRef.current.isScanning) await liveScannerRef.current.stop();
        liveScannerRef.current.clear();
      } catch {
        // ignore
      }
      liveScannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 60);
    return () => {
      stopLiveCamera();
    };
  }, []);

  function applyScanResult(res: ScanResult) {
    setResult(res);
    const existing = res.exactMatches?.[0] || null;
    setMatchedItem(existing);

    if (existing) {
      setRefCode(existing.sku || res.reference || '');
      setVehicleBrand((existing.brand as VehicleBrand) || res.vehicle_brand || 'General');
      setCrossRefsText(existing.aliases || (res.cross_refs || []).join(', '));
      setProductName(existing.name || '');
      setCategory(existing.category || res.category || 'General');
      setSupplier(existing.supplier || res.supplier || '');
      setShelf(existing.shelf || shelf || 'FLT-1');
      setQtyInput(String(res.quantity || 1));
      setQtyMode('add');
      setNotes(existing.notes || '');
    } else {
      setRefCode(res.reference || '');
      if (res.vehicle_brand) setVehicleBrand(res.vehicle_brand);
      setCrossRefsText((res.cross_refs || []).join(', '));
      setProductName(res.product_name || '');
      if (res.category) setCategory(res.category);
      if (res.supplier) setSupplier(res.supplier);
      setQtyInput(String(res.quantity || 1));
      setQtyMode('set');
      setNotes(res.notes || '');
    }
  }

  async function lookupCode(code: string) {
    const clean = code.trim();
    if (!clean) return;
    setBusy(true);
    setBusyStep(
      lang === 'es'
        ? 'Buscando referencia y nombre del producto (IA + web)...'
        : lang === 'ca'
          ? 'Cercant referència i nom del producte (IA + web)...'
          : 'Searching reference & product name (AI + web)...'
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

  async function sendImageToAi(base64: string, mimeType: string, detectedBarcode = '') {
    setBusy(true);
    setBusyStep(
      lang === 'es'
        ? 'Leyendo el nombre y la referencia de la foto con IA...'
        : lang === 'ca'
          ? 'Llegint el nom i la referència de la foto amb IA...'
          : 'Reading product name & reference from photo with AI...'
    );
    setError('');
    setResult(null);
    setMatchedItem(null);
    setPreviewImg(base64);

    try {
      const res = await api.scanLabelWithAi({
        imageBase64: base64,
        mimeType,
        detectedBarcode,
        lang,
      });

      if (res.reference) setCodeInput(res.reference);
      applyScanResult(res);
      if (!res.aiUsed && !detectedBarcode) {
        setError(
          res.aiError ||
            'Configure Gemini or Grok API key (gear icon) so AI reads the product name from photos.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI scan failed.');
    } finally {
      setBusy(false);
      setBusyStep('');
    }
  }

  // Capture a snapshot directly from the LIVE camera video stream and read the product name with AI!
  async function captureLiveFrameForAi() {
    const videoEl = document.querySelector('#fyloxa-live-camera-box video') as HTMLVideoElement | null;
    if (!videoEl || videoEl.videoWidth === 0) {
      setError('Camera is still loading — wait 1 second and tap again.');
      return;
    }
    const maxSide = 1200;
    let width = videoEl.videoWidth;
    let height = videoEl.videoHeight;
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
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    await stopLiveCamera();
    await sendImageToAi(dataUrl, 'image/jpeg', '');
  }

  async function startLiveCamera() {
    setError('');
    await stopLiveCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(
        lang === 'es'
          ? 'La cámara en vivo requiere HTTPS en móviles. Usa el botón azul "Hacer Foto" (funciona en cualquier móvil por Wi-Fi).'
          : lang === 'ca'
            ? 'La càmera en directe requereix HTTPS al mòbil. Usa el botó blau "Fer Foto" (funciona per Wi-Fi).'
            : 'Live video camera needs HTTPS on phones. Use the blue "Take Photo" button — works on every phone over Wi-Fi.'
      );
      return;
    }
    try {
      setCameraActive(true);
      await new Promise((r) => setTimeout(r, 80));
      const scanner = new Html5Qrcode('fyloxa-live-camera-box');
      liveScannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 280, height: 150 } },
        (decodedText) => {
          stopLiveCamera();
          lookupCode(decodedText);
        },
        () => {}
      );
    } catch {
      setCameraActive(false);
      setError(
        lang === 'es'
          ? 'No se pudo abrir la cámara en vivo — usa el botón azul de Foto de arriba.'
          : 'Could not open live camera — use the blue Photo button above.'
      );
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await stopLiveCamera();

    let detectedBarcode = '';
    try {
      const decoder = new Html5Qrcode('fyloxa-hidden-barcode-decoder');
      detectedBarcode = await decoder.scanFile(file, false);
      decoder.clear();
    } catch {
      // Vision AI reads printed text & product visually
    }

    try {
      const { base64, mimeType } = await resizePhotoToBase64(file);
      await sendImageToAi(base64, mimeType, detectedBarcode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read photo.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleTakeOneOut() {
    if (!matchedItem) return;
    setBusy(true);
    try {
      const person = localStorage.getItem('fyloxa_person_name') || '';
      const updated = await api.adjustItem(matchedItem.id, {
        delta: -1,
        person,
        note: 'Escáner',
      });
      await onSaved();
      setMatchedItem(updated);
      setSessionHistory((prev) =>
        [`−1 ${updated.name} (${updated.quantity} ${updated.unit})`, ...prev].slice(0, 8)
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveScanned(e: React.FormEvent) {
    e.preventDefault();
    if (!productName.trim()) {
      setError('Product name is required.');
      return;
    }
    const enteredNum = Math.max(0, Number(qtyInput) || 0);
    const person = localStorage.getItem('fyloxa_person_name') || '';
    setBusy(true);
    setError('');
    try {
      if (matchedItem) {
        const finalQty = qtyMode === 'add' ? matchedItem.quantity + enteredNum : enteredNum;
        const delta = finalQty - matchedItem.quantity;
        await api.updateItem(matchedItem.id, {
          name: productName.trim(),
          sku: refCode.trim(),
          brand: vehicleBrand,
          aliases: crossRefsText.trim(),
          barcode: result?.compactCode || matchedItem.barcode || refCode.trim(),
          category,
          supplier,
          shelf: shelf.trim().toUpperCase(),
          quantity: matchedItem.quantity,
          notes: notes.trim(),
        });
        const updated =
          delta !== 0
            ? await api.adjustItem(matchedItem.id, { delta, person, note: 'Escáner' })
            : matchedItem;
        await onSaved();
        setSessionHistory((prev) =>
          [`${productName.trim()} → ${updated.quantity} ${updated.unit} (${shelf || '-'})`, ...prev].slice(0, 8)
        );
      } else {
        const created = await api.createItem({
          name: productName.trim(),
          sku: refCode.trim(),
          brand: vehicleBrand,
          aliases: crossRefsText.trim(),
          barcode: result?.compactCode || refCode.trim(),
          category,
          supplier,
          shelf: shelf.trim().toUpperCase(),
          quantity: enteredNum,
          min_quantity: 1,
          unit: 'pcs',
          notes: notes.trim(),
          person,
        });
        await onSaved();
        setSessionHistory((prev) =>
          [`+${created.quantity} ${created.name} (${created.shelf || '-'})`, ...prev].slice(0, 8)
        );
      }

      setResult(null);
      setMatchedItem(null);
      setPreviewImg('');
      setCodeInput('');
      setQtyInput('1');
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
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
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Main Scan Card */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">{t.scanTitle}</h2>
            <p className="text-xs text-zinc-500 mt-0.5">{t.scanSubtitle}</p>
          </div>
          {meta?.aiConfigured ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
              <Sparkles className="h-3.5 w-3.5" /> {t.aiReady} · {meta.aiProvider}
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" /> {t.enableAi}
            </button>
          )}
        </div>

        {/* Big Touch Camera + Photo Triggers (min 48px height) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="min-h-12 flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm cursor-pointer shadow-xs transition-colors">
            <Camera className="h-5 w-5 shrink-0" />
            <span className="truncate">{busy ? t.scanningLabel : t.takePhotoBtn}</span>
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
              className="min-h-12 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-900 font-bold text-sm cursor-pointer transition-colors"
            >
              <Video className="h-5 w-5 text-blue-600 shrink-0" />
              <span>
                {lang === 'es'
                  ? 'Abrir Cámara en Vivo'
                  : lang === 'ca'
                    ? 'Obrir Càmera en Directe'
                    : 'Open Live Camera'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopLiveCamera}
              className="min-h-12 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm cursor-pointer"
            >
              <StopCircle className="h-5 w-5" /> Stop
            </button>
          )}
        </div>

        {/* Live Camera Viewfinder + Capture Frame to Read Product Name with AI! */}
        {cameraActive && (
          <div className="space-y-2.5">
            <div
              id="fyloxa-live-camera-box"
              className="rounded-xl overflow-hidden bg-black border border-zinc-300"
            />
            <button
              type="button"
              disabled={busy}
              onClick={captureLiveFrameForAi}
              className="w-full min-h-12 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm cursor-pointer"
            >
              <Sparkles className="h-5 w-5" />
              {t.captureAiNameBtn}
            </button>
          </div>
        )}
        <div id="fyloxa-hidden-barcode-decoder" className="hidden" />

        {/* USB Gun / Manual Code Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookupCode(codeInput);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="h-5 w-5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder={t.usbPlaceholder}
              className="w-full min-h-12 rounded-xl border border-zinc-300 pl-11 pr-3 py-2.5 text-sm mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !codeInput.trim()}
            className="min-h-12 px-5 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-white text-sm font-bold cursor-pointer"
          >
            {t.checkBtn}
          </button>
        </form>

        {busy && busyStep && (
          <div className="flex items-center gap-2.5 text-sm font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
            <Globe className="h-5 w-5 animate-spin shrink-0" />
            <span>{busyStep}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700">
            {error}
          </div>
        )}
      </div>

      {/* Equivalent Cross-Reference Match Alert */}
      {result && !matchedItem && result.equivalentMatches && result.equivalentMatches.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border-2 border-amber-400 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            {lang === 'es'
              ? '¡EQUIVALENTE YA EN STOCK! (Mismo recambio con otra referencia)'
              : lang === 'ca'
                ? 'EQUIVALENT JA EN ESTOC! (Mateix recanvi amb una altra referència)'
                : 'EQUIVALENT ALREADY IN STOCK! (Same part under another reference)'}
          </div>
          {result.equivalentMatches.map((eq) => (
            <div
              key={eq.id}
              className="bg-white border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
            >
              <div>
                <div className="font-bold text-zinc-900">{eq.name}</div>
                <div className="text-zinc-600 mt-0.5">
                  Ref: <span className="mono font-semibold">{eq.sku}</span> ·{' '}
                  <strong className="text-emerald-700">
                    {eq.quantity} {eq.unit}
                  </strong>{' '}
                  · {t.colShelf}: <span className="mono font-bold">{eq.shelf || '-'}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMatchedItem(eq);
                  setProductName(eq.name);
                  setRefCode(eq.sku);
                  setVehicleBrand((eq.brand as VehicleBrand) || vehicleBrand);
                  const merged = [
                    ...(eq.aliases ? eq.aliases.split(',').map((s) => s.trim()) : []),
                    result.reference,
                    ...(result.cross_refs || []),
                  ]
                    .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
                    .join(', ');
                  setCrossRefsText(merged);
                  setSupplier(eq.supplier || supplier);
                  setShelf(eq.shelf || shelf);
                  setQtyMode('add');
                  setQtyInput('1');
                }}
                className="min-h-11 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold cursor-pointer"
              >
                {lang === 'es'
                  ? 'Usar este stock'
                  : lang === 'ca'
                    ? 'Usar aquest estoc'
                    : 'Use this stock'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Editable Result Card */}
      {result && (
        <form
          onSubmit={handleSaveScanned}
          className={`rounded-2xl border p-5 space-y-4 shadow-xs ${
            matchedItem ? 'bg-emerald-50/60 border-emerald-300' : 'bg-white border-zinc-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {matchedItem ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-100 px-3 py-1 rounded-full">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  {t.alreadyInStockScan} {matchedItem.quantity} {matchedItem.unit} ({t.colShelf}{' '}
                  {matchedItem.shelf || '-'})
                </span>
              ) : (
                <span className="text-xs font-bold text-zinc-700">{t.newPartScan}</span>
              )}
              {result.aiUsed && result.aiProvider && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold">
                  <Sparkles className="h-3 w-3" /> {result.aiProvider}
                </span>
              )}
            </div>

            {refCode && (
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(
                  (result.isMercedes ? 'Mercedes ' : '') + refCode
                )}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline font-semibold"
              >
                {t.googleRef} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {/* Vehicle Brand Quick Toggle: Mercedes / Toyota / Other */}
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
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
                  onClick={() => setVehicleBrand(b.id)}
                  className={`min-h-11 rounded-xl border text-sm font-bold cursor-pointer transition-colors ${
                    vehicleBrand === b.id
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-3 items-start">
            {previewImg && (
              <img
                src={previewImg}
                alt="Scanned label"
                className="h-16 w-16 rounded-xl object-cover border border-zinc-200 bg-white shrink-0"
              />
            )}
            <div className="flex-1">
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                {t.productNameLabel}
              </label>
              <input
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder={t.productNamePlaceholder}
                className="w-full min-h-11 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">{t.colRef}</label>
              <input
                type="text"
                value={refCode}
                onChange={(e) => setRefCode(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                {t.familyField}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm"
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
                {t.shelfLabel}
              </label>
              <input
                type="text"
                value={shelf}
                onChange={(e) => setShelf(e.target.value)}
                placeholder="FLT-1 / TOY-1"
                className="w-full min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm mono uppercase font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              {t.crossRefsField}
            </label>
            <input
              type="text"
              value={crossRefsText}
              onChange={(e) => setCrossRefsText(e.target.value)}
              placeholder="A 654 180 11 00, F 026 407 268, HU 6020 z"
              className="w-full min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-zinc-700">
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
                      const next = qtyMode === 'add' ? 'set' : 'add';
                      setQtyMode(next);
                      setQtyInput(next === 'set' ? String(matchedItem.quantity) : '1');
                    }}
                    className="text-xs text-blue-600 hover:underline font-semibold cursor-pointer"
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
                  className="w-24 min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base mono font-bold text-center"
                />
                {matchedItem && (
                  <span className="text-sm text-zinc-700">
                    {t.newTotal} <strong className="mono text-zinc-900">{previewNewTotal}</strong>
                  </span>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                {t.supplierField}
              </label>
              <select
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm"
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

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-zinc-200">
            {matchedItem ? (
              <button
                type="button"
                disabled={busy || matchedItem.quantity <= 0}
                onClick={handleTakeOneOut}
                className="min-h-12 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-sm font-bold cursor-pointer"
              >
                {t.usedOne}
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={busy}
              className="min-h-12 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer shadow-xs"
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

      {sessionHistory.length > 0 && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
            {t.savedThisSession} ({sessionHistory.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {sessionHistory.map((h, i) => (
              <span
                key={`${h}-${i}`}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {h}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
