# Fyloxa — Workshop Inventory

Fast, private workshop inventory manager by [Fyloxa](https://www.fyloxa.com/) — built to stop duplicate purchases, organize parts by family & supplier, and scan barcodes or labels with AI cross-reference lookup.

## Features

- **Clean Stock Management**: Search by Mercedes OEM reference (`A205...`), Bosch/Mann/Brembo cross-references, product name, tire size, shelf, or supplier, with 1-click `− / +` quantity buttons.
- **Part Families**: Pre-loaded basics organized into `Filters`, `Oils & Fluids` (5W-30, 5W-40, AdBlue, Coolant, Brake Fluid, ATF), `Tires`, `Brakes`, `Wipers & Service`, `Clips & Fasteners`, `Electrical & Lighting`, and `Paint & Consumables`.
- **AI Barcode + Photo Scanner & Cross-References**: Supports **Gemini** and **Grok (xAI)** + live internet lookup. Automatically detects product name, family, supplier, and cross-references across brands (e.g., Mann `HU 6020 z` ↔ Mercedes `A 654 180 11 00`) and warns if an equivalent is already in stock.
- **Multi-Language**: Instant switch between **Español (`ES`)**, **Català (`CA`)**, and **English (`EN`)**.
- **100% Local & Private**: Stored locally in SQLite (`data/workshop.db`), accessible on PC and phones over workshop Wi-Fi.

## Run Locally

Requires Node.js 22.5+.

```bash
npm install
npm run build
npm start
```

Or double-click `start-workshop.bat` on Windows.
