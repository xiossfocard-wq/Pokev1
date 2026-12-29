'use strict';
/* Moteur de combat au tour par tour. Aucune dépendance à l'affichage : la vue est branchée de l'extérieur,
   ce qui permet aussi de jouer des centaines de combats à blanc pour l'équilibrage (voir tests/). */

const MUETTE = new Proxy({}, { get: () => async () => {} });
const ETATS = {
  beni: ['Béni', 1], guide: ['Illuminé', 0], moque: ['Moqué', 0], entrave: ['Entravé', 0], aterre: ['À terre', 0], etourdi: ['Étourdi', 0], endormi: ['Endormi', 0], empoisonne: ['Empoisonné', 0], effraye: ['Effrayé', 0], brule: ['En feu', 0], ralenti: ['Ralenti', 0], cache: ['Caché', 1], esquive: ['Sur ses gardes', 1], rage: ['Rage', 1], temeraire: ['Téméraire', 1], marque: ['Marqué', 0], voeu: ['Voué', 0], mage: ['Bouclier', 1], inspire: ['Inspiré', 1], ours: ['Ours', 1], esprits: ['Esprits', 1], vise: ['Visée', 1], renverse: ['Renversement', 1], chatie: ['Châtiment', 1], etourdit: ['Frappe étourdissante', 1], armeesprit: ['Arme spirituelle', 1],
};
const PHYS = ['tranchant', 'perforant', 'contondant'];

class Combat {
  constructor({ heros, ennemis, L, H, libre, vue = MUETTE, places, fuite, sac, auto, difficulte = 'aventure' }) {
    Object.assign(this, { L, H, vue, fuite, sac, auto, libreLieu: libre, unites: [], tour: 0, fini: null, journal: [], diff: DIFFICULTES[difficulte] || DIFFICULTES.aventure });
    const cote = (n, gauche) => { const l = []; for (let x = gauche ? 1 : L - 2; l.length < n * 3 && x >= 0 && x < L; x += gauche ? 1 : -1) for (const y of [...Array(H).keys()].sort((a, b) => Math.abs(a - H / 2) - Math.abs(b - H / 2))) if (libre(x, y)) l.push([x, y]); return l; };
    const G = places?.heros || cote(heros.length, true), D = places?.ennemis || cote(ennemis.length, false);
    heros.forEach((h, i) => { const [x, y] = this.pres(...(G[i] || G[0])); this.unites.push({ id: 'h' + i, camp: 'j', h, nom: h.nom, x, y, taille: 1, etats: {}, get pv() { return h.pv; }, set pv(v) { h.pv = v; }, pvMax: Regles.pvMax(h), ca: Regles.ca(h), vit: Regles.vit(h), chute: 0, reussites: 0 }); });
    const n = {}; ennemis.forEach((id, i) => { const m = MONSTRES[id], q = ennemis.filter(e => e === id).length; n[id] = (n[id] || 0) + 1; const [x, y] = m.taille > 1 ? (places?.ennemis?.[i] || [L >> 1, 3]) : this.pres(...(D[i] || D[0])); this.unites.push({ id: 'e' + i, camp: 'e', m, type: id, nom: m.nom + (q > 1 ? ' ' + n[id] : ''), x, y, taille: m.taille || 1, etats: {}, pv: Math.round(m.pv * this.diff[2]), pvMax: Math.round(m.pv * this.diff[2]), ca: m.ca, vit: m.vit, pret: true, legende: m.legende || 0 }); });
  }
  /* ------------------------------------------------------------- géométrie */
  dist(a, b) { return Math.max(1, Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) - ((a.taille || 1) - 1) / 2 - ((b.taille || 1) - 1) / 2); }
  occupe(x, y, sauf) { return this.unites.find(u => u !== sauf && !u.parti && (u.camp === 'j' || u.pv > 0) && Math.abs(u.x - x) <= (u.taille - 1) / 2 && Math.abs(u.y - y) <= (u.taille - 1) / 2); }
  dedans(x, y) { return x >= 0 && y >= 0 && x < this.L && y < this.H && this.libreLieu(x, y); }
  pres(x, y) { for (let r = 0; r < 12; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && this.dedans(x + i, y + j) && !this.occupe(x + i, y + j)) return [x + i, y + j]; return [x, y]; }
  /** Cases accessibles : clé « x,y » → { d, de }. Les diagonales ne coupent pas les angles des murs. */
  accessibles(u, max) {
    const vu = new Map([[u.x + ',' + u.y, { d: 0, de: null, x: u.x, y: u.y }]]), f = [[u.x, u.y]];
    while (f.length) { const [x, y] = f.shift(), d = vu.get(x + ',' + y).d; if (d >= max) continue; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = x + i, b = y + j, k = a + ',' + b; if (vu.has(k) || !this.dedans(a, b)) continue; const o = this.occupe(a, b, u); if (o && o.camp !== u.camp) continue; if (i && j && !(this.dedans(x + i, y) || this.dedans(x, y + j))) continue; vu.set(k, { d: d + 1, de: x + ',' + y, x: a, y: b, pris: !!o }); f.push([a, b]); } }
    return vu;
  }
  chemin(acc, x, y) { const c = []; let k = x + ',' + y; while (k && acc.get(k)?.de) { const q = acc.get(k); c.unshift([q.x, q.y]); k = q.de; } return c; }
  vivants(camp) { return this.unites.filter(u => u.camp === camp && u.pv > 0 && !u.parti); }
  ennemisDe(u) { return this.vivants(u.camp === 'j' ? 'e' : 'j'); }
  visibles(u) { const l = this.ennemisDe(u).filter(e => !e.etats.cache); return l; }
  zone(x, y, r) { const l = []; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if ((r < 2 || Math.hypot(i, j) <= r + 0.3) && this.dedans(x + i, y + j)) l.push([x + i, y + j]); return l; }
  cone(u, x, y, p) { const a = Math.atan2(y - u.y, x - u.x), l = [], r = (u.taille - 1) / 2; for (let j = 0; j < this.H; j++) for (let i = 0; i < this.L; i++) { if (Math.abs(i - u.x) <= r && Math.abs(j - u.y) <= r) continue; const d = Math.hypot(i - u.x, j - u.y) - r, b = Math.atan2(j - u.y, i - u.x), e = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); if (d <= p + 0.35 && e <= 0.62 && this.dedans(i, j)) l.push([i, j]); } return l; }
  dansCases(cases, camp) { return this.unites.filter(u => u.camp === camp && u.pv > 0 && !u.parti && cases.some(([x, y]) => Math.abs(u.x - x) <= (u.taille - 1) / 2 && Math.abs(u.y - y) <= (u.taille - 1) / 2)); }

  /* ----------------------------------------------------------- déroulement */
  note(t, c) { this.journal.push([t, c]); this.vue.note?.(t, c); }
  mod(u, c) { return u.h ? Regles.mod(u.h, c) : u.m.m[c]; }
  async joue() {
    for (const u of this.unites) { u.init = de(20) + this.mod(u, 'dex'); if (u.h?.classe === 'barbare') u.init += 2; }
    this.ordre = [...this.unites].sort((a, b) => b.init - a.init || (a.camp === 'j' ? -1 : 1)); await this.vue.debut?.(this);
    while (!this.fini) { this.tour++; if (this.tour > 60) this.fini = 'defaite'; for (const u of this.ordre) { if (this.fini) break; await this.unTour(u); this.bilan(); } }
    await this.vue.fin?.(this.fini); for (const u of this.unites) if (u.h) { if (u.h.pv <= 0) u.h.pv = 1; } return this.fini;
  }
  bilan() { if (this.fini) return; if (!this.vivants('e').length) this.fini = 'victoire'; else if (!this.vivants('j').length || this.unites[0].mort) this.fini = 'defaite'; }
  async unTour(u) {
    if (u.parti || u.mort || (u.camp === 'e' && u.pv <= 0)) return;
    this.actif = u; const E = u.etats; delete E.esquive; delete E.mage; delete E.temeraire; u.esquiveInst = 0; u.sournoise = 0; u.colosse = 0; u.opp = 1;
    if (u.pv <= 0) { await this.jetMort(u); return; }
    await this.vue.debutTour?.(u);
    if (E.brule) { const n = lance('1d6').total; this.note(`${u.nom} brûle.`); await this.blesse(u, n, 'feu'); E.brule--; if (!E.brule) delete E.brule; if (u.pv <= 0) return; }
    if (u.m?.regen && !u.sansRegen && u.pv < u.pvMax) { u.pv = Math.min(u.pvMax, u.pv + u.m.regen); this.note(`${u.nom} se régénère (+${u.m.regen}).`); await this.vue.soigne?.(u, u.m.regen); } u.sansRegen = 0;
    for (const g of this.vivants(u.camp === 'j' ? 'e' : 'j')) if (g.etats.esprits && this.dist(g, u) <= 2) { const s = this.sauvegarde(u, 'sag', Regles.dd(g.h)), n = lance('3d8').total; this.note(`Les esprits gardiens frappent ${u.nom}.`); await this.vue.sort?.(g, { fx: 'colonne', t: 'radiant' }, [u]); await this.blesse(u, s.ok ? n >> 1 : n, 'radiant', g); if (u.pv <= 0) return; }
    u.mouv = E.entrave ? 0 : Math.max(0, E.ralenti ? u.vit >> 1 : u.vit); u.a = 1; u.b = 1; u.attaquesRestantes = 0; u.libres = {};
    if (E.aterre) { delete E.aterre; u.mouv = u.mouv >> 1; }
    if (E.etourdi || E.endormi) this.note(`${u.nom} ne peut pas agir.`); else if (u.camp === 'j' && !(this.auto?.(u))) await this.vue.tour(u, this); else if (u.camp === 'j') await this.iaHeros(u); else await this.iaMonstre(u);
    for (const k of ['etourdi', 'endormi', 'entrave', 'empoisonne', 'effraye', 'ralenti', 'beni', 'marque', 'voeu', 'guide', 'moque', 'inspire']) if (E[k]) { if (k === 'entrave' && u.pv > 0 && this.sauvegarde(u, 'for', 12).ok) E[k] = 1; E[k]--; if (E[k] <= 0) delete E[k]; }
    delete E.vise; await this.vue.finTour?.(u);
    if (u.camp === 'j' && !this.fini) for (const m of this.vivants('e')) if (m.legende > 0 && m.pv > 0 && !m.etats.etourdi) { const c = this.vivants('j').filter(x => this.dist(m, x) <= m.m.queue.p && !x.etats.cache); if (c.length && Math.random() < 0.55) { m.legende--; this.note(`Action légendaire : ${m.nom}.`, 'mal'); await this.attaque(m, pioche(c), { nom: m.m.queue.nom, bonus: m.m.queue.b, deg: m.m.queue.d, t: m.m.queue.t, corps: 1, fx: 'lame' }); this.bilan(); break; } }
    if (u.m?.legende) u.legende = u.m.legende;
  }
  async jetMort(u) {
    if (u.stable) return; await this.vue.debutTour?.(u); const j = d20(); await this.vue.jetMort?.(u, j.v);
    if (j.v === 20) { u.pv = 1; u.chute = u.reussites = 0; this.note(`${u.nom} rouvre les yeux !`, 'bien'); await this.vue.releve?.(u); return; }
    if (j.v >= 10) { if (++u.reussites >= 3) { u.stable = 1; this.note(`${u.nom} est hors de danger.`, 'bien'); } else this.note(`${u.nom} s’accroche (${u.reussites}/3).`); } else { u.chute += j.v === 1 ? 2 : 1; if (u.chute >= 3) { u.mort = 1; this.note(`${u.nom} ne bouge plus.`, 'mal'); } else this.note(`${u.nom} s’affaiblit (${u.chute}/3).`, 'mal'); }
    await this.vue.maj?.();
  }

  /* ---------------------------------------------------------- déplacements */
  async deplace(u, x, y, { sur, gratuit } = {}) {
    const acc = this.accessibles(u, gratuit || u.mouv), q = acc.get(x + ',' + y); if (!q || q.pris || !q.d) return false; const c = this.chemin(acc, x, y); let fait = [];
    for (const [a, b] of c) {
      const avant = { x: u.x, y: u.y, taille: 1 }; const gene = sur || u.etats.cache ? [] : this.ennemisDe(u).filter(e => e.opp && !e.etats.etourdi && !e.etats.endormi && !e.etats.entrave && this.dist(e, avant) <= 1 && this.dist(e, { x: a, y: b, taille: 1 }) > 1 && (e.m ? e.m.att.some(k => !k.p || k.p < 3) : ARMES[CLASSES[e.h.classe].arme].p == null));
      if (gene.length && fait.length) { await this.vue.bouge?.(u, fait); fait = []; }
      for (const e of gene) { e.opp = 0; this.note(`${e.nom} profite de l’ouverture.`); const k = e.m ? e.m.att.find(k => !k.p || k.p < 3) : null; await this.attaque(e, u, e.m ? { nom: k.nom, bonus: k.b, deg: k.d, t: k.t, corps: 1, fx: 'lame' } : this.attaqueArme(e)); if (u.pv <= 0) return true; }
      if (!gratuit) u.mouv--; u.x = a; u.y = b; fait.push([a, b]);
    }
    if (fait.length) await this.vue.bouge?.(u, fait); await this.vue.maj?.(); return true;
  }

  /* --------------------------------------------------------------- jets */
  sauvegarde(u, car, dd, esprit) { const bon = u.h ? Regles.sauv(u.h, car) : (u.m.sauv?.[car] ?? u.m.m[car]); let av = esprit && u.h && RACES[u.h.race].ruse ? 1 : 0; if ((u.etats.entrave || u.etats.ralenti) && car === 'dex') av--; const j = d20(av), extra = u.etats.beni ? de(4) : 0; return { ok: j.v === 20 || j.v + bon + extra >= dd, v: j.v, total: j.v + bon + extra, dd }; }
  avantage(a, c, o) {
    const A = a.etats, C = c.etats, plus = [], moins = [], d = this.dist(a, c);
    if (A.cache) plus.push('caché'); if (A.vise) plus.push('visée'); if (A.temeraire && o.corps) plus.push('témérité'); if (C.guide) plus.push('cible illuminée'); if (C.entrave) plus.push('cible entravée'); if (C.etourdi || C.endormi) plus.push('cible sans défense'); if (C.aterre && d <= 1) plus.push('cible à terre'); if (C.temeraire) plus.push('garde ouverte'); if (C.voeu && a.camp === 'j' && c.voeuDe === a.id) plus.push('vœu'); if (a.m?.meute && this.vivants(a.camp).some(q => q !== a && this.dist(q, c) <= 1)) plus.push('meute');
    if (A.empoisonne) moins.push('empoisonné'); if (A.effraye) moins.push('effrayé'); if (A.moque) moins.push('moqué'); if (A.entrave) moins.push('entravé'); if (C.esquive) moins.push('cible sur ses gardes'); if (C.aterre && d > 1) moins.push('cible à terre'); if (!o.corps && this.ennemisDe(a).some(q => this.dist(q, a) <= 1 && !q.etats.etourdi && !q.etats.endormi)) moins.push('ennemi au contact');
    return { av: Math.sign(+!!plus.length - +!!moins.length), plus, moins };
  }
  caDe(c) { return (c.etats.ours ? 12 : c.ca) + (c.etats.mage ? 5 : 0); }
  attaqueArme(u) { const a = ARMES[CLASSES[u.h.classe].arme]; return { nom: Regles.arme(u.h).nom, bonus: Regles.attArme(u.h), deg: Regles.formuleArme(u.h), t: a.t, corps: !a.p, portee: a.p || 1, fx: a.p ? 'fleche' : 'lame', arme: 1 }; }
  /** Chance de toucher affichée au joueur. */
  prevision(a, c, o) { const v = this.avantage(a, c, o); return { ...v, pct: chance(o.bonus + (a.etats.beni ? 2 : 0) + (a.etats.inspire ? 3 : 0), this.caDe(c), v.av) }; }
  async attaque(a, c, o) {
    const v = this.avantage(a, c, o); let j = d20(v.av); if (a.h && RACES[a.h.race].chance && j.v === 1) j = d20(v.av);
    let bonus = o.bonus; if (a.etats.beni) bonus += de(4); if (a.etats.inspire) { bonus += de(6); delete a.etats.inspire; } for (const k of ['cache', 'vise']) delete a.etats[k]; delete a.etats.moque; delete c.etats.guide;
    const ca = this.caDe(c), crit = j.v === 20, touche = crit || (j.v !== 1 && j.v + bonus >= ca), r = { ...j, bonus, total: j.v + bonus, ca, crit, touche, plus: v.plus, moins: v.moins };
    this.note(`${a.nom} · ${o.nom} sur ${c.nom} : ${j.v} ${signe(bonus)} = ${j.v + bonus} contre ${ca}. ${crit ? 'Coup critique !' : touche ? 'Touché.' : 'Raté.'}`, touche ? (a.camp === 'j' ? 'bien' : 'mal') : '');
    await this.vue.attaque?.(a, c, o, r); if (!touche) return r;
    let n = lance(o.deg, crit).total; const E = a.etats, sup = []; if (E.rage && o.corps && PHYS.includes(o.t)) n += 2; if (crit && a.h && RACES[a.h.race].tenace && o.corps) n += lance('1d8').total;
    if (c.etats.marque && c.marqueDe === a.id) n += lance('1d6', crit).total;
    if (a.h && o.corps !== undefined && !o.sort) {
      if (Regles.a(a.h, 'sournoise') && !a.sournoise && (v.av > 0 || (v.av === 0 && this.vivants('j').some(q => q !== a && this.dist(q, c) <= 1)))) { a.sournoise = 1; const f = Math.ceil(a.h.niveau / 2) + 'd6', s = lance(f, crit).total; n += s; sup.push(`sournoise +${s}`); }
      if (Regles.a(a.h, 'tueur') && !a.colosse && c.pv < c.pvMax) { a.colosse = 1; const s = lance('1d8', crit).total; n += s; sup.push(`colosse +${s}`); }
      if (E.renverse) { delete E.renverse; n += lance('1d8', crit).total; if (c.taille < 2 && !this.sauvegarde(c, 'for', 8 + bonusMaitrise(a.h.niveau) + Regles.mod(a.h, 'for')).ok) { this.pose(c, 'aterre', 1); sup.push('renversé'); } }
      if (E.chatie) { const k = E.chatie; delete E.chatie; const s = lance(1 + k + 'd8', crit).total; await this.vue.sort?.(a, { fx: 'colonne', t: 'radiant' }, [c]); n += s; sup.push(`châtiment +${s}`); }
      if (E.etourdit && o.corps) { delete E.etourdit; if (!this.sauvegarde(c, 'con', 8 + bonusMaitrise(a.h.niveau) + Regles.mod(a.h, 'sag')).ok) { this.pose(c, 'etourdi', 1); sup.push('étourdi'); } }
    }
    if (sup.length) this.note(sup.join(', '), 'bien'); await this.blesse(c, Math.max(1, n), o.t, a, crit);
    if (o.e && c.pv > 0) { const [k, car, dd, d] = o.e; if (!this.sauvegarde(c, car, dd).ok) { this.pose(c, k, d); this.note(`${c.nom} : ${ETATS[k][0].toLowerCase()}.`, 'mal'); } }
    if (o.effet && c.pv > 0) for (const k in o.effet) this.pose(c, k, o.effet[k], a); await this.vue.maj?.(); return r;
  }
  pose(c, k, d, par) { if (c.m?.chef && ['etourdi', 'endormi'].includes(k)) d = 1; if (c.m?.taille > 1 && ['entrave', 'endormi', 'aterre'].includes(k)) return; c.etats[k] = Math.max(c.etats[k] || 0, d); if (k === 'marque') c.marqueDe = par?.id; if (k === 'voeu') c.voeuDe = par?.id; this.vue.etat?.(c, k); }
  async blesse(c, n, t, par, crit) {
    const res = c.h ? [...(RACES[c.h.race].res || []), ...(Regles.bijou(c.h).res || [])] : c.m.res || []; if (c.m?.imm?.includes(t)) n = 0; else if (res.includes(t)) n = Math.max(1, n >> 1); if (c.m?.vuln?.includes(t)) n *= 2; if (c.etats.rage && PHYS.includes(t)) n = Math.max(1, n >> 1);
    if (c.h && par?.m && this.diff[3] !== 1) n = Math.max(1, Math.round(n * this.diff[3]));
    if (c.h && par && Regles.a(c.h, 'esquiveinst') && !c.esquiveInst) { c.esquiveInst = 1; n = Math.max(1, n >> 1); } if (c.m?.faible === t || (c.m?.regen && t === 'radiant')) c.sansRegen = 1; delete c.etats.endormi;
    let reste = n; if (c.etats.ours && c.ours > 0) { const p = Math.min(c.ours, reste); c.ours -= p; reste -= p; if (c.ours <= 0) { delete c.etats.ours; this.note(`${c.nom} reprend sa forme.`); await this.vue.forme?.(c, 0); } }
    c.pv = Math.max(0, c.pv - reste); if (par) par.fait = (par.fait || 0) + n; this.note(`${c.nom} subit ${n} dégâts ${DEGATS[t]?.[0] || ''}.`, c.camp === 'j' ? 'mal' : 'bien'); await this.vue.degats?.(c, n, t, crit);
    if (c.pv <= 0) { if (c.h && RACES[c.h.race].tenace && !c.h.tenace) { c.h.tenace = 1; c.pv = 1; this.note(`${c.nom} refuse de tomber !`, 'bien'); return; } c.etats = {}; if (c.camp === 'e') { this.note(`${c.nom} est vaincu.`, 'bien'); await this.vue.mort?.(c); } else { c.chute = c.reussites = 0; c.stable = 0; this.note(`${c.nom} s’effondre !`, 'mal'); await this.vue.chute?.(c); } this.bilan(); } await this.vue.maj?.();
  }
  async soigne(c, n) { const avant = c.pv; c.pv = Math.min(c.pvMax, c.pv + n); this.note(`${c.nom} récupère ${c.pv - avant} points de vie.`, 'bien'); await this.vue.soigne?.(c, c.pv - avant); if (avant <= 0) { c.chute = c.reussites = c.stable = 0; await this.vue.releve?.(c); } await this.vue.maj?.(); }

  /* ----------------------------------------------------- actions des héros */
  /** Actions disponibles d'un héros : [{ id, a, refus }]. « arme » est l'attaque principale. */
  menu(u) {
    if (u.etats.ours) return ['griffes'].map(id => this.dispo(u, id)); const l = [this.dispo(u, 'arme')];
    for (const id of Regles.actions(u.h)) l.push(this.dispo(u, id)); if (u.etats.armeesprit) l.push(this.dispo(u, 'armespirituelle')); for (const o of ['potion', 'grandepotion', 'huile', 'parchemin']) if ((this.sac || u.h.sac)[o] > 0) l.push(this.dispo(u, o));
    for (const id of ['bousculer', 'foncer', 'esquiver', 'cacher']) if (!(id === 'cacher' && Regles.a(u.h, 'rusecacher'))) l.push(this.dispo(u, id)); return l.filter((x, i) => l.findIndex(y => y.id === x.id) === i);
  }
  definition(u, id) { if (id === 'arme') { const o = this.attaqueArme(u); return { nom: o.nom, ic: o.portee > 1 ? 'arc' : { hache: 'hache', masse: 'marteau', baton: 'baton', racine: 'baton', sceptre: 'baton', dague: 'dague' }[ARMES[CLASSES[u.h.classe].arme].m] || 'epee', cout: 'a', cible: 'ennemi', portee: o.portee, jet: 'principale', deg: o.deg, t: o.t, fx: o.fx }; } return ACTIONS[id]; }
  dispo(u, id) {
    const a = this.definition(u, id); let r = ''; const gratuit = id === 'armespirituelle' && u.etats.armeesprit; if (a.cout === 'a' && !u.a && !(u.attaquesRestantes > 0 && a.jet === 'principale' && id === 'arme')) r = 'Action déjà utilisée'; else if (a.cout === 'b' && !u.b) r = 'Action bonus déjà utilisée'; else if (a.cout === 'l' && u.etats[Object.keys(a.pose || {})[0]]) r = 'Déjà actif'; else if (a.si && !u.etats[a.si]) r = 'Pendant la rage'; else if (id !== 'arme' && !gratuit) { const h = a.objet && this.sac ? { ...u.h, sac: this.sac } : u.h; r = Regles.refus(h, id); }
    return { id, a, refus: r };
  }
  /** Cibles possibles d'une action : unités, ou cases pour les zones. */
  cibles(u, id) {
    const a = this.definition(u, id), p = a.portee || 1; if (a.cible === 'ennemi') return this.ennemisDe(u).filter(e => this.dist(u, e) <= p); if (a.cible === 'allie') return this.unites.filter(e => e.camp === u.camp && !e.mort && (e === u || this.dist(u, e) <= p));
    if (a.cible === 'case' || a.cible === 'vide' || a.cible === 'cone') { const l = []; for (let y = 0; y < this.H; y++) for (let x = 0; x < this.L; x++) if (this.dedans(x, y) && Math.max(Math.abs(x - u.x), Math.abs(y - u.y)) <= p && (x !== u.x || y !== u.y) && (a.cible !== 'vide' || !this.occupe(x, y))) l.push({ x, y }); return l; } return [u];
  }
  casesDe(u, id, x, y) { const a = this.definition(u, id); return a.cible === 'cone' ? this.cone(u, x, y, a.portee) : a.cible === 'autour' ? this.zone(u.x, u.y, a.zone).filter(([i, j]) => i !== u.x || j !== u.y) : a.zone ? this.zone(x, y, a.zone) : [[x, y]]; }
  opts(u, a, plus = 0) { const h = u.h; if (a.jet === 'principale') return this.attaqueArme(u); if (a.jet === 'brut') return { nom: a.nom, bonus: a.bonus, deg: a.deg, t: a.t, corps: 1, fx: a.fx }; if (a.jet === 'arme') return { nom: a.nom, bonus: Regles.attArme(h, a.car), deg: Regles.formule(h, a), t: a.t, corps: a.portee <= 1, fx: a.fx }; return { nom: a.nom, bonus: Regles.attSort(h), deg: Regles.formule(h, a, plus), t: a.t, corps: false, sort: 1, fx: a.fx, effet: a.effet }; }
  /** Exécute une action. cible : unité ou { x, y }. */
  async agir(u, id, cible) {
    const D = this.dispo(u, id), a = D.a, h = u.h; if (D.refus || this.fini) return false; let plus = 0; const relance = id === 'armespirituelle' && u.etats.armeesprit, continue_ = id === 'arme' && !u.a && u.attaquesRestantes > 0;
    if (a.cout === 'a' && !continue_) u.a--; if (a.cout === 'b') u.b--;
    if (a.empl && !relance) { const e = Regles.emplacement(h, a.empl); h.empl[e - 1]--; plus = e - a.empl; } if (a.util && a.util[0] !== 'pool') h.util[id] = (h.util[id] || 0) + 1; if (a.ki) h.ki -= a.ki; if (a.objet) { const s = this.sac || h.sac; s[a.objet]--; if (!s[a.objet]) delete s[a.objet]; }
    await this.vue.annonce?.(u, a);
    if (id === 'arme') { if (!continue_) u.attaquesRestantes = Regles.a(h, 'double') ? 2 : 1; u.attaquesRestantes--; await this.attaque(u, cible, this.attaqueArme(u)); if (cible.pv <= 0) this.bilan(); return true; }
    if (a.fait) { await this.special(u, a, id, cible); await this.vue.maj?.(); return true; }
    if (a.soin) { await this.vue.sort?.(u, a, [cible]); await this.soigne(cible, Math.max(1, lance(a.soin + (plus && a.monte ? `+${plus}d${a.monte.split('d')[1]}` : '')).total + (a.mod ? Regles.mod(h, CLASSES[h.classe].sort) : 0) + (a.niv ? h.niveau : 0))); return true; }
    if (a.pose) { const C = a.cible === 'groupe' ? this.vivants(u.camp).filter(q => this.dist(u, q) <= a.portee) : [cible || u]; await this.vue.sort?.(u, a, C); for (const c of C) for (const k in a.pose) this.pose(c, k, a.monteD ? a.pose[k] + plus : a.pose[k], u); this.note(`${u.nom} · ${a.nom}.`); await this.vue.maj?.(); return true; }
    if (['sort', 'arme', 'brut', 'principale', 'auto'].includes(a.jet)) { let n = (a.n || 1) + (a.monteN ? plus * a.monteN : 0); if (a.rayons && h.niveau >= 5) n = 2; const o = this.opts(u, a, plus); if (a.suite) u.etats[a.suite] = relance ? u.etats[a.suite] : 5; for (let i = 0; i < n; i++) { let c = cible; if (c.pv <= 0) c = this.ennemisDe(u).filter(q => this.dist(u, q) <= (a.portee || 1)).sort((p, q) => p.pv - q.pv)[0]; if (!c) break; if (a.jet === 'auto') { await this.vue.sort?.(u, a, [c]); await this.blesse(c, lance(a.deg).total, a.t, u); } else await this.attaque(u, c, o); if (this.fini) break; } if (relance && --u.etats[a.suite] <= 0) delete u.etats[a.suite]; return true; }
    // sorts à sauvegarde, simples ou de zone
    const seul = a.cible === 'ennemi', cases = seul ? [[cible.x, cible.y]] : this.casesDe(u, id, cible.x, cible.y), C = seul ? [cible] : this.dansCases(cases, u.camp === 'j' ? 'e' : 'j'), dd = a.ddFixe || Regles.dd(h, a.dd), f = Regles.formule(h, a, plus), n = f ? lance(f).total : 0; this.note(`${u.nom} · ${a.nom}, difficulté ${dd}.`); await this.vue.sort?.(u, a, C, cases, cible);
    await Promise.all(C.map(async c => { if (!a.jet) { for (const k in a.effet) this.pose(c, k, a.effet[k], u); return; } const s = this.sauvegarde(c, a.jet, dd, a.t === 'psychique'); this.note(`${c.nom} résiste ? ${s.v} donne ${s.total}. ${s.ok ? 'Oui.' : 'Non.'}`); if (n && (!s.ok || a.moitie)) await this.blesse(c, s.ok ? Math.max(1, n >> 1) : n, a.t, u); else if (s.ok) await this.vue.rate?.(c, 'Résiste'); if (!s.ok && a.effet && c.pv > 0) for (const k in a.effet) this.pose(c, k, a.effet[k], u); })); await this.vue.maj?.(); return true;
  }
  async special(u, a, id, c) {
    switch (a.fait) {
      case 'foncer': u.mouv += u.vit; this.note(`${u.nom} fonce.`); break;
      case 'esquiver': u.etats.esquive = 1; this.note(`${u.nom} se met en garde.`); break;
      case 'fougue': u.a++; this.note(`${u.nom} redouble d’ardeur.`, 'bien'); await this.vue.sort?.(u, a, [u]); break;
      case 'cacher': { const j = d20(Regles.avComp(u.h, 'discretion')), t = j.v + Regles.comp(u.h, 'discretion'), dd = 10 + Math.max(...this.ennemisDe(u).map(e => e.m.m.sag)); if (t >= dd && !this.ennemisDe(u).some(e => this.dist(e, u) <= 1 && !Regles.a(u.h, 'rusecacher'))) { u.etats.cache = 1; this.note(`${u.nom} disparaît (${t} contre ${dd}).`, 'bien'); } else this.note(`${u.nom} reste visible (${t} contre ${dd}).`); await this.vue.etat?.(u, u.etats.cache ? 'cache' : null); break; }
      case 'bousculer': { const j = de(20) + Regles.comp(u.h, 'athletisme'), k = de(20) + this.mod(c, 'for'); await this.vue.attaque?.(u, c, { nom: a.nom, fx: 'lame', corps: 1 }, { touche: j >= k, pousse: 1 }); if (j >= k && c.taille < 2) { this.pose(c, 'aterre', 1); this.note(`${c.nom} tombe à terre (${j} contre ${k}).`, 'bien'); } else this.note(`${c.nom} tient bon (${j} contre ${k}).`); break; }
      case 'ours': u.ours = 14 + u.h.niveau * 5; u.etats.ours = 9; this.note(`${u.nom} devient ours (${u.ours} points de vie en réserve).`, 'bien'); await this.vue.forme?.(u, 'ours'); u.b = u.b || 0; u.a = 1; break;
      case 'teleporte': this.note(`${u.nom} se dissipe et reparaît.`); await this.vue.teleporte?.(u, c); u.x = c.x; u.y = c.y; break;
      case 'imposition': { const reste = Regles.utilMax(u.h, a) - (u.h.util.imposition || 0), n = Math.min(reste, c.pvMax - c.pv); u.h.util.imposition = (u.h.util.imposition || 0) + n; await this.vue.sort?.(u, a, [c]); await this.soigne(c, n); break; }
    }
  }

  /* --------------------------------------------------- intelligence adverse */
  async approche(u, cible, portee) {
    if (this.dist(u, cible) <= portee) return true; const acc = this.accessibles(u, u.mouv); let b = null; for (const q of acc.values()) { if (q.pris) continue; const d = this.dist({ x: q.x, y: q.y, taille: 1 }, cible), s = d <= portee ? 1000 - q.d + (portee > 1 ? d * 2 : 0) : -d * 10 - q.d * 0.1; if (!b || s > b.s) b = { ...q, s }; }
    if (b && b.d) await this.deplace(u, b.x, b.y); return u.pv > 0 && this.dist(u, cible) <= portee;
  }
  async iaMonstre(u) {
    const m = u.m; let V = this.visibles(u); if (!V.length) V = this.ennemisDe(u); if (!V.length) return; await this.vue.pense?.(u); if (m.spe && !u.pret && de(6) >= m.spe.recharge) u.pret = true;
    if (m.spe && u.pret) { const s = m.spe; let mieux = null; for (const c of V) { if (this.dist(u, c) > (s.cone || s.p)) continue; const cases = s.cone ? this.cone(u, c.x, c.y, s.cone) : s.zone ? this.zone(c.x, c.y, s.zone) : [[c.x, c.y]], T = this.dansCases(cases, 'j'); if (!mieux || T.length > mieux.T.length) mieux = { c, cases, T }; } if (mieux && mieux.T.length && (mieux.T.length > 1 || m.taille || Math.random() < 0.6)) { u.pret = false; this.note(`${u.nom} · ${s.nom} !`, 'mal'); await this.vue.sort?.(u, { nom: s.nom, fx: s.cone ? 'souffle' : s.effet && !s.d ? 'racines' : 'onde', t: s.t, zone: s.zone, grand: 1 }, mieux.T, mieux.cases, mieux.c); const n = s.d ? lance(s.d).total : 0; await Promise.all(mieux.T.map(async c => { const j = this.sauvegarde(c, s.sauv, s.dd, s.t === 'psychique'); this.note(`${c.nom} résiste ? ${j.v} donne ${j.total} contre ${s.dd}. ${j.ok ? 'Oui.' : 'Non.'}`); if (n) await this.blesse(c, j.ok ? n >> 1 : n, s.t, u); if (!j.ok && s.effet && c.pv > 0) this.pose(c, s.effet[0], s.effet[1], u); })); return; } }
    const note = c => -this.dist(u, c) * 2 + (1 - c.pv / c.pvMax) * 4 + (c.etats.marqueE ? 3 : 0) - (this.caDe(c) - 13) * 0.3 + Math.random() * 2; const c = [...V].sort((a, b) => note(b) - note(a))[0]; if (!c) return;
    let k = m.att[0]; if (m.loin) { if (this.dist(u, c) <= 1 && u.mouv && Math.random() < 0.45) { const acc = [...this.accessibles(u, u.mouv).values()].filter(q => !q.pris && this.dist({ x: q.x, y: q.y }, c) > 3); if (acc.length) { const q = pioche(acc); await this.deplace(u, q.x, q.y); if (u.pv <= 0) return; } } if (this.dist(u, c) <= 1 && m.att[1]) k = m.att[1]; }
    if (m.vit === 0) { const L = m.att.filter(q => this.dist(u, c) <= (q.p || 1)); if (!L.length) { const w = V.filter(x => this.dist(u, x) <= m.queue.p); if (w.length) await this.attaque(u, pioche(w), { nom: m.queue.nom, bonus: m.queue.b, deg: m.queue.d, t: m.queue.t, corps: 1, fx: 'lame' }); else { const w2 = pioche(V), n = lance('4d6').total; this.note(`${u.nom} crache une gerbe de braises sur ${w2.nom}.`, 'mal'); await this.vue.sort?.(u, { fx: 'boule', t: 'feu', zone: 1 }, [w2], [[w2.x, w2.y]], w2); const s = this.sauvegarde(w2, 'dex', 14); await this.blesse(w2, s.ok ? n >> 1 : n, 'feu', u); } return; } for (const q of L) for (let i = 0; i < (q.n || 1); i++) { if (c.pv <= 0) return; if (q !== L[0] && Math.random() < 0.25) continue; await this.attaque(u, c, { nom: q.nom, bonus: q.b, deg: q.d, t: q.t, corps: 1, fx: 'lame' }); } return; }
    const ok = await this.approche(u, c, k.p || 1); if (!ok || u.pv <= 0) { if (u.pv > 0 && u.mouv >= 0 && this.dist(u, c) > (k.p || 1) && !m.loin) { u.mouv += u.vit; await this.approche(u, c, 1); } return; }
    let cc = c; for (let i = 0; i < (k.n || 1); i++) { if (cc.pv <= 0) { cc = this.visibles(u).find(q => this.dist(u, q) <= (k.p || 1)); if (!cc) return; } await this.attaque(u, cc, { nom: k.nom, bonus: k.b, deg: k.d, t: k.t, corps: !k.p, fx: k.p ? (k.t === 'perforant' ? 'fleche' : 'orbe') : 'lame', e: k.e }); if (this.fini) return; }
  }
  /** Joue un héros à la place du joueur : compagnons autonomes et bouton « Jouer pour moi ». */
  async iaHeros(u) {
    const h = u.h, dispo = () => this.menu(u).filter(x => !x.refus); let garde = 0;
    while (!this.fini && u.pv > 0 && garde++ < 9) {
      const E = this.ennemisDe(u); if (!E.length) return; let mieux = null; const force = E.reduce((s, e) => s + e.pv, 0); const propose = (id, c, s) => { if (s > 0 && (!mieux || s > mieux.s)) mieux = { id, c, s }; };
      for (const { id, a } of dispo()) {
        const p = a.portee || 1, cout = a.empl ? 2.5 * a.empl : a.objet ? 5 : 0;
        if (a.soin || a.fait === 'imposition') { for (const c of this.cibles(u, id)) { const manque = c.pvMax - c.pv; if (c.pv <= 0) propose(id, c, 40 - (id === 'grandepotion' ? 3 : 0)); else if (c.pv < c.pvMax * 0.34 && manque > 6) propose(id, c, 13); } continue; }
        if (a.pose) { const k = Object.keys(a.pose)[0]; if (u.etats[k]) continue; if (k === 'temeraire') { if (E.some(e => this.dist(u, e) <= 1) && u.pv > u.pvMax * 0.4) propose(id, u, 30); continue; } if (['renverse', 'chatie', 'etourdit'].includes(k)) { if (u.a && E.some(e => this.dist(u, e) <= 1 && e.pv > 9)) propose(id, u, 28); continue; } if (k === 'rage') { propose(id, u, 26); continue; } if (k === 'inspire') { const c = this.vivants('j').find(q => q !== u); if (c) propose(id, c, 7); continue; } if (k === 'vise') { if (u.a) propose(id, u, 22); continue; } if (k === 'mage') { if (E.some(e => this.dist(u, e) <= 1)) propose(id, u, 4); continue; } if (k === 'beni') { if (this.tour < 3 && this.vivants('j').length > 1 && force > 40) propose(id, u, 13); continue; } if (k === 'esprits') { if (E.length > 1) propose(id, u, 15); continue; } continue; }
        if (a.fait) { if (a.fait === 'cacher' && a.cout === 'b' && u.a) propose(id, u, 20); if (a.fait === 'fougue' && !u.a && E.some(e => this.dist(u, e) <= 1)) propose(id, u, 24); if (a.fait === 'ours' && u.pv < u.pvMax * 0.75 && force > 15) propose(id, u, 17); continue; }
        const f = a.jet === 'principale' || a.jet === 'brut' ? (id === 'griffes' ? a.deg : this.attaqueArme(u).deg) : Regles.formule(h, a), base = f ? moyenne(f) * (a.n || 1) * (id === 'arme' && Regles.a(h, 'double') ? 2 : 1) : 0;
        if (a.effet && !a.deg) { if (a.cible === 'ennemi') { const c = [...E].filter(e => this.dist(u, e) <= p && !e.etats[Object.keys(a.effet)[0]]).sort((x, y) => y.pv - x.pv)[0]; if (c && c.pv > 14) propose(id, c, 12 - cout * 0.5); continue; } }
        if (a.cible === 'case' || a.cible === 'cone' || a.cible === 'autour') { const L = a.cible === 'autour' ? [u] : a.cible === 'cone' ? E.filter(e => this.dist(u, e) <= p) : this.cibles(u, id).filter(q => E.some(e => this.dist(q, e) <= a.zone + 0.5)); for (const q of L) { const T = this.dansCases(this.casesDe(u, id, q.x, q.y), 'e'), s = T.reduce((z, e) => z + (base ? Math.min(e.pv, base * 0.75) : ['etourdi', 'endormi', 'entrave'].some(k => e.etats[k]) ? 0 : 5), 0); propose(id, q, s - cout * (force > 60 ? 0.4 : 1.2)); } continue; }
        for (const c of E) { const d = this.dist(u, c); if (d > p + (p <= 1 || a.jet === 'principale' ? u.mouv : 0)) continue; const o = a.jet === 'auto' ? null : ['principale', 'brut', 'arme', 'sort'].includes(a.jet) ? this.opts(u, a) : null, pc = o ? this.prevision(u, c, o).pct / 100 : a.jet === 'auto' ? 1 : 0.6; propose(id, c, Math.min(c.pv + 3, base) * pc + (c.pv <= base ? 2.5 : 0) - cout * (force > 45 ? 0.5 : 1.3) - Math.max(0, d - p) * 0.15 + (a.cout === 'b' ? 1 : 0)); }
      }
      if (!mieux) { if (u.a) { const c = [...E].sort((a, b) => this.dist(u, a) - this.dist(u, b))[0], d = this.dist(u, c); if (u.mouv && d > 1 && !Regles.actions(h).some(k => ACTIONS[k].cible === 'ennemi' && ACTIONS[k].portee > 5 && ACTIONS[k].cout === 'a' && !ACTIONS[k].empl && !ACTIONS[k].util) && (ARMES[CLASSES[h.classe].arme].p == null || d > 12)) { const x = u.x, y = u.y; await this.approche(u, c, 1); if (x !== u.x || y !== u.y) continue; } } return; }
      const a = this.definition(u, mieux.id); if (a.cible === 'ennemi' && this.dist(u, mieux.c) > (a.portee || 1)) { if (!await this.approche(u, mieux.c, a.portee || 1)) return; }
      if (!await this.agir(u, mieux.id, mieux.c)) return;
      // les lanceurs de sorts prennent du champ
      if (!this.fini && !u.a && u.mouv > 1 && (CLASSES[h.classe].dv <= 6 || ARMES[CLASSES[h.classe].arme].p) && !E.some(e => e.pv > 0 && this.dist(u, e) <= 1)) { const V = E.filter(e => e.pv > 0), q = [...this.accessibles(u, u.mouv).values()].filter(q => !q.pris).map(q => ({ ...q, s: Math.min(6, ...V.map(e => this.dist(q, e))) - q.d * 0.05 })).sort((a, b) => b.s - a.s)[0]; if (q && q.d) await this.deplace(u, q.x, q.y); return; }
    }
  }
}
if (typeof module !== 'undefined') Object.assign(globalThis, { Combat, ETATS });
