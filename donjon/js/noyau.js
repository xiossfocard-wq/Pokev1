'use strict';
/* Petits outils partagés par tout le jeu : DOM, hasard, bruit, dés. */

const $ = (s, r = document) => r.querySelector(s);

/** Crée un élément. Les textes passent toujours par textContent, jamais par du HTML. */
function el(nom, attrs, ...enfants) {
  const e = document.createElement(nom);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v; // réservé aux icônes et textes écrits dans ce dépôt
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.entries(v).forEach(([a, b]) => e.style.setProperty(a, b));
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of enfants.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}

const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const mele = (a, b, t) => a + (b - a) * t;
const doux = t => t * t * (3 - 2 * t);
const attends = ms => new Promise(r => setTimeout(r, ms));
const signe = n => (n >= 0 ? '+' : '−') + Math.abs(n);
const pioche = (t, r = Math.random) => t[Math.floor(r() * t.length)];
const copie = o => JSON.parse(JSON.stringify(o));

/** Générateur pseudo-aléatoire à graine : les décors sont les mêmes à chaque visite. */
function graine(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hache2(x, y) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function bruit(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = doux(x - i), v = doux(y - j);
  return mele(mele(hache2(i, j), hache2(i + 1, j), u), mele(hache2(i, j + 1), hache2(i + 1, j + 1), u), v);
}
function relief(x, y, o = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let k = 0; k < o; k++) { s += a * bruit(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; }
  return s / n;
}

/* ------------------------------------------------------------------ dés */

const de = n => 1 + Math.floor(Math.random() * n);

/** Lance une formule du type « 2d6+3 ». Renvoie le total et le détail. */
function lance(formule, critique) {
  let total = 0; const des = [];
  for (const m of String(formule).replace(/\s/g, '').matchAll(/([+-]?)(\d*)d(\d+)|([+-]?\d+)/g)) {
    if (m[3]) {
      const s = m[1] === '-' ? -1 : 1, n = (+m[2] || 1) * (critique ? 2 : 1);
      for (let i = 0; i < n; i++) { const v = de(+m[3]); des.push([+m[3], v]); total += s * v; }
    } else total += +m[4];
  }
  return { total, des, formule };
}
function moyenne(formule) {
  let t = 0;
  for (const m of String(formule).replace(/\s/g, '').matchAll(/([+-]?)(\d*)d(\d+)|([+-]?\d+)/g))
    t += m[3] ? (m[1] === '-' ? -1 : 1) * (+m[2] || 1) * (+m[3] + 1) / 2 : +m[4];
  return t;
}
/** d20 avec avantage (1), désavantage (−1) ou rien (0). */
function d20(av = 0) {
  const a = de(20), b = de(20);
  return { v: av > 0 ? Math.max(a, b) : av < 0 ? Math.min(a, b) : a, a, b: av ? b : null, av };
}
/** Chance d'atteindre une difficulté, en %. */
function chance(bonus, dd, av = 0) {
  const p = borne((21 + bonus - dd) / 20, 0.05, 0.95);
  return Math.round(100 * (av > 0 ? 1 - (1 - p) ** 2 : av < 0 ? p * p : p));
}
const mod = v => Math.floor((v - 10) / 2);

/** Accords : « {fatigué|fatiguée|fatigué·e} » suivant le genre choisi. */
function accorde(txt, genre) {
  return txt.replace(/\{([^{}|]*)\|([^{}|]*)(?:\|([^{}]*))?\}/g, (_, m, f, n) => genre === 'f' ? f : genre === 'n' ? (n ?? m) : m);
}

if (typeof module !== 'undefined') Object.assign(globalThis, { borne, mele, doux, attends, signe, pioche, copie, graine, bruit, relief, de, lance, moyenne, d20, chance, mod, accorde });
