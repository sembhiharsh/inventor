import { useMemo, useState } from 'react';
import { ShoppingCart, Copy, Check, Download, Plus, CheckCircle2, MapPin } from 'lucide-react';
import type { InventoryItem } from '../types';

interface ReorderViewProps {
  items: InventoryItem[];
  onRestockItem: (item: InventoryItem, addQty: number) => Promise<void>;
}

export function ReorderView({ items, onRestockItem }: ReorderViewProps) {
  const [copied, setCopied] = useState(false);
  const [customQtys, setCustomQtys] = useState<Record<number, string>>({});

  const reorderItems = useMemo(() => {
    return items
      .filter((i) => i.item_type !== 'tool' && i.quantity <= i.min_quantity)
      .sort((a, b) => a.quantity - b.quantity);
  }, [items]);

  function getSuggestedBuy(item: InventoryItem): number {
    const target = Math.max(item.min_quantity * 2, item.min_quantity + 5, 1);
    return Math.max(1, Math.ceil(target - item.quantity));
  }

  function handleCopyList() {
    const lines = [
      'WORKSHOP SHOPPING LIST',
      '----------------------',
      ...reorderItems.map((i) => {
        const buyQty = Number(customQtys[i.id]) || getSuggestedBuy(i);
        const sup = i.supplier ? ` [${i.supplier}]` : '';
        return `[ ] ${i.name} — Buy ${buyQty} ${i.unit} (Have: ${i.quantity}, Bin: ${i.location_code || 'N/A'})${sup}`;
      }),
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function handleExportCsv() {
    const headers = ['Item Name', 'SKU', 'Current Qty', 'Min Qty', 'Suggested Buy', 'Unit', 'Bin', 'Supplier'];
    const rows = reorderItems.map((i) => [
      `"${i.name.replace(/"/g, '""')}"`,
      `"${(i.sku || '').replace(/"/g, '""')}"`,
      i.quantity,
      i.min_quantity,
      Number(customQtys[i.id]) || getSuggestedBuy(i),
      i.unit,
      i.location_code || '',
      `"${(i.supplier || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workshop-shopping-list-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalEstCost = reorderItems.reduce((sum, i) => {
    const buyQty = Number(customQtys[i.id]) || getSuggestedBuy(i);
    return sum + buyQty * (Number(i.unit_cost) || 0);
  }, 0);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <ShoppingCart className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900 text-base">
              Smart Shopping List ({reorderItems.length} items)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Only shows consumables & parts at or below your minimum level — everything else is
              already stocked in your shop.
            </p>
          </div>
        </div>

        {reorderItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyList}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied!' : 'Copy for Phone'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
            >
              <Download className="h-4 w-4" /> Export CSV
            </button>
          </div>
        )}
      </div>

      {reorderItems.length === 0 ? (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-10 text-center">
          <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
          <h3 className="font-bold text-emerald-950 text-base mt-3">
            You don't need to buy anything!
          </h3>
          <p className="text-sm text-emerald-800 mt-1">
            All consumables and spare parts are above their minimum stock thresholds.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
          <div className="divide-y divide-slate-100">
            {reorderItems.map((item) => {
              const isOut = item.quantity <= 0;
              const buyQty =
                customQtys[item.id] !== undefined
                  ? customQtys[item.id]
                  : String(getSuggestedBuy(item));
              const numericBuy = Math.max(1, Number(buyQty) || getSuggestedBuy(item));

              return (
                <div
                  key={item.id}
                  className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          isOut ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isOut ? 'OUT OF STOCK' : 'LOW STOCK'}
                      </span>
                      <span className="font-bold text-slate-900 text-sm sm:text-base">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-xs text-slate-600">
                      <span className="font-mono-code font-bold text-slate-900">
                        Have: {item.quantity} {item.unit}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span>Min: {item.min_quantity}</span>
                      <span className="text-slate-400">·</span>
                      <span className="inline-flex items-center gap-1 font-mono-code">
                        <MapPin className="h-3 w-3 text-amber-600" />
                        {item.location_code || 'Unassigned'}
                      </span>
                      {item.supplier && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-700 font-medium">{item.supplier}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-xs text-slate-500 font-medium">Buy qty:</label>
                    <input
                      type="number"
                      min={1}
                      value={buyQty}
                      onChange={(e) =>
                        setCustomQtys((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="w-20 rounded-xl border border-slate-300 px-2.5 py-1.5 text-sm font-mono-code font-bold text-center focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => onRestockItem(item, numericBuy)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="h-4 w-4" /> Bought & Restocked
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {totalEstCost > 0 && (
            <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>Estimated restock cost (based on saved unit costs)</span>
              <span className="font-mono-code font-bold text-sm text-slate-900">
                €{totalEstCost.toFixed(2)}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
