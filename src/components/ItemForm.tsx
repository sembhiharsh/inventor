import { useEffect, useState } from 'react';
import type { Item, Supplier } from '../types';
import { api } from '../api';

interface ItemFormProps {
  open: boolean;
  item: Item | null;
  suppliers: Supplier[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onEditExisting: (existing: Item) => void;
}

export function ItemForm({
  open,
  item,
  suppliers,
  onClose,
  onSaved,
  onEditExisting,
}: ItemFormProps) {
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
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
      setSupplier(item.supplier || '');
      setShelf(item.shelf || '');
      setQuantity(String(item.quantity));
      setMinQty(String(item.min_quantity));
      setUnit(item.unit || 'pcs');
      setNotes(item.notes || '');
    } else {
      setSku('');
      setName('');
      setSupplier('MB Motors S.A');
      setShelf('');
      setQuantity('1');
      setMinQty('1');
      setUnit('pcs');
      setNotes('');
    }
    setDuplicates([]);
    setError('');
  }, [open, item]);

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
    }, 250);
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
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white border border-gray-300 rounded-md w-full max-w-lg shadow-lg">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <h2 className="font-semibold text-base text-gray-900">
            {item ? 'Edit Item' : 'Add New Item'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-500 hover:text-gray-800 text-sm px-2 py-1 cursor-pointer"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          {duplicates.length > 0 && (
            <div className="bg-yellow-50 border border-yellow-300 rounded p-3 text-xs space-y-1.5">
              <div className="font-semibold text-yellow-900">
                Similar item already in inventory:
              </div>
              {duplicates.slice(0, 2).map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2">
                  <span>
                    <strong>{d.name}</strong> ({d.sku || 'no ref'}) — Qty: {d.quantity}{' '}
                    {d.shelf ? `| Shelf ${d.shelf}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEditExisting(d)}
                    className="underline text-blue-700 font-medium shrink-0 cursor-pointer"
                  >
                    Edit instead
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Reference / OEM Code
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="e.g. A 205 885 01 23"
                className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Shelf / Bin
              </label>
              <input
                type="text"
                value={shelf}
                onChange={(e) => setShelf(e.target.value)}
                placeholder="e.g. MB-1, A2"
                className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Product Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Front Bumper Clip / Oil Filter"
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Supplier
            </label>
            <select
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="">-- Select Supplier --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Quantity</label>
              <input
                type="number"
                min={0}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Min Stock</label>
              <input
                type="number"
                min={0}
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
                className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Unit</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note (car model, extra box, etc.)"
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm"
            />
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded font-medium cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
