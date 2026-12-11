import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import type { Item, MetaInfo, Supplier } from './types';
import { ItemForm } from './components/ItemForm';
import { ScanModal } from './components/ScanModal';
import { SuppliersModal } from './components/SuppliersModal';

function cleanCode(s: string) {
  return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export default function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [suppliersOpen, setSuppliersOpen] = useState(false);

  const loadData = useCallback(async () => {
    const [itemsData, supsData, metaData] = await Promise.all([
      api.getItems(),
      api.getSuppliers(),
      api.getMeta(),
    ]);
    setItems(itemsData);
    setSuppliers(supsData);
    setMeta(metaData);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qCompact = cleanCode(q);

    return items.filter((item) => {
      if (supplierFilter !== 'all') {
        if ((item.supplier || '').toLowerCase() !== supplierFilter.toLowerCase()) return false;
      }
      if (onlyLowStock && item.quantity > item.min_quantity) return false;

      if (q) {
        if (
          qCompact.length >= 4 &&
          (cleanCode(item.sku).includes(qCompact) || cleanCode(item.barcode).includes(qCompact))
        ) {
          return true;
        }
        const hay = `${item.name} ${item.sku} ${item.barcode} ${item.supplier} ${item.shelf} ${item.notes}`.toLowerCase();
        return q
          .split(/\s+/)
          .filter(Boolean)
          .every((word) => hay.includes(word));
      }
      return true;
    });
  }, [items, search, supplierFilter, onlyLowStock]);

  const lowCount = useMemo(
    () => items.filter((i) => i.quantity <= i.min_quantity).length,
    [items]
  );

  const hasSampleItems = useMemo(() => items.some((i) => i.is_sample === 1), [items]);

  async function handleQtyChange(item: Item, delta: number) {
    await api.adjustItem(item.id, delta);
    await loadData();
  }

  async function handleDelete(item: Item) {
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    await api.deleteItem(item.id);
    await loadData();
  }

  async function handleClearSample() {
    if (!window.confirm('Remove the pre-loaded sample items so you can start with a clean list?')) {
      return;
    }
    await api.clearSample();
    await loadData();
  }

  function handleExportCsv() {
    const headers = ['Reference', 'Product Name', 'Supplier', 'Shelf', 'Quantity', 'Min Stock', 'Unit', 'Notes'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredItems.map((i) =>
      [esc(i.sku), esc(i.name), esc(i.supplier), esc(i.shelf), i.quantity, i.min_quantity, esc(i.unit), esc(i.notes)].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workshop-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Simple Top Header */}
      <header className="bg-white border-b border-gray-300">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-gray-900">Workshop Inventory</h1>
            <p className="text-xs text-gray-500">
              {items.length} items tracked · {suppliers.length} suppliers
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium cursor-pointer"
            >
              Scan Label (AI)
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setFormOpen(true);
              }}
              className="px-3.5 py-1.5 bg-gray-800 hover:bg-gray-900 text-white rounded text-sm font-medium cursor-pointer"
            >
              + Add Item
            </button>
            <button
              type="button"
              onClick={() => setSuppliersOpen(true)}
              className="px-3 py-1.5 border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 rounded text-sm cursor-pointer"
            >
              Suppliers & AI
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 rounded text-sm cursor-pointer"
            >
              Export CSV
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl w-full mx-auto px-4 py-5 flex-1 space-y-4">
        {/* Search & Supplier Filter Bar */}
        <div className="bg-white border border-gray-300 rounded-md p-3 flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Check before buying: search Mercedes ref (A205...), product name, shelf..."
            className="flex-1 border border-gray-300 rounded px-3 py-2 text-sm"
          />

          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="border border-gray-300 rounded px-3 py-2 text-sm bg-white sm:w-56"
          >
            <option value="all">All Suppliers ({suppliers.length})</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyLowStock((v) => !v)}
            className={`px-3 py-2 rounded text-sm border cursor-pointer shrink-0 ${
              onlyLowStock
                ? 'bg-red-50 border-red-400 text-red-800 font-medium'
                : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
            }`}
          >
            Low Stock ({lowCount})
          </button>
        </div>

        {/* Instant "Already Have It" Check Banner when searching */}
        {search.trim() && (
          <div
            className={`rounded-md border px-4 py-2.5 text-sm ${
              filteredItems.some((i) => i.quantity > 0)
                ? 'bg-green-50 border-green-400 text-green-900'
                : 'bg-yellow-50 border-yellow-300 text-yellow-900'
            }`}
          >
            {filteredItems.some((i) => i.quantity > 0) ? (
              <>
                <strong>Already in stock:</strong> Found {filteredItems.length} matching item(s)
                below — check the shelf before buying again.
              </>
            ) : (
              <>
                No stock found for <strong>"{search.trim()}"</strong>. Safe to order.
              </>
            )}
          </div>
        )}

        {/* Inventory Table */}
        <div className="bg-white border border-gray-300 rounded-md overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-sm text-gray-500">Loading...</div>
          ) : filteredItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-500">
              No items found. Click <strong>Scan Label (AI)</strong> or <strong>+ Add Item</strong>{' '}
              to add parts.
            </div>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-gray-50 border-b border-gray-300 text-xs uppercase text-gray-600">
                <tr>
                  <th className="px-3 py-2.5">Reference</th>
                  <th className="px-3 py-2.5">Product Name</th>
                  <th className="px-3 py-2.5">Supplier</th>
                  <th className="px-3 py-2.5">Shelf</th>
                  <th className="px-3 py-2.5 text-center">Qty</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredItems.map((item) => {
                  const isOut = item.quantity <= 0;
                  const isLow = item.quantity > 0 && item.quantity <= item.min_quantity;
                  return (
                    <tr key={item.id} className="hover:bg-gray-50">
                      <td className="px-3 py-2.5 font-mono text-xs text-gray-800 whitespace-nowrap">
                        {item.sku || '-'}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-gray-900">{item.name}</div>
                        {item.notes && (
                          <div className="text-xs text-gray-500 mt-0.5">{item.notes}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">
                        {item.supplier ? (
                          <button
                            type="button"
                            onClick={() => setSupplierFilter(item.supplier)}
                            className="hover:underline text-left cursor-pointer"
                          >
                            {item.supplier}
                          </button>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-gray-800 whitespace-nowrap">
                        {item.shelf || '-'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            disabled={item.quantity <= 0}
                            onClick={() => handleQtyChange(item, -1)}
                            className="w-7 h-7 border border-gray-300 rounded bg-white hover:bg-gray-100 disabled:opacity-40 cursor-pointer"
                          >
                            -
                          </button>
                          <span
                            className={`min-w-14 text-center font-mono font-semibold ${
                              isOut
                                ? 'text-red-600'
                                : isLow
                                  ? 'text-amber-700'
                                  : 'text-green-700'
                            }`}
                          >
                            {item.quantity} {item.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQtyChange(item, 1)}
                            className="w-7 h-7 border border-gray-300 rounded bg-white hover:bg-gray-100 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
                            setFormOpen(true);
                          }}
                          className="text-blue-700 hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </main>

      {/* Simple Footer */}
      <footer className="max-w-6xl w-full mx-auto px-4 py-3 text-xs text-gray-500 flex flex-wrap items-center justify-between gap-2">
        <div>
          Phone URL (same Wi-Fi):{' '}
          <span className="font-mono text-gray-700">
            {meta?.networkUrls?.[0] || 'http://localhost:3000'}
          </span>
        </div>
        {hasSampleItems && (
          <button
            type="button"
            onClick={handleClearSample}
            className="text-red-600 hover:underline cursor-pointer"
          >
            Remove sample items
          </button>
        )}
      </footer>

      {/* Modals */}
      <ItemForm
        open={formOpen}
        item={editingItem}
        suppliers={suppliers}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
        }}
        onSaved={loadData}
        onEditExisting={(existing) => setEditingItem(existing)}
      />

      <ScanModal
        open={scanOpen}
        meta={meta}
        suppliers={suppliers}
        onClose={() => setScanOpen(false)}
        onSaved={loadData}
        onOpenSettings={() => setSuppliersOpen(true)}
      />

      <SuppliersModal
        open={suppliersOpen}
        suppliers={suppliers}
        meta={meta}
        onClose={() => setSuppliersOpen(false)}
        onSelectSupplier={(name) => setSupplierFilter(name)}
        onChanged={loadData}
      />
    </div>
  );
}
