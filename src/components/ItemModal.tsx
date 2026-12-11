import { useEffect, useState } from 'react';
import { X, AlertTriangle, Camera, Trash2, MapPin } from 'lucide-react';
import type { InventoryItem, ItemType, Location, Supplier } from '../types';
import { api } from '../api';

interface ItemModalProps {
  open: boolean;
  editingItem: InventoryItem | null;
  initialName?: string;
  locations: Location[];
  suppliers: Supplier[];
  onClose: () => void;
  onSave: (payload: Partial<InventoryItem>, existingId?: number) => Promise<void>;
  onSwitchToExisting: (item: InventoryItem) => void;
}

const DEFAULT_CATEGORIES = [
  'Mercedes OEM Parts',
  'Fasteners',
  'Abrasives',
  'Tapes & Adhesives',
  'Fluids & Chemicals',
  'Bearings & Mechanical',
  'Electrical',
  'Plumbing & Fittings',
  'Welding',
  'Power Tools',
  'Hand Tools',
  'Measuring & Testing',
  'Safety / PPE',
  'Wood & Raw Material',
  'General',
];

const DEFAULT_UNITS = ['pcs', 'box', 'pack', 'rolls', 'cans', 'bottles', 'L', 'm', 'ft', 'kits', 'sets', 'unit'];

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image.'));
      img.onload = () => {
        const maxSide = 480;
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
        if (!ctx) return reject(new Error('Canvas unavailable.'));
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ItemModal({
  open,
  editingItem,
  initialName = '',
  locations,
  suppliers,
  onClose,
  onSave,
  onSwitchToExisting,
}: ItemModalProps) {
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [itemType, setItemType] = useState<ItemType>('consumable');
  const [category, setCategory] = useState('General');
  const [locationId, setLocationId] = useState<string>('');
  const [quantity, setQuantity] = useState('1');
  const [minQuantity, setMinQuantity] = useState('5');
  const [unit, setUnit] = useState('pcs');
  const [unitCost, setUnitCost] = useState('0');
  const [supplier, setSupplier] = useState('');
  const [notes, setNotes] = useState('');
  const [photoData, setPhotoData] = useState('');
  const [duplicates, setDuplicates] = useState<InventoryItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setName(editingItem.name);
      setAliases(editingItem.aliases || '');
      setSku(editingItem.sku || '');
      setBarcode(editingItem.barcode || '');
      setItemType(editingItem.item_type);
      setCategory(editingItem.category || 'General');
      setLocationId(editingItem.location_id ? String(editingItem.location_id) : '');
      setQuantity(String(editingItem.quantity));
      setMinQuantity(String(editingItem.min_quantity));
      setUnit(editingItem.unit || 'pcs');
      setUnitCost(String(editingItem.unit_cost || 0));
      setSupplier(editingItem.supplier || '');
      setNotes(editingItem.notes || '');
      setPhotoData(editingItem.photo_data || '');
    } else {
      setName(initialName);
      setAliases('');
      setSku('');
      setBarcode('');
      setItemType('consumable');
      setCategory('General');
      setLocationId(locations[0] ? String(locations[0].id) : '');
      setQuantity('1');
      setMinQuantity('5');
      setUnit('pcs');
      setUnitCost('0');
      setSupplier('');
      setNotes('');
      setPhotoData('');
    }
    setDuplicates([]);
    setError('');
  }, [open, editingItem, initialName, locations]);

  // Live duplicate detection
  useEffect(() => {
    if (!open) return;
    const q = name.trim();
    const s = sku.trim();
    if (q.length < 2 && s.length < 2) {
      setDuplicates([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .checkDuplicates(q, s, editingItem?.id)
        .then((matches) => setDuplicates(matches))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [open, name, sku, editingItem?.id]);

  if (!open) return null;

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setPhotoData(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process photo.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Item name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(
        {
          name: name.trim(),
          aliases: aliases.trim(),
          sku: sku.trim(),
          barcode: barcode.trim(),
          item_type: itemType,
          category: category.trim() || 'General',
          location_id: locationId ? Number(locationId) : null,
          quantity: itemType === 'tool' ? Math.max(1, Number(quantity) || 1) : Math.max(0, Number(quantity) || 0),
          min_quantity: itemType === 'tool' ? 1 : Math.max(0, Number(minQuantity) || 0),
          unit: unit.trim() || (itemType === 'tool' ? 'unit' : 'pcs'),
          unit_cost: Math.max(0, Number(unitCost) || 0),
          supplier: supplier.trim(),
          photo_data: photoData,
          notes: notes.trim(),
        },
        editingItem?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 my-auto max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-bold text-slate-900 text-lg">
              {editingItem ? 'Edit Workshop Item' : 'Add New Workshop Item'}
            </h2>
            <p className="text-xs text-slate-500">
              Add nicknames & bin location so anyone can find it before buying duplicates.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Live Duplicate Alert */}
          {duplicates.length > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-xs sm:text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                Wait — you may ALREADY have this in your workshop!
              </div>
              <div className="space-y-1.5">
                {duplicates.slice(0, 3).map((dup) => (
                  <div
                    key={dup.id}
                    className="bg-white rounded-lg border border-amber-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{dup.name}</div>
                      <div className="text-slate-600 flex items-center gap-2 mt-0.5">
                        <span className="font-mono-code font-bold text-emerald-700">
                          {dup.item_type === 'tool' ? dup.status : `${dup.quantity} ${dup.unit}`}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-mono-code">
                          <MapPin className="h-3 w-3 text-amber-600" />
                          {dup.location_code || 'Unassigned'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSwitchToExisting(dup)}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shrink-0 cursor-pointer"
                    >
                      Update Existing
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Type Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">
              Item Type
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'consumable', label: 'Consumable', desc: 'Screws, tape, oil, discs' },
                { id: 'part', label: 'Spare Part', desc: 'Bearings, fuses, filters' },
                { id: 'tool', label: 'Tool / Machine', desc: 'Tracked by check-out' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setItemType(t.id as ItemType);
                    if (t.id === 'tool') {
                      setUnit('unit');
                      setQuantity('1');
                      setMinQuantity('1');
                    }
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    itemType === t.id
                      ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-500/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="font-bold text-xs sm:text-sm text-slate-900">{t.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{t.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Item Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder='e.g. "M8 x 40mm Hex Bolts" or "Makita 4.5in Angle Grinder"'
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nicknames / Search Keywords (helps stop duplicate buying)
              </label>
              <input
                type="text"
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                placeholder='e.g. "cable ties, tie wraps, wire ties" or "teflon tape, white tape"'
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Storage Bin / Location
              </label>
              <select
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="">Unassigned</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={String(loc.id)}>
                    {loc.code} — {loc.zone}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Category</label>
              <input
                type="text"
                list="category-options"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <datalist id="category-options">
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            {itemType !== 'tool' && (
              <>
                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Current Qty
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-code font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Alert Below (Min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={minQuantity}
                      onChange={(e) => setMinQuantity(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-code focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Unit</label>
                    <input
                      type="text"
                      list="unit-options"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <datalist id="unit-options">
                      {DEFAULT_UNITS.map((u) => (
                        <option key={u} value={u} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                OEM Ref / Part # / SKU
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="e.g. A 205 885 01 23 or FST-M8"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-code focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Barcode (EAN / UPC / MB Label)
              </label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan or type barcode..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-code focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Supplier Name
              </label>
              <input
                type="text"
                list="supplier-options"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="Select or type supplier (e.g. MB Motors S.A)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <datalist id="supplier-options">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Unit Cost € (optional)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-code focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Photo (snap with phone or upload)
              </label>
              <div className="flex items-center gap-2.5">
                {photoData ? (
                  <div className="relative">
                    <img
                      src={photoData}
                      alt="Preview"
                      className="h-11 w-11 rounded-lg object-cover border border-slate-300"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotoData('')}
                      className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}
                <label className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 hover:border-amber-500 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                  <Camera className="h-4 w-4 text-amber-600" />
                  {photoData ? 'Replace Photo' : 'Take / Upload Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Size details, where extras are hidden, maintenance notes..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-sm font-bold cursor-pointer"
            >
              {saving ? 'Saving...' : editingItem ? 'Save Changes' : 'Add to Workshop'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
