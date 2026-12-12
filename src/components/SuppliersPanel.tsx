import { useState } from 'react';
import { Plus, Trash2, Sparkles, Building2 } from 'lucide-react';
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
      if (geminiKey.trim()) {
        payload.geminiKey = geminiKey.trim();
        localStorage.setItem('fyloxa_gemini_key', geminiKey.trim());
      }
      if (grokKey.trim()) {
        payload.grokKey = grokKey.trim();
        localStorage.setItem('fyloxa_grok_key', grokKey.trim());
      }
      localStorage.setItem('fyloxa_preferred_ai', preferredAi);
      const res = await api.saveAiKey(payload);
      setGeminiKey('');
      setGrokKey('');
      await onChanged();
      setKeyMsg(
        res.aiConfigured
          ? `Saved! AI + Internet Search active (${res.aiProvider}).`
          : 'AI settings updated.'
      );
    } catch (error) {
      setKeyMsg(error instanceof Error ? error.message : 'Failed to save key.');
    } finally {
      setSavingKey(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Suppliers Card */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-zinc-900">
              {t.allSuppliers} ({suppliers.length})
            </h2>
            <p className="text-xs text-zinc-500">{t.suppliersSubtitle}</p>
          </div>
        </div>

        <form onSubmit={handleAddSupplier} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t.newSupplierPlaceholder}
            className="flex-1 rounded-xl border border-zinc-300 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-600"
          />
          <input
            type="text"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder={t.codePlaceholder}
            className="w-24 rounded-xl border border-zinc-300 px-3 py-2 text-sm mono focus:outline-none focus:border-blue-600"
          />
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 px-2">
            <input
              type="checkbox"
              checked={isMercedes}
              onChange={(e) => setIsMercedes(e.target.checked)}
            />
            Mercedes OEM
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" /> {t.addBtn}
          </button>
        </form>
        {err && <p className="text-xs text-rose-600 font-medium">{err}</p>}

        <div className="border border-zinc-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-xs font-semibold text-zinc-500 sticky top-0">
              <tr>
                <th className="px-4 py-2.5">{t.colSupplier}</th>
                <th className="px-4 py-2.5">{t.codePlaceholder}</th>
                <th className="px-4 py-2.5 text-right">{t.parts}</th>
                <th className="px-4 py-2.5 text-right">{t.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-2.5 font-medium text-zinc-900">
                    {s.name}
                    {s.is_mercedes ? (
                      <span className="ml-2 text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded-full">
                        Mercedes OEM
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5 text-xs mono text-zinc-500">{s.code || '—'}</td>
                  <td className="px-4 py-2.5 text-right text-xs mono font-semibold text-zinc-700">
                    {s.item_count ?? 0}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-2.5 text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectSupplier(s.name)}
                        className="text-blue-600 hover:underline font-semibold cursor-pointer"
                      >
                        {t.viewParts}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s)}
                        className="p-1 text-zinc-400 hover:text-rose-600 cursor-pointer"
                        title="Delete"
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
      </div>

      {/* AI Scanner Settings Card */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-zinc-900">
            <Sparkles className="h-4 w-4 text-blue-600" />
            AI Scanner + Internet Cross-Ref Lookup (Gemini / Grok)
          </div>
          <span
            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
              meta?.aiConfigured
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-zinc-100 text-zinc-600'
            }`}
          >
            {meta?.aiConfigured ? `${t.active}: ${meta.aiProvider}` : t.notConfigured}
          </span>
        </div>

        <p className="text-xs text-zinc-600 leading-relaxed">{t.aiHelpText}</p>

        <form onSubmit={handleSaveAiKey} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-zinc-700 mb-1">
                <span>Google Gemini API Key</span>
                {meta?.hasGeminiKey && <span className="text-emerald-600">Saved</span>}
              </label>
              <input
                type="password"
                name="fyloxa_gemini_api_key"
                autoComplete="new-password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder={meta?.hasGeminiKey ? '•••••••• (saved)' : 'AIza... / AQ....'}
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs mono focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-zinc-700 mb-1">
                <span>xAI Grok API Key</span>
                {meta?.hasGrokKey && <span className="text-emerald-600">Saved</span>}
              </label>
              <input
                type="password"
                name="fyloxa_grok_api_key"
                autoComplete="new-password"
                value={grokKey}
                onChange={(e) => setGrokKey(e.target.value)}
                placeholder={meta?.hasGrokKey ? '•••••••• (saved)' : 'xai-...'}
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs mono focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-zinc-600">
              <span>Preferred AI:</span>
              <select
                value={preferredAi}
                onChange={(e) => setPreferredAi(e.target.value as 'auto' | 'gemini' | 'grok')}
                className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800"
              >
                <option value="auto">Auto (Gemini first)</option>
                <option value="gemini">Gemini</option>
                <option value="grok">Grok (xAI)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={savingKey}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              {savingKey ? t.saving : t.saveKey}
            </button>
          </div>
        </form>
        {keyMsg && <p className="text-xs font-semibold text-emerald-700">{keyMsg}</p>}

        {meta?.storageMode === 'sqlite-ephemeral' && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900">
            <strong>Vercel Cloud Storage Tip:</strong> Right now Vercel is using temporary storage
            (which resets on redeploys). In your Vercel Dashboard for <strong>romo.fyloxa.com</strong>,
            go to <strong>Storage → Add Neon Postgres</strong> (free) to save your stock &amp; log
            permanently across all phones and PCs, and add <code>GEMINI_API_KEY</code> in{' '}
            <strong>Settings → Environment Variables</strong>.
          </div>
        )}
      </div>
    </div>
  );
}
