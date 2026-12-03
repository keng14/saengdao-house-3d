import { line, sum, toCsv } from './boqMath.js';
import { apply, getLang, numberLocale, setLang, tr } from './i18n.js';

const $ = (id) => document.getElementById(id);
const table = document.querySelector('table');
let money; // number formats follow the language; set in build()
let amount3;
const FIELDS = [['waste', 'เผื่อ %'], ['material', 'ค่าวัสดุต่อหน่วย'], ['labour', 'ค่าแรงต่อหน่วย']];
const KEY = 'saengdao-boq';

let entries = {}; // item id -> what the user typed
try { entries = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch {} // blocked or damaged storage: start empty

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    $('status').textContent = tr('เบราว์เซอร์นี้บันทึกราคาไม่ได้ ให้ส่งออก CSV ก่อนปิดหน้า');
  }
}

function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

function build(items) {
  money = new Intl.NumberFormat(numberLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  amount3 = new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: 3 });
  const updates = [];
  const refresh = () => updates.forEach((update) => update());
  const groups = new Map(); // Map.groupBy is missing in older phone browsers
  for (const i of items) groups.set(i.group, [...(groups.get(i.group) ?? []), i]);
  let n = 0;
  for (const [group, rows] of groups) {
    const body = element('tbody', {}, element('tr', { className: 'group' },
      element('th', { colSpan: 9, scope: 'colgroup' },
        element('button', { type: 'button', className: 'fold-btn', ariaExpanded: 'true',
          onclick: (e) => { const folded = body.classList.toggle('folded'); e.currentTarget.ariaExpanded = String(!folded); } }, tr(group)))));
    for (const item of rows) {
      const quantity = element('td', { className: 'num' });
      const total = element('td', { className: 'num' });
      const inputs = FIELDS.map(([field, label]) => {
        const input = element('input', {
          type: 'number', min: 0, step: 'any', inputMode: 'decimal', value: entries[item.id]?.[field] ?? item[field] ?? '',
        });
        input.setAttribute('aria-label', `${tr(label)}: ${tr(item.name)}`);
        input.addEventListener('input', () => {
          (entries[item.id] ??= {})[field] = input.value;
          save();
          refresh();
        });
        return element('td', { className: 'num' }, input);
      });
      updates.push(() => {
        const result = line(item, entries[item.id]);
        quantity.textContent = amount3.format(result.quantity);
        total.textContent = money.format(result.amount);
      });
      body.append(element('tr', {},
        element('td', {}, String(++n)),
        element('td', { className: 'name' }, tr(item.name), item.basis ? element('small', {}, tr(item.basis)) : '',
          item.priceNote ? element('small', { className: 'price-note' }, `${tr('ราคา:')} ${tr(item.priceNote)}`) : ''),
        element('td', {}, tr(item.unit)),
        element('td', { className: 'num' }, amount3.format(item.qty)),
        inputs[0], quantity, inputs[1], inputs[2], total));
    }
    const subtotal = element('td', { className: 'num' });
    updates.push(() => { subtotal.textContent = money.format(sum(rows, entries)); });
    body.append(element('tr', { className: 'subtotal' }, element('th', { colSpan: 8, scope: 'row' }, `${tr('รวม')} ${tr(group)}`), subtotal));
    table.append(body);
  }
  updates.push(() => { $('total').textContent = money.format(sum(items, entries)); });
  refresh();
}

const rebuild = (items) => {
  table.querySelectorAll('tbody').forEach((b) => b.remove());
  build(items);
};

async function start() {
  $('status').textContent = tr('กำลังโหลดรายการ…');
  const response = await fetch(`${import.meta.env.BASE_URL}boq.json`);
  if (!response.ok) throw new Error(`boq.json: ${response.status}`);
  const items = await response.json();
  build(items);
  $('status').textContent = '';

  $('csv').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([toCsv(items, entries, tr)], { type: 'text/csv;charset=utf-8' }));
    element('a', { href: url, download: 'saengdao-boq.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('clear').addEventListener('click', () => {
    if (!confirm(tr('ล้างค่าที่กรอกทั้งหมด และกลับไปใช้ราคาประเมิน?'))) return;
    entries = {};
    save();
    rebuild(items);
  });
  $('lang').addEventListener('click', () => {
    setLang(getLang() === 'th' ? 'en' : 'th');
    showLang();
    rebuild(items);
  });
}

const showLang = () => { $('lang').textContent = getLang() === 'th' ? 'EN' : 'ไทย'; }; // the language you would switch to

apply();
showLang();
$('print').addEventListener('click', () => print());
start().catch((error) => {
  console.error(error);
  $('status').textContent = tr('โหลดรายการ BOQ ไม่สำเร็จ ลองรีเฟรชหน้านี้');
});
