// BOQ arithmetic and CSV, kept free of the page so `npm test` can check it.
const number = (v) => (Number.isFinite(+v) && +v > 0 ? +v : 0); // blank or invalid input counts as 0

/** entry = { waste: %, material: baht/unit, labour: baht/unit } as typed by the user; a price never typed uses the item's estimate */
export function line(item, entry = {}) {
  const quantity = item.qty * (1 + number(entry.waste) / 100);
  const material = number(entry.material ?? item.material);
  const labour = number(entry.labour ?? item.labour);
  return { quantity, amount: quantity * (material + labour) };
}

export const sum = (items, entries) => items.reduce((total, i) => total + line(i, entries[i.id]).amount, 0);

const cell = (v) => `"${String(v).replaceAll('"', '""')}"`;

/** UTF-8 CSV with a byte-order mark so Excel reads the Thai text. */
export function toCsv(items, entries, t = (text) => text) { // t translates Thai text for the chosen language
  const rows = [['หมวด', 'รายการ', 'หน่วย', 'ปริมาณ', 'เผื่อ %', 'รวมปริมาณ', 'ค่าวัสดุ/หน่วย', 'ค่าแรง/หน่วย', 'รวมเงิน', 'ที่มา', 'ที่มาราคา'].map(t)];
  for (const i of items) {
    const e = entries[i.id] ?? {};
    const { quantity, amount } = line(i, e);
    rows.push([t(i.group), t(i.name), t(i.unit), i.qty, number(e.waste), quantity.toFixed(3), number(e.material ?? i.material),
      number(e.labour ?? i.labour), amount.toFixed(2), t(i.basis), t(i.priceNote ?? '')]);
  }
  rows.push(['', t('รวมทั้งสิ้น'), '', '', '', '', '', '', sum(items, entries).toFixed(2), '', '']);
  return `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
