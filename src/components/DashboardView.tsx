import {
  PackageCheck,
  ShoppingCart,
  Wrench,
  MapPin,
  Smartphone,
  ArrowRight,
  Clock,
  RotateCcw,
  Plus,
  AlertTriangle,
} from 'lucide-react';
import type { ActiveTab, InventoryItem, MetaInfo, SummaryData } from '../types';
import { CheckBeforeBuyBar } from './CheckBeforeBuyBar';

interface DashboardViewProps {
  summary: SummaryData | null;
  items: InventoryItem[];
  meta: MetaInfo | null;
  onNavigate: (tab: ActiveTab, filterPreset?: { stock?: string; type?: string }) => void;
  onQuickAdjust: (item: InventoryItem, delta: number) => void;
  onToolAction: (item: InventoryItem) => void;
  onQuickReturnTool: (item: InventoryItem) => void;
  onEditItem: (item: InventoryItem) => void;
  onAddNewWithName: (name: string) => void;
  onShowQr: (item: InventoryItem) => void;
  onOpenScanner: () => void;
}

function formatTimeAgo(iso: string | null | undefined): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function DashboardView({
  summary,
  items,
  meta,
  onNavigate,
  onQuickAdjust,
  onToolAction,
  onQuickReturnTool,
  onEditItem,
  onAddNewWithName,
  onShowQr,
  onOpenScanner,
}: DashboardViewProps) {
  const needToBuyCount = (summary?.lowStockCount || 0) + (summary?.outOfStockCount || 0);

  return (
    <div className="space-y-6">
      <CheckBeforeBuyBar
        items={items}
        onQuickAdjust={onQuickAdjust}
        onToolAction={onToolAction}
        onEditItem={onEditItem}
        onAddNewWithName={onAddNewWithName}
        onShowQr={onShowQr}
        onOpenScanner={onOpenScanner}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('inventory', { stock: 'in_stock' })}
          className="text-left rounded-2xl bg-white p-4 border border-slate-200 hover:border-emerald-400 hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Well Stocked
            </span>
            <span className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <PackageCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2 font-mono-code">
            {summary?.wellStocked ?? 0}
          </div>
          <div className="text-xs text-emerald-700 font-medium mt-1">
            Plenty on shelf — don't re-buy
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reorder')}
          className="text-left rounded-2xl bg-white p-4 border border-slate-200 hover:border-amber-400 hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Need to Buy
            </span>
            <span className="h-8 w-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <ShoppingCart className="h-4 w-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2 font-mono-code">
            {needToBuyCount}
          </div>
          <div className="text-xs text-amber-700 font-medium mt-1">
            {summary?.outOfStockCount ?? 0} out · {summary?.lowStockCount ?? 0} low stock
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory', { type: 'tool', stock: 'checked_out' })}
          className="text-left rounded-2xl bg-white p-4 border border-slate-200 hover:border-blue-400 hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Tools Out
            </span>
            <span className="h-8 w-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Wrench className="h-4 w-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2 font-mono-code">
            {summary?.toolsCheckedOutCount ?? 0}
            <span className="text-sm font-semibold text-slate-400">
              {' '}
              / {summary?.toolsTotal ?? 0}
            </span>
          </div>
          <div className="text-xs text-blue-700 font-medium mt-1">
            {summary?.toolsMaintenanceCount ?? 0} in maintenance
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('locations')}
          className="text-left rounded-2xl bg-white p-4 border border-slate-200 hover:border-slate-400 hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Bins & Racks
            </span>
            <span className="h-8 w-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <MapPin className="h-4 w-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2 font-mono-code">
            {summary?.locationsCount ?? 0}
          </div>
          <div className="text-xs text-slate-600 font-medium mt-1">
            {summary?.totalItems ?? 0} total items tracked
          </div>
        </button>
      </div>

      {/* Main Action Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Need to Buy + Tools Out */}
        <div className="lg:col-span-2 space-y-6">
          {/* Low / Out of Stock */}
          <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                  Only Buy These (Low or Empty)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reorder')}
                className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 cursor-pointer"
              >
                Open Shopping List <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {!summary || summary.lowStockItems.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Everything is well stocked right now. Nothing to buy!
                </div>
              ) : (
                summary.lowStockItems.map((item) => {
                  const isOut = item.quantity <= 0;
                  return (
                    <div
                      key={item.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              isOut
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {isOut ? 'OUT' : 'LOW'}
                          </span>
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {item.name}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                          <span className="font-mono-code font-semibold text-slate-700">
                            {item.quantity} / min {item.min_quantity} {item.unit}
                          </span>
                          <span>·</span>
                          <span className="font-mono-code">{item.location_code || 'No bin'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onQuickAdjust(item, Math.max(1, item.min_quantity - item.quantity + 5))
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Restock
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Tools Checked Out & Maintenance */}
          <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-blue-600" />
                <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                  Tools Checked Out & In Repair
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inventory', { type: 'tool' })}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
              >
                All Tools <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {!summary ||
              (summary.checkedOutTools.length === 0 && summary.maintenanceTools.length === 0) ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  All tools are currently back in their storage locations.
                </div>
              ) : (
                [...summary.checkedOutTools, ...summary.maintenanceTools].map((tool) => (
                  <div
                    key={tool.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            tool.status === 'checked_out'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {tool.status === 'checked_out' ? `WITH ${tool.checked_out_to}` : 'REPAIR'}
                        </span>
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {tool.name}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {tool.checked_out_note || 'No job note'} · Home:{' '}
                        <span className="font-mono-code font-semibold text-slate-700">
                          {tool.location_code || 'Unassigned'}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onQuickReturnTool(tool)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {tool.status === 'checked_out' ? 'Mark Returned' : 'Mark Fixed'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Recent Activity + Phone Wi-Fi Card */}
        <div className="space-y-6">
          {/* Phone Access Info */}
          <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 p-5">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
              <Smartphone className="h-4 w-4 text-amber-600" />
              Open on Your Phone (Shop Wi-Fi)
            </div>
            <p className="text-xs text-amber-900/80 mt-1.5 leading-relaxed">
              Walk around your racks or check stock from your phone by opening this address on the
              same Wi-Fi:
            </p>
            <div className="mt-3 space-y-1.5">
              {meta?.networkUrls && meta.networkUrls.length > 0 ? (
                meta.networkUrls.map((url) => (
                  <div
                    key={url}
                    className="font-mono-code text-xs font-bold bg-white/90 text-slate-900 px-3 py-2 rounded-lg border border-amber-200 select-all"
                  >
                    {url}
                  </div>
                ))
              ) : (
                <div className="font-mono-code text-xs bg-white/90 text-slate-800 px-3 py-2 rounded-lg border border-amber-200">
                  http://localhost:3000
                </div>
              )}
            </div>
          </div>

          {/* Recent Activity */}
          <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-slate-500" />
                <h3 className="font-bold text-slate-900 text-sm">Recent Activity</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {!summary || summary.recentTransactions.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">No activity yet.</div>
              ) : (
                summary.recentTransactions.slice(0, 8).map((tx) => (
                  <div key={tx.id} className="px-4 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">{tx.item_name}</span>
                      <span className="text-slate-400 shrink-0">
                        {formatTimeAgo(tx.created_at)}
                      </span>
                    </div>
                    <div className="text-slate-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span className="font-medium capitalize text-slate-800">
                        {tx.action.replace('_', ' ')}
                      </span>
                      {tx.qty_change !== 0 && (
                        <span
                          className={`font-mono-code font-bold ${
                            tx.qty_change > 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {tx.qty_change > 0 ? `+${tx.qty_change}` : tx.qty_change}
                        </span>
                      )}
                      {tx.person_name && <span>by {tx.person_name}</span>}
                    </div>
                    {tx.job_note && (
                      <div className="text-slate-400 mt-0.5 truncate">{tx.job_note}</div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
