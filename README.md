# ShopVault — Workshop Inventory Manager

A fast, local-first workshop inventory management web app built to stop duplicate purchases, track Mercedes-Benz OEM parts & workshop consumables, manage tools, and scan barcodes from phones or PCs.

## Key Features

- **Check Before Buying**: Instant search across names, nicknames, Mercedes OEM part numbers (space-insensitive), barcodes, suppliers, and bins so you never buy duplicates.
- **Barcode & Mercedes OEM Scanner**: Scan with a phone camera photo (works over local Wi-Fi), PC webcam, or USB/Bluetooth barcode gun. Automatically decodes Mercedes-Benz OEM part labels (`A...`, `N...`, `B...`, `Q...`) and links suppliers.
- **Quick Bulk Add (1 Shelf at a Time)**: Lock a bin & supplier and dump 20+ items via multi-line paste / phone voice dictation or rapid-fire Enter-to-add entry, with automatic duplicate detection & stock merging.
- **Supplier Tracking**: Pre-loaded with workshop suppliers (including Mercedes dealers) with supplier filters across the catalog.
- **Storage Bins & Printable QR Labels**: Organize by Zone → Bin Code (`A-1-1`, `MB-1`, `T-WALL-1`) and print cut-out QR sticker sheets that open directly to that bin or item on your phone.
- **Tool Check-Out & Repair Tracking**: See who has a tool and for which job, or flag tools needing maintenance.
- **Smart Shopping List & CSV/JSON Backup**: Auto-generated low/out-of-stock buy list with one-click copy for phone and Excel CSV import/export.

## Quick Start

Requires **Node.js 22.5+** (uses built-in `node:sqlite`, zero external database setup).

```bash
npm install
npm run build
npm start
```

Or on Windows, double-click `start-workshop.bat`.

Then open:
- **PC Browser**: `http://localhost:3000`
- **Phone / Tablet (same Wi-Fi)**: use the LAN IP printed in the terminal (e.g., `http://192.168.x.x:3000`)

All data is saved locally in `data/workshop.db`.
