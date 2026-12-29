'use strict';
/* Joue des combats à blanc pour vérifier que chaque rencontre reste gagnable.
   node donjon/tests/simulation.js [parties] */
require('../js/noyau.js'); require('../js/regles.js'); require('../js/combat.js');
const N = +process.argv[2] || 60;
const COMBATS = [
  ['Le puits, seul', 1, 0, ['follet', 'follet']], ['Embuscade, seul', 1, 0, ['gobelin', 'gobelin', 'gobelin_arc']], ['Embuscade à deux', 1, 1, ['gobelin', 'gobelin', 'gobelin_arc', 'loup']],
  ['Loups', 2, 1, ['loup', 'loup', 'loup']], ['Araignées', 2, 1, ['araignee', 'araignee']], ['Troll', 2, 1, ['troll']], ['Dame des Racines', 2, 1, ['araignee', 'loup', 'loup']], ['Noyés', 2, 2, ['squelette', 'squelette', 'squelette', 'squelette', 'spectre']],
  ['Camp', 3, 2, ['corbeau', 'corbeau', 'corbeau_arc', 'capitaine']], ['Golem', 3, 2, ['golem', 'kobold', 'kobold']], ['Corvane', 4, 2, ['corvane', 'cultiste', 'cultiste']], ['Col', 4, 2, ['loup_blanc', 'loup_blanc', 'loup', 'loup', 'loup']], ['Vhaëra', 5, 2, ['vhaera']],
];
const cree = (cl, n) => { const h = Regles.cree({ nom: cl, race: { barbare: 'demiorc', guerrier: 'nain', magicien: 'gnome', roublard: 'halfelin' }[cl] || 'humain', classe: cl, genre: 'm', origine: 'soldat', heros: 1 }); while (h.niveau < n) Regles.monte(h, h.niveau === 3 ? { [CLASSES[cl].prim[0]]: 2 } : null); Regles.repos(h, 'long'); h.sac = { potion: 2 }; if (n >= 3) h.armeBonus = 1; return h; };
(async () => {
  let echec = 0;
  for (const [nom, niv, comp, en] of COMBATS) {
    const l = []; let tours = 0, tot = 0;
    for (const cl of Object.keys(CLASSES)) {
      let v = 0; for (let i = 0; i < N; i++) { const g = [cree(cl, niv)]; const ids = Object.keys(COMPAGNONS).filter(c => COMPAGNONS[c].classe !== cl); for (let k = 0; k < comp; k++) g.push(compagnon(ids[(i + k) % ids.length], niv)); const c = new Combat({ heros: g, ennemis: en, L: 11, H: 9, libre: (x, y) => !((x === 5 && y === 2) || (x === 6 && y === 6)), auto: () => true, sac: g[0].sac, difficulte: process.argv[3], places: en[0] === 'vhaera' ? { ennemis: [[8, 3]], heros: [[2, 4], [1, 3], [1, 6]] } : null }); if (await c.joue() === 'victoire') v++; tours += c.tour; tot++; } l.push([cl, Math.round(100 * v / N)]); if (v / N < 0.4) echec++;
    }
    const m = Math.round(l.reduce((a, b) => a + b[1], 0) / l.length); console.log(`${nom.padEnd(18)} niv ${niv} +${comp}  moyenne ${String(m).padStart(3)} %  ${(tours / tot).toFixed(1)} tours   ${l.map(([c, p]) => c.slice(0, 5) + ' ' + p).join(' · ')}`);
  }
  if (echec) console.log(echec + ' combinaisons sous 40 %');
})();
