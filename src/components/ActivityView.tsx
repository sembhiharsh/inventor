import { useMemo, useState } from 'react';
import { Search, History, X } from 'lucide-react';
import type { Transaction } from '../types';

interface ActivityViewProps {
  transactions: Transaction[];
}

const ACTION_BADGES: Record<string, { label: string; cls: string }> = {
  stock_in: { label: 'Restocked', cls: 'bg-emerald-100 text-emerald-800' },
  stock_out: { label: 'Used', cls: 'bg-rose-100 text-rose-800' },
  checkout: { label: 'Tool Out', cls: 'bg-blue-100 text-blue-800' },
  return: { label: 'Returned', cls: 'bg-emerald-100 text-emerald-800' },
  maintenance: { label: 'Maintenance', cls: 'bg-amber-100 text-amber-800' },
  created: { label: 'New Item', cls: 'bg-slate-100 text-slate-700' },
  adjust: { label: 'Adjusted', cls: 'bg-slate-100 text-slate-700' },
};

export function ActivityView({ transactions }: ActivityViewProps) {
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return transactions;
    return transactions.filter((t) =>
      `${t.item_name} ${t.action} ${t.person_name} ${t.job_note}`.toLowerCase().includes(term)
    );
  }, [transactions, q]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <History className="h-5 w-5 text-amber-600" />
          <div>
            <h2 className="font-bold text-slate-900 text-base">Workshop Activity Log</h2>
            <p className="text-xs text-slate-500">
              Every stock change, restock, and tool check-out/return in one timeline.
            </p>
          </div>
        </div>
        <div className="relative sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by item, person, or job..."
            className="w-full rounded-xl border border-slate-300 pl-9 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No matching activity logs.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((tx) => {
              const badge = ACTION_BADGES[tx.action] || {
                label: tx.action,
                cls: 'bg-slate-100 text-slate-700',
              };
              return (
                <div
                  key={tx.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="font-semibold text-slate-900">{tx.item_name}</span>
                      {tx.qty_change !== 0 && (
                        <span
                          className={`font-mono-code font-bold text-xs ${
                            tx.qty_change > 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {tx.qty_change > 0 ? `+${tx.qty_change}` : tx.qty_change} (now{' '}
                          {tx.qty_after})
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {tx.person_name ? `By ${tx.person_name}` : 'Workshop'}
                      {tx.job_note ? ` — ${tx.job_note}` : ''}
                    </div>
                  </div>
                  <div className="text-xs text-slate-400 font-mono-code shrink-0">
                    {new Date(tx.created_at).toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
