// Thai is the source text; English is looked up in en.js. Language choice is kept in localStorage.
import { toEnglish } from './en.js';

let lang = 'th';
try {
  lang = localStorage.getItem('lang') || (navigator.language?.startsWith('th') ? 'th' : 'en');
} catch { lang = navigator.language?.startsWith('th') ? 'th' : 'en'; }
document.documentElement.lang = lang;

export const getLang = () => lang;

/** Translate one Thai string; anything without an entry (numbers, codes) is shown as is. */
export function tr(text) {
  if (lang !== 'en' || typeof text !== 'string') return text;
  return toEnglish(text);
}

/** Redo every [data-t] (text) and [data-ta="attr,attr"] (attributes) element in the chosen language. */
export function apply(root = document) {
  for (const el of root.querySelectorAll('[data-t]')) {
    el._th ??= el.textContent.trim();
    el.textContent = tr(el._th);
  }
  for (const el of root.querySelectorAll('[data-ta]')) {
    el._ta ??= {};
    for (const attr of el.dataset.ta.split(',')) {
      el._ta[attr] ??= el.getAttribute(attr);
      el.setAttribute(attr, tr(el._ta[attr]));
    }
  }
}

export function setLang(next) {
  lang = next;
  try { localStorage.setItem('lang', next); } catch {} // private window: just not remembered
  document.documentElement.lang = next;
  apply();
}

export const numberLocale = () => (lang === 'en' ? 'en-US' : 'th-TH');
