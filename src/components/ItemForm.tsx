import { useEffect, useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import type { Item, Supplier } from '../types';
import { api } from '../api';

interface ItemFormProps {
  open: boolean;
  item: Item | null;
  initialName?: string;
  families: string[];
  suppliers: Supplier[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onEditExisting: (existing: Item) => void;
}

export function ItemForm({
  open,
  item,
  initialName = '',
  families,
  suppliers,
  onClose,
  onSaved,
  onEditExisting,
}: ItemFormProps) {
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Filters');
  const [supplier, setSupplier] = useState('MB Motors S.A');
  const [shelf, setShelf] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [minQty, setMinQty] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [notes, setNotes] = useState('');
  const [duplicates, setDuplicates] = useState<Item[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (item) {
      setSku(item.sku || '');
      setName(item.name || '');
      setCategory(item.category || 'General');
      setSupplier(item.supplier || '');
      setShelf(item.shelf || '');
      setQuantity(String(item.quantity));
      setMinQty(String(item.min_quantity));
      setUnit(item.unit || 'pcs');
      setNotes(item.notes || '');
    } else {
      setSku('');
      setName(initialName);
      setCategory('Filters');
      setSupplier('MB Motors S.A');
      setShelf('');
      setQuantity('1');
      setMinQty('1');
      setUnit('pcs');
      setNotes('');
    }
    setDuplicates([]);
    setError('');
  }, [open, item, initialName]);

  useEffect(() => {
    if (!open) return;
    const q = name.trim();
    const s = sku.trim();
    if (q.length < 3 && s.length < 3) {
      setDuplicates([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .checkDuplicate(q, s, item?.id)
        .then(setDuplicates)
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [open, name, sku, item?.id]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a product name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        sku: sku.trim(),
        barcode: sku.trim(),
        name: name.trim(),
        category: category.trim() || 'General',
        supplier: supplier.trim(),
        shelf: shelf.trim().toUpperCase(),
        quantity: Number(quantity) || 0,
        min_quantity: Number(minQty) || 0,
        unit: unit.trim() || 'pcs',
        notes: notes.trim(),
      };
      if (item) {
        await api.updateItem(item.id, payload);
      } else {
        await api.createItem(payload);
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base text-slate-900">
              {item ? 'Edit Part' : 'Add New Part'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter the OEM reference, name, supplier, and shelf location.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {duplicates.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 text-xs space-y-1.5">
              <div className="font-semibold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                Similar item already exists in your workshop:
              </div>
              {duplicates.slice(0, 2).map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded px-2.5 py-1.5"
                >
                  <span className="truncate">
                    <strong className="text-slate-900">{d.name}</strong>{' '}
                    <span className="mono text-slate-500">({d.sku || 'no ref'})</span> — Qty:{' '}
                    <strong>{d.quantity}</strong> {d.shelf ? `· Shelf ${d.shelf}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEditExisting(d)}
                    className="text-blue-700 font-semibold hover:underline shrink-0 cursor-pointer"
                  >
                    Edit instead
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reference / OEM Code
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="e.g. A 205 885 01 23"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shelf / Bin
              </label>
              <input
                type="text"
                value={shelf}
                onChange={(e) => setShelf(e.target.value)}
                placeholder="e.g. MB-1, A2"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm mono uppercase focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Product Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Front Bumper Clip / OM654 Oil Filter"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Family</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-600"
              >
                {families.map((fam) => (
                  <option key={fam} value={fam}>
                    {fam}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
              <select
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.is_mercedes ? '★ ' : ''}
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
              <input
                type="number"
                min={0}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm mono font-semibold focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Min Stock</label>
              <input
                type="number"
                min={0}
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note (car model, extra box, etc.)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
            />
          </div>

          {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-medium cursor-pointer"
            >
              {saving ? 'Saving...' : item ? 'Save Changes' : 'Add Part'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
