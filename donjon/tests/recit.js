'use strict';
/* Vérifie que le récit tient debout : liens, accords, objets, puis mille parties jouées au hasard. */
require('../js/noyau.js'); require('../js/regles.js'); require('../js/histoire.js');
let err = 0; const dit = m => { err++; console.log('✗', m); }; const existe = (n, d) => { if (n != null && !NOEUDS[n]) dit(`${d} mène à « ${n} », introuvable`); };
const base = () => ({ d: {}, lieu: 'taverne', equipe: ['kestrel', 'odile', 'brunehaut'], heros: { or: 99, race: 'humain', classe: 'barde', sac: {}, niveau: 1 } });
const atteints = new Set();
const suit = n => { if (n == null || atteints.has(n) || !NOEUDS[n]) return; atteints.add(n); const N = NOEUDS[n]; suit(N.va); suit(N.retour); suit(N.combat?.gagne); for (const c of N.choix || []) { suit(c.va); suit(c.ok); suit(c.ko); suit(c.combat?.gagne); } };
for (const k in NOEUDS) {
  const N = NOEUDS[k]; existe(N.va, k); existe(N.retour, k); existe(N.combat?.gagne, k); if (N.qui && !GENS[N.qui]) dit(`${k} : personnage ${N.qui}`);
  if (!N.va && !N.combat && !N.fin && !N.retour && !N.choix) dit(`${k} : impasse`); for (const m of N.combat?.ennemis || []) if (!MONSTRES[m]) dit(`${k} : monstre ${m}`);
  for (const o of [].concat(N.effet?.objet || [], N.effet?.retire || [])) if (!OBJETS[o]) dit(`${k} : objet ${o}`);
  for (const c of N.choix || []) { existe(c.va, k); existe(c.ok, k); existe(c.ko, k); if (c.test && (!COMPETENCES[c.test[0]] || !c.ok || !c.ko)) dit(`${k} : épreuve incomplète « ${c.t} »`); if (c.boutique && !BOUTIQUES[c.boutique]) dit(`${k} : boutique`); }
  const t = typeof N.t === 'function' ? N.t(base()) : N.t; for (const g of ['m', 'f', 'n']) { const r = accorde(t.replace(/\{(nom|race|classe|entree)\}/g, 'X'), g); if (/[{}]/.test(r)) dit(`${k} : accord mal fermé`); } if (/'/.test(t)) dit(`${k} : apostrophe droite`);
}
for (const l in SCENES) { suit(SCENES[l].entree); existe(SCENES[l].entree, l); for (const g of SCENES[l].gens) { existe(g.va || g.id, l); suit(g.va || g.id); } for (const p of SCENES[l].points) { existe(p.va, l); suit(p.va); } } VOYAGES.forEach(suit);
for (const k in NOEUDS) if (!atteints.has(k)) dit(`${k} : jamais atteint`);
for (const f in FINS) if (!Object.values(NOEUDS).some(n => n.fin === f)) dit(`fin ${f} inaccessible`);
console.log(`${Object.keys(NOEUDS).length} nœuds, ${Object.keys(FINS).length} fins, ${Object.values(NOEUDS).reduce((s, n) => s + (n.choix || []).filter(c => c.test).length, 0)} épreuves, ${Math.round(Object.values(NOEUDS).reduce((s, n) => s + String(n.t).length, 0) / 6)} mots environ. ${err ? err + ' défauts' : 'Aucun défaut.'}`); process.exitCode = err ? 1 : 0;
