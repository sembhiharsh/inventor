import { useMemo, useRef, useState } from 'react';
import {
  X,
  Zap,
  ListPlus,
  Plus,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Mic,
} from 'lucide-react';
import type { InventoryItem, ItemType, Location, Supplier } from '../types';
import { api } from '../api';

interface QuickAddModalProps {
  open: boolean;
  locations: Location[];
  suppliers: Supplier[];
  existingItems: InventoryItem[];
  onClose: () => void;
  onDataChanged: () => Promise<void>;
}

interface ParsedRow {
  raw: string;
  name: string;
  quantity: number;
  unit: string;
  item_type: ItemType;
  duplicateMatch?: InventoryItem;
}

const KNOWN_UNITS = new Set([
  'pcs',
  'pc',
  'piece',
  'pieces',
  'box',
  'boxes',
  'pack',
  'packs',
  'roll',
  'rolls',
  'can',
  'cans',
  'bottle',
  'bottles',
  'kit',
  'kits',
  'set',
  'sets',
  'pair',
  'pairs',
  'bag',
  'bags',
  'tube',
  'tubes',
  'm',
  'ft',
  'l',
  'kg',
  'lb',
  'unit',
  'units',
]);

function findLikelyDuplicate(name: string, existingItems: InventoryItem[]): InventoryItem | undefined {
  const q = name.trim().toLowerCase();
  if (q.length < 3) return undefined;
  const qTokens = q.split(/[\s,/\-_]+/).filter((t) => t.length >= 2);
  let best: { item: InventoryItem; score: number } | null = null;

  for (const item of existingItems) {
    const iName = item.name.toLowerCase();
    const iAliases = (item.aliases || '').toLowerCase();
    let score = 0;
    if (iName === q) score += 100;
    else if (iName.includes(q) || q.includes(iName)) score += 60;
    else if (iAliases.includes(q)) score += 50;

    if (qTokens.length > 0) {
      let hits = 0;
      for (const tok of qTokens) {
        if (iName.includes(tok) || iAliases.includes(tok)) hits++;
      }
      if (hits === qTokens.length && qTokens.length >= 2) score += 45;
      else if (hits >= 2) score += 25;
    }

    if (score >= 45 && (!best || score > best.score)) {
      best = { item, score };
    }
  }
  return best?.item;
}

function parseQuickLine(
  rawLine: string,
  defaultType: ItemType,
  existingItems: InventoryItem[]
): ParsedRow | null {
  const clean = rawLine.replace(/^[-*•\d.)\s]+/, '').trim();
  if (!clean) return null;

  let name = clean;
  let quantity = defaultType === 'tool' ? 1 : 1;
  let unit = defaultType === 'tool' ? 'unit' : 'pcs';
  let itemType: ItemType = defaultType;

  // Format 1: Comma separated -> "M8 bolts, 100, pcs" or "Makita drill, tool"
  if (clean.includes(',')) {
    const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);
    name = parts[0] || clean;
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i].toLowerCase();
      if (p === 'tool' || p === 'tools') {
        itemType = 'tool';
        unit = 'unit';
      } else if (p === 'part' || p === 'parts') {
        itemType = 'part';
      } else if (/^\d+(\.\d+)?$/.test(p)) {
        quantity = Number(p);
      } else {
        const numUnit = p.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)$/i);
        if (numUnit) {
          quantity = Number(numUnit[1]);
          unit = numUnit[2].toLowerCase();
        } else {
          unit = p;
        }
      }
    }
  } else {
    // Format 2: Natural speech / quick typing -> "WD-40 spray 4 cans", "6204 bearing x 8", "M8 bolts 150"
    const matchWithUnit = clean.match(/^(.*?)\s+(?:x\s*)?(\d+(?:\.\d+)?)\s+([a-zA-Z]+)$/);
    const matchTrailingNum = clean.match(/^(.*?)\s*(?:x\s*|\s+)(\d+(?:\.\d+)?)$/);
    const matchLeadingQty = clean.match(/^(\d+(?:\.\d+)?)\s+(?:([a-zA-Z]+)\s+(?:of\s+)?)?(.+)$/);

    if (matchWithUnit && KNOWN_UNITS.has(matchWithUnit[3].toLowerCase())) {
      name = matchWithUnit[1].trim();
      quantity = Number(matchWithUnit[2]);
      unit = matchWithUnit[3].toLowerCase();
    } else if (matchTrailingNum && matchTrailingNum[1].trim().length >= 2) {
      name = matchTrailingNum[1].trim();
      quantity = Number(matchTrailingNum[2]);
    } else if (matchLeadingQty && matchLeadingQty[3].trim().length >= 2) {
      const maybeUnit = (matchLeadingQty[2] || '').toLowerCase();
      if (maybeUnit && KNOWN_UNITS.has(maybeUnit)) {
        quantity = Number(matchLeadingQty[1]);
        unit = maybeUnit;
        name = matchLeadingQty[3].trim();
      } else if (!maybeUnit) {
        quantity = Number(matchLeadingQty[1]);
        name = matchLeadingQty[3].trim();
      }
    }
  }

  return {
    raw: rawLine,
    name,
    quantity: itemType === 'tool' ? 1 : Math.max(0, quantity),
    unit,
    item_type: itemType,
    duplicateMatch: findLikelyDuplicate(name, existingItems),
  };
}

export function QuickAddModal({
  open,
  locations,
  suppliers,
  existingItems,
  onClose,
  onDataChanged,
}: QuickAddModalProps) {
  const [mode, setMode] = useState<'paste' | 'rapid'>('paste');

  // Shared "Locked Bin & Supplier" controls
  const [locationId, setLocationId] = useState<string>(locations[0] ? String(locations[0].id) : '__new__');
  const [newBinCode, setNewBinCode] = useState('');
  const [newBinZone, setNewBinZone] = useState('Main Workshop');
  const [defaultType, setDefaultType] = useState<ItemType>('part');
  const [defaultCategory, setDefaultCategory] = useState('Mercedes OEM Parts');
  const [defaultSupplier, setDefaultSupplier] = useState('MB Motors S.A');

  // Mode 1: Multi-line Paste / Voice
  const [bulkText, setBulkText] = useState('');
  const [mergeDecisions, setMergeDecisions] = useState<Record<number, 'merge' | 'new' | 'skip'>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  // Mode 2: Rapid-fire single row (Enter -> Next)
  const [rapidName, setRapidName] = useState('');
  const [rapidQty, setRapidQty] = useState('1');
  const [rapidUnit, setRapidUnit] = useState('pcs');
  const [rapidAddedList, setRapidAddedList] = useState<string[]>([]);
  const [savingRapid, setSavingRapid] = useState(false);
  const rapidInputRef = useRef<HTMLInputElement>(null);

  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const parsedRows = useMemo(() => {
    const lines = bulkText.split(/\r?\n/);
    const rows: ParsedRow[] = [];
    for (const line of lines) {
      const parsed = parseQuickLine(line, defaultType, existingItems);
      if (parsed) rows.push(parsed);
    }
    return rows;
  }, [bulkText, defaultType, existingItems]);

  const rapidDuplicate = useMemo(() => {
    if (rapidName.trim().length < 3) return undefined;
    return findLikelyDuplicate(rapidName, existingItems);
  }, [rapidName, existingItems]);

  if (!open) return null;

  const isCreatingNewBin = locationId === '__new__';

  async function handleBulkSubmit() {
    if (parsedRows.length === 0) {
      setError('Type or paste at least one item line first.');
      return;
    }
    if (isCreatingNewBin && !newBinCode.trim()) {
      setError('Enter a Bin Code (like A-3-1 or DRAWER-2), or pick an existing bin.');
      return;
    }

    const payloadItems = parsedRows
      .map((row, idx) => {
        const decision = row.duplicateMatch ? mergeDecisions[idx] || 'merge' : 'new';
        if (decision === 'skip') return null;
        return {
          name: row.name,
          quantity: row.quantity,
          unit: row.unit,
          item_type: row.item_type,
          category: defaultCategory.trim() || 'General',
          supplier: defaultSupplier.trim(),
          merge_into_id: decision === 'merge' && row.duplicateMatch ? row.duplicateMatch.id : undefined,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (payloadItems.length === 0) {
      setError('All lines are marked Skip — unskip at least one item.');
      return;
    }

    setSavingBulk(true);
    setError('');
    setFeedback('');
    try {
      const result = await api.bulkQuickAdd({
        location_id: !isCreatingNewBin && locationId ? Number(locationId) : null,
        new_location_code: isCreatingNewBin ? newBinCode.trim().toUpperCase() : '',
        new_location_zone: isCreatingNewBin ? newBinZone.trim() || 'Main Workshop' : '',
        items: payloadItems,
      });
      await onDataChanged();
      if (result.location_id && isCreatingNewBin) {
        setLocationId(String(result.location_id));
        setNewBinCode('');
      }
      setBulkText('');
      setMergeDecisions({});
      setFeedback(
        `Done! Added ${result.added} new ${result.added === 1 ? 'item' : 'items'}${
          result.merged > 0 ? ` and merged stock into ${result.merged} existing items` : ''
        }. Move to your next shelf!`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save items.');
    } finally {
      setSavingBulk(false);
    }
  }

  async function handleRapidAdd(e: React.FormEvent, mergeIntoExisting = false) {
    e.preventDefault();
    if (!rapidName.trim()) return;
    if (isCreatingNewBin && !newBinCode.trim()) {
      setError('Enter a Bin Code first, or select an existing bin.');
      return;
    }

    setSavingRapid(true);
    setError('');
    setFeedback('');
    try {
      const qtyNum = defaultType === 'tool' ? 1 : Math.max(0, Number(rapidQty) || 1);
      const res = await api.bulkQuickAdd({
        location_id: !isCreatingNewBin && locationId ? Number(locationId) : null,
        new_location_code: isCreatingNewBin ? newBinCode.trim().toUpperCase() : '',
        new_location_zone: isCreatingNewBin ? newBinZone.trim() || 'Main Workshop' : '',
        items: [
          {
            name: rapidName.trim(),
            quantity: qtyNum,
            unit: defaultType === 'tool' ? 'unit' : rapidUnit.trim() || 'pcs',
            item_type: defaultType,
            category: defaultCategory.trim() || 'General',
            supplier: defaultSupplier.trim(),
            merge_into_id: mergeIntoExisting && rapidDuplicate ? rapidDuplicate.id : undefined,
          },
        ],
      });
      await onDataChanged();
      if (res.location_id && isCreatingNewBin) {
        setLocationId(String(res.location_id));
        setNewBinCode('');
      }
      const label =
        mergeIntoExisting && rapidDuplicate
          ? `Merged +${qtyNum} into ${rapidDuplicate.name}`
          : `${rapidName.trim()} (${qtyNum} ${defaultType === 'tool' ? 'tool' : rapidUnit})`;
      setRapidAddedList((prev) => [label, ...prev].slice(0, 12));
      setRapidName('');
      setRapidQty('1');
      rapidInputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add item.');
    } finally {
      setSavingRapid(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-slate-200 my-auto max-h-[93vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shadow-xs">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-black text-slate-900 text-base sm:text-lg">
                Quick Bulk Add — 1 Shelf at a Time
              </h2>
              <p className="text-xs text-slate-500">
                Lock a bin below, then dump an entire drawer in 30 seconds. Don't count exact screws — estimate!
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

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Step 1: Lock the Bin / Shelf */}
          <div className="rounded-xl bg-slate-900 text-white p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
              <MapPin className="h-4 w-4" /> Step 1 — Pick (or Create) the Shelf / Bin You Are Standing At
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1 font-semibold">
                  Storage Bin
                </label>
                <select
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  className="w-full rounded-lg bg-white text-slate-900 px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  <option value="__new__">+ Create New Bin Code...</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={String(loc.id)}>
                      {loc.code} — {loc.zone}
                    </option>
                  ))}
                  <option value="">No Bin (Unassigned)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-300 mb-1 font-semibold">
                  Supplier Name
                </label>
                <select
                  value={defaultSupplier}
                  onChange={(e) => setDefaultSupplier(e.target.value)}
                  className="w-full rounded-lg bg-white text-slate-900 px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  <option value="">Any / None</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.is_mercedes ? '★ ' : ''}
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-300 mb-1 font-semibold">
                  Default Type
                </label>
                <select
                  value={defaultType}
                  onChange={(e) => {
                    const next = e.target.value as ItemType;
                    setDefaultType(next);
                    setRapidUnit(next === 'tool' ? 'unit' : 'pcs');
                  }}
                  className="w-full rounded-lg bg-white text-slate-900 px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  <option value="part">Spare Parts (MB / OEM)</option>
                  <option value="consumable">Consumables (bolts, tape)</option>
                  <option value="tool">Tools & Equipment</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-300 mb-1 font-semibold">
                  Category
                </label>
                <input
                  type="text"
                  value={defaultCategory}
                  onChange={(e) => setDefaultCategory(e.target.value)}
                  placeholder="e.g. Mercedes OEM Parts"
                  className="w-full rounded-lg bg-white text-slate-900 px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            </div>

            {isCreatingNewBin && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-700">
                <input
                  type="text"
                  value={newBinCode}
                  onChange={(e) => setNewBinCode(e.target.value)}
                  placeholder="New Bin Code (e.g. RACK-2, DRAWER-A)"
                  className="rounded-lg bg-slate-800 border border-slate-600 text-white placeholder:text-slate-400 px-3 py-2 text-xs font-mono-code uppercase focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <input
                  type="text"
                  value={newBinZone}
                  onChange={(e) => setNewBinZone(e.target.value)}
                  placeholder="Area / Zone (e.g. Welding Wall, Red Cabinet)"
                  className="rounded-lg bg-slate-800 border border-slate-600 text-white placeholder:text-slate-400 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            )}
          </div>

          {/* Mode Toggle */}
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode('paste')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'paste' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <ListPlus className="h-4 w-4 text-amber-600" />
              Paste / Voice List (Fastest — 20 items at once)
            </button>
            <button
              type="button"
              onClick={() => setMode('rapid')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'rapid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Zap className="h-4 w-4 text-amber-600" />
              Rapid-Fire (Type + Hit Enter)
            </button>
          </div>

          {mode === 'paste' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="font-semibold">
                  Type or speak one item per line — quantity & unit are detected automatically:
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 text-amber-700 font-semibold">
                  <Mic className="h-3.5 w-3.5" /> Tip: Use phone keyboard mic!
                </span>
              </div>

              <textarea
                rows={6}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`Examples (one per line):\nM10 hex bolts 80 pcs\nBlack duct tape 4 rolls\nSilicone sealant 3 tubes\n12mm combination wrench, tool\n608 bearings x 10`}
                className="w-full rounded-xl border border-slate-300 p-3.5 text-sm font-mono-code focus:outline-none focus:ring-2 focus:ring-amber-500"
              />

              {/* Live Parsed Preview */}
              {parsedRows.length > 0 && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Preview ({parsedRows.length} items detected)</span>
                    <span className="text-slate-500 font-normal">
                      Duplicates are checked automatically
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                    {parsedRows.map((row, idx) => {
                      const decision = row.duplicateMatch
                        ? mergeDecisions[idx] || 'merge'
                        : 'new';
                      return (
                        <div
                          key={`${row.raw}-${idx}`}
                          className={`px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            row.duplicateMatch ? 'bg-amber-50/70' : 'bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">
                              {row.name}{' '}
                              <span className="font-mono-code text-slate-500 font-semibold">
                                — {row.item_type === 'tool' ? 'Tool' : `${row.quantity} ${row.unit}`}
                              </span>
                            </div>
                            {row.duplicateMatch && (
                              <div className="flex items-center gap-1 text-amber-800 font-semibold mt-0.5">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                Already have "{row.duplicateMatch.name}" (
                                {row.duplicateMatch.quantity} {row.duplicateMatch.unit} in{' '}
                                {row.duplicateMatch.location_code || 'Unassigned'})
                              </div>
                            )}
                          </div>

                          {row.duplicateMatch && (
                            <select
                              value={decision}
                              onChange={(e) =>
                                setMergeDecisions((prev) => ({
                                  ...prev,
                                  [idx]: e.target.value as 'merge' | 'new' | 'skip',
                                }))
                              }
                              className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 shrink-0"
                            >
                              <option value="merge">Add +{row.quantity} to Existing</option>
                              <option value="skip">Skip (Already Counted)</option>
                              <option value="new">Add as Separate Item</option>
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingBulk || parsedRows.length === 0}
                  onClick={handleBulkSubmit}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-sm inline-flex items-center gap-2 cursor-pointer shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  {savingBulk ? 'Saving...' : `Save All ${parsedRows.length || ''} Items`}
                </button>
              </div>
            </div>
          ) : (
            /* Rapid-Fire Single Entry */
            <div className="space-y-3">
              <form onSubmit={(e) => handleRapidAdd(e, false)} className="grid grid-cols-12 gap-2">
                <div className="col-span-12 sm:col-span-6">
                  <input
                    ref={rapidInputRef}
                    type="text"
                    autoFocus
                    value={rapidName}
                    onChange={(e) => setRapidName(e.target.value)}
                    placeholder="Item name (hit Enter to save & jump to next)..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                {defaultType !== 'tool' && (
                  <>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        value={rapidQty}
                        onChange={(e) => setRapidQty(e.target.value)}
                        placeholder="Qty"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono-code font-bold text-center focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="text"
                        value={rapidUnit}
                        onChange={(e) => setRapidUnit(e.target.value)}
                        placeholder="pcs"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </>
                )}
                <div className={defaultType === 'tool' ? 'col-span-12 sm:col-span-6' : 'col-span-4 sm:col-span-2'}>
                  <button
                    type="submit"
                    disabled={savingRapid || !rapidName.trim()}
                    className="w-full h-full min-h-10 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-sm cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </form>

              {rapidDuplicate && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-amber-900 font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    Already have <strong>{rapidDuplicate.name}</strong> ({rapidDuplicate.quantity}{' '}
                    {rapidDuplicate.unit} in {rapidDuplicate.location_code || 'Unassigned'})
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleRapidAdd(e, true)}
                    className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer"
                  >
                    Add +{rapidQty || 1} to Existing Instead
                  </button>
                </div>
              )}

              {rapidAddedList.length > 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Just Added This Session ({rapidAddedList.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {rapidAddedList.map((entry, i) => (
                      <span
                        key={`${entry}-${i}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> {entry}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
          {feedback && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              {feedback}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
