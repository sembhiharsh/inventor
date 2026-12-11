import { useMemo } from 'react';
import {
  Search,
  Plus,
  Minus,
  MapPin,
  Wrench,
  Package,
  Cog,
  QrCode,
  Edit3,
  Trash2,
  X,
  Building2,
} from 'lucide-react';
import type { InventoryItem, Location, Supplier } from '../types';

interface InventoryViewProps {
  items: InventoryItem[];
  locations: Location[];
  suppliers: Supplier[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  typeFilter: string;
  onTypeFilterChange: (t: string) => void;
  stockFilter: string;
  onStockFilterChange: (s: string) => void;
  categoryFilter: string;
  onCategoryFilterChange: (c: string) => void;
  locationFilter: string;
  onLocationFilterChange: (l: string) => void;
  supplierFilter: string;
  onSupplierFilterChange: (s: string) => void;
  onQuickAdjust: (item: InventoryItem, delta: number) => void;
  onToolAction: (item: InventoryItem) => void;
  onEditItem: (item: InventoryItem) => void;
  onDeleteItem: (item: InventoryItem) => void;
  onAddNew: () => void;
  onShowQr: (item: InventoryItem) => void;
}

export function InventoryView({
  items,
  locations,
  suppliers,
  searchQuery,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  stockFilter,
  onStockFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  locationFilter,
  onLocationFilterChange,
  supplierFilter,
  onSupplierFilterChange,
  onQuickAdjust,
  onToolAction,
  onEditItem,
  onDeleteItem,
  onAddNew,
  onShowQr,
}: InventoryViewProps) {
  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.category) set.add(i.category);
    });
    return Array.from(set).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.item_type !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (supplierFilter !== 'all') {
        if (supplierFilter === 'none' && item.supplier) return false;
        if (
          supplierFilter !== 'none' &&
          (item.supplier || '').toLowerCase() !== supplierFilter.toLowerCase()
        )
          return false;
      }
      if (locationFilter !== 'all') {
        if (locationFilter === 'unassigned' && item.location_id !== null) return false;
        if (locationFilter !== 'unassigned' && String(item.location_id) !== locationFilter)
          return false;
      }
      if (stockFilter !== 'all') {
        if (stockFilter === 'in_stock') {
          if (item.item_type === 'tool' || item.quantity <= item.min_quantity) return false;
        } else if (stockFilter === 'low') {
          if (item.item_type === 'tool' || item.quantity <= 0 || item.quantity > item.min_quantity)
            return false;
        } else if (stockFilter === 'out') {
          if (item.item_type === 'tool' || item.quantity > 0) return false;
        } else if (stockFilter === 'checked_out') {
          if (item.item_type !== 'tool' || item.status !== 'checked_out') return false;
        } else if (stockFilter === 'maintenance') {
          if (item.item_type !== 'tool' || item.status !== 'maintenance') return false;
        }
      }
      if (q) {
        const qCompact = q.replace(/[^a-z0-9]/g, '');
        const skuBarCompact = `${item.sku || ''}${item.barcode || ''}`.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (qCompact.length >= 4 && skuBarCompact.includes(qCompact)) return true;
        const hay = `${item.name} ${item.aliases} ${item.sku} ${item.barcode || ''} ${item.supplier} ${item.category} ${item.location_code || ''} ${item.location_zone || ''} ${item.notes} ${item.checked_out_to}`.toLowerCase();
        const tokens = q.split(/\s+/).filter(Boolean);
        return tokens.every((t) => hay.includes(t));
      }
      return true;
    });
  }, [items, searchQuery, typeFilter, stockFilter, categoryFilter, locationFilter, supplierFilter]);

  const hasActiveFilters =
    searchQuery ||
    typeFilter !== 'all' ||
    stockFilter !== 'all' ||
    categoryFilter !== 'all' ||
    locationFilter !== 'all' ||
    supplierFilter !== 'all';

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search items, nicknames, SKU, bin code, or notes..."
              className="w-full rounded-xl border border-slate-300 pl-10 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm shadow-xs shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add Item
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Type Pills */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {[
              { id: 'all', label: 'All' },
              { id: 'consumable', label: 'Consumables' },
              { id: 'part', label: 'Parts' },
              { id: 'tool', label: 'Tools' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTypeFilterChange(t.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  typeFilter === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <select
            value={stockFilter}
            onChange={(e) => onStockFilterChange(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="all">All Statuses</option>
            <option value="in_stock">Plenty in Stock</option>
            <option value="low">Low Stock</option>
            <option value="out">Out of Stock</option>
            <option value="checked_out">Tools Checked Out</option>
            <option value="maintenance">Needs Repair</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => onCategoryFilterChange(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={locationFilter}
            onChange={(e) => onLocationFilterChange(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="all">All Bins / Racks</option>
            <option value="unassigned">Unassigned</option>
            {locations.map((loc) => (
              <option key={loc.id} value={String(loc.id)}>
                {loc.code} — {loc.zone}
              </option>
            ))}
          </select>

          <select
            value={supplierFilter}
            onChange={(e) => onSupplierFilterChange(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500 max-w-52"
          >
            <option value="all">All Suppliers</option>
            <option value="none">No Supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.name}>
                {s.is_mercedes ? '★ ' : ''}
                {s.name}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onTypeFilterChange('all');
                onStockFilterChange('all');
                onCategoryFilterChange('all');
                onLocationFilterChange('all');
                onSupplierFilterChange('all');
              }}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700 px-2 py-1 cursor-pointer"
            >
              Reset filters
            </button>
          )}

          <span className="ml-auto text-xs text-slate-500 font-medium">
            Showing {filteredItems.length} of {items.length}
          </span>
        </div>
      </div>

      {/* Item List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center">
          <p className="font-semibold text-slate-800">No items match your current filter.</p>
          <p className="text-sm text-slate-500 mt-1">
            Try clearing filters or add a new item to your workshop catalog.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5">
          {filteredItems.map((item) => {
            const isTool = item.item_type === 'tool';
            const isOut = !isTool && item.quantity <= 0;
            const isLow = !isTool && item.quantity > 0 && item.quantity <= item.min_quantity;

            const TypeIcon =
              item.item_type === 'tool' ? Wrench : item.item_type === 'part' ? Cog : Package;

            let statusPill = (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-800">
                IN STOCK
              </span>
            );
            if (isTool) {
              if (item.status === 'available') {
                statusPill = (
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-800">
                    AVAILABLE
                  </span>
                );
              } else if (item.status === 'checked_out') {
                statusPill = (
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-100 text-blue-800">
                    OUT: {item.checked_out_to}
                  </span>
                );
              } else {
                statusPill = (
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 text-amber-800">
                    NEEDS REPAIR
                  </span>
                );
              }
            } else if (isOut) {
              statusPill = (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-100 text-rose-800">
                  OUT OF STOCK
                </span>
              );
            } else if (isLow) {
              statusPill = (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 text-amber-800">
                  LOW STOCK
                </span>
              );
            }

            return (
              <div
                key={item.id}
                className="rounded-2xl bg-white border border-slate-200 hover:border-slate-300 p-4 shadow-2xs transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {item.photo_data ? (
                    <img
                      src={item.photo_data}
                      alt={item.name}
                      className="h-14 w-14 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <TypeIcon className="h-5 w-5" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {statusPill}
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        {item.category}
                      </span>
                      {item.sku && (
                        <span className="font-mono-code text-[11px] text-slate-400">
                          #{item.sku}
                        </span>
                      )}
                    </div>

                    <h3 className="font-bold text-slate-900 text-sm sm:text-base mt-0.5">
                      {item.name}
                    </h3>

                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          onLocationFilterChange(item.location_id ? String(item.location_id) : 'unassigned')
                        }
                        className="inline-flex items-center gap-1 font-mono-code font-bold bg-slate-100 hover:bg-amber-100 text-slate-800 px-2 py-0.5 rounded-md border border-slate-200 cursor-pointer"
                        title="Filter by this bin"
                      >
                        <MapPin className="h-3 w-3 text-amber-600" />
                        {item.location_code || 'Unassigned'}
                      </button>
                      {item.location_zone && (
                        <span className="text-slate-500">{item.location_zone}</span>
                      )}
                      {item.supplier && (
                        <button
                          type="button"
                          onClick={() => onSupplierFilterChange(item.supplier)}
                          className="inline-flex items-center gap-1 bg-slate-50 hover:bg-slate-200 text-slate-700 font-semibold px-2 py-0.5 rounded-md border border-slate-200 cursor-pointer"
                          title="Filter by this supplier"
                        >
                          <Building2 className="h-3 w-3 text-slate-500" />
                          {item.supplier}
                        </button>
                      )}
                      {item.aliases && (
                        <span className="text-slate-400 truncate max-w-xs">
                          AKA: {item.aliases}
                        </span>
                      )}
                    </div>

                    {isTool && item.status !== 'available' && item.checked_out_note && (
                      <p className="text-xs text-blue-700 mt-1 font-medium">
                        Job: {item.checked_out_note}
                      </p>
                    )}
                    {item.notes && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-1">{item.notes}</p>
                    )}
                  </div>
                </div>

                {/* Right Controls */}
                <div className="flex items-center justify-between md:justify-end gap-3 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100 shrink-0">
                  {!isTool ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onQuickAdjust(item, -1)}
                        disabled={item.quantity <= 0}
                        className="h-9 w-9 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-200 disabled:opacity-40 flex items-center justify-center text-slate-800 cursor-pointer"
                        title="Take 1"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <div className="text-center min-w-16">
                        <div className="font-mono-code text-base font-extrabold text-slate-900 leading-tight">
                          {item.quantity}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.unit} (min {item.min_quantity})
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onQuickAdjust(item, 1)}
                        className="h-9 w-9 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-200 flex items-center justify-center text-slate-800 cursor-pointer"
                        title="Add 1"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToolAction(item)}
                      className={`h-9 px-3.5 rounded-xl font-semibold text-xs cursor-pointer ${
                        item.status === 'available'
                          ? 'bg-slate-900 hover:bg-slate-800 text-white'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      {item.status === 'available' ? 'Check Out / Repair' : 'Return / Update'}
                    </button>
                  )}

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onShowQr(item)}
                      title="Print QR Sticker"
                      className="h-9 w-9 rounded-xl border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                    >
                      <QrCode className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      title="Edit Item"
                      className="h-9 w-9 rounded-xl border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item)}
                      title="Delete Item"
                      className="h-9 w-9 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center text-slate-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
