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
} from 'lucide-react';
import type { Item, MetaInfo, ScanResult, Supplier } from '../types';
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

  async function lookupCode(code: string) {
    const clean = code.trim();
    if (!clean) return;
    setBusy(true);
    setBusyStep(
      lang === 'es'
        ? 'Buscando referencia y equivalencias en internet (IA)...'
        : lang === 'ca'
          ? 'Cercant referència i equivalències a internet (IA)...'
          : 'Searching reference & cross-refs on internet (AI)...'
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

  async function startLiveCamera() {
    setError('');
    await stopLiveCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(
        lang === 'es'
          ? 'La cámara en vivo requiere HTTPS en móviles. Usa "Hacer Foto a la Caja" (funciona en cualquier móvil por Wi-Fi).'
          : lang === 'ca'
            ? 'La càmera en directe requereix HTTPS al mòbil. Usa "Fer Foto a la Caixa" (funciona per Wi-Fi).'
            : 'Live video camera needs HTTPS on phones. Use "Take Photo" — it works on every phone over Wi-Fi.'
      );
      return;
    }
    try {
      setCameraActive(true);
      await new Promise((r) => setTimeout(r, 80));
      const scanner = new Html5Qrcode('erp-live-camera-box');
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
          ? 'No se pudo abrir la cámara en vivo (usa el botón de Foto).'
          : 'Could not start live camera (use the Photo button).'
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
        ? 'Leyendo etiqueta con IA y buscando equivalencias...'
        : lang === 'ca'
          ? 'Llegint etiqueta amb IA i cercant equivalències...'
          : 'Reading label with AI & finding cross-refs...'
    );
    setError('');
    setResult(null);
    setMatchedItem(null);

    try {
      let detectedBarcode = '';
      try {
        const decoder = new Html5Qrcode('erp-hidden-barcode-decoder');
        detectedBarcode = await decoder.scanFile(file, false);
        decoder.clear();
      } catch {
        // Vision AI reads printed text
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
        setError(res.aiError || 'Add a Gemini or Grok API key in Suppliers & AI to read printed labels.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed.');
    } finally {
      setBusy(false);
      setBusyStep('');
      e.target.value = '';
    }
  }

  async function handleTakeOneOut() {
    if (!matchedItem) return;
    setBusy(true);
    try {
      const updated = await api.updateItem(matchedItem.id, {
        name: productName.trim() || matchedItem.name,
        sku: refCode.trim(),
        aliases: crossRefsText.trim(),
        category,
        supplier,
        shelf: shelf.trim().toUpperCase(),
        quantity: Math.max(0, matchedItem.quantity - 1),
        notes: notes.trim(),
      });
      await onSaved();
      setMatchedItem(updated);
      setSessionHistory((prev) => [`−1 ${updated.name} (Stock: ${updated.quantity})`, ...prev].slice(0, 8));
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
    setBusy(true);
    setError('');
    try {
      if (matchedItem) {
        const finalQty = qtyMode === 'add' ? matchedItem.quantity + enteredNum : enteredNum;
        const updated = await api.updateItem(matchedItem.id, {
          name: productName.trim(),
          sku: refCode.trim(),
          aliases: crossRefsText.trim(),
          barcode: result?.compactCode || matchedItem.barcode || refCode.trim(),
          category,
          supplier,
          shelf: shelf.trim().toUpperCase(),
          quantity: finalQty,
          notes: notes.trim(),
        });
        await onSaved();
        setSessionHistory((prev) =>
          [`✓ ${updated.name} → ${updated.quantity} ${updated.unit} [${updated.shelf || '-'}]`, ...prev].slice(0, 8)
        );
      } else {
        const created = await api.createItem({
          name: productName.trim(),
          sku: refCode.trim(),
          aliases: crossRefsText.trim(),
          barcode: result?.compactCode || refCode.trim(),
          category,
          supplier,
          shelf: shelf.trim().toUpperCase(),
          quantity: enteredNum,
          min_quantity: 1,
          unit: 'pcs',
          notes: notes.trim(),
        });
        await onSaved();
        setSessionHistory((prev) =>
          [`+ ${created.quantity} × ${created.name} [${created.shelf || '-'}]`, ...prev].slice(0, 8)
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
    <div className="space-y-2.5">
      {/* Scanner Input Bar */}
      <div className="erp-section-bar flex items-center justify-between">
        <span>{t.scanTitle}</span>
        {meta?.aiConfigured ? (
          <span className="inline-flex items-center gap-1 bg-green-600 text-white text-[11px] px-2 py-0.5 rounded-xs">
            <Sparkles className="h-3 w-3" /> {t.aiReady}: {meta.aiProvider}
          </span>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            className="bg-amber-400 text-slate-950 text-[11px] font-bold px-2 py-0.5 rounded-xs cursor-pointer"
          >
            {t.enableAi} →
          </button>
        )}
      </div>

      <div className="px-3 pb-3 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
          <div className="md:col-span-5">
            <label className="erp-label">{t.usbPlaceholder}</label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookupCode(codeInput);
              }}
              className="flex gap-1"
            >
              <input
                ref={inputRef}
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="A 205 885 01 23 · HU 6020 z · 0 986 494 661"
                className="erp-input mono font-semibold"
              />
              <button
                type="submit"
                disabled={busy || !codeInput.trim()}
                className="erp-toolbar-btn erp-toolbar-btn-primary shrink-0"
              >
                <Search className="h-3.5 w-3.5" /> {t.checkBtn}
              </button>
            </form>
          </div>

          <div className="md:col-span-4">
            <label className="erp-label">Foto / IA (Móvil o PC)</label>
            <label className="erp-toolbar-btn erp-toolbar-btn-primary w-full justify-center !h-[27px]">
              <Camera className="h-3.5 w-3.5" />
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
          </div>

          <div className="md:col-span-3">
            <label className="erp-label">Webcam</label>
            {!cameraActive ? (
              <button
                type="button"
                disabled={busy}
                onClick={startLiveCamera}
                className="erp-toolbar-btn w-full justify-center !h-[27px]"
              >
                <Video className="h-3.5 w-3.5 text-blue-700" />
                <span>{lang === 'es' ? 'Cámara en Vivo' : lang === 'ca' ? 'Càmera en Directe' : 'Live Camera'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopLiveCamera}
                className="erp-toolbar-btn !bg-red-600 !text-white !border-red-800 w-full justify-center !h-[27px]"
              >
                <StopCircle className="h-3.5 w-3.5" /> Stop
              </button>
            )}
          </div>
        </div>

        {cameraActive && (
          <div id="erp-live-camera-box" className="max-w-md mx-auto bg-black border border-slate-600" />
        )}
        <div id="erp-hidden-barcode-decoder" className="hidden" />

        {busy && busyStep && (
          <div className="bg-blue-50 border border-blue-400 px-3 py-2 text-xs text-blue-900 font-semibold flex items-center gap-2">
            <Globe className="h-4 w-4 animate-spin text-blue-700" />
            {busyStep}
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-400 px-3 py-2 text-xs text-red-800 font-semibold">
            {error}
          </div>
        )}

        {/* Equivalent Cross-Reference Match Alert */}
        {result && !matchedItem && result.equivalentMatches && result.equivalentMatches.length > 0 && (
          <div className="bg-amber-50 border-2 border-amber-500 p-2.5 space-y-1.5">
            <div className="text-xs font-bold text-amber-950">
              {lang === 'es'
                ? '¡EQUIVALENTE YA EN STOCK! (Otra marca/referencia del mismo recambio):'
                : lang === 'ca'
                  ? 'EQUIVALENT JA EN ESTOC! (Una altra marca/referència del mateix recanvi):'
                  : 'EQUIVALENT ALREADY IN STOCK! (Another brand/ref for the same part):'}
            </div>
            {result.equivalentMatches.map((eq) => (
              <div
                key={eq.id}
                className="bg-white border border-amber-300 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span>
                  <strong>{eq.name}</strong> · Ref: <span className="mono font-bold">{eq.sku}</span> · Stock:{' '}
                  <strong className="text-green-700">
                    {eq.quantity} {eq.unit}
                  </strong>{' '}
                  · {t.colShelf}: <span className="mono font-bold">{eq.shelf || '-'}</span> ({eq.supplier})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMatchedItem(eq);
                    setProductName(eq.name);
                    setRefCode(eq.sku);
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
                  className="erp-toolbar-btn erp-toolbar-btn-primary"
                >
                  {lang === 'es' ? 'Sumar a este stock' : lang === 'ca' ? 'Sumar a aquest estoc' : 'Update this stock'}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Result Form */}
        {result && (
          <form onSubmit={handleSaveScanned} className="border border-[#6f93bc] bg-[#cfe0f2]">
            <div
              className={`px-3 py-1.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                matchedItem ? 'bg-green-700 text-white' : 'bg-[#1b75d0] text-white'
              }`}
            >
              <span>
                {matchedItem
                  ? `${t.alreadyInStockScan} ${matchedItem.quantity} ${matchedItem.unit} (${t.colShelf}: ${matchedItem.shelf || '-'})`
                  : `${t.newPartScan}${result.aiProvider ? ` · ${result.aiProvider}` : ''}`}
              </span>
              {refCode && (
                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(
                    (result.isMercedes ? 'Mercedes ' : '') + refCode
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline text-white/95 text-[11px]"
                >
                  {t.googleRef} <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="p-3 space-y-2.5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                {previewImg && (
                  <div className="md:col-span-2 flex items-center">
                    <img
                      src={previewImg}
                      alt="Label"
                      className="h-16 w-16 object-cover border border-slate-400 bg-white"
                    />
                  </div>
                )}

                <div className={previewImg ? 'md:col-span-4' : 'md:col-span-4'}>
                  <label className="erp-label">{t.colRef}</label>
                  <input
                    type="text"
                    value={refCode}
                    onChange={(e) => setRefCode(e.target.value)}
                    className="erp-input mono font-semibold"
                  />
                </div>

                <div className={previewImg ? 'md:col-span-6' : 'md:col-span-8'}>
                  <label className="erp-label">{t.productNameLabel}</label>
                  <input
                    type="text"
                    required
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    className="erp-input erp-input-required font-semibold"
                  />
                </div>
              </div>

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

                <div className="md:col-span-4">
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
                    className="erp-input mono uppercase font-bold"
                  />
                </div>

                <div className="md:col-span-3">
                  <div className="flex items-center justify-between">
                    <label className="erp-label">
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
                        className="text-[10.5px] text-blue-800 underline cursor-pointer"
                      >
                        {qtyMode === 'add' ? t.setExactBtn : t.addToStockBtn}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      value={qtyInput}
                      onChange={(e) => setQtyInput(e.target.value)}
                      className="erp-input mono font-bold !w-20"
                    />
                    {matchedItem && (
                      <span className="text-xs text-slate-800">
                        → <strong>{previewNewTotal}</strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-6">
                  <label className="erp-label">{t.crossRefsField}</label>
                  <input
                    type="text"
                    value={crossRefsText}
                    onChange={(e) => setCrossRefsText(e.target.value)}
                    placeholder="A 654 180 11 00, F 026 407 268, HU 6020 z"
                    className="erp-input mono"
                  />
                </div>
                <div className="md:col-span-6">
                  <label className="erp-label">{t.notesLabel}</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="erp-input"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1.5 border-t border-[#9db4ce]">
                {matchedItem ? (
                  <button
                    type="button"
                    disabled={busy || matchedItem.quantity <= 0}
                    onClick={handleTakeOneOut}
                    className="erp-toolbar-btn"
                  >
                    {t.usedOne}
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="erp-toolbar-btn erp-toolbar-btn-primary"
                >
                  {busy
                    ? t.saving
                    : matchedItem
                      ? qtyMode === 'add'
                        ? `+${enteredQtyNum} · ${t.btnSave}`
                        : `${enteredQtyNum} · ${t.btnSave}`
                      : `${t.btnSave} (${enteredQtyNum})`}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Saved in Session */}
        {sessionHistory.length > 0 && (
          <div className="bg-white border border-[#9db4ce] p-2.5 space-y-1">
            <div className="text-[11px] font-bold text-slate-600 uppercase">
              {t.savedThisSession} ({sessionHistory.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sessionHistory.map((h, i) => (
                <span
                  key={`${h}-${i}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-50 border border-green-300 text-green-900 text-xs"
                >
                  <CheckCircle2 className="h-3 w-3 text-green-700" /> {h}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
