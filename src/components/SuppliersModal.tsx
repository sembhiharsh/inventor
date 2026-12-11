import { useState } from 'react';
import type { MetaInfo, Supplier } from '../types';
import { api } from '../api';

interface SuppliersModalProps {
  open: boolean;
  suppliers: Supplier[];
  meta: MetaInfo | null;
  onClose: () => void;
  onSelectSupplier: (name: string) => void;
  onChanged: () => Promise<void>;
}

export function SuppliersModal({
  open,
  suppliers,
  meta,
  onClose,
  onSelectSupplier,
  onChanged,
}: SuppliersModalProps) {
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [isMercedes, setIsMercedes] = useState(false);

  const [geminiKey, setGeminiKey] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState('');
  const [err, setErr] = useState('');

  if (!open) return null;

  async function handleAddSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setErr('');
    try {
      await api.addSupplier({
        name: newName.trim(),
        code: newCode.trim(),
        is_mercedes: isMercedes,
      });
      setNewName('');
      setNewCode('');
      setIsMercedes(false);
      await onChanged();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to add supplier.');
    }
  }

  async function handleDelete(s: Supplier) {
    if (!window.confirm(`Remove supplier "${s.name}" from the list?`)) return;
    await api.deleteSupplier(s.id);
    await onChanged();
  }

  async function handleSaveAiKey(e: React.FormEvent) {
    e.preventDefault();
    setSavingKey(true);
    setKeyMsg('');
    try {
      const res = await api.saveAiKey({ geminiKey: geminiKey.trim() });
      setGeminiKey('');
      await onChanged();
      setKeyMsg(
        res.aiConfigured
          ? `Saved! AI Label Scanner is now active (${res.aiProvider}).`
          : 'AI key cleared.'
      );
    } catch (error) {
      setKeyMsg(error instanceof Error ? error.message : 'Could not save key.');
    } finally {
      setSavingKey(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-gray-300 rounded-md w-full max-w-2xl shadow-lg my-auto max-h-[90vh] flex flex-col">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <h2 className="font-semibold text-base text-gray-900">
            Suppliers & AI Scanner Setup
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-500 hover:text-gray-800 text-sm px-2 py-1 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-4 space-y-5 overflow-y-auto">
          {/* Add Supplier */}
          <form onSubmit={handleAddSupplier} className="space-y-2">
            <div className="text-xs font-semibold text-gray-700 uppercase">
              All Suppliers ({suppliers.length})
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New supplier name (e.g. AutoParts SL)"
                className="flex-1 border border-gray-300 rounded px-2.5 py-1.5 text-sm"
              />
              <input
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="Code"
                className="w-24 border border-gray-300 rounded px-2.5 py-1.5 text-sm"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-gray-700 px-1">
                <input
                  type="checkbox"
                  checked={isMercedes}
                  onChange={(e) => setIsMercedes(e.target.checked)}
                />
                Mercedes
              </label>
              <button
                type="submit"
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium cursor-pointer"
              >
                Add
              </button>
            </div>
            {err && <p className="text-xs text-red-600">{err}</p>}
          </form>

          {/* Suppliers Table */}
          <div className="border border-gray-200 rounded max-h-60 overflow-y-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Supplier Name</th>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2 text-right">Items</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-gray-50">
                    <td className="px-3 py-2 font-medium text-gray-900">
                      {s.name}
                      {s.is_mercedes ? (
                        <span className="ml-2 text-[11px] bg-gray-200 text-gray-800 px-1.5 py-0.5 rounded">
                          Mercedes
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-500 font-mono">{s.code || '-'}</td>
                    <td className="px-3 py-2 text-right text-xs font-mono">
                      {s.item_count ?? 0}
                    </td>
                    <td className="px-3 py-2 text-right space-x-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSupplier(s.name);
                          onClose();
                        }}
                        className="text-blue-700 hover:underline cursor-pointer"
                      >
                        Filter
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s)}
                        className="text-red-600 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* AI Label Reader Setup */}
          <div className="border-t border-gray-200 pt-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-gray-700 uppercase">
                AI Photo Label Scanner (Gemini API)
              </div>
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded ${
                  meta?.aiConfigured
                    ? 'bg-green-100 text-green-800'
                    : 'bg-gray-100 text-gray-600'
                }`}
              >
                {meta?.aiConfigured ? `Active (${meta.aiProvider})` : 'Not configured'}
              </span>
            </div>
            <p className="text-xs text-gray-600">
              Paste a free Google Gemini API key (from{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-blue-700 underline"
              >
                aistudio.google.com/apikey
              </a>
              ) so taking a photo of any Mercedes box or bag automatically reads the OEM reference
              and part name. Saved only on this PC.
            </p>
            <form onSubmit={handleSaveAiKey} className="flex gap-2">
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="Paste Gemini API key (AIza...)"
                className="flex-1 border border-gray-300 rounded px-2.5 py-1.5 text-sm font-mono"
              />
              <button
                type="submit"
                disabled={savingKey}
                className="px-3.5 py-1.5 bg-gray-800 hover:bg-gray-900 text-white rounded text-sm font-medium cursor-pointer"
              >
                {savingKey ? 'Saving...' : 'Save Key'}
              </button>
            </form>
            {keyMsg && <p className="text-xs text-green-700">{keyMsg}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
