import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Boxes,
  MapPin,
  ShoppingCart,
  History,
  Plus,
  Database,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Zap,
  ScanBarcode,
} from 'lucide-react';
import { api } from './api';
import type {
  ActiveTab,
  InventoryItem,
  Location,
  MetaInfo,
  QrLabelEntry,
  SummaryData,
  Supplier,
  ToolStatus,
  Transaction,
} from './types';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { LocationsView } from './components/LocationsView';
import { ReorderView } from './components/ReorderView';
import { ActivityView } from './components/ActivityView';
import { ItemModal } from './components/ItemModal';
import { CheckoutModal } from './components/CheckoutModal';
import { QrPrintModal } from './components/QrPrintModal';
import { CsvToolsModal } from './components/CsvToolsModal';
import { QuickAddModal } from './components/QuickAddModal';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [meta, setMeta] = useState<MetaInfo | null>(null);

  // Inventory filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [supplierFilter, setSupplierFilter] = useState('all');

  // Modals
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [prefillName, setPrefillName] = useState('');
  const [checkoutTool, setCheckoutTool] = useState<InventoryItem | null>(null);
  const [qrLabels, setQrLabels] = useState<QrLabelEntry[]>([]);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  const showToast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [sumData, itemsData, locsData, supsData, txData, metaData] = await Promise.all([
        api.getSummary(),
        api.getItems(),
        api.getLocations(),
        api.getSuppliers(),
        api.getTransactions(),
        api.getMeta(),
      ]);
      setSummary(sumData);
      setItems(itemsData);
      setLocations(locsData);
      setSuppliers(supsData);
      setTransactions(txData);
      setMeta(metaData);
      return { itemsData, locsData };
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load workshop data', 'err');
      return null;
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  // Initial load + handle QR deep links (?bin=A-1-1 or ?item=12)
  useEffect(() => {
    refreshAll().then((loaded) => {
      if (!loaded) return;
      const params = new URLSearchParams(window.location.search);
      const binCode = params.get('bin');
      const itemId = params.get('item');

      if (binCode) {
        const matchedLoc = loaded.locsData.find(
          (l) => l.code.toLowerCase() === binCode.toLowerCase()
        );
        if (matchedLoc) {
          setLocationFilter(String(matchedLoc.id));
          setActiveTab('inventory');
          showToast(`Opened Bin ${matchedLoc.code} (${matchedLoc.zone})`);
        }
      } else if (itemId) {
        const matchedItem = loaded.itemsData.find((i) => String(i.id) === itemId);
        if (matchedItem) {
          setSearchQuery(matchedItem.name);
          setActiveTab('inventory');
          showToast(`Opened item: ${matchedItem.name}`);
        }
      }
    });
  }, [refreshAll, showToast]);

  function handleNavigate(tab: ActiveTab, preset?: { stock?: string; type?: string }) {
    if (tab === 'inventory' && preset) {
      setSearchQuery('');
      setCategoryFilter('all');
      setLocationFilter('all');
      setTypeFilter(preset.type || 'all');
      setStockFilter(preset.stock || 'all');
    }
    setActiveTab(tab);
  }

  async function handleQuickAdjust(item: InventoryItem, delta: number) {
    try {
      const updated = await api.adjustStock(item.id, {
        delta,
        person_name: 'Workshop',
        job_note: delta > 0 ? 'Quick stock add' : 'Used in workshop',
      });
      await refreshAll();
      showToast(`${updated.name}: now ${updated.quantity} ${updated.unit}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update stock', 'err');
    }
  }

  async function handleRestock(item: InventoryItem, addQty: number) {
    try {
      const updated = await api.adjustStock(item.id, {
        delta: addQty,
        person_name: 'Workshop',
        job_note: `Restocked +${addQty} ${item.unit}`,
      });
      await refreshAll();
      showToast(`Restocked ${updated.name} (+${addQty} ${updated.unit})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restock failed', 'err');
    }
  }

  async function handleToolStatusSubmit(
    tool: InventoryItem,
    payload: { status: ToolStatus; person_name: string; job_note: string }
  ) {
    const updated = await api.updateToolStatus(tool.id, payload);
    await refreshAll();
    const label =
      updated.status === 'available'
        ? 'returned to storage'
        : updated.status === 'checked_out'
          ? `checked out to ${updated.checked_out_to}`
          : 'marked for repair';
    showToast(`${updated.name} ${label}`);
  }

  async function handleQuickReturnTool(tool: InventoryItem) {
    try {
      await handleToolStatusSubmit(tool, {
        status: 'available',
        person_name: tool.checked_out_to || 'Workshop',
        job_note: tool.status === 'maintenance' ? 'Repair completed' : 'Returned to storage',
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not return tool', 'err');
    }
  }

  async function handleSaveItem(payload: Partial<InventoryItem>, existingId?: number) {
    if (existingId) {
      const updated = await api.updateItem(existingId, payload);
      await refreshAll();
      showToast(`Saved changes to ${updated.name}`);
    } else {
      const created = await api.createItem(payload);
      await refreshAll();
      showToast(`Added ${created.name} to workshop inventory`);
    }
  }

  async function handleDeleteItem(item: InventoryItem) {
    if (!window.confirm(`Delete "${item.name}" from inventory?`)) return;
    try {
      await api.deleteItem(item.id);
      await refreshAll();
      showToast(`Deleted ${item.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  }

  async function handleCreateLocation(payload: {
    code: string;
    zone: string;
    description: string;
  }) {
    const created = await api.createLocation(payload);
    await refreshAll();
    showToast(`Added bin ${created.code} (${created.zone})`);
  }

  async function handleDeleteLocation(loc: Location) {
    if (
      !window.confirm(
        `Delete bin "${loc.code}"? Items inside will stay in inventory as Unassigned.`
      )
    ) {
      return;
    }
    try {
      await api.deleteLocation(loc.id);
      await refreshAll();
      showToast(`Deleted bin ${loc.code}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  }

  function openItemQr(item: InventoryItem) {
    setQrLabels([
      {
        kind: 'item',
        code: item.location_code || item.sku || `ITEM-${item.id}`,
        title: item.name,
        subtitle: item.location_zone || item.category,
        url: `/?item=${item.id}`,
      },
    ]);
  }

  function openBinQr(loc: Location) {
    setQrLabels([
      {
        kind: 'bin',
        code: loc.code,
        title: loc.zone,
        subtitle: loc.description || 'Scan to inspect bin',
        url: `/?bin=${encodeURIComponent(loc.code)}`,
      },
    ]);
  }

  function openAllBinQrs(locs: Location[]) {
    setQrLabels(
      locs.map((loc) => ({
        kind: 'bin',
        code: loc.code,
        title: loc.zone,
        subtitle: loc.description || 'Scan to inspect bin',
        url: `/?bin=${encodeURIComponent(loc.code)}`,
      }))
    );
  }

  const needToBuyCount = (summary?.lowStockCount || 0) + (summary?.outOfStockCount || 0);

  const navTabs: { id: ActiveTab; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'locations', label: 'Bins & QR', icon: MapPin },
    { id: 'reorder', label: 'Buy List', icon: ShoppingCart, badge: needToBuyCount },
    { id: 'activity', label: 'Log', icon: History },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f5f7] pb-20 md:pb-8">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <div className="h-9 w-9 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-xs">
                <Wrench className="h-5 w-5" />
              </div>
              <div>
                <div className="font-black text-slate-900 text-base leading-none tracking-tight">
                  ShopVault
                </div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                  Workshop Inventory
                </div>
              </div>
            </button>

            {/* Desktop Nav */}
            <nav className="hidden md:flex items-center gap-1 ml-6">
              {navTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {tab.label}
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                          active ? 'bg-amber-400 text-slate-950' : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-400 text-xs font-extrabold shadow-xs cursor-pointer"
              title="Scan Mercedes / Product Barcode"
            >
              <ScanBarcode className="h-4 w-4" />
              <span>Scan</span>
            </button>
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold shadow-xs cursor-pointer"
              title="Add 20+ items from a shelf in seconds"
            >
              <Zap className="h-4 w-4" />
              <span className="hidden sm:inline">Bulk Add</span>
            </button>
            <button
              type="button"
              onClick={() => setCsvModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              title="Backup, Export CSV, or Clear Demo Data"
            >
              <Database className="h-4 w-4 text-slate-500" />
              <span className="hidden lg:inline">Data</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setPrefillName('');
                setItemModalOpen(true);
              }}
              className="hidden md:inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-bold cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add 1</span>
            </button>
          </div>
        </div>
      </header>

      {/* Sample Data Notice */}
      {meta?.hasSampleData && (
        <div className="bg-amber-50 border-b border-amber-200 no-print">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              <strong>Demo Mode:</strong> Pre-loaded with sample workshop tools & parts so you can
              try everything right away.
            </span>
            <button
              type="button"
              onClick={() => setCsvModalOpen(true)}
              className="font-bold underline hover:text-amber-950 cursor-pointer"
            >
              Clear Demo Data / Import CSV →
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 flex-1 no-print">
        {loading ? (
          <div className="py-20 text-center text-sm text-slate-500">
            Loading your workshop inventory...
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                summary={summary}
                items={items}
                meta={meta}
                onNavigate={handleNavigate}
                onQuickAdjust={handleQuickAdjust}
                onToolAction={(tool) => setCheckoutTool(tool)}
                onQuickReturnTool={handleQuickReturnTool}
                onEditItem={(item) => {
                  setEditingItem(item);
                  setItemModalOpen(true);
                }}
                onAddNewWithName={(name) => {
                  setEditingItem(null);
                  setPrefillName(name);
                  setItemModalOpen(true);
                }}
                onShowQr={openItemQr}
                onOpenScanner={() => setScannerOpen(true)}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryView
                items={items}
                locations={locations}
                suppliers={suppliers}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                typeFilter={typeFilter}
                onTypeFilterChange={setTypeFilter}
                stockFilter={stockFilter}
                onStockFilterChange={setStockFilter}
                categoryFilter={categoryFilter}
                onCategoryFilterChange={setCategoryFilter}
                locationFilter={locationFilter}
                onLocationFilterChange={setLocationFilter}
                supplierFilter={supplierFilter}
                onSupplierFilterChange={setSupplierFilter}
                onQuickAdjust={handleQuickAdjust}
                onToolAction={(tool) => setCheckoutTool(tool)}
                onEditItem={(item) => {
                  setEditingItem(item);
                  setItemModalOpen(true);
                }}
                onDeleteItem={handleDeleteItem}
                onAddNew={() => {
                  setEditingItem(null);
                  setPrefillName('');
                  setItemModalOpen(true);
                }}
                onShowQr={openItemQr}
              />
            )}

            {activeTab === 'locations' && (
              <LocationsView
                locations={locations}
                items={items}
                onCreateLocation={handleCreateLocation}
                onDeleteLocation={handleDeleteLocation}
                onOpenBin={(loc) => {
                  setSearchQuery('');
                  setTypeFilter('all');
                  setStockFilter('all');
                  setCategoryFilter('all');
                  setLocationFilter(String(loc.id));
                  setActiveTab('inventory');
                }}
                onPrintBinQr={openBinQr}
                onPrintAllBinQrs={openAllBinQrs}
              />
            )}

            {activeTab === 'reorder' && (
              <ReorderView items={items} onRestockItem={handleRestock} />
            )}

            {activeTab === 'activity' && <ActivityView transactions={transactions} />}
          </>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-2 py-1.5 grid grid-cols-5 gap-1 no-print">
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold ${
                active ? 'text-amber-600 bg-amber-50' : 'text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="mt-0.5">{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="absolute top-1 right-2.5 h-4 min-w-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black flex items-center justify-center">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <ItemModal
        open={itemModalOpen}
        editingItem={editingItem}
        initialName={prefillName}
        locations={locations}
        suppliers={suppliers}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItem(null);
          setPrefillName('');
        }}
        onSave={handleSaveItem}
        onSwitchToExisting={(existing) => {
          setEditingItem(existing);
          setPrefillName('');
        }}
      />

      <CheckoutModal
        tool={checkoutTool}
        onClose={() => setCheckoutTool(null)}
        onSubmit={handleToolStatusSubmit}
      />

      <QrPrintModal labels={qrLabels} meta={meta} onClose={() => setQrLabels([])} />

      <CsvToolsModal
        open={csvModalOpen}
        items={items}
        meta={meta}
        onClose={() => setCsvModalOpen(false)}
        onDataChanged={async () => {
          await refreshAll();
        }}
      />

      <QuickAddModal
        open={quickAddOpen}
        locations={locations}
        suppliers={suppliers}
        existingItems={items}
        onClose={() => setQuickAddOpen(false)}
        onDataChanged={async () => {
          await refreshAll();
        }}
      />

      <BarcodeScannerModal
        open={scannerOpen}
        locations={locations}
        suppliers={suppliers}
        onClose={() => setScannerOpen(false)}
        onDataChanged={async () => {
          await refreshAll();
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 no-print">
          <div
            className={`flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-xs font-bold border ${
              toast.kind === 'err'
                ? 'bg-rose-600 text-white border-rose-700'
                : 'bg-slate-900 text-white border-slate-800'
            }`}
          >
            {toast.kind === 'err' ? (
              <AlertCircle className="h-4 w-4 text-rose-200 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}
