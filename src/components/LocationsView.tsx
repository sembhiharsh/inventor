import { useMemo, useState } from 'react';
import { MapPin, Plus, QrCode, Printer, Trash2, Package, ArrowRight } from 'lucide-react';
import type { InventoryItem, Location } from '../types';

interface LocationsViewProps {
  locations: Location[];
  items: InventoryItem[];
  onCreateLocation: (payload: { code: string; zone: string; description: string }) => Promise<void>;
  onDeleteLocation: (loc: Location) => Promise<void>;
  onOpenBin: (loc: Location) => void;
  onPrintBinQr: (loc: Location) => void;
  onPrintAllBinQrs: (locs: Location[]) => void;
}

export function LocationsView({
  locations,
  items,
  onCreateLocation,
  onDeleteLocation,
  onOpenBin,
  onPrintBinQr,
  onPrintAllBinQrs,
}: LocationsViewProps) {
  const [code, setCode] = useState('');
  const [zone, setZone] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const itemsByLocation = useMemo(() => {
    const map = new Map<number, InventoryItem[]>();
    for (const item of items) {
      if (item.location_id) {
        const list = map.get(item.location_id) || [];
        list.push(item);
        map.set(item.location_id, list);
      }
    }
    return map;
  }, [items]);

  const groupedByZone = useMemo(() => {
    const map = new Map<string, Location[]>();
    for (const loc of locations) {
      const list = map.get(loc.zone) || [];
      list.push(loc);
      map.set(loc.zone, list);
    }
    return Array.from(map.entries());
  }, [locations]);

  const existingZones = useMemo(
    () => Array.from(new Set(locations.map((l) => l.zone))).sort(),
    [locations]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || !zone.trim()) {
      setError('Enter both a bin/rack code (like A-3-1) and a zone/area name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onCreateLocation({
        code: code.trim().toUpperCase(),
        zone: zone.trim(),
        description: description.trim(),
      });
      setCode('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create location.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Add Location Bar */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900 text-base">Storage Racks, Shelves & Bins</h2>
            <p className="text-xs text-slate-500">
              Give every shelf or drawer a short code (e.g. A-1-1, CAB-2, WALL-1) and print QR
              stickers for instant phone lookup.
            </p>
          </div>
          {locations.length > 0 && (
            <button
              type="button"
              onClick={() => onPrintAllBinQrs(locations)}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              <Printer className="h-4 w-4" /> Print All Bin QR Labels
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
          <div className="sm:col-span-3">
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Bin Code (e.g. A-3-2)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-code uppercase focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <div className="sm:col-span-3">
            <input
              type="text"
              list="zone-suggestions"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              placeholder="Zone (e.g. Fastener Rack)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <datalist id="zone-suggestions">
              {existingZones.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
          </div>
          <div className="sm:col-span-4">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What goes here? (optional)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full h-full min-h-9 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add Bin
            </button>
          </div>
        </div>
        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
      </form>

      {/* Zones & Bins Grid */}
      {groupedByZone.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">
          No storage bins yet. Add your first rack or drawer above!
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByZone.map(([zoneName, zoneLocs]) => (
            <section key={zoneName} className="space-y-3">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-amber-600" />
                <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide">
                  {zoneName}
                </h3>
                <span className="text-xs text-slate-400 font-medium">
                  ({zoneLocs.length} {zoneLocs.length === 1 ? 'bin' : 'bins'})
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {zoneLocs.map((loc) => {
                  const binItems = itemsByLocation.get(loc.id) || [];
                  return (
                    <div
                      key={loc.id}
                      className="rounded-2xl bg-white border border-slate-200 hover:border-amber-300 p-4 shadow-2xs flex flex-col justify-between gap-3 transition-colors"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono-code font-extrabold text-base px-2.5 py-1 rounded-lg bg-slate-900 text-amber-400">
                            {loc.code}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onPrintBinQr(loc)}
                              title="Print QR sticker for this bin"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                            >
                              <QrCode className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteLocation(loc)}
                              title="Delete bin"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-600 text-slate-400 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {loc.description && (
                          <p className="text-xs text-slate-600 mt-2">{loc.description}</p>
                        )}

                        <div className="mt-3 space-y-1">
                          {binItems.length === 0 ? (
                            <p className="text-xs text-slate-400 italic">Empty bin</p>
                          ) : (
                            binItems.slice(0, 3).map((item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between text-xs bg-slate-50 px-2.5 py-1.5 rounded-lg"
                              >
                                <span className="text-slate-800 font-medium truncate pr-2">
                                  {item.name}
                                </span>
                                <span className="font-mono-code font-bold text-slate-600 shrink-0">
                                  {item.item_type === 'tool'
                                    ? item.status === 'available'
                                      ? 'IN'
                                      : 'OUT'
                                    : `${item.quantity} ${item.unit}`}
                                </span>
                              </div>
                            ))
                          )}
                          {binItems.length > 3 && (
                            <p className="text-[11px] text-slate-500 pl-1">
                              +{binItems.length - 3} more items
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenBin(loc)}
                        className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-amber-100 text-slate-800 font-semibold text-xs inline-flex items-center justify-between cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Package className="h-3.5 w-3.5" />
                          {binItems.length} {binItems.length === 1 ? 'item' : 'items'} inside
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
