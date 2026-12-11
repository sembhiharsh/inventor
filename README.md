# Workshop Inventory

Simple, clean web app to track workshop parts and Mercedes-Benz stock so you don't buy the same material twice.

## Features

- **Simple Inventory Table**: Search by Mercedes OEM reference (`A205...`, `N000...`), product name, supplier, or shelf, with quick `- / +` stock buttons and Low Stock filter.
- **All Suppliers in One Place**: Pre-loaded with your workshop suppliers (`MB Motors S.A`, `STERN MOTOR`, `AD BOSCH RECANVIS, S.L.`, `Euma Pro 2020 S.L.U`, `AICRAG`, etc.) — filter items by supplier or add/remove suppliers anytime.
- **AI Photo + Barcode Label Scanner**: Take a photo of a Mercedes box/bag or scan with a USB barcode gun. Uses Gemini (or OpenAI) vision AI to read the printed reference, product name, and supplier automatically, and checks if you already have it in stock.
- **Local SQLite Database**: Everything is stored locally in `data/workshop.db`. Export to CSV anytime.

## Run Locally

Requires Node.js 22.5+.

```bash
npm install
npm run build
npm start
```

Or double-click `start-workshop.bat` on Windows.

- PC: `http://localhost:3000`
- Phone (same Wi-Fi): check the LAN URL printed in the terminal.

### Optional: Enable AI Photo Label Reading
Open **Suppliers & AI** inside the app and paste a free Google Gemini API key (from `aistudio.google.com/apikey`), or set `GEMINI_API_KEY` in your environment before running `npm start`.
