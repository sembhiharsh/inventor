import { useState } from 'react';
import { X, Download, Upload, Trash2, RotateCcw, Database } from 'lucide-react';
import type { InventoryItem, MetaInfo } from '../types';
import { api } from '../api';

interface CsvToolsModalProps {
  open: boolean;
  items: InventoryItem[];
  meta: MetaInfo | null;
  onClose: () => void;
  onDataChanged: () => Promise<void>;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function CsvToolsModal({
  open,
  items,
  meta,
  onClose,
  onDataChanged,
}: CsvToolsModalProps) {
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  function handleExportCsv() {
    const headers = [
      'name',
      'aliases',
      'sku',
      'item_type',
      'category',
      'location_code',
      'location_zone',
      'quantity',
      'min_quantity',
      'unit',
      'unit_cost',
      'status',
      'supplier',
      'notes',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = items.map((i) =>
      [
        esc(i.name),
        esc(i.aliases),
        esc(i.sku),
        esc(i.item_type),
        esc(i.category),
        esc(i.location_code || ''),
        esc(i.location_zone || ''),
        i.quantity,
        i.min_quantity,
        esc(i.unit),
        i.unit_cost,
        esc(i.status),
        esc(i.supplier),
        esc(i.notes),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workshop-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Exported ${items.length} items to CSV.`);
  }

  async function handleJsonBackup() {
    setBusy(true);
    try {
      const backup = await api.getBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shopvault-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('Downloaded full JSON backup.');
    } finally {
      setBusy(false);
    }
  }

  async function handleImportCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        setStatusMsg('CSV must have a header row and at least 1 item row.');
        return;
      }
      const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
      const rows = lines.slice(1).map((line) => {
        const cols = parseCsvLine(line);
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
          obj[h] = cols[i] ?? '';
        });
        return obj;
      });
      const result = await api.importItems(rows);
      await onDataChanged();
      setStatusMsg(
        `Import complete: ${result.imported} new items added, ${result.updated} existing items updated (no duplicates created!).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to import CSV.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function handleClearSample() {
    setBusy(true);
    try {
      await api.clearSample();
      await onDataChanged();
      setStatusMsg('Demo sample data removed. Your workshop is ready for your real inventory!');
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreSample() {
    setBusy(true);
    try {
      await api.restoreSample();
      await onDataChanged();
      setStatusMsg('Sample workshop items restored.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">Data, Backup & CSV Tools</h2>
              <p className="text-xs text-slate-500">
                Everything is stored locally in <span className="font-mono-code">data/workshop.db</span>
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

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleExportCsv}
              className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-slate-50 hover:bg-white text-left transition-all cursor-pointer"
            >
              <Download className="h-5 w-5 text-emerald-600" />
              <div className="font-bold text-sm text-slate-900 mt-2">Export to Excel (CSV)</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Download your full inventory spreadsheet.
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleJsonBackup}
              className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-slate-50 hover:bg-white text-left transition-all cursor-pointer"
            >
              <Database className="h-5 w-5 text-blue-600" />
              <div className="font-bold text-sm text-slate-900 mt-2">Download Full Backup</div>
              <div className="text-xs text-slate-500 mt-0.5">
                JSON snapshot of bins, items & logs.
              </div>
            </button>
          </div>

          <div className="rounded-xl border border-dashed border-slate-300 p-4 bg-slate-50/70">
            <div className="font-bold text-sm text-slate-900">Bulk Import from CSV</div>
            <p className="text-xs text-slate-500 mt-1">
              Columns supported: <span className="font-mono-code">name, aliases, sku, item_type, category, location_code, quantity, min_quantity, unit, supplier, notes</span>. Existing items with the same name or SKU are updated automatically instead of duplicated.
            </p>
            <label className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer">
              <Upload className="h-4 w-4" /> Choose CSV File
              <input type="file" accept=".csv,text/csv" onChange={handleImportCsv} className="hidden" />
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-sm text-slate-900">Sample Demo Data</div>
              <div className="text-xs text-slate-500 mt-0.5">
                {meta?.hasSampleData
                  ? 'Clear the pre-loaded sample items when ready to enter your real shop.'
                  : 'Reload sample workshop items if you want to test features.'}
              </div>
            </div>
            {meta?.hasSampleData ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleClearSample}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold shrink-0 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear Demo Data
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleRestoreSample}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Load Demo
              </button>
            )}
          </div>

          {statusMsg && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
