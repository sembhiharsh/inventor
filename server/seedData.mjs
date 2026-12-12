export const DEFAULT_FAMILIES = [
  'Filters',
  'Oils & Fluids',
  'Tires',
  'Brakes',
  'Wipers & Service',
  'Clips & Fasteners',
  'Electrical & Lighting',
  'Paint & Consumables',
  'Mercedes OEM Parts',
  'General',
];

export const DEFAULT_SUPPLIERS = [
  { code: '2', name: 'MB Motors S.A', is_mercedes: 1, notes: 'Mercedes-Benz Official Dealer' },
  { code: '07221', name: 'STERN MOTOR', is_mercedes: 1, notes: 'Mercedes-Benz Official Dealer' },
  { code: 'TOY', name: 'Toyota Oficial / Recambios', is_mercedes: 0, notes: 'Toyota Genuine Parts' },
  { code: '139', name: 'AD BOSCH RECANVIS, S.L.', is_mercedes: 0, notes: 'Bosch & Auto Parts' },
  { code: '1', name: 'Euma Pro 2020 S.L.U', is_mercedes: 0, notes: 'Workshop Materials' },
  { code: '07225', name: 'AICRAG', is_mercedes: 0, notes: 'Auto Parts' },
  { code: '28', name: 'Suministros Del Color Refinish S.L', is_mercedes: 0, notes: 'Paint & Refinish' },
  { code: '07261', name: 'SURVENTIS COATINGS S.L.U', is_mercedes: 0, notes: 'Paint & Coatings' },
  { code: '60', name: 'Romacar Abs S.L.U.', is_mercedes: 0, notes: 'Dealer Parts' },
  { code: '58', name: 'Volkswagen Group España Distribucion S.A.', is_mercedes: 0, notes: 'VAG Parts' },
  { code: '133', name: 'Nex Tyres S.L', is_mercedes: 0, notes: 'Tyres' },
  { code: '61', name: 'Quadis Recambios', is_mercedes: 0, notes: 'Multi-brand Parts' },
  { code: '07252', name: 'AUSER CONCEPT 3000 S.A.', is_mercedes: 0, notes: 'Dealer Parts' },
  { code: '65', name: 'Mastertrac', is_mercedes: 0, notes: 'Parts & Equipment' },
  { code: '68', name: 'Servei-Diesel Barcelona 2016 S.L.', is_mercedes: 0, notes: 'Diesel Parts' },
  { code: '41', name: 'Recambios Y Accesorios Gaudí S.L', is_mercedes: 0, notes: 'Auto Parts' },
  { code: '09', name: 'QUADIS MUNICH', is_mercedes: 0, notes: 'BMW / MINI Parts' },
  { code: '52', name: 'CAETANO BARCELONA PREMIUM S.L', is_mercedes: 0, notes: 'Dealer Parts' },
  { code: '134', name: 'MOGADEALER', is_mercedes: 0, notes: 'Dealer Parts' },
  { code: '34', name: 'Rodi Motor Services', is_mercedes: 0, notes: 'Tyres & Service' },
  { code: '78', name: 'Coplast-3', is_mercedes: 0, notes: 'Body Supplies' },
  { code: '160', name: 'Pomma Recambios', is_mercedes: 0, notes: 'Spare Parts' },
];

export const BASIC_WORKSHOP_ITEMS = [
  // Filters (Mercedes)
  { sku: 'A 654 180 11 00', name: 'Engine Oil Filter (OM654 / OM651)', brand: 'Mercedes', category: 'Filters', supplier: 'MB Motors S.A', shelf: 'FLT-1', quantity: 8, min_quantity: 3, unit: 'pcs', aliases: 'HU 6020 z, F 026 407 268', notes: 'Mercedes C / E / GLC diesel' },
  { sku: 'A 654 094 00 04', name: 'Engine Air Filter', brand: 'Mercedes', category: 'Filters', supplier: 'MB Motors S.A', shelf: 'FLT-2', quantity: 6, min_quantity: 2, unit: 'pcs', aliases: '', notes: 'Main intake air filter element' },
  { sku: 'A 205 835 01 47', name: 'Cabin / Pollen Filter (Activated Carbon)', brand: 'Mercedes', category: 'Filters', supplier: 'MB Motors S.A', shelf: 'FLT-3', quantity: 5, min_quantity: 2, unit: 'pcs', aliases: '', notes: 'Interior AC dust & odor filter' },
  { sku: 'A 654 092 02 00', name: 'Diesel Fuel Filter', brand: 'Mercedes', category: 'Filters', supplier: 'MB Motors S.A', shelf: 'FLT-4', quantity: 3, min_quantity: 2, unit: 'pcs', aliases: '', notes: 'With water separator sensor port' },
  { sku: 'A 725 270 37 07', name: 'Automatic Gearbox Filter Pan Kit (9G-Tronic)', brand: 'Mercedes', category: 'Filters', supplier: 'STERN MOTOR', shelf: 'FLT-5', quantity: 2, min_quantity: 1, unit: 'kits', aliases: '', notes: '725.0 9-speed transmission kit' },
  // Oils & Fluids
  { sku: 'A 000 989 76 02', name: 'Engine Oil 5W-30 (MB 229.52 Low SAPS)', brand: 'Mercedes', category: 'Oils & Fluids', supplier: 'MB Motors S.A', shelf: 'OIL-1', quantity: 45, min_quantity: 15, unit: 'L', aliases: '', notes: 'DPF-safe Mercedes genuine oil' },
  { sku: 'OIL-5W40-2295', name: 'Engine Oil 5W-40 (MB 229.5 Synthetic)', brand: 'General', category: 'Oils & Fluids', supplier: 'AD BOSCH RECANVIS, S.L.', shelf: 'OIL-1', quantity: 25, min_quantity: 10, unit: 'L', aliases: '', notes: 'Petrol & older diesel engines' },
  { sku: 'ADBLUE-10L', name: 'AdBlue (Diesel Exhaust Fluid — 10L Jugs)', brand: 'General', category: 'Oils & Fluids', supplier: 'Euma Pro 2020 S.L.U', shelf: 'OIL-2', quantity: 12, min_quantity: 4, unit: 'jugs', aliases: '', notes: 'ISO 22241 compliant' },
  { sku: 'A 000 989 28 25', name: 'Antifreeze / Coolant Pink (MB 325.6)', brand: 'Mercedes', category: 'Oils & Fluids', supplier: 'MB Motors S.A', shelf: 'OIL-3', quantity: 18, min_quantity: 5, unit: 'L', aliases: '', notes: 'Concentrate 50/50' },
  { sku: 'A 000 989 08 07', name: 'Brake Fluid DOT 4 Plus (MB 331.0)', brand: 'Mercedes', category: 'Oils & Fluids', supplier: 'MB Motors S.A', shelf: 'OIL-4', quantity: 6, min_quantity: 3, unit: 'L', aliases: '', notes: 'Low viscosity DOT 4+' },
  { sku: 'A 002 989 06 03', name: 'ATF Transmission Oil (MB 236.17 — 9G-Tronic)', brand: 'Mercedes', category: 'Oils & Fluids', supplier: 'MB Motors S.A', shelf: 'OIL-4', quantity: 10, min_quantity: 5, unit: 'L', aliases: '', notes: '9G-Tronic gold fluid' },
  { sku: 'WASH-5L', name: 'Windshield Washer Fluid (-10°C)', brand: 'General', category: 'Oils & Fluids', supplier: 'Euma Pro 2020 S.L.U', shelf: 'OIL-5', quantity: 8, min_quantity: 3, unit: 'jugs', aliases: '', notes: '5L ready-to-use bottles' },
  // Tires
  { sku: 'TIR-225-45-18', name: 'Tire 225/45 R18 95Y XL (Mercedes Front / W205)', brand: 'Mercedes', category: 'Tires', supplier: 'Nex Tyres S.L', shelf: 'TIR-1', quantity: 4, min_quantity: 2, unit: 'pcs', aliases: '', notes: 'MO Mercedes Original' },
  { sku: 'TIR-245-40-18', name: 'Tire 245/40 R18 97Y XL (Mercedes Rear / W205-W213)', brand: 'Mercedes', category: 'Tires', supplier: 'Nex Tyres S.L', shelf: 'TIR-1', quantity: 4, min_quantity: 2, unit: 'pcs', aliases: '', notes: 'MO rear axle fitment' },
  { sku: 'TIR-235-55-19', name: 'Tire 235/55 R19 101V SUV (Mercedes GLC)', brand: 'Mercedes', category: 'Tires', supplier: 'Rodi Motor Services', shelf: 'TIR-2', quantity: 2, min_quantity: 2, unit: 'pcs', aliases: '', notes: 'SUV fitment' },
  { sku: 'TIR-VALVE-TR414', name: 'Tubeless Tire Valves (TR414) & Adhesive Weights', brand: 'General', category: 'Tires', supplier: 'Euma Pro 2020 S.L.U', shelf: 'TIR-3', quantity: 60, min_quantity: 15, unit: 'pcs', aliases: '', notes: 'Rubber valves + 5g/10g strips' },
  // Brakes
  { sku: 'A 000 420 67 00', name: 'Front Brake Pads Set (W205 / W213)', brand: 'Mercedes', category: 'Brakes', supplier: 'MB Motors S.A', shelf: 'BRK-1', quantity: 3, min_quantity: 1, unit: 'sets', aliases: '', notes: 'Genuine Mercedes front pads' },
  { sku: 'A 000 420 82 00', name: 'Rear Brake Pads Set (W205 / W213)', brand: 'Mercedes', category: 'Brakes', supplier: 'MB Motors S.A', shelf: 'BRK-1', quantity: 2, min_quantity: 1, unit: 'sets', aliases: '', notes: 'Genuine Mercedes rear pads' },
  { sku: 'A 169 540 16 17', name: 'Brake Pad Wear Sensors', brand: 'Mercedes', category: 'Brakes', supplier: 'MB Motors S.A', shelf: 'BRK-2', quantity: 14, min_quantity: 4, unit: 'pcs', aliases: '', notes: 'Fits W204 / W205 / W212 / W213 / GLC' },
  { sku: 'BRK-CLN-500', name: 'Brake & Parts Cleaner Spray (500ml)', brand: 'General', category: 'Brakes', supplier: 'Euma Pro 2020 S.L.U', shelf: 'BRK-3', quantity: 2, min_quantity: 6, unit: 'cans', aliases: '', notes: 'Running low — reorder box of 12' },
  // Wipers & Service
  { sku: 'A 205 820 57 00', name: 'Front Wiper Blades Set (Mercedes / Bosch)', brand: 'Mercedes', category: 'Wipers & Service', supplier: 'AD BOSCH RECANVIS, S.L.', shelf: 'SRV-1', quantity: 5, min_quantity: 2, unit: 'sets', aliases: '', notes: 'Aerotwin flat blades' },
  { sku: 'N 007603 014106', name: 'Oil Drain Plug Copper Washers (14mm)', brand: 'Mercedes', category: 'Wipers & Service', supplier: 'MB Motors S.A', shelf: 'SRV-2', quantity: 60, min_quantity: 15, unit: 'pcs', aliases: '', notes: 'Sump plug crush rings' },
  { sku: 'A 001 159 71 01', name: 'Diesel Glow Plugs (Mercedes)', brand: 'Mercedes', category: 'Wipers & Service', supplier: 'AD BOSCH RECANVIS, S.L.', shelf: 'SRV-3', quantity: 8, min_quantity: 4, unit: 'pcs', aliases: '', notes: 'Ceramic 4.4V glow plugs' },
  // Clips & Fasteners
  { sku: 'A 000 991 39 40', name: 'Mercedes Bumper & Wheel Arch Push Clips', brand: 'Mercedes', category: 'Clips & Fasteners', supplier: 'MB Motors S.A', shelf: 'CLP-1', quantity: 95, min_quantity: 20, unit: 'pcs', aliases: '', notes: '8mm black nylon trim rivets' },
  { sku: 'A 004 994 31 45', name: 'Undertray / Engine Shield Screws & U-Nuts', brand: 'Mercedes', category: 'Clips & Fasteners', supplier: 'STERN MOTOR', shelf: 'CLP-1', quantity: 40, min_quantity: 15, unit: 'pcs', aliases: '', notes: '8mm hex splash shield bolts' },
  { sku: 'ZIP-300-BLK', name: 'Heavy Duty Black Zip Ties (300mm)', brand: 'General', category: 'Clips & Fasteners', supplier: 'Euma Pro 2020 S.L.U', shelf: 'CLP-2', quantity: 250, min_quantity: 50, unit: 'pcs', aliases: '', notes: 'UV resistant nylon cable ties' },
  // Electrical & Lighting
  { sku: 'BLB-H7-12V', name: 'H7 12V 55W Headlight Bulbs', brand: 'General', category: 'Electrical & Lighting', supplier: 'AD BOSCH RECANVIS, S.L.', shelf: 'ELC-1', quantity: 12, min_quantity: 4, unit: 'pcs', aliases: '', notes: 'Osram / Bosch halogen H7' },
  { sku: 'FUSE-ASSORT', name: 'Blade Fuses Assortment (5A – 30A)', brand: 'General', category: 'Electrical & Lighting', supplier: 'AICRAG', shelf: 'ELC-2', quantity: 80, min_quantity: 20, unit: 'pcs', aliases: '', notes: 'Mini & standard ATO fuses' },
  // Paint & Consumables
  { sku: 'TAP-MSK-38', name: 'Bodyshop Masking Tape (38mm)', brand: 'General', category: 'Paint & Consumables', supplier: 'Suministros Del Color Refinish S.L', shelf: 'PNT-1', quantity: 14, min_quantity: 5, unit: 'rolls', aliases: '', notes: 'High-temp 80°C masking tape' },
  { sku: 'GLV-NIT-L', name: 'Black Nitrile Workshop Gloves (Box 100)', brand: 'General', category: 'Paint & Consumables', supplier: 'Euma Pro 2020 S.L.U', shelf: 'CON-1', quantity: 6, min_quantity: 2, unit: 'boxes', aliases: '', notes: 'Powder-free size L/XL' },
  { sku: 'WD40-400', name: 'WD-40 Penetrating Lubricant Spray (400ml)', brand: 'General', category: 'Paint & Consumables', supplier: 'Euma Pro 2020 S.L.U', shelf: 'CON-1', quantity: 5, min_quantity: 2, unit: 'cans', aliases: '', notes: 'Multi-use lubricant spray' },
];

export const BASIC_TOYOTA_ITEMS = [
  { sku: '90915-YZZD2', name: 'Toyota Genuine Oil Filter (Corolla / RAV4 / Yaris Hybrid)', brand: 'Toyota', category: 'Filters', supplier: 'Toyota Oficial / Recambios', shelf: 'TOY-1', quantity: 6, min_quantity: 2, unit: 'pcs', aliases: '90915-YZZF2, W 68/3, F 026 407 092', notes: 'Toyota hybrid oil filter' },
  { sku: '17801-0D060', name: 'Toyota Engine Air Filter (Corolla / C-HR / Auris)', brand: 'Toyota', category: 'Filters', supplier: 'Toyota Oficial / Recambios', shelf: 'TOY-2', quantity: 4, min_quantity: 2, unit: 'pcs', aliases: 'C 24 005, F 026 400 190', notes: 'Toyota petrol/hybrid air filter' },
  { sku: '87139-0D010', name: 'Toyota Cabin / Pollen Filter (Activated Carbon)', brand: 'Toyota', category: 'Filters', supplier: 'Toyota Oficial / Recambios', shelf: 'TOY-3', quantity: 5, min_quantity: 2, unit: 'pcs', aliases: 'CUK 1919, 1 987 432 190', notes: 'Interior AC pollen filter' },
  { sku: '08880-83885', name: 'Toyota Genuine Engine Oil 0W-20 (Hybrid)', brand: 'Toyota', category: 'Oils & Fluids', supplier: 'Toyota Oficial / Recambios', shelf: 'OIL-1', quantity: 20, min_quantity: 10, unit: 'L', aliases: '0W20, API SP, ILSAC GF-6A', notes: 'Synthetic oil for Toyota Hybrid' },
  { sku: '04465-02220', name: 'Toyota Front Brake Pads Set (Corolla / Auris)', brand: 'Toyota', category: 'Brakes', supplier: 'Toyota Oficial / Recambios', shelf: 'BRK-2', quantity: 2, min_quantity: 1, unit: 'sets', aliases: '0 986 494 277, P 83 105', notes: 'Front disc brake pad kit' },
];
