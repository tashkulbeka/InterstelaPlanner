const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const cities = [
  { name: 'Hamburg', mult: 1.0 },
  { name: 'Berlin', mult: 1.24 },
];

const cutleryItems = [
  { name: 'Solingen Chef Knife', finish: 'Hammered Forged', baseUnits: 340, basePrice: 79.0, elast: -1.8 },
  { name: 'Damascus Santoku', finish: 'Hammered Forged', baseUnits: 215, basePrice: 89.0, elast: -1.5 },
  { name: 'Bistro Fork Set', finish: 'Satin Brushed', baseUnits: 620, basePrice: 34.5, elast: -2.2 },
  { name: 'Bouillon Spoon Set', finish: 'Mirror Polished', baseUnits: 490, basePrice: 29.5, elast: -1.3 },
  { name: 'Forged Steak Knives', finish: 'Satin Brushed', baseUnits: 280, basePrice: 64.0, elast: -2.0 },
];

let seed = 421337;
function rand() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}

function addDays(iso, days) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const rows = [];
for (let w = 0; w < 78; w++) {
  const weekDate = addDays('2023-07-03', w * 7);
  const month = Number(weekDate.slice(5, 7));
  const seasonal =
    1 +
    0.16 * Math.sin(((w % 52) / 52) * Math.PI * 2 - 1.1) +
    (month === 11 ? 0.42 : month === 12 ? 0.55 : 0);

  for (let cIdx = 0; cIdx < cities.length; cIdx++) {
    const city = cities[cIdx];
    for (let pIdx = 0; pIdx < cutleryItems.length; pIdx++) {
      const item = cutleryItems[pIdx];
      const isPromo = (w + pIdx * 3 + cIdx) % 9 === 0 || (month === 11 && w % 2 === 1);
      const disc = isPromo ? 0.16 + 0.08 * rand() : 0;
      const rawPrice = Number((item.basePrice * (1 - disc) * (0.985 + 0.03 * rand())).toFixed(2));
      const priceLift = Math.pow(rawPrice / item.basePrice, item.elast);
      const rawUnits = Math.max(
        18,
        Math.round(item.baseUnits * city.mult * seasonal * priceLift * (1 + 0.0025 * w) * (0.88 + 0.24 * rand()))
      );

      const makeEmptyUnits =
        (pIdx === 4 && w < 4) ||
        (w === 19 && pIdx === 1) ||
        (w === 44 && cIdx === 0 && pIdx === 2) ||
        (w === 61 && cIdx === 1 && pIdx === 0);

      const makeEmptyPrice =
        (w === 11 && pIdx === 0) ||
        (w === 28 && pIdx === 3) ||
        (w === 52 && cIdx === 1 && pIdx === 4) ||
        (w === 67 && cIdx === 0 && pIdx === 1);

      rows.push({
        Order_Week: weekDate,
        City_Hub: city.name,
        Cutlery_Line: item.name,
        Steel_Finish: item.finish,
        Units_Ordered: makeEmptyUnits ? '' : rawUnits,
        Unit_Price_EUR: makeEmptyPrice ? '' : rawPrice,
      });
    }
  }
}

for (const dir of [
  path.join(process.cwd(), 'public', 'samples'),
  path.join(process.cwd(), 'sample_datasets'),
]) {
  fs.mkdirSync(dir, { recursive: true });
  const ws = XLSX.utils.json_to_sheet(rows);
  fs.writeFileSync(path.join(dir, 'hamburg_berlin_cutlery.csv'), XLSX.utils.sheet_to_csv(ws), 'utf8');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Cutlery_Orders');
  XLSX.writeFile(wb, path.join(dir, 'hamburg_berlin_cutlery.xlsx'));
}

console.log(`Generated ${rows.length} rows across Hamburg & Berlin × 5 Cutlery lines.`);
