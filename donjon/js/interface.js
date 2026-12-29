'use strict';
/* Tout ce qui s'affiche par-dessus le décor : panneau du récit, repères, carnet, carte, épreuves. */

const PLACES = [[0, 0]]; for (const y of [0, -0.5, 0.5, -1, 1, -1.5, 1.5, -2, 2, -3, 3]) for (const x of [0, -0.35, 0.35, -0.7, 0.7, -1, 1]) if (x || y) PLACES.push([x, y]); PLACES.sort((a, b) => Math.hypot(a[0] * 2, a[1]) - Math.hypot(b[0] * 2, b[1]));
const UI = {
  /** Texte du récit : paragraphes, *italique*, **fort**. Toujours inséré comme du texte, jamais comme du HTML. */
  riche(t) {
    return String(t).trim().split(/\n{2,}/).map(p => { const e = el('p'); p.split('\n').forEach((l, i) => { if (i) e.append(el('br')); l.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).forEach(m => { if (/^\*\*.+\*\*$/.test(m)) e.append(el('strong', null, m.slice(2, -2))); else if (/^\*.+\*$/.test(m)) e.append(el('em', null, m.slice(1, -1))); else if (m) e.append(m); }); }); return e; });
  },
  portraits: {},
  portrait(cle, fait) { if (!this.portraits[cle]) { const m = fait(); this.portraits[cle] = Theatre.portrait(m); if (!m.parent) Theatre.retire(m); } return this.portraits[cle]; },
  img: (src, alt = '', c = 'portrait') => el('img', { class: c, src, alt, width: 64, height: 64 }),
  bouton: (t, i, onclick, a = {}) => el('button', { type: 'button', class: 'bouton', ...a, onclick }, i && ic(i, 20), t && el('span', null, t)),
  jauge: (v, m, c = '') => el('span', { class: 'jauge ' + c + (v / m < 0.34 ? ' faible' : ''), role: 'img', 'aria-label': `${v} sur ${m}` }, el('i', { style: { width: borne(v / m * 100, 0, 100) + '%' } })),

  /* ------------------------------------------------------------ panneau */
  panneau({ qui, titre, sous, texte, choix = [], suite, libre, pied, genre = '' }) {
    const P = $('#panneau'), n = texte ? this.riche(texte) : []; P.className = genre; P.classList.toggle('replie', false);
    n.forEach((p, i) => { p.style.setProperty('--i', i); if (i === 0 && /^[A-ZÀ-ÝŒ]/.test(p.textContent) && p.textContent.length > 110 && !qui && genre !== 'halte') p.classList.add('lettrine'); });
    const tete = el('div', { class: 'tete' }, qui && this.img(Jeu.portraitDe(qui)), el('div', null, el('h2', null, titre || GENS[qui]?.nom || ''), (sous || qui) && el('p', { class: 'sous' }, sous || GENS[qui]?.role)), el('button', { type: 'button', class: 'rond plier', 'aria-label': 'Replier le texte', onclick: () => P.classList.toggle('replie') }, ic('suite', 20)));
    const L = el('div', { class: 'choix', style: { '--n': n.length } }, choix.map(c => el('button', { type: 'button', class: 'choix-l ' + (c.classe || ''), disabled: c.non ? true : null, onclick: () => { Son.fx('clic'); c.fait(); } }, el('span', { class: 'ct' }, c.ic && ic(c.ic, 20), el('span', null, c.t)), c.puce && el('span', { class: 'puce ' + (c.ton || '') }, c.puce), c.non && el('span', { class: 'puce' }, c.non))), suite && el('button', { type: 'button', class: 'principal', onclick: () => { Son.fx('page'); suite.fait(); } }, suite.t));
    P.replaceChildren(titre || qui ? tete : el('div', { class: 'tete vide' }, tete.lastChild), el('div', { class: 'texte' }, n), L, libre || '', pied ? el('div', { class: 'pied' }, pied) : ''); P.hidden = false; P.scrollTop = 0; P.onclick = () => P.classList.add('vite'); this.cadre();
  },
  cachePanneau() { $('#panneau').hidden = true; this.cadre(); },
  large: () => innerWidth >= 900 && innerWidth > innerHeight * 0.95,
  /** Dit au théâtre quelle part de l'écran reste libre, pour y centrer la scène. */
  cadre() {
    const P = $('#panneau'), c = Theatre.cadre, L = this.large(), haut = $('#haut').hidden ? 0 : $('#haut').offsetHeight, ar = $('#arene'), h = P.hidden ? 0 : P.offsetHeight;
    c.h = ar.hidden ? haut : 132; c.g = 0; c.d = L && !P.hidden ? P.offsetWidth + 24 : 0; c.b = !ar.hidden ? $('.barre', ar)?.offsetHeight || 0 : L || P.hidden ? 0 : Math.min(h, innerHeight * 0.62);
    if (document.body.dataset.ecran === 'creation') { const a = $('#accueil'); if (L) { c.d = a.offsetWidth * 0.5; c.b = 0; } else { c.d = 0; c.b = innerHeight * 0.56; } c.h = 0; } if (document.body.dataset.ecran === 'titre') { c.d = c.b = c.h = 0; if (!L) c.h = innerHeight * 0.22; }
  },

  /* ------------------------------------------------------------ repères */
  rep: [],
  reperes(l) { const R = $('#reperes'); this.rep = l.map(q => { const b = el('button', { type: 'button', class: 'repere ' + (q.classe || ''), onclick: () => { Son.fx('clic'); q.fait(); } }, el('span', { class: 'rond' }, ic(q.ic || 'bulle', 20)), el('span', { class: 'nom' }, q.nom)); return { ...q, b }; }); R.replaceChildren(...this.rep.map(q => q.b)); this.rep.forEach(q => { q.w = q.b.offsetWidth; q.H = q.b.offsetHeight; }); this.majReperes(); },
  majReperes() {
    if (!this.rep.length) return; const c = Theatre.cadre, W = innerWidth, bas = innerHeight - c.b - 8, pose = [];
    for (const q of this.rep) { const s = Theatre.ecran(q.pos()); q.X = borne(s.x, q.w / 2 + 4, W - c.d - q.w / 2 - 4); q.Y = borne(s.y, c.h + q.H + 4, bas); q.vu = s.devant; }
    // chaque étiquette prend la place libre la plus proche de son point ; elle garde la précédente tant qu'elle convient
    for (const q of [...this.rep].sort((a, b) => b.Y - a.Y)) {
      const essai = ([dx, dy]) => { const X = q.X + dx * q.w, Y = q.Y + dy * (q.H + 2); return X >= q.w / 2 + 2 && X <= W - c.d - q.w / 2 - 2 && Y - q.H >= c.h && Y <= bas && !pose.some(p => Math.abs(p.X - X) < (p.w + q.w) / 2 + 2 && Y > p.Y - p.H - 1 && Y - q.H < p.Y + 1); };
      const o = q.o && essai(q.o) && (q.o === PLACES[0] || !essai(PLACES[0])) ? q.o : PLACES.find(essai) || PLACES[0]; q.o = o; q.X += o[0] * q.w; q.Y += o[1] * (q.H + 2); pose.push(q);
      q.b.style.transform = `translate(${(q.X - q.w / 2).toFixed(1)}px,${(q.Y - q.H).toFixed(1)}px)`; q.b.style.visibility = q.vu ? '' : 'hidden';
    }
  },
  /** Petit texte qui s'envole d'un point du décor. */
  vol(v, t, c = '') { const s = Theatre.ecran(v), e = el('span', { class: 'vol ' + c }, t); e.style.left = s.x + (Math.random() * 20 - 10) + 'px'; e.style.top = s.y + 'px'; $('#vols').append(e); setTimeout(() => e.remove(), 1500); },
  annonce(t, i, ton = '') { const e = el('div', { class: 'annonce ' + ton }, i && ic(i, 20), el('span', null, t)); $('#annonces').append(e); setTimeout(() => e.classList.add('part'), 3400); setTimeout(() => e.remove(), 3900); },

  /* ------------------------------------------------------------- en-tête */
  entete() {
    const h = E.heros, H = $('#haut'), m = Regles.pvMax(h); H.hidden = false; const pv = (k, u) => el('span', { class: 'mini', title: `${u.nom} : ${u.pv} sur ${Regles.pvMax(u)}` }, this.img(Jeu.portraitDe(k)), this.jauge(u.pv, Regles.pvMax(u)));
    H.replaceChildren(el('button', { type: 'button', class: 'moi', 'aria-label': `Ouvrir la fiche de ${h.nom}`, onclick: () => Carnet.ouvre('fiche') }, this.img(Jeu.portraitDe('heros')), el('span', { class: 'mt' }, el('b', null, h.nom), el('span', null, `Niveau ${h.niveau} · ${h.pv}/${m}`), this.jauge(h.pv, m))), el('div', { class: 'groupe' }, E.equipe.map(k => pv(k, E.comps[k]))), el('p', { class: 'but' }, objectif(E)),
      el('nav', { 'aria-label': 'Outils' }, el('span', { class: 'bourse' }, ic('or', 18), h.or), [['carte', 'Carte', 'carte'], ['livre', 'Carnet', 'journal'], ['sac', 'Sac', 'sac', 'large'], ['reglages', 'Réglages', 'reglages', 'large']].map(([i, t, o, c = '']) => el('button', { type: 'button', class: 'rond ' + c, 'aria-label': t, title: t, onclick: () => Carnet.ouvre(o) }, ic(i, 22)))));
    this.cadre();
  },

  /* ------------------------------------------------------------- épreuve */
  /** Jet de compétence avec le grand dé. Renvoie { ok, v, total }. */
  async epreuve(comp, dd, titre) {
    const h = E.heros, [nom, car] = COMPETENCES[comp], bonus = Regles.comp(h, comp), src = []; let av = 0; if (Regles.avComp(h, comp)) { av = 1; src.push(OBJETS[h.bijou].nom); } const aide = E.equipe.find(k => E.comps[k].comp.includes(comp)); if (aide) { av = 1; src.push(`${E.comps[aide].nom} t’aide`); }
    const X = $('#epreuve'), fin = {}, pr = new Promise(r => { fin.r = r; }); let res; $('#panneau').classList.add('efface'); $('#reperes').hidden = true; Son.fx('page');
    const jet = async () => {
      const b = $('.lancer', X); b.disabled = true; b.textContent = '…'; let j = d20(av); if (j.v === 1 && RACES[h.race].chance) j = d20(av); E.stats.jets++; if (j.v === 20) E.stats.vingts++; if (j.v === 1) E.stats.uns++;
      await Theatre.roule(j.v, { y: innerHeight * 0.43, taille: UI.large() ? 1.25 : 1.35 }); const total = j.v + bonus, ok = j.v === 20 || (j.v !== 1 && total >= dd); res = { ok, v: j.v, total }; Son.fx(ok ? 'succes' : 'echec'); Theatre.secousse = j.v === 20 || j.v === 1 ? 0.25 : 0;
      const chance2 = !ok && h.sac.plume && E.plumeLieu !== E.lieu; $('.issue', X).replaceChildren(el('p', { class: 'verdict ' + (ok ? 'bien' : 'mal') }, j.v === 20 ? 'Vingt naturel' : j.v === 1 ? 'Un. Aïe.' : ok ? 'Réussi' : 'Raté'), el('p', { class: 'calcul' }, `${av ? `${j.a} et ${j.b}, on garde ${j.v}. ` : ''}${j.v} ${signe(bonus)} = ${total}, contre ${dd}`), el('div', { class: 'rang' }, chance2 && UI.bouton('Relancer avec la plume', 'plume', () => { E.plumeLieu = E.lieu; $('.issue', X).replaceChildren(el('button', { type: 'button', class: 'principal lancer', onclick: jet })); jet(); }), el('button', { type: 'button', class: 'principal', onclick: () => fin.r(res) }, 'Continuer'))); $('.issue .principal', X)?.focus({ preventScroll: true });
    };
    X.replaceChildren(el('div', { class: 'eh' }, el('p', { class: 'sous' }, titre || 'Épreuve'), el('h2', null, nom), el('p', { class: 'calcul' }, `Difficulté ${dd} · ${CARACS[car]} · bonus ${signe(bonus)}`), src.length ? el('p', { class: 'calcul or' }, `Avantage : ${src.join(', ')}`) : ''), el('div', { class: 'issue' }, el('button', { type: 'button', class: 'principal lancer', onclick: jet }, `Lancer le dé (${chance(bonus, dd, av)} %)`))); X.hidden = false; $('.lancer', X).focus({ preventScroll: true });
    const r = await pr; Theatre.cacheDe(); X.hidden = true; $('#panneau').classList.remove('efface'); $('#reperes').hidden = false; return r;
  },

  /* -------------------------------------------------------------- rideau */
  /** Grand carton plein écran : arrivée dans un lieu, niveau, défaite, fin. Attend un bouton, ou quelques secondes. */
  async rideau({ titre, sous, corps, boutons, ms, genre = '' }) {
    const R = $('#rideau'); let r; const p = new Promise(x => { r = x; }); R.className = genre; R.replaceChildren(el('div', { class: 'carton' }, sous && el('p', { class: 'sous' }, sous), titre && el('h1', null, titre), corps, boutons && el('div', { class: 'rang' }, boutons.map(([t, v, i]) => el('button', { type: 'button', class: i ? 'bouton' : 'principal', onclick: () => { Son.fx('clic'); r(v); } }, t))))); R.hidden = false; if (boutons) $('button', R)?.focus({ preventScroll: true }); else { R.onclick = () => r(); setTimeout(() => r(), ms || 2200); } const v = await p; R.classList.add('part'); await attends(boutons ? 260 : 420); R.hidden = true; R.onclick = null; return v;
  },
  confirme(titre, texte, oui, non = 'Annuler') { return this.rideau({ titre, corps: this.riche(texte), boutons: [[oui, true], [non, false, 1]], genre: 'demande' }); },
};

/* ================================================================ carnet */
const Carnet = {
  onglets: [['fiche', 'Héros', 'heros'], ['sac', 'Sac', 'sac'], ['journal', 'Journal', 'livre'], ['carte', 'Carte', 'carte'], ['reglages', 'Réglages', 'reglages']],
  ouvre(o = 'fiche') { if (!E) return; this.avant ||= document.activeElement; this.o = o; const C = $('#carnet'); Son.fx('page'); C.hidden = false; this.rends(); $('.feuille', C).focus({ preventScroll: true }); C.onclick = e => { if (e.target === C) this.ferme(); }; C.onkeydown = e => { if (e.key === 'Escape') this.ferme(); if (e.key === 'Tab') { const f = [...C.querySelectorAll('button:not(:disabled),input,select,textarea')]; if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); } } }; },
  ferme() { $('#carnet').hidden = true; this.avant?.focus?.({ preventScroll: true }); this.avant = null; if (E) UI.entete(); },
  rends() {
    const C = $('#carnet'), d = this[this.o](), s = $('.dedans', C)?.scrollTop, meme = C.dataset.o === this.o; C.dataset.o = this.o;
    C.replaceChildren(el('div', { class: 'feuille', tabindex: '-1' }, el('div', { class: 'onglets', role: 'tablist' }, this.onglets.map(([k, t, i]) => el('button', { type: 'button', role: 'tab', 'aria-selected': k === this.o ? 'true' : 'false', onclick: () => { this.o = k; Son.fx('page'); this.rends(); } }, ic(i, 20), el('span', null, t))), el('button', { type: 'button', class: 'rond', 'aria-label': 'Fermer', onclick: () => this.ferme() }, ic('fermer', 20))), el('div', { class: 'dedans' }, d))); if (meme && s) $('.dedans', C).scrollTop = s;
  },
  qui: 'heros',
  fiche() {
    const k = this.qui !== 'heros' && E.equipe.includes(this.qui) ? this.qui : 'heros', h = k === 'heros' ? E.heros : E.comps[k], c = CLASSES[h.classe], g = h.genre === 'f', bij = Regles.bijou(h);
    const tr = [[RACES[h.race].trait, RACES[h.race].desc]], cap = Regles.actions(h).map(a => { const A = ACTIONS[a]; return [A.nom, A.ic, [A.empl && `Sort de rang ${A.empl}`, A.util && `${A.util[0] === 'pool' ? Regles.utilMax(h, A) + ' points' : Regles.utilMax(h, A) + ' fois'} par repos ${A.util[1]}`, A.ki && `${A.ki} ki`, A.cout === 'b' && 'action bonus', A.deg && Regles.formule(h, A) + ' ' + (DEGATS[A.t]?.[0] || ''), A.soin && 'soigne ' + A.soin].filter(Boolean).join(' · '), A.desc]; });
    return [E.equipe.length ? el('div', { class: 'qui' }, ['heros', ...E.equipe].map(q => el('button', { type: 'button', 'aria-pressed': q === k ? 'true' : 'false', onclick: () => { this.qui = q; this.rends(); } }, UI.img(Jeu.portraitDe(q)), el('span', null, q === 'heros' ? E.heros.nom : E.comps[q].nom)))) : '',
      el('div', { class: 'identite' }, UI.img(Jeu.portraitDe(k), '', 'portrait grand'), el('div', null, el('h2', null, h.nom), el('p', { class: 'sous' }, `${g ? RACES[h.race].nomF : RACES[h.race].nom}, ${(g ? c.nomF : c.nom).toLowerCase()} de niveau ${h.niveau}`), el('p', { class: 'chiffres' }, el('span', null, el('b', null, `${h.pv}/${Regles.pvMax(h)}`), ' vie'), el('span', null, el('b', null, Regles.ca(h)), ' armure'), el('span', null, el('b', null, Regles.vit(h)), ' cases')), h.niveau < 5 && k === 'heros' ? el('p', { class: 'xp' }, UI.jauge(h.xp - SEUILS[h.niveau], SEUILS[h.niveau + 1] - SEUILS[h.niveau], 'laiton'), `${h.xp} / ${SEUILS[h.niveau + 1]} d’expérience`) : '')),
      el('div', { class: 'caracs' }, Object.keys(CARACS).map(a => el('div', { class: c.prim[0] === a ? 'prim' : '' }, el('span', null, CARACS[a]), el('b', null, signe(Regles.mod(h, a))), el('span', null, Regles.carac(h, a))))),
      Regles.emplMax(h).some(Boolean) ? el('p', { class: 'empl' }, 'Emplacements de sort : ', Regles.emplMax(h).map((m, i) => m ? el('span', null, `rang ${i + 1} `, el('span', { class: 'pts' }, '●'.repeat(h.empl[i] || 0) + '○'.repeat(m - (h.empl[i] || 0)))) : '')) : '',
      el('h3', null, 'Capacités'), el('ul', { class: 'capacites' }, [[Regles.arme(h).nom, 'epee', `${signe(Regles.attArme(h))} pour toucher · ${Regles.formuleArme(h)} ${DEGATS[ARMES[c.arme].t][0]}`], ...cap, ...Regles.connues(h).filter(a => PASSIFS[a]).map(a => [PASSIFS[a][0], 'etoile', 'Permanent', PASSIFS[a][1]])].map(([n, i, s, d]) => el('li', null, ic(i, 24), el('div', null, el('b', null, n), el('span', { class: 'sous' }, s), d && el('p', null, d))))),
      el('h3', null, 'Compétences'), el('ul', { class: 'comps' }, Object.keys(COMPETENCES).map(q => el('li', { class: h.comp.includes(q) ? 'su' : '' }, el('span', null, COMPETENCES[q][0]), el('b', null, signe(Regles.comp(h, q)))))), el('h3', null, 'Peuple'), tr.map(([n, d]) => el('p', null, el('b', null, n + '. '), d)), h.perso ? [el('h3', null, 'Histoire'), el('p', null, h.perso)] : '', bij.nom ? el('p', null, el('b', null, 'Porte : '), bij.nom) : ''];
  },
  sac() {
    const h = E.heros, L = Object.keys(h.sac).filter(k => h.sac[k] > 0); if (h.bijou) L.unshift(h.bijou);
    const act = k => { const o = OBJETS[k]; if (o.soin) return ['heros', ...E.equipe].filter(q => { const u = q === 'heros' ? h : E.comps[q]; return u.pv < Regles.pvMax(u); }).map(q => { const u = q === 'heros' ? h : E.comps[q]; return UI.bouton(q === 'heros' ? 'Boire' : `Donner à ${u.nom}`, null, () => { u.pv = Math.min(Regles.pvMax(u), u.pv + lance(o.soin).total); h.sac[k]--; Son.fx('soin'); Jeu.sauve(); this.rends(); }); }); if (o.bijou) return [UI.bouton(h.bijou === k ? 'Retirer' : 'Porter', null, () => { Jeu.porte(h.bijou === k ? null : k); Son.fx('objet'); this.rends(); })]; return []; };
    return [el('p', { class: 'fortune' }, ic('or', 20), `${h.or} pièces d’or`), L.length ? el('ul', { class: 'objets' }, L.map(k => el('li', { class: h.bijou === k ? 'porte' : '' }, ic(OBJETS[k].ic, 28), el('div', null, el('b', null, OBJETS[k].nom, h.sac[k] > 1 ? ` × ${h.sac[k]}` : ''), h.bijou === k && el('span', { class: 'sous' }, 'Porté'), el('p', null, OBJETS[k].desc), el('div', { class: 'rang' }, act(k)))))) : el('p', null, 'Le sac est vide. Il sent un peu le fromage.')];
  },
  journal() { return [el('h3', null, 'Quêtes'), E.quetes.length ? el('ul', { class: 'quetes' }, E.quetes.map(q => el('li', { class: q.fait ? 'fait' : '' }, ic(q.fait ? 'valide' : 'etoile', 20), el('span', null, q.t)))) : el('p', null, 'Rien encore. La nuit ne fait que commencer.'), el('h3', null, 'Ce que tu sais'), el('ol', { class: 'notes' }, [...E.journal].reverse().map(j => el('li', null, UI.riche(j)))), E.stats.jets ? el('p', { class: 'sous' }, `${E.stats.jets} jets de dé, ${E.stats.vingts} vingt${E.stats.vingts > 1 ? 's' : ''}, ${E.stats.uns} un${E.stats.uns > 1 ? 's' : ''}. ${E.stats.combats} combat${E.stats.combats > 1 ? 's' : ''}.`) : '']; },
  carte() { const occ = !$('#arene').hidden || (E.noeud && !E.nlibre); return [el('p', { class: 'sous centre' }, E.conte ? 'Termine d’abord le conte de Tobren.' : occ ? 'Termine ce qui est en cours avant de reprendre la route.' : 'Choisis où aller.'), Carte.dessine(l => { this.ferme(); Jeu.voyage(l); }, occ || E.conte)]; },
  reglages() {
    const R = Jeu.reglages, cur = (k, t) => el('label', { class: 'curseur' }, el('span', null, t), el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: Son.vol[k], oninput: e => { Son.volume(k, +e.target.value); R.vol = { ...Son.vol }; Jeu.sauveReglages(); } }));
    const cho = (t, k, l) => el('fieldset', null, el('legend', null, t), el('div', { class: 'rang' }, l.map(([v, n]) => el('button', { type: 'button', class: 'bouton', 'aria-pressed': R[k] === v ? 'true' : 'false', onclick: () => { R[k] = v; Jeu.sauveReglages(); this.rends(); } }, n))));
    return [cur('musique', 'Musique'), cur('ambiance', 'Ambiance'), cur('effets', 'Effets'), el('fieldset', null, el('legend', null, 'Difficulté des combats'), el('div', { class: 'rang' }, Object.entries(DIFFICULTES).map(([k, d]) => el('button', { type: 'button', class: 'bouton', title: d[1], 'aria-pressed': E.difficulte === k ? 'true' : 'false', onclick: () => { E.difficulte = k; Jeu.sauve(); this.rends(); } }, d[0]))), el('p', { class: 'sous' }, DIFFICULTES[E.difficulte][1])), cho('Compagnons en combat', 'compAuto', [[true, 'Se débrouillent'], [false, 'Je les joue']]), cho('Rythme des combats', 'vitesse', [[1, 'Posé'], [1.7, 'Vif']]), MJ.voixPossible ? cho('Voix du conteur', 'voix', [[true, 'Lit les textes'], [false, 'Se tait']]) : '',
      el('h3', null, 'Partie'), el('p', { class: 'sous' }, 'La partie s’enregistre toute seule à chaque étape.'), el('div', { class: 'rang' }, UI.bouton('Retour au titre', 'porte', () => { this.ferme(); Jeu.titre(); })), el('h3', null, 'Mentions'), el('p', { class: 'credits' }, 'Univers, textes, décors, figurines et musiques originaux, entièrement composés par le code du jeu. Rendu 3D : three.js (licence MIT).'), el('p', { class: 'credits', lang: 'en' }, 'This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.')];
  },
};

/* ================================================================= carte */
const Carte = {
  /** Fond dessiné à la plume : relief, bois, rivière, lac. */
  fond() {
    if (this.svg) return this.svg; const r = graine(77), P = [], A = (d, c = 't') => P.push(`<path class="${c}" d="${d}"/>`), f = n => n.toFixed(1), tr = (x, y) => (r() - 0.5) * 0.4;
    const mont = (x, y, s, n) => { const p = [[x - s, y], [x - s * 0.5, y - s * 0.75 + tr()], [x - s * 0.36, y - s * 0.7], [x, y - s * 1.5 + tr()], [x + s * 0.3, y - s * 0.9], [x + s * 0.45, y - s * 0.96], [x + s, y]]; A('M' + p.map(q => q.map(f).join(' ')).join('L'), n ? 'mn' : 'm'); for (let i = 0; i < 4; i++) A(`M${f(x + s * 0.06 + i * s * 0.17)} ${f(y - s * 1.32 + i * s * 0.33)}l${f(s * 0.1 + i * 0.1)} ${f(s * 0.5)}`, 'h'); if (n) A(`M${f(x - s * 0.24)} ${f(y - s * 1.02)}l${f(s * 0.1)} ${f(s * 0.12)}l${f(s * 0.12)} ${f(-s * 0.1)}l${f(s * 0.13)} ${f(s * 0.14)}l${f(s * 0.12)} ${f(-s * 0.14)}`, 'h'); };
    const arbre = (x, y, s) => { A(`M${f(x)} ${f(y)}v${f(-s * 0.4)}M${f(x - s * 0.42)} ${f(y - s * 0.4)}q${f(-s * 0.2)} ${f(-s * 0.55)} ${f(s * 0.24)} ${f(-s * 0.62)}q${f(s * 0.3)} ${f(-s * 0.4)} ${f(s * 0.5)} ${f(s * 0.05)}q${f(s * 0.42)} ${f(s * 0.2)} ${f(s * 0.08)} ${f(s * 0.57)}z`, 'f'); };
    A('M46 31C49 40 58 42 56 52C54 60 47 60 50 70C53 79 65 74 71 80C76 85 72 92 74 96', 'eau'); A('M46 31C49 40 58 42 56 52C54 60 47 60 50 70C53 79 65 74 71 80C76 85 72 92 74 96', 'eau2'); A('M64 77C67 71 86 71 89 78C91 85 80 88 74 87C66 87 62 82 64 77z', 'lac'); for (const [x, y, w] of [[69, 75.5, 4], [81, 84, 5], [70, 83, 3]]) A(`M${x} ${y}q${w / 4} -.8 ${w / 2} 0t${w / 2} 0`, 'h');
    const M = []; for (let i = 0; i < 26; i++) { const x = 22 + r() * 72, y = 8 + r() * 32; if (Math.hypot(x - 52, y - 12) > 8 && Math.hypot((x - 53) * 0.7, y - 36) > 5 && Math.hypot(x - 77, y - 25) > 6 && M.every(m => Math.hypot(m[0] - x, m[1] - y) > 5)) M.push([x, y, 3 + r() * 2.6]); } M.push([52, 19, 9.5], [64, 17, 6.5], [41, 20, 6.2]); M.sort((a, b) => a[1] - b[1]).forEach(([x, y, s]) => mont(x, y, s, y < 28));
    const B = []; for (let i = 0; i < 150; i++) { const a = r() * 6.28, d = Math.sqrt(r()), x = 36 + Math.cos(a) * d * 13, y = 52 + Math.sin(a) * d * 8; if (Math.hypot(x - 37, (y - 51)) > 4.2 && B.every(b => Math.hypot(b[0] - x, (b[1] - y) * 1.5) > 2.1)) B.push([x, y, 2 + r() * 1.1]); } for (const [x, y] of [[8, 62], [11, 60], [6, 65], [88, 62], [91, 60], [90, 64], [62, 90], [20, 88], [23, 90], [41, 84], [44, 86], [86, 43], [89, 45]]) B.push([x, y, 2.6]); B.sort((a, b) => a[1] - b[1]).forEach(b => arbre(...b));
    for (let i = 0; i < 12; i++) { const x = 12 + r() * 36, y = 72 + r() * 18; if (Math.hypot(x - 28, y - 69) > 7 && Math.hypot(x - 13, y - 79) > 7) A(`M${f(x)} ${f(y)}q2 -1.6 4 0M${f(x + 0.6)} ${f(y + 0.9)}q1.400 -1 2.800 0`, 'h'); } for (const [x, y] of [[25, 71], [29.5, 72], [32, 69.5], [24, 67.5]]) A(`M${x} ${y}v-1.600l1.100 -1.100 1.100 1.100v1.600z`, 'm'); A('M50 62.500q4 -3 8 0M50 64q4 -2.600 8 0', 't'); A('M73 82v-3q1.500 -2 3 0v3M78 82v-2.400q1.200 -1.700 2.400 0v2.400', 'm'); A('M70 53.500l2 -3.200 2 3.200zM78 54l2 -3.200 2 3.200zM74.500 56l1.800 -2.800 1.800 2.800z', 'm');
    A('M90 90m-4.500 0a4.500 4.500 0 1 0 9 0a4.500 4.500 0 1 0 -9 0M90 84l1.200 4.800L96 90l-4.800 1.200L90 96l-1.200 -4.800L84 90l4.800 -1.200z', 'rose'); return this.svg = P.join('');
  },
  chemin(a, b) { const A = CARTE[a], B = CARTE[b], s = hache2(A.x + B.x, A.y * B.y) > 0.5 ? 1 : -1, mx = (A.x + B.x) / 2 + (B.y - A.y) * 0.16 * s, my = (A.y + B.y) / 2 - (B.x - A.x) * 0.16 * s; return `M${A.x} ${A.y}Q${mx.toFixed(1)} ${my.toFixed(1)} ${B.x} ${B.y}`; },
  routes(a, b) { const v = new Map([[a, null]]), f = [a]; while (f.length) { const c = f.shift(); if (c === b) break; for (const n of CARTE[c].voisins) if (!v.has(n) && ouvert(E, n)) { v.set(n, c); f.push(n); } } const l = []; for (let c = b; c && v.get(c); c = v.get(c)) l.unshift([v.get(c), c]); return l; },
  dessine(va, fige) {
    const L = Object.keys(CARTE), vus = L.filter(l => ouvert(E, l)), R = []; for (const l of vus) for (const n of CARTE[l].voisins) if (l < n && vus.includes(n)) R.push(`<path class="route" d="${this.chemin(l, n)}"/>`);
    return el('div', { class: 'monde' }, el('div', { html: `<svg viewBox="0 0 100 98" aria-hidden="true">${this.fond()}${R.join('')}<path class="trajet" pathLength="1" d=""/></svg>` }), vus.map(l => { const ici = E.lieu === l; return el('button', { type: 'button', class: 'ville ' + (ici ? 'ici ' : '') + (E.visites[l] ? '' : 'neuf'), style: { left: CARTE[l].x + '%', top: CARTE[l].y / 98 * 100 + '%' }, disabled: ici || fige ? true : null, onclick: () => va(l) }, el('i'), el('span', null, LIEUX[l].nom)); }));
  },
  async trace(l) { const R = this.routes(E.lieu, l); const d = R.map(([a, b]) => this.chemin(a, b)).join(' '); return d; },
};
