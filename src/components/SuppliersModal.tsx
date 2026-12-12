import { useState } from 'react';
import { X, Building2, Sparkles, Plus, Trash2 } from 'lucide-react';
import type { MetaInfo, Supplier } from '../types';
import { api } from '../api';
import { STRINGS, type Lang } from '../i18n';

interface SuppliersModalProps {
  open: boolean;
  lang: Lang;
  suppliers: Supplier[];
  meta: MetaInfo | null;
  onClose: () => void;
  onSelectSupplier: (name: string) => void;
  onChanged: () => Promise<void>;
}

export function SuppliersModal({
  open,
  lang,
  suppliers,
  meta,
  onClose,
  onSelectSupplier,
  onChanged,
}: SuppliersModalProps) {
  const t = STRINGS[lang];
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [isMercedes, setIsMercedes] = useState(false);

  const [geminiKey, setGeminiKey] = useState('');
  const [grokKey, setGrokKey] = useState('');
  const [preferredAi, setPreferredAi] = useState<'auto' | 'gemini' | 'grok'>(
    meta?.preferredAi || 'auto'
  );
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
      const payload: { geminiKey?: string; grokKey?: string; preferredAi?: string } = {
        preferredAi,
      };
      if (geminiKey.trim()) payload.geminiKey = geminiKey.trim();
      if (grokKey.trim()) payload.grokKey = grokKey.trim();

      const res = await api.saveAiKey(payload);
      setGeminiKey('');
      setGrokKey('');
      await onChanged();
      setKeyMsg(
        res.aiConfigured
          ? `Saved! AI + Internet Search active (${res.aiProvider}).`
          : 'AI keys updated.'
      );
    } catch (error) {
      setKeyMsg(error instanceof Error ? error.message : 'Could not save key.');
    } finally {
      setSavingKey(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-auto max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-slate-900">{t.suppliersTitle}</h2>
              <p className="text-xs text-slate-500">{t.suppliersSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Add Supplier */}
          <form onSubmit={handleAddSupplier} className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {t.allSuppliers} ({suppliers.length})
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t.newSupplierPlaceholder}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
              />
              <input
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder={t.codePlaceholder}
                className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600"
              />
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 px-1.5">
                <input
                  type="checkbox"
                  checked={isMercedes}
                  onChange={(e) => setIsMercedes(e.target.checked)}
                />
                Mercedes
              </label>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-sm font-medium cursor-pointer"
              >
                <Plus className="h-4 w-4" /> {t.addBtn}
              </button>
            </div>
            {err && <p className="text-xs text-rose-600">{err}</p>}
          </form>

          {/* Suppliers List */}
          <div className="border border-slate-200 rounded-xl max-h-60 overflow-y-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 sticky top-0">
                <tr>
                  <th className="px-3.5 py-2.5">Supplier Name</th>
                  <th className="px-3.5 py-2.5">Code</th>
                  <th className="px-3.5 py-2.5 text-right">Parts</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-3.5 py-2.5 font-medium text-slate-900">
                      {s.name}
                      {s.is_mercedes ? (
                        <span className="ml-2 text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded">
                          Mercedes
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-slate-500 mono">{s.code || '—'}</td>
                    <td className="px-3.5 py-2.5 text-right text-xs mono font-semibold text-slate-700">
                      {s.item_count ?? 0}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSupplier(s.name);
                            onClose();
                          }}
                          className="text-blue-700 hover:underline font-medium cursor-pointer"
                        >
                          {t.viewParts}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s)}
                          title="Delete supplier"
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* AI Scanner Keys (Gemini + Grok) */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                AI Scanner + Internet Search (Gemini / Grok)
              </div>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  meta?.aiConfigured
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {meta?.aiConfigured ? `${t.active}: ${meta.aiProvider}` : t.notConfigured}
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {t.aiHelpText}
            </p>

            <form onSubmit={handleSaveAiKey} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="flex items-center justify-between text-[11px] font-semibold text-slate-700 mb-1">
                    <span>Google Gemini API Key (with Google Search)</span>
                    {meta?.hasGeminiKey && (
                      <span className="text-emerald-700">Saved</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder={meta?.hasGeminiKey ? '•••••••• (saved — paste to replace)' : 'AIza...'}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs mono focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="flex items-center justify-between text-[11px] font-semibold text-slate-700 mb-1">
                    <span>xAI Grok API Key</span>
                    {meta?.hasGrokKey && (
                      <span className="text-emerald-700">Saved</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={grokKey}
                    onChange={(e) => setGrokKey(e.target.value)}
                    placeholder={meta?.hasGrokKey ? '•••••••• (saved — paste to replace)' : 'xai-...'}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs mono focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>Preferred:</span>
                  <select
                    value={preferredAi}
                    onChange={(e) => setPreferredAi(e.target.value as 'auto' | 'gemini' | 'grok')}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                  >
                    <option value="auto">Auto (Gemini first)</option>
                    <option value="gemini">Gemini + Google Search</option>
                    <option value="grok">Grok (xAI)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={savingKey}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs sm:text-sm font-medium cursor-pointer"
                >
                  {savingKey ? t.saving : t.saveKey}
                </button>
              </div>
            </form>
            {keyMsg && <p className="text-xs font-medium text-emerald-700">{keyMsg}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
