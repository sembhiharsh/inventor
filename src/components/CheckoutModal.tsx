import { useEffect, useState } from 'react';
import { X, Wrench } from 'lucide-react';
import type { InventoryItem, ToolStatus } from '../types';

interface CheckoutModalProps {
  tool: InventoryItem | null;
  onClose: () => void;
  onSubmit: (
    tool: InventoryItem,
    payload: { status: ToolStatus; person_name: string; job_note: string }
  ) => Promise<void>;
}

export function CheckoutModal({ tool, onClose, onSubmit }: CheckoutModalProps) {
  const [status, setStatus] = useState<ToolStatus>('checked_out');
  const [personName, setPersonName] = useState('');
  const [jobNote, setJobNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!tool) return;
    if (tool.status === 'available') {
      setStatus('checked_out');
      setPersonName('');
      setJobNote('');
    } else {
      setStatus('available');
      setPersonName(tool.checked_out_to || '');
      setJobNote('');
    }
    setError('');
  }, [tool]);

  if (!tool) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tool) return;
    if (status === 'checked_out' && !personName.trim()) {
      setError('Enter the name of the person taking this tool.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSubmit(tool, {
        status,
        person_name: personName.trim() || 'Workshop',
        job_note: jobNote.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">Update Tool Status</h2>
              <p className="text-xs text-slate-500 truncate max-w-64">{tool.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'checked_out', label: 'Check Out', cls: 'border-blue-500 bg-blue-50 text-blue-900' },
              { id: 'available', label: 'Returned', cls: 'border-emerald-500 bg-emerald-50 text-emerald-900' },
              { id: 'maintenance', label: 'Needs Repair', cls: 'border-amber-500 bg-amber-50 text-amber-900' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatus(opt.id as ToolStatus)}
                className={`py-2.5 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  status === opt.id
                    ? `${opt.cls} ring-2 ring-black/5`
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {status !== 'available' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {status === 'checked_out' ? 'Who is taking it? *' : 'Reported by'}
              </label>
              <input
                type="text"
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder="e.g. Marco, Bay 2, Van #1..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Job / Repair Note (optional)
            </label>
            <input
              type="text"
              value={jobNote}
              onChange={(e) => setJobNote(e.target.value)}
              placeholder={
                status === 'maintenance'
                  ? 'e.g. Needs new power cord or carbon brushes'
                  : 'e.g. Truck brake job / Building workbench'
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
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
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer"
            >
              {saving ? 'Updating...' : 'Save Status'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
