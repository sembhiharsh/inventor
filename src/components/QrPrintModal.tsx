import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Printer, QrCode } from 'lucide-react';
import type { MetaInfo, QrLabelEntry } from '../types';

interface QrPrintModalProps {
  labels: QrLabelEntry[];
  meta: MetaInfo | null;
  onClose: () => void;
}

export function QrPrintModal({ labels, meta, onClose }: QrPrintModalProps) {
  const defaultBase =
    meta?.networkUrls && meta.networkUrls.length > 0
      ? meta.networkUrls[0]
      : window.location.origin;

  const [baseUrl, setBaseUrl] = useState(defaultBase);
  const [qrImages, setQrImages] = useState<Record<number, string>>({});

  useEffect(() => {
    setBaseUrl(
      meta?.networkUrls && meta.networkUrls.length > 0
        ? meta.networkUrls[0]
        : window.location.origin
    );
  }, [meta]);

  useEffect(() => {
    if (labels.length === 0) return;
    let cancelled = false;
    const cleanBase = baseUrl.replace(/\/+$/, '');

    Promise.all(
      labels.map(async (label, idx) => {
        const fullUrl = `${cleanBase}${label.url}`;
        const dataUrl = await QRCode.toDataURL(fullUrl, {
          width: 240,
          margin: 1,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        return [idx, dataUrl] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const map: Record<number, string> = {};
      for (const [idx, img] of pairs) map[idx] = img;
      setQrImages(map);
    });

    return () => {
      cancelled = true;
    };
  }, [labels, baseUrl]);

  if (labels.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between no-print shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                Printable QR Stickers ({labels.length})
              </h2>
              <p className="text-xs text-slate-500">
                Stick these on your racks, bins, or tools. Scan with your phone camera to open the
                item or bin instantly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2 no-print shrink-0">
          <label className="text-xs font-bold text-slate-700 shrink-0">QR Link Base URL:</label>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono-code focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            <Printer className="h-4 w-4" /> Print Labels
          </button>
        </div>

        <div id="qr-print-sheet" className="p-5 overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {labels.map((label, idx) => (
              <div
                key={`${label.code}-${idx}`}
                className="border-2 border-dashed border-slate-400 rounded-xl p-3.5 bg-white flex flex-col items-center text-center break-inside-avoid"
              >
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  {label.kind === 'bin' ? 'STORAGE BIN' : 'WORKSHOP ITEM'}
                </span>
                <div className="font-mono-code font-black text-xl text-slate-950 mt-0.5 leading-tight">
                  {label.code}
                </div>
                {qrImages[idx] ? (
                  <img
                    src={qrImages[idx]}
                    alt={label.code}
                    className="w-32 h-32 my-2"
                  />
                ) : (
                  <div className="w-32 h-32 my-2 bg-slate-100 rounded-lg animate-pulse" />
                )}
                <div className="font-bold text-xs text-slate-900 line-clamp-2 leading-snug">
                  {label.title}
                </div>
                {label.subtitle && (
                  <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                    {label.subtitle}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
