import { useMemo, useState } from 'react';
import {
  Search,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Wrench,
  MapPin,
  Plus,
  Minus,
  CheckCircle2,
  X,
  QrCode,
  Edit3,
  ScanBarcode,
  Building2,
} from 'lucide-react';
import type { InventoryItem } from '../types';

interface CheckBeforeBuyBarProps {
  items: InventoryItem[];
  onQuickAdjust: (item: InventoryItem, delta: number) => void;
  onToolAction: (item: InventoryItem) => void;
  onEditItem: (item: InventoryItem) => void;
  onAddNewWithName: (name: string) => void;
  onShowQr: (item: InventoryItem) => void;
  onOpenScanner: () => void;
}

function compact(s: string | undefined): string {
  return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function scoreMatch(item: InventoryItem, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;

  const qCompact = compact(q);
  const name = item.name.toLowerCase();
  const aliases = (item.aliases || '').toLowerCase();
  const sku = (item.sku || '').toLowerCase();
  const skuCompact = compact(item.sku);
  const barCompact = compact(item.barcode);
  const sup = (item.supplier || '').toLowerCase();
  const cat = (item.category || '').toLowerCase();
  const loc = `${item.location_code || ''} ${item.location_zone || ''}`.toLowerCase();
  const notes = (item.notes || '').toLowerCase();

  let score = 0;
  if (qCompact.length >= 4 && (skuCompact.includes(qCompact) || barCompact.includes(qCompact))) {
    score += 110;
  }
  if (name === q) score += 100;
  else if (name.includes(q)) score += 65;
  if (aliases.includes(q)) score += 55;
  if (sku && sku.includes(q)) score += 70;
  if (sup && sup.includes(q)) score += 30;
  if (loc.includes(q)) score += 35;

  const tokens = q.split(/[\s,/\-_]+/).filter((t) => t.length >= 2);
  if (tokens.length > 0) {
    const hay = `${name} ${aliases} ${sku} ${sup} ${cat} ${loc} ${notes}`;
    let hits = 0;
    for (const token of tokens) {
      if (name.includes(token)) {
        score += 22;
        hits++;
      } else if (aliases.includes(token)) {
        score += 18;
        hits++;
      } else if (hay.includes(token)) {
        score += 10;
        hits++;
      }
    }
    if (hits === tokens.length && tokens.length > 1) score += 25;
  }
  return score;
}

export function CheckBeforeBuyBar({
  items,
  onQuickAdjust,
  onToolAction,
  onEditItem,
  onAddNewWithName,
  onShowQr,
  onOpenScanner,
}: CheckBeforeBuyBarProps) {
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    if (!query.trim()) return [];
    return items
      .map((item) => ({ item, score: scoreMatch(item, query) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((entry) => entry.item);
  }, [items, query]);

  const quickExamples = ['M8 bolt', 'zip ties', 'tape', 'WD-40', 'grinder', 'bearing'];

  return (
    <section className="rounded-2xl bg-slate-900 text-white p-5 sm:p-6 shadow-lg border border-slate-800">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              Check Before Buying — Do We Already Have It?
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Type any part, tool, nickname, or bin code before ordering so you never buy duplicates.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-5 w-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Search part name, Mercedes OEM ref (A205...), supplier, or bin...'
            className="w-full rounded-xl bg-white text-slate-900 placeholder:text-slate-400 pl-12 pr-11 py-3.5 text-sm sm:text-base font-medium shadow-inner focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenScanner}
          className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shadow-sm shrink-0 cursor-pointer"
        >
          <ScanBarcode className="h-5 w-5" />
          Scan Barcode
        </button>
      </div>

      {!query.trim() && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span>Try searching:</span>
          {quickExamples.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => setQuery(term)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
            >
              {term}
            </button>
          ))}
        </div>
      )}

      {query.trim() && (
        <div className="mt-4 space-y-2.5">
          {matches.length === 0 ? (
            <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-white text-sm">
                    Nothing matching "{query}" found in your workshop
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Looks like you don't have this yet — safe to buy, or add it now once it arrives.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onAddNewWithName(query.trim())}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Add "{query.trim()}"
              </button>
            </div>
          ) : (
            <>
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                Found {matches.length} matching {matches.length === 1 ? 'item' : 'items'} in your shop
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {matches.map((item) => {
                  const isTool = item.item_type === 'tool';
                  const isOut = !isTool && item.quantity <= 0;
                  const isLow = !isTool && item.quantity > 0 && item.quantity <= item.min_quantity;

                  let bannerBg = 'bg-emerald-50 border-emerald-200';
                  let badgeBg = 'bg-emerald-600 text-white';
                  let verdictText = `ALREADY IN STOCK (${item.quantity} ${item.unit}) — DON'T BUY`;
                  let Icon = ShieldCheck;

                  if (isTool) {
                    if (item.status === 'available') {
                      bannerBg = 'bg-emerald-50 border-emerald-200';
                      badgeBg = 'bg-emerald-600 text-white';
                      verdictText = 'WE OWN THIS TOOL — IN STORAGE';
                      Icon = Wrench;
                    } else if (item.status === 'checked_out') {
                      bannerBg = 'bg-blue-50 border-blue-200';
                      badgeBg = 'bg-blue-600 text-white';
                      verdictText = `WE OWN THIS TOOL — WITH ${item.checked_out_to.toUpperCase()}`;
                      Icon = Wrench;
                    } else {
                      bannerBg = 'bg-amber-50 border-amber-200';
                      badgeBg = 'bg-amber-600 text-white';
                      verdictText = 'WE OWN THIS TOOL — IN MAINTENANCE';
                      Icon = AlertTriangle;
                    }
                  } else if (isOut) {
                    bannerBg = 'bg-rose-50 border-rose-200';
                    badgeBg = 'bg-rose-600 text-white';
                    verdictText = 'OUT OF STOCK (0 left) — OK TO BUY';
                    Icon = XCircle;
                  } else if (isLow) {
                    bannerBg = 'bg-amber-50 border-amber-200';
                    badgeBg = 'bg-amber-600 text-white';
                    verdictText = `LOW STOCK (${item.quantity} ${item.unit}, min ${item.min_quantity}) — REORDER SOON`;
                    Icon = AlertTriangle;
                  }

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 text-slate-900 ${bannerBg} flex flex-col md:flex-row md:items-center justify-between gap-3`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {item.photo_data ? (
                          <img
                            src={item.photo_data}
                            alt={item.name}
                            className="h-14 w-14 rounded-lg object-cover border border-black/10 shrink-0 bg-white"
                          />
                        ) : (
                          <div className="h-12 w-12 rounded-lg bg-white/90 border border-black/10 flex items-center justify-center shrink-0 text-slate-600">
                            <Icon className="h-6 w-6" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wide ${badgeBg}`}
                          >
                            {verdictText}
                          </span>
                          <h3 className="font-bold text-slate-900 text-sm sm:text-base mt-1 truncate">
                            {item.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-700">
                            <span className="inline-flex items-center gap-1 font-mono-code font-bold bg-white px-2 py-0.5 rounded border border-slate-300 text-slate-900">
                              <MapPin className="h-3.5 w-3.5 text-amber-600" />
                              {item.location_code || 'Unassigned'}
                            </span>
                            {item.location_zone && (
                              <span className="font-medium text-slate-600">{item.location_zone}</span>
                            )}
                            {item.supplier && (
                              <span className="inline-flex items-center gap-1 bg-white/80 px-2 py-0.5 rounded border border-slate-200 font-semibold text-slate-700">
                                <Building2 className="h-3 w-3 text-slate-500" />
                                {item.supplier}
                              </span>
                            )}
                            {item.sku && (
                              <span className="font-mono-code text-slate-500">Ref: {item.sku}</span>
                            )}
                          </div>
                          {item.checked_out_note && isTool && item.status !== 'available' && (
                            <p className="text-xs text-slate-600 mt-1 italic">
                              Note: {item.checked_out_note}
                            </p>
                          )}
                          {item.notes && (!isTool || item.status === 'available') && (
                            <p className="text-xs text-slate-600 mt-1 line-clamp-1">{item.notes}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 self-end md:self-center">
                        {!isTool ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onQuickAdjust(item, -1)}
                              disabled={item.quantity <= 0}
                              title="Use 1"
                              className="h-9 px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-800 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" /> 1
                            </button>
                            <button
                              type="button"
                              onClick={() => onQuickAdjust(item, 1)}
                              title="Add 1"
                              className="h-9 px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" /> 1
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToolAction(item)}
                            className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs cursor-pointer"
                          >
                            {item.status === 'checked_out' ? 'Return Tool' : 'Check Out / Status'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onShowQr(item)}
                          title="QR Sticker"
                          className="h-9 w-9 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        >
                          <QrCode className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditItem(item)}
                          title="Edit Item"
                          className="h-9 w-9 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
