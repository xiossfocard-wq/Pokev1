'use strict';
/* La partie : état, récit, voyages, repos, fins, sauvegarde. Tout part d'ici. */

let E = null;
const CLE = 'braises.partie', CLE_R = 'braises.reglages';
const lisLocal = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const ecrisLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible : la partie reste en mémoire */ } };

const Jeu = {
  minis: {}, gens: [], pos: {}, jeton: 0, sauvee: null,
  reglages: { compAuto: true, vitesse: 1, voix: false, vol: null, fins: [], ...(lisLocal(CLE_R) || {}) },
  sauveReglages() { ecrisLocal(CLE_R, this.reglages); },

  /* -------------------------------------------------------- sauvegarde */
  sauve() { if (!E) return; E.date = Date.now(); this.sauvee = copie(E); ecrisLocal(CLE, this.sauvee); clearTimeout(this.minut); this.minut = setTimeout(() => this.nuage(), 1500); },
  async nuage() { if (!this.doc || this.enVol) { this.encore = !!this.enVol; return; } this.enVol = true; try { await this.doc.set({ partie: JSON.stringify(this.sauvee), date: this.sauvee.date }); } catch { /* la copie locale suffit */ } this.enVol = false; if (this.encore) { this.encore = false; this.nuage(); } },
  async relie() {
    const c = window.claude; if (!c?.use) return; try { const [db, user] = await Promise.all([c.use('db'), c.use('user')]); const id = user && await user.id(); if (!db || !id) return; const doc = db.doc(`data/users/${id}/partie`); let s = await doc.get();
      // une réponse sortie du cache peut ignorer une partie jouée ailleurs : on attend celle du serveur avant d'écrire quoi que ce soit
      if (s.metadata?.fromCache) { s = await new Promise(r => { const fin = doc.onSnapshot(x => { if (!x.metadata?.fromCache) { r(x); setTimeout(() => fin?.()); } }); setTimeout(() => { r(null); fin?.(); }, 10000); }); if (!s) return; }
      this.doc = doc; if (s.exists) { const d = s.data(), p = d.partie && JSON.parse(d.partie); if (p?.v === 1 && (!this.sauvee || d.date > this.sauvee.date) && !E) { this.sauvee = p; ecrisLocal(CLE, p); if (document.body.dataset.ecran === 'titre') Creation.titre(p); } } } catch { /* hors ligne */ }
  },
  partie() { return this.sauvee; },

  /* ------------------------------------------------------ début, reprise */
  titre() { this.jeton++; MJ.tais(); E = null; Creation.titre(this.partie()); },
  nouvelle(h) {
    const H = Regles.cree({ ...h, heros: 1 }); H.or = 10; H.sac = { potion: 1 };
    E = { v: 1, heros: H, comps: {}, equipe: [], lieu: 'taverne', d: {}, nuit: 9, courts: 2, journal: [], quetes: [], chro: [], noeud: null, visites: {}, voyages: [], difficulte: h.difficulte || 'aventure', stats: { jets: 0, vingts: 0, uns: 0, combats: 0 }, contes: [], date: 0 };
    this.arrive('taverne', { carton: true });
  },
  reprend(p) { E = copie(p); E.stats ||= { jets: 0, vingts: 0, uns: 0, combats: 0 }; this.arrive(E.conte?.lieu || E.lieu, { reprise: true }); },

  /* ------------------------------------------------------------ figurines */
  portraitDe(k) {
    if (k === 'heros') { const h = E.heros, L = h.look; return UI.portrait('h_' + [h.race, h.classe, h.genre, ...Object.values(L)].join(), () => figurine({ ...L, race: h.race, genre: h.genre, classe: h.classe })); }
    const g = GENS[k]; return UI.portrait('g_' + k, () => g.modele ? modele(g.modele) : figurine(g.fig));
  },
  faitMini(k) { if (k === 'heros') { const h = E.heros; return figurine({ ...h.look, race: h.race, genre: h.genre, classe: h.classe }); } const g = GENS[k]; return g.modele ? modele(g.modele) : figurine(g.fig); },
  etatLieu() { return { oeufPris: E.d.oeuf || E.d.fini ? 1 : 0, oeufRendu: E.d.oeufRendu || (E.d.fini && E.d.chaleur) ? 1 : 0, chaleur: E.d.chaleur ? 1 : 0 }; },
  /** Case libre la plus proche, en évitant les autres figurines. */
  libre(x, y, sauf) { const L = Theatre.lieu, pris = new Set([...Object.entries(this.pos).filter(([k]) => k !== sauf).map(([, p]) => p + ''), ...this.gens.map(g => [Math.round(g.x), Math.round(g.y)] + '')]); for (let r = 0; r < 12; r++) { const l = []; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && L.libre(x + i, y + j) && !pris.has([x + i, y + j] + '')) l.push([x + i, y + j]); if (l.length) return l.sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))[0]; } return [x, y]; },
  chemin(de, vers) { const L = Theatre.lieu, v = new Map([[de + '', null]]), f = [de], pris = new Set(this.gens.map(g => [Math.round(g.x), Math.round(g.y)] + '')); while (f.length) { const c = f.shift(); if (c + '' === vers + '') break; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const n = [c[0] + i, c[1] + j], k = n + ''; if (v.has(k) || !L.libre(...n) || pris.has(k) || (i && j && !(L.libre(c[0] + i, c[1]) && L.libre(c[0], c[1] + j)))) continue; v.set(k, c); f.push(n); } } if (!v.has(vers + '')) return []; const l = []; for (let c = vers; v.get(c + ''); c = v.get(c + '')) l.unshift(c); return l; },
  poseEquipe(depart) { this.pos = {}; this.minis = {}; ['heros', ...E.equipe].forEach((k, i) => { const p = this.libre(depart[0] + [0, -1, 1, 0][i], depart[1] + [0, 1, 1, 1][i]); this.pos[k] = p; Theatre.pose(this.minis[k] = this.faitMini(k), ...p, 'heros', Math.PI); }); },
  poseGens(sec) {
    const S = SCENES[E.conte?.lieu || E.lieu], veut = E.conte || (E.d.fini && E.lieu === 'antre') ? [] : S.gens.filter(g => (!g.si || g.si(E)) && !E.equipe.includes(g.id));
    for (const g of [...this.gens]) if (!veut.some(v => v.id === g.id)) { Theatre.retire(g.m); this.gens.splice(this.gens.indexOf(g), 1); }
    for (const v of veut) if (!this.gens.some(g => g.id === v.id)) { const m = this.faitMini(v.id); Theatre.pose(m, v.x, v.y, 'neutre', v.r); if (!sec) Theatre.apparait(m); this.gens.push({ ...v, m }); }
  },
  cacheGens(oui) { for (const g of this.gens) { g.m.visible = !oui; g.m.userData.gx = oui ? null : g.x; } },
  /** Meilleure case pour parler à quelqu'un : à sa gauche ou à sa droite, sans le cacher. */
  aCote(x, y, rayon = 0.4) { const L = Theatre.lieu, h = this.pos.heros, d = Math.ceil(rayon + 0.6), pris = new Set(this.gens.map(g => [Math.round(g.x), Math.round(g.y)] + '')); let b = null; for (let j = -1; j <= 2 + d; j++) for (let i = -d - 1; i <= d + 1; i++) { const c = [x + i, y + j]; if (Math.max(Math.abs(i), Math.abs(j)) < d || !L.libre(...c) || pris.has(c + '') || (c + '' !== h + '' && !this.chemin(h, c).length)) continue; const n = Math.abs(Math.hypot(i, j) - d) * 3 + (i ? 0 : 4) + (j < 0 ? 3 : j * 0.8) + Math.hypot(c[0] - h[0], c[1] - h[1]) * 0.1; if (!b || n < b.n) b = { c, n }; } return b?.c || [x, y]; },
  async marche(k, vers) { const c = this.chemin(this.pos[k].map(Math.round), vers); if (!c.length) return; this.pos[k] = vers; await Theatre.saute(this.minis[k], c, c.length > 6 ? 95 : 140); },
  async avance(vers) { const c = this.libre(...vers, 'heros'), p = this.marche('heros', c), s = Math.sign(c[0] - (this.foyer?.[0] ?? c[0] - 1)) || 1; E.equipe.forEach((k, i) => { setTimeout(() => { if (this.minis[k]?.parent && !Arene.C) this.marche(k, this.libre(c[0] + s * [1, 2, 1][i], c[1] + [0, 0, 1][i], k)); }, 180 + i * 160); }); await p; },

  /* --------------------------------------------------------------- lieux */
  async arrive(l, { reprise, carton, noir } = {}) {
    const j = ++this.jeton; this.sombre = false; $('#accueil').hidden = true; UI.cachePanneau(); UI.reperes([]); if (!noir) await Theatre.fondu(1, carton || reprise ? 700 : 350); if (j !== this.jeton) return; document.body.dataset.ecran = 'jeu'; Creation.dragon = null; Creation.mini = null;
    if (!E.conte) E.lieu = l; this.gens = []; this.etatPose = JSON.stringify(this.etatLieu()); const L = Theatre.installe(l, this.etatLieu()); this.poseEquipe(SCENES[l].depart); this.poseGens(true); Son.ambiance(LIEUX[l].amb || l); Son.musique('explore'); this.plan(true); UI.entete();
    if (carton || reprise) { const t = UI.rideau({ sous: carton ? 'Neuvième nuit sans chaleur' : E.conte ? E.conte.titre : LIEUX[l].surnom, titre: LIEUX[l].nom, ms: 2300, genre: 'lieu' }); await attends(500); Theatre.fondu(0, 1400); await t; } else await Theatre.fondu(0, 900);
    if (j !== this.jeton) return; if (E.conte) return this.va(reprise && E.noeud ? E.noeud : E.conte.debut, { reprise: reprise && E.noeud }); const neuf = !E.visites[l]; E.visites[l] = 1; if (neuf) { if (['mines', 'antre'].includes(l)) { E.veille = null; E.veille = copie(E); E.veille.visites[l] = 0; } E.attente = SCENES[l].entree; }
    if (reprise && E.noeud) return this.va(E.noeud, { reprise: true }); this.hub();
  },
  /** Vue d'ensemble du lieu. */
  plan(sec) { const L = Theatre.lieu, g = UI.large(); Theatre.libre = false; Theatre.vise({ x: 0, y: 0.7, z: 0.1, large: g ? L.L + 4.6 : Math.min(L.L - 0.6, 10.4), haut: g ? 8.2 : 6.8, yaw: g ? 0.3 : 0.18, pitch: g ? 0.5 : 0.62 }, sec); },
  gros(m) { const p = m.position, h = m.userData.haut || 1, q = this.minis.heros.position, e = Math.hypot(q.x - p.x, q.z - p.z), k = e < 3 + h ? 0.42 : 0; Theatre.vise({ x: mele(p.x, q.x, k), y: p.y + h * 0.5, z: mele(p.z, q.z, k), large: Math.max(3.3, h * 2.5, k ? e + 1.7 : 0), haut: Math.max(2.3, h * 1.7), yaw: 0.02, pitch: 0.2, voile: [k ? e / 2 + 0.9 : h * 0.7, h * 0.72, p.y] }); },
  async rafraichit() { const s = JSON.stringify(this.etatLieu()); if (s === this.etatPose || E.conte) return this.poseGens(); await Theatre.fondu(1, 350); this.etatPose = s; const P = copie(this.pos); this.gens = []; Theatre.installe(E.lieu, this.etatLieu()); this.pos = {}; for (const k of ['heros', ...E.equipe]) { this.pos[k] = P[k] || this.libre(...P.heros, k); Theatre.pose(this.minis[k] = this.faitMini(k), ...this.pos[k], 'heros', Math.PI); } this.poseGens(true); Theatre.fondu(0, 600); },

  /* ------------------------------------------------------- libre exploration */
  async hub() {
    const j = ++this.jeton; if (E.conte) return this.finConte(); E.noeud = null; if (this.sombre) { this.sombre = false; this.cacheGens(false); Theatre.fondu(0, 600); } E.nlibre = 1; MJ.tais(); this.sauve(); await this.rafraichit(); await this.niveaux(); if (j !== this.jeton) return; if (E.attente) { const n = E.attente; E.attente = null; return this.va(n); }
    this.plan(); UI.entete(); const S = SCENES[E.lieu], L = LIEUX[E.lieu], T = Theatre.lieu, C = []; const R = [];
    for (const g of this.gens) { const f = () => this.aborde(g); R.push({ nom: GENS[g.id].nom, ic: 'bulle', pos: () => Theatre.centre(g.m, 1.12), fait: f }); if (!C.some(c => c.va === (g.va || g.id))) C.push({ t: g.va && E.lieu === 'camp' ? 'Les Corbeaux' : GENS[g.id].nom, ic: 'bulle', va: g.va || g.id, fait: f }); }
    for (const p of S.points) if (!p.si || p.si(E)) { const v = T.monde(p.x, p.y); v.y += p.h; const f = () => this.aborde(p); R.push({ nom: p.nom, ic: p.ic, classe: 'lieu', pos: () => v, fait: f }); C.push({ t: p.nom, ic: p.ic, fait: f }); }
    if (E.lieu === 'taverne' && E.d.recrue) C.push({ t: 'Demander un conte à Tobren', ic: 'livre', fait: () => this.demandeConte() });
    const bl = ['heros', ...E.equipe].some(k => { const h = k === 'heros' ? E.heros : E.comps[k]; return h.pv < Regles.pvMax(h) || Object.keys(h.util).length || h.ki < h.niveau; }); if (bl && E.courts > 0) C.push({ t: 'Souffler un moment', ic: 'sablier', puce: `encore ${E.courts}`, fait: () => this.souffle() }); if (Object.keys(CARTE).some(l => l !== E.lieu && ouvert(E, l))) C.push({ t: 'Reprendre la route', ic: 'carte', classe: 'route', fait: () => Carnet.ouvre('carte') });
    E.texte = `${L.nom}, ${L.surnom}. Le héros explore librement.`; UI.panneau({ titre: L.nom, sous: L.surnom, texte: null, choix: C, genre: 'halte', libre: MJ.champ({ id: 'hub', titre: L.nom, choix: [], retour: () => this.hub(), jeton: this.jeton }) }); UI.reperes(R); this.libreHub = true;
  },
  async aborde(p) {
    if (!this.libreHub) return; this.libreHub = false; const j = this.jeton; UI.reperes([]); UI.cachePanneau(); const x = Math.round(p.x), y = Math.round(p.y); this.foyer = p.m ? [x, y] : null; await this.avance(p.m ? this.aCote(x, y, p.m.userData.rayon) : [x, y]); if (j !== this.jeton) return; const m = this.minis.heros, v = p.m ? p.m.position : Theatre.lieu.monde(p.x, p.y); if (p.m) { const d = Math.sign(m.position.x - v.x) || 1; Theatre.regarde(m, v.x, v.z + 0.5); if (!p.m.userData.dragon) Theatre.regarde(p.m, v.x + d * 0.75, v.z + 1, 300); } else Theatre.regarde(m, v.x, v.z); this.va(p.va || p.id, { point: p });
  },
  clic(x, y) { if (Arene.C) return Arene.clic(x, y); if (!this.libreHub) return; const q = Theatre.caseSous(x, y); if (!q) return; const g = this.gens.find(g => g.m.userData.gx === q.x && g.m.userData.gy === q.y); if (g) return this.aborde(g); if (Theatre.lieu.libre(q.x, q.y) && !this.enRoute) { this.enRoute = true; this.foyer = null; Theatre.gerbe(Theatre.lieu.monde(q.x, q.y), '#4fb39a', 8, { v: 0.8 }); this.avance([q.x, q.y]).finally(() => { this.enRoute = false; }); } },
  async souffle() { E.courts--; let t = 0; for (const h of [E.heros, ...E.equipe.map(k => E.comps[k])]) t += Regles.reposCourt(h); Son.fx('soin'); UI.annonce(t ? `Une heure de calme : +${t} points de vie` : 'Une heure de calme', 'sablier', 'bien'); this.hub(); },

  /* --------------------------------------------------------------- récit */
  noeud(id) { return E.conte?.noeuds[id] || NOEUDS[id]; },
  dit(t) { const h = E.heros, f = h.genre === 'f'; return accorde(String(t).replace(/\{entree\}/g, ENTREES[h.origine] || '').replace(/\{nom\}/g, h.nom).replace(/\{race\}/g, (f ? RACES[h.race].nomF : RACES[h.race].nom).toLowerCase()).replace(/\{classe\}/g, (f ? CLASSES[h.classe].nomF : CLASSES[h.classe].nom).toLowerCase()), h.genre); },
  permis(c) { const h = E.heros; return (!c.si || c.si(E)) && (!c.classe || c.classe.includes(h.classe)) && (!c.race || c.race.includes(h.race)); },
  async va(id, { reprise, point } = {}) {
    if (id == null) return this.hub(); const N = this.noeud(id); if (!N) return this.hub(); const j = ++this.jeton; this.libreHub = false; E.nlibre = 0; MJ.tais(); UI.reperes([]); if (!reprise) await this.niveaux(); if (j !== this.jeton) return;
    const texte = reprise && E.noeud === id && E.texte ? E.texte : this.dit(typeof N.t === 'function' ? N.t(E) : N.t), neuf = !(reprise && E.noeud === id); E.noeud = id; E.texte = texte; if (neuf && N.effet) this.effets(N.effet); if (N.finConte) E.conte.fini = 1; this.sauve(); await this.rafraichit(); if (j !== this.jeton) return; UI.entete();
    const g = N.qui && this.gens.find(g => g.id === N.qui); if (g) { if (!N.combat) this.gros(g.m); } else if (point && !point.m) { const v = Theatre.lieu.monde(point.x, point.y); Theatre.vise({ x: v.x * 0.85, y: v.y + 0.7, z: v.z * 0.85, large: 5.4, haut: 3.8, yaw: 0.22, pitch: 0.36, voile: [1.9, 1.1, v.y] }); } else if (!this.garde) this.plan();
    this.montre(N, id);
  },
  montre(N, id) {
    const l = (N.choix || []).filter(c => this.permis(c)), h = E.heros, j = this.jeton; const choix = l.map(c => { const o = { t: this.dit(c.t), fait: () => { if (j === this.jeton) this.choisit(c); } }; if (c.test) { const p = chance(Regles.comp(h, c.test[0]), c.test[1], Regles.avComp(h, c.test[0]) || E.equipe.some(k => E.comps[k].comp.includes(c.test[0])) ? 1 : 0); o.puce = `${COMPETENCES[c.test[0]][0]} · ${p} %`; o.ton = p >= 65 ? 'facile' : p >= 40 ? 'moyen' : 'dur'; } else if (c.classe) { o.puce = CLASSES[h.classe][h.genre === 'f' ? 'nomF' : 'nom']; o.ton = 'don'; } else if (c.race) { o.puce = RACES[h.race][h.genre === 'f' ? 'nomF' : 'nom']; o.ton = 'don'; } if (c.prix) { o.puce = `${c.prix} or`; if (h.or < c.prix) o.non = `Il te manque ${c.prix - h.or} or`; } if (c.combat) o.ic = 'epees'; return o; });
    if (N.retour) choix.push({ t: l.length ? 'Autre chose' : 'Revenir à la conversation', ic: 'retour', classe: 'retour', fait: () => this.va(N.retour) }); if (N.qui && l.length && !N.retour && this.gens.some(g => g.id === N.qui) && !N.effet && SCENES[E.lieu].entree !== id && id === N.qui) choix.push({ t: 'Prendre congé', ic: 'retour', classe: 'retour', fait: () => this.hub() }); else if (!N.qui && l.length && !N.effet && SCENES[E.lieu].points.some(p => (p.va || p.id) === id)) choix.push({ t: 'Laisser', ic: 'retour', classe: 'retour', fait: () => this.hub() });
    const suite = N.combat ? { t: 'Se battre', fait: () => this.combat(N.combat) } : N.fin ? { t: 'La fin', fait: () => this.fin(N.fin) } : N.finConte ? { t: 'Finir son verre', fait: () => this.hub() } : !choix.length ? { t: 'Continuer', fait: () => N.va ? this.va(N.va) : this.hub() } : null;
    const ctx = { id, qui: N.qui, titre: E.conte?.titre || LIEUX[E.lieu].nom, choix: l, retour: () => this.va(id, { reprise: true }), jeton: this.jeton }; UI.panneau({ qui: N.qui, titre: N.qui ? null : E.conte?.titre || (id.startsWith('v_') ? 'En chemin' : LIEUX[E.lieu].nom), sous: N.qui ? null : E.conte ? 'Un conte de Tobren' : null, texte: E.texte, choix, suite, libre: N.combat || N.fin || N.finConte ? null : MJ.champ(ctx) }); MJ.lis(E.texte);
  },
  async choisit(c) {
    const j = this.jeton; if (c.prix) { if (E.heros.or < c.prix) return UI.annonce('Pas assez d’or', 'or'); E.heros.or -= c.prix; Son.fx('or'); } if (c.boutique) return this.boutique(c.boutique); if (c.jeu) return this.gouffre(); if (c.test) { MJ.tais(); const r = await UI.epreuve(c.test[0], c.test[1], this.dit(c.t).replace(/^«\s*|\s*»$/g, '')); if (j !== this.jeton) return; return this.va(r.ok ? c.ok : c.ko); } if (c.combat) return this.combat(c.combat); this.va(c.va);
  },
  /** Applique les conséquences d'un nœud et les annonce. */
  effets(f) {
    const h = E.heros, A = (t, i, k) => UI.annonce(t, i, k), tous = [h, ...E.equipe.map(k => E.comps[k])]; if (f.or) { h.or = Math.max(0, h.or + f.or); A(`${signe(f.or)} pièces d’or`, 'or'); Son.fx('or'); } if (f.drap) { if (typeof f.drap === 'string') E.d[f.drap] = 1; else Object.assign(E.d, f.drap); }
    for (const o of [].concat(f.objet || [])) this.recoit(o); for (const o of [].concat(f.retire || [])) { delete h.sac[o]; if (h.bijou === o) h.bijou = null; }
    if (f.rejoint && !E.equipe.includes(f.rejoint)) { const k = f.rejoint; E.comps[k] = compagnon(k, h.niveau); const g = this.gens.find(g => g.id === k), p = this.libre(...(g ? [Math.round(g.x), Math.round(g.y)] : this.pos.heros)); E.equipe.push(k); if (g) { Theatre.retire(g.m); this.gens.splice(this.gens.indexOf(g), 1); } this.pos[k] = p; Theatre.pose(this.minis[k] = this.faitMini(k), ...p, 'heros', g ? g.r : 0); A(`${E.comps[k].nom} te rejoint`, 'heros', 'bien'); Son.fx('niveau'); }
    if (f.repos) { if (f.repos === 'long') { tous.forEach(u => Regles.repos(u, 'long')); E.nuit++; E.courts = 2; A('Repos complet : vie, sorts et capacités retrouvés', 'lune', 'bien'); } else tous.forEach(u => { Regles.reposCourt(u); }); Son.fx('soin'); } if (f.soin) { tous.forEach(u => { u.pv = Math.min(Regles.pvMax(u), u.pv + f.soin); }); A('Tes blessures se referment', 'coeur', 'bien'); } if (f.pv) { const n = Math.min(h.pv - 1, lance(f.pv).total); if (n > 0) { h.pv -= n; A(`−${n} points de vie`, 'coeur', 'mal'); Son.fx('touche'); if (this.minis.heros) Theatre.touche(this.minis.heros); } }
    if (f.journal && !E.journal.includes(f.journal)) { E.journal.push(f.journal); A('Journal mis à jour', 'livre'); Son.fx('journal'); } for (const q of [f.quete, f.quete2]) if (q) { const v = E.quetes.find(x => x.id === q[0]); if (v) v.t = q[1]; else E.quetes.push({ id: q[0], t: q[1] }); } for (const q of [].concat(f.quetefin || [])) { const v = E.quetes.find(x => x.id === q); if (v) v.fait = 1; } if (f.chro && !E.chro.includes(f.chro)) E.chro.push(f.chro);
    if (f.xp) { Regles.gagneXP(h, f.xp); A(`+${f.xp} expérience`, 'etoile'); } if (f.niveau) h.xp = Math.max(h.xp, SEUILS[f.niveau]);
  },
  recoit(k) { const o = OBJETS[k], h = E.heros; if (o.armeBonus) h.armeBonus = Math.max(h.armeBonus || 0, o.armeBonus); else if (o.caPerm) h.caPerm = 1; else { h.sac[k] = (h.sac[k] || 0) + 1; if (o.bijou && !h.bijou) this.porte(k); } UI.annonce(o.nom, o.ic, 'bien'); Son.fx('objet'); },
  /** Un seul bijou porté à la fois ; l'autre retourne au sac. */
  porte(k) { const h = E.heros; if (h.bijou) h.sac[h.bijou] = (h.sac[h.bijou] || 0) + 1; h.bijou = k; if (k) h.sac[k]--; h.pv = Math.min(h.pv, Regles.pvMax(h)); this.sauve(); },
  /** Montées de niveau en attente. */
  async niveaux() {
    const h = E.heros; while (h.niveau < 5 && h.xp >= SEUILS[h.niveau + 1]) {
      const n = h.niveau + 1, c = CLASSES[h.classe], neuf = (c.niv[n] || []).map(a => ACTIONS[a] ? [ACTIONS[a].nom, ACTIONS[a].ic, ACTIONS[a].desc || [ACTIONS[a].deg && `${Regles.formule({ ...h, niveau: n }, ACTIONS[a])} dégâts ${DEGATS[ACTIONS[a].t]?.[0] || ''}`, ACTIONS[a].soin && `Rend ${ACTIONS[a].soin} points de vie`].filter(Boolean).join('. ')] : [PASSIFS[a][0], 'etoile', PASSIFS[a][1]]), avant = Regles.pvMax(h); Son.fx('niveau'); if (this.minis.heros?.parent) Theatre.benit(this.minis.heros); let gains = null; const corps = v => el('div', { class: 'niveau' }, el('p', null, `${v} points de vie de plus.${n === 5 ? ' Tes coups et tes sorts mineurs gagnent en puissance.' : ''}`), neuf.length ? el('ul', { class: 'capacites' }, neuf.map(([a, i, d]) => el('li', null, ic(i, 26), el('div', null, el('b', null, a), el('p', null, d))))) : '');
      const essai = copie(h); Regles.monte(essai); const v = Regles.pvMax(essai) - avant; if (n === 4) { const k = await UI.rideau({ sous: `${h.nom}, niveau 4`, titre: 'Tu te dépasses', corps: [corps(v), el('p', null, 'Choisis une caractéristique : elle gagne 2 points.')], boutons: Object.keys(CARACS).map(q => [`${CARACS[q]} ${Regles.carac(h, q)}`, q, c.prim[0] === q ? 0 : 1]), genre: 'montee' }); gains = { [k]: 2 }; } else await UI.rideau({ sous: h.nom, titre: `Niveau ${n}`, corps: corps(v), boutons: [['Continuer', 1]], genre: 'montee' });
      Regles.monte(h, gains); for (const k of E.equipe) while (E.comps[k].niveau < h.niveau) Regles.monte(E.comps[k], E.comps[k].niveau === 3 ? { [CLASSES[E.comps[k].classe].prim[0]]: 2 } : null); this.sauve(); UI.entete();
    }
  },

  /* ------------------------------------------------------------- combats */
  async combat(c) {
    const avant = copie(E), j = ++this.jeton; MJ.tais(); if (this.sombre) { this.sombre = false; Theatre.fondu(0, 400); } this.libreHub = false; const r = await Arene.lance(c); if (j !== this.jeton) return; await attends(400); const xp = Arene.xp; Arene.quitte(); document.body.dataset.ecran = 'jeu'; this.cacheGens(false);
    if (r === 'victoire') { Son.fx('succes'); Regles.gagneXP(E.heros, xp); await UI.rideau({ titre: 'Victoire', sous: `+${xp} expérience`, ms: 1500, genre: 'bref bien' }); this.plan(); return this.va(c.gagne); }
    Son.musique('triste'); const v = await UI.rideau({ sous: 'Tobren s’interrompt et repose sa chope', titre: 'Non. Ce n’est pas ainsi que ça s’est passé.', corps: UI.riche('« Ma mémoire me joue des tours », dit le vieux conteur. « Reprenons juste avant. Tu étais debout, et tu avais bien meilleure mine. »'), boutons: [['Reprendre le combat', 'encore'], ...(E.difficulte !== 'conte' ? [['Reprendre, en plus doux', 'doux', 1]] : []), ['Revenir à la scène', 'scene', 1]], genre: 'defaite' });
    E = avant; if (v === 'doux') E.difficulte = E.difficulte === 'legende' ? 'aventure' : 'conte'; for (const u of [E.heros, ...E.equipe.map(k => E.comps[k])]) Regles.repos(u, 'long'); await Theatre.fondu(1, 300); this.gens = []; const l = E.conte?.lieu || E.lieu; Theatre.installe(l, this.etatLieu()); this.poseEquipe(SCENES[l].depart); this.poseGens(true); Son.musique('explore'); this.plan(true); UI.entete(); await Theatre.fondu(0, 500); if (v === 'scene') return this.va(E.noeud, { reprise: true }); this.combat(c);
  },

  /* --------------------------------------------------------------- route */
  async voyage(l) {
    if (l === E.lieu) return; const j = ++this.jeton; this.libreHub = false; UI.cachePanneau(); UI.reperes([]); Son.fx('voyage'); await Theatre.fondu(1, 450); if (j !== this.jeton) return; const C = Carte.dessine(() => {}, true), d = await Carte.trace(l), v = VOYAGES.filter(k => !E.voyages.includes(k)), ev = !E.d.fini && v.length && Math.random() < 0.42 ? pioche(v) : null; $('.trajet', C).setAttribute('d', d); $('#haut').hidden = true;
    const p = UI.rideau({ sous: LIEUX[l].surnom, titre: LIEUX[l].nom, corps: C, ms: 2700, genre: 'voyage' }); await attends(60); C.classList.add('part'); await p; if (j !== this.jeton) return; if (ev) E.voyages.push(ev); await this.arriveAvec(l, ev);
  },
  async arriveAvec(l, ev) { if (ev) { const neuf = !E.visites[l]; E.lieu = l; this.jeton++; this.gens = []; this.etatPose = JSON.stringify(this.etatLieu()); Theatre.installe(l, this.etatLieu()); this.poseEquipe(SCENES[l].depart); this.poseGens(true); this.cacheGens(true); Son.ambiance(LIEUX[l].amb || l); this.plan(true); UI.entete(); if (neuf) { E.visites[l] = 1; if (['mines', 'antre'].includes(l)) { E.veille = null; E.veille = copie(E); E.veille.visites[l] = 0; } E.attente = SCENES[l].entree; } this.sombre = true; await Theatre.fondu(0.35, 700); return this.va(ev); } return this.arrive(l, { noir: true }); },

  /* ------------------------------------------------------ marché et jeux */
  boutique(id) {
    const B = BOUTIQUES[id], h = E.heros, dispo = B.l.filter(k => { const o = OBJETS[k]; return !(o.armeBonus && (h.armeBonus || 0) >= o.armeBonus) && !(o.caPerm && h.caPerm) && !(o.bijou && (h.sac[k] || h.bijou === k)); }), p = k => OBJETS[k].prix; UI.panneau({ qui: B.qui, sous: `${h.or} pièces d’or en poche`, genre: 'boutique', texte: null, choix: [...dispo.map(k => ({ t: el('span', { class: 'article' }, el('b', null, OBJETS[k].nom, h.sac[k] ? ` (tu en as ${h.sac[k]})` : ''), el('span', null, OBJETS[k].desc)), ic: OBJETS[k].ic, puce: `${p(k)} or`, non: h.or < p(k) ? 'Trop cher' : null, fait: () => { h.or -= p(k); Son.fx('or'); this.recoit(k); UI.entete(); this.sauve(); this.boutique(id); } })), { t: 'Autre chose', ic: 'retour', classe: 'retour', fait: () => this.va(B.qui) }] });
  },
  /** Le Gouffre : le plus haut rafle, un 1 fait tomber tout le monde. */
  async gouffre() {
    const h = E.heros, j = this.jeton, N = ['La rousse aux mitaines', 'Le vieux au bonnet', 'Le muletier']; h.or -= 5; Son.fx('or'); UI.entete(); $('#panneau').classList.add('efface'); const v = de(20); await Theatre.roule(v, { y: innerHeight * 0.4, taille: 1.1 }); await attends(350); Theatre.cacheDe(); $('#panneau').classList.remove('efface'); if (j !== this.jeton) return; const a = N.map(() => de(20)), tombe = v === 1 || a.includes(1), m = Math.max(...a), g = !tombe && v > m, eg = !tombe && v === m; if (g) h.or += 20; else if (eg || tombe) h.or += 5; Son.fx(g ? 'succes' : 'echec'); UI.entete(); this.sauve();
    E.texte = `Tu lances : **${v}**. ${N.map((n, i) => `${n} : ${a[i]}`).join('. ')}.\n\n${tombe ? '« GOUFFRE ! » crie toute la table. Un 1. Chacun reprend sa mise en jurant.' : g ? 'Tu rafles la mise. Quinze pièces de bénéfice, et trois regards par en dessous.' : eg ? 'Égalité. On te rend ta mise, à contrecœur.' : `La mise change de poche. ${pioche(['« Le dé est froid », t’explique-t-on.', '« C’est le métier qui rentre. »', '« Encore ? »'])}`}`; this.montre(NOEUDS.des, 'des');
  },

  /* ------------------------------------------------------ contes de Tobren */
  demandeConte() {
    this.libreHub = false; UI.reperes([]); const g = this.gens.find(g => g.id === 'tobren'); if (g) this.gros(g.m); const c = el('form', { class: 'champ-libre', onsubmit: e => { e.preventDefault(); this.lanceConte($('#envie')?.value.trim().slice(0, 160)); } }, el('label', { class: 'cache', for: 'envie' }, 'Une envie de conte'), el('input', { id: 'envie', maxlength: 160, autocomplete: 'off', placeholder: 'Un conte avec… (facultatif)' }));
    UI.panneau({ qui: 'tobren', texte: `« Un conte ? J’en ai un où tu es dedans. » Il se frotte les mains. « J’en ai *toujours* un où tu es dedans. Ce que tu y gagnes, tu le gardes. »`, choix: [{ t: MJ.sample ? 'S’installer et écouter' : 'S’installer et écouter', ic: 'livre', fait: () => this.lanceConte($('#envie')?.value.trim().slice(0, 160)) }, { t: 'Plus tard', ic: 'retour', classe: 'retour', fait: () => this.hub() }], libre: MJ.sample ? c : null });
  },
  async lanceConte(envie) { const j = ++this.jeton; UI.panneau({ qui: 'tobren', texte: `Il ferme un œil, cherche le début au plafond, le trouve presque.`, genre: 'libre pense' }); const c = await MJ.conte(envie); if (j !== this.jeton) return; E.contes = [...(E.contes || []), c.titre].slice(-20); E.conte = c; E.noeud = null; await this.arrive(c.lieu, {}); },
  async finConte() { const c = E.conte; E.conte = null; E.noeud = null; if (c.fini) { const x = 20 + E.heros.niveau * 12, o = 6 + de(8); Regles.gagneXP(E.heros, x); E.heros.or += o; UI.annonce(`« ${c.titre} » : +${x} expérience, +${o} or`, 'livre', 'bien'); } E.lieu = 'taverne'; return this.arrive('taverne'); },

  /* ---------------------------------------------------------------- fins */
  async fin(id) {
    const F = FINS[id], chaud = F.ton === 'chaud', j = ++this.jeton; if (!this.reglages.fins.includes(id)) this.reglages.fins.push(id); this.sauveReglages(); UI.cachePanneau(); UI.reperes([]); $('#haut').hidden = true; Son.musique(chaud ? 'fin' : 'triste'); const veille = E.veille; if (chaud) { E.d.fini = 1; E.d.chaleur = 1; E.lieu = 'taverne'; E.noeud = null; E.quetes.forEach(q => { q.fait = 1; }); E.chro.push(F.nom); } await Theatre.fondu(1, 1200); if (chaud) { this.gens = []; Theatre.installe('taverne', this.etatLieu()); this.etatPose = JSON.stringify(this.etatLieu()); this.poseEquipe(SCENES.taverne.depart); this.poseGens(true); Son.ambiance('taverne'); this.plan(true); await Theatre.fondu(0.45, 1500); } this.sauve(); MJ.lis(this.dit(F.t(E)));
    const v = await UI.rideau({ sous: `Fin ${this.reglages.fins.length} sur ${Object.keys(FINS).length}`, titre: F.nom, corps: el('div', { class: 'epilogue' }, UI.riche(this.dit(F.t(E))), ...(E.chro.some(c => c !== F.nom) ? [el('h2', null, `La chanson de ${E.heros.nom}`), el('p', { class: 'chanson' }, E.chro.filter(c => c !== F.nom).flatMap((c, i) => [i ? ' ' : '', c]))] : [])), boutons: [...(chaud ? [['Rester dans la vallée', 'reste']] : []), ...(veille ? [['Revenir avant ce choix', 'veille', chaud ? 1 : 0]] : []), ['Retour au titre', 'titre', 1]], genre: 'fin ' + F.ton }); if (j !== this.jeton) return; MJ.tais();
    if (v === 'veille') { E = copie(veille); E.veille = null; E.noeud = null; return this.arrive(E.lieu, {}); } if (v === 'reste') { Theatre.fondu(0, 800); Son.musique('explore'); return this.hub(); } if (!chaud && veille) { E = copie(veille); E.noeud = null; this.sauve(); } this.titre();
  },
};

/* ------------------------------------------------------------ démarrage */
function demarre(data) {
  const v = Jeu.reglages.vol; if (v) for (const k in v) Son.volume(k, v[k]); Theatre.init($('#vue')); Theatre.surClic = (x, y) => Jeu.clic(x, y); Theatre.surImage = () => UI.majReperes(); $('#vue').addEventListener('pointermove', e => { if (Arene.C && e.pointerType === 'mouse' && !e.buttons) Arene.survol(e.clientX, e.clientY); });
  new ResizeObserver(() => UI.cadre()).observe($('#panneau')); addEventListener('resize', () => { UI.cadre(); if (document.body.dataset.ecran === 'combat') Arene.vueLarge(); }); addEventListener('pointerdown', () => Son.reveille(), { once: true }); addEventListener('keydown', () => Son.reveille(), { once: true });
  addEventListener('keydown', e => { if (e.target.matches?.('input,textarea') || !$('#carnet').hidden || !$('#rideau').hidden || !$('#epreuve').hidden) return; const n = +e.key; if (n >= 1 && n <= 9) { const b = document.querySelectorAll(Arene.C ? '#arene .action' : '#panneau .choix-l, #panneau .choix .principal')[n - 1]; b?.click(); } else if (e.key === 'c' && E) Carnet.ouvre('fiche'); else if (e.key === 'm' && E) Carnet.ouvre('carte'); else if (e.key === 'Escape' && Arene.sel) { Arene.sel = Arene.zone = null; Arene.rends(); } });
  const p = data?.partie || lisLocal(CLE); Jeu.sauvee = p?.v === 1 ? p : null; Creation.titre(Jeu.sauvee); MJ.init(); Jeu.relie(); requestAnimationFrame(() => requestAnimationFrame(() => { const c = $('#charge'); c.classList.add('part'); setTimeout(() => c.remove(), 900); })); if (data?.enJeu && Jeu.sauvee) Jeu.reprend(Jeu.sauvee);
}
try { window.claude?.hot?.snapshot?.(() => ({ partie: Jeu.sauvee, enJeu: !!E })); } catch { /* pas d'hôte */ }
const lanceJeu = d => { try { demarre(d || {}); } catch (e) { console.error(e); const c = $('#chargeTexte'); if (c) c.textContent = 'La 3D ne démarre pas sur cet appareil. Essaie un autre navigateur, ou active l’accélération graphique.'; } };
if (window.claude?.hot?.ready) window.claude.hot.ready(lanceJeu); else lanceJeu(window.claude?.hot?.data);
