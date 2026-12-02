// npm test: every Thai string the app shows must have an English version (en.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toEnglish } from '../src/en.js';
import { ELEVATIONS, MODELS, PLANS } from '../src/layers.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const thai = /[ก-๙]/;
const found = new Set();
const add = (text) => { if (typeof text === 'string' && thai.test(text)) found.add(text.trim()); };

// data in layers.js and boq.json
for (const model of Object.values(MODELS)) {
  [model.label, ...model.layers.flatMap((l) => [l.label, l.group]), ...model.presets.map((p) => p.label),
    ...(model.rooms ?? []).map((r) => r.name)].forEach(add);
}
[...PLANS, ...ELEVATIONS].forEach((d) => add(d.label));
for (const i of JSON.parse(read('public/boq.json'))) [i.group, i.name, i.unit, i.basis, i.priceNote].forEach(add);

// text in the pages: data-t elements, and the attributes named by data-ta
for (const html of [read('index.html'), read('boq.html')]) {
  for (const [, text] of html.matchAll(/data-t[^>]*>([^<]+)</g)) add(text);
  for (const [, attrs, tag] of html.matchAll(/data-ta="([^"]+)"([^>]*)>/g)) {
    for (const attr of attrs.split(',')) add(new RegExp(`${attr}="([^"]*)"`).exec(tag)?.[1]);
  }
}

// text passed to tr('...') in the scripts, including both branches of tr(on ? 'a' : 'b')
for (const file of ['src/main.js', 'src/boq.js']) {
  for (const [, call] of read(file).matchAll(/\btr\(([^()]*)\)/g)) {
    for (const [, text] of call.matchAll(/'([^']+)'/g)) add(text);
  }
}
for (const key of ['หมวด', 'รายการ', 'รวมทั้งสิ้น', 'ที่มา']) add(key); // CSV headers in boqMath.js

assert.ok(found.size > 150, `only ${found.size} Thai strings found; the scan is broken`);
const missing = [...found].filter((text) => toEnglish(text) === text);
assert.deepEqual(missing, [], `no English for: ${missing.join(' | ')}`);
assert.equal(toEnglish('ความยาว 101.0 ม.'), 'Length 101.0 m');
console.log(`i18n OK (${found.size} strings)`);
