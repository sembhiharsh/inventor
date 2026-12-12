import { useState } from 'react';
import { Plus, Trash2, Sparkles } from 'lucide-react';
import type { MetaInfo, Supplier } from '../types';
import { api } from '../api';
import { STRINGS, type Lang } from '../i18n';

interface SuppliersPanelProps {
  lang: Lang;
  suppliers: Supplier[];
  meta: MetaInfo | null;
  onSelectSupplier: (name: string) => void;
  onChanged: () => Promise<void>;
}

export function SuppliersPanel({
  lang,
  suppliers,
  meta,
  onSelectSupplier,
  onChanged,
}: SuppliersPanelProps) {
  const t = STRINGS[lang];
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [isMercedes, setIsMercedes] = useState(false);
  const [err, setErr] = useState('');

  const [geminiKey, setGeminiKey] = useState('');
  const [grokKey, setGrokKey] = useState('');
  const [preferredAi, setPreferredAi] = useState<'auto' | 'gemini' | 'grok'>(
    meta?.preferredAi || 'auto'
  );
  const [savingKey, setSavingKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState('');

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
    if (!window.confirm(`Delete "${s.name}"?`)) return;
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
          ? `OK — AI + Internet Search active (${res.aiProvider}).`
          : 'AI settings updated.'
      );
    } catch (error) {
      setKeyMsg(error instanceof Error ? error.message : 'Failed to save key.');
    } finally {
      setSavingKey(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* Section 1: Suppliers Management */}
      <div className="erp-section-bar">
        {t.allSuppliers} ({suppliers.length})
      </div>

      <div className="px-3 space-y-2.5">
        <form onSubmit={handleAddSupplier} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-6">
            <label className="erp-label">{t.colSupplier}</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.newSupplierPlaceholder}
              className="erp-input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="erp-label">{t.codePlaceholder}</label>
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Ej. 2"
              className="erp-input mono"
            />
          </div>
          <div className="sm:col-span-2 flex items-center h-[27px]">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={isMercedes}
                onChange={(e) => setIsMercedes(e.target.checked)}
              />
              Mercedes OEM
            </label>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="erp-toolbar-btn erp-toolbar-btn-primary w-full justify-center !h-[27px]"
            >
              <Plus className="h-3.5 w-3.5" /> {t.addBtn}
            </button>
          </div>
        </form>
        {err && <p className="text-xs text-red-700 font-semibold">{err}</p>}

        <div className="bg-white border border-[#8ca7c7] max-h-64 overflow-y-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-[#dce7f4] border-b border-[#8ca7c7] text-[#1a2b3c] sticky top-0">
              <tr>
                <th className="px-2.5 py-1.5 border-r border-[#b8cbe0]">{t.codePlaceholder}</th>
                <th className="px-2.5 py-1.5 border-r border-[#b8cbe0]">{t.colSupplier}</th>
                <th className="px-2.5 py-1.5 border-r border-[#b8cbe0] text-right">{t.parts}</th>
                <th className="px-2.5 py-1.5 text-right">{t.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-blue-50">
                  <td className="px-2.5 py-1.5 mono text-slate-600 border-r border-slate-100">
                    {s.code || '—'}
                  </td>
                  <td className="px-2.5 py-1.5 font-semibold text-slate-900 border-r border-slate-100">
                    {s.name}
                    {s.is_mercedes ? (
                      <span className="ml-2 text-[10px] bg-blue-100 text-blue-800 border border-blue-300 px-1.5 py-0.5 rounded-xs">
                        Mercedes OEM
                      </span>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-1.5 text-right mono font-bold border-r border-slate-100">
                    {s.item_count ?? 0}
                  </td>
                  <td className="px-2.5 py-1.5 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => onSelectSupplier(s.name)}
                      className="text-blue-700 hover:underline font-semibold cursor-pointer"
                    >
                      {t.viewParts}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(s)}
                      className="text-red-600 hover:text-red-800 inline-flex items-center cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: AI Scanner Keys */}
      <div className="erp-section-bar flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5" /> AI Scanner + Internet Search (Gemini / Grok)
        </span>
        <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-xs">
          {meta?.aiConfigured ? `${t.active}: ${meta.aiProvider}` : t.notConfigured}
        </span>
      </div>

      <form onSubmit={handleSaveAiKey} className="px-3 pb-4 space-y-2.5">
        <p className="text-xs text-slate-800">{t.aiHelpText}</p>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-4">
            <label className="erp-label">
              Google Gemini API Key {meta?.hasGeminiKey ? '(Guardada ✓)' : ''}
            </label>
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder={meta?.hasGeminiKey ? '•••••••• (saved)' : 'AIza... / AQ....'}
              className="erp-input mono"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="erp-label">
              xAI Grok API Key {meta?.hasGrokKey ? '(Guardada ✓)' : ''}
            </label>
            <input
              type="password"
              value={grokKey}
              onChange={(e) => setGrokKey(e.target.value)}
              placeholder={meta?.hasGrokKey ? '•••••••• (saved)' : 'xai-...'}
              className="erp-input mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="erp-label">Motor IA</label>
            <select
              value={preferredAi}
              onChange={(e) => setPreferredAi(e.target.value as 'auto' | 'gemini' | 'grok')}
              className="erp-input"
            >
              <option value="auto">Auto</option>
              <option value="gemini">Gemini</option>
              <option value="grok">Grok</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={savingKey}
              className="erp-toolbar-btn erp-toolbar-btn-primary w-full justify-center !h-[27px]"
            >
              {savingKey ? t.saving : t.saveKey}
            </button>
          </div>
        </div>
        {keyMsg && <p className="text-xs font-semibold text-green-800">{keyMsg}</p>}
      </form>
    </div>
  );
}
