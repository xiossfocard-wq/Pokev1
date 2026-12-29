'use strict';
/* Tout le son est synthétisé ici : ambiances, musique et effets. Aucun fichier audio. */
var Son = {
  vol: { musique: 0.6, ambiance: 0.7, effets: 0.8 }, etat: 'explore', lieu: null,

  /** À appeler depuis un geste de l'utilisateur : les navigateurs l'exigent. */
  reveille() {
    if (this.c) { if (this.c.state === 'suspended') this.c.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.c = new A();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.connect(c.destination);
    this.bus = {}; for (const k of ['musique', 'ambiance', 'effets']) { const g = c.createGain(); g.gain.value = this.vol[k]; g.connect(comp); this.bus[k] = g; }
    const imp = c.createBuffer(2, c.sampleRate * 2.8, c.sampleRate); for (let k = 0; k < 2; k++) { const d = imp.getChannelData(k); let b = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length; b += ((Math.random() * 2 - 1) - b) * (0.75 - t * 0.62); d[i] = b * (1 - t) ** 2.6; } }
    this.rev = {}; for (const k of ['musique', 'effets']) { const v = c.createConvolver(); v.buffer = imp; const g = c.createGain(); g.gain.value = k === 'musique' ? 0.85 : 0.5; v.connect(g).connect(this.bus[k]); this.rev[k] = v; }
    const n = this.bruitB = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.cordes = {}; this.t0 = c.currentTime + 0.1; this.mesure = 0; this.horloge = setInterval(() => this._joue(), 90); if (this.lieu) { const l = this.lieu; this.lieu = null; this.ambiance(l); }
    document.addEventListener('visibilitychange', () => document.hidden ? c.suspend() : c.resume());
  },
  volume(k, v) { this.vol[k] = v; if (this.bus) this.bus[k].gain.setTargetAtTime(v, this.c.currentTime, 0.05); },

  /* ----------------------------------------------------------- briques */
  _env(g, t, a, s, d, r = 0.001) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(s, t + a); g.gain.exponentialRampToValueAtTime(r, t + a + d); },
  _osc(f, t, d, { type = 'sine', v = 0.2, a = 0.005, vers, bus = 'effets', rev = 0.3, filtre, pan = 0 } = {}) { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (vers) o.frequency.exponentialRampToValueAtTime(Math.max(20, vers), t + d); this._env(g, t, a, v, d); let n = o; if (filtre) { const q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = filtre; o.connect(q); n = q; } n.connect(g); this._sort(g, bus, rev, pan); o.start(t); o.stop(t + d + a + 0.05); },
  _sort(g, bus, rev, pan) { let n = g; if (pan && this.c.createStereoPanner) { n = this.c.createStereoPanner(); n.pan.value = pan; g.connect(n); } n.connect(this.bus[bus]); if (rev) { const r = this.c.createGain(); r.gain.value = rev; n.connect(r).connect(this.rev[bus === 'ambiance' ? 'effets' : bus]); } },
  _bruit(t, d, { type = 'bandpass', f = 1000, vers, q = 1, v = 0.3, a = 0.004, bus = 'effets', rev = 0.25, pan = 0 } = {}) { const c = this.c, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.bruitB; b.type = type; b.frequency.setValueAtTime(f, t); if (vers) b.frequency.exponentialRampToValueAtTime(vers, t + d); b.Q.value = q; this._env(g, t, a, v, d); s.connect(b).connect(g); this._sort(g, bus, rev, pan); s.start(t, Math.random() * 1.5, d + a + 0.1); },
  /** Corde pincée (Karplus-Strong), gardée en mémoire par hauteur. */
  _corde(m, t, v = 0.3, pan = 0, doux = 0.5, bus = 'musique') {
    const c = this.c, k = m + '/' + doux; let b = this.cordes[k];
    if (!b) { const f = 440 * 2 ** ((m - 69) / 12), N = Math.max(2, Math.round(c.sampleRate / f)), L = Math.floor(c.sampleRate * 2.6); b = c.createBuffer(1, L, c.sampleRate); const d = b.getChannelData(0), l = new Float32Array(N); let p = 0; for (let i = 0; i < N; i++) { p += ((Math.random() * 2 - 1) - p) * (1 - doux * 0.85); l[i] = p; } const fr = 0.9975 - Math.max(0, m - 60) * 0.00009; for (let i = 0; i < L; i++) { const x = l[i % N], y = l[(i + 1) % N]; d[i] = x; l[i % N] = (x * 0.5 + y * 0.5) * fr; } let mx = 0; for (let i = 0; i < 4000; i++) mx = Math.max(mx, Math.abs(d[i])); for (let i = 0; i < L; i++) d[i] = d[i] / (mx || 1) * Math.min(1, (L - i) / 4000); this.cordes[k] = b; }
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.detune.value = Math.random() * 5 - 2.5; g.gain.value = v; s.connect(g); this._sort(g, bus, 0.55, pan); s.start(t);
  },
  _nappe(notes, t, d, v, coupe = 900) { const c = this.c, q = c.createBiquadFilter(), g = c.createGain(); q.type = 'lowpass'; q.frequency.setValueAtTime(coupe * 0.55, t); q.frequency.linearRampToValueAtTime(coupe, t + d * 0.5); q.frequency.linearRampToValueAtTime(coupe * 0.5, t + d + 1.5); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + d * 0.4); g.gain.setValueAtTime(v, t + d * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + d + 1.6); q.connect(g); this._sort(g, 'musique', 0.6, 0); for (const m of notes) for (const e of [-6, 5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 440 * 2 ** ((m - 69) / 12); o.detune.value = e + Math.random() * 3; const w = c.createGain(); w.gain.value = 0.16; o.connect(w).connect(q); o.start(t); o.stop(t + d + 1.7); } },
  _flute(m, t, d, v) { const c = this.c, o = c.createOscillator(), h = c.createOscillator(), g = c.createGain(), hg = c.createGain(), l = c.createOscillator(), lg = c.createGain(), f = 440 * 2 ** ((m - 69) / 12); o.type = 'triangle'; o.frequency.value = h.frequency.value = f; h.frequency.value = f * 2; hg.gain.value = 0.16; l.frequency.value = 5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.008, t + d * 0.7); l.connect(lg).connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.09); g.gain.setTargetAtTime(v * 0.7, t + 0.1, 0.3); g.gain.setTargetAtTime(0.0001, t + d, 0.09); o.connect(g); h.connect(hg).connect(g); this._sort(g, 'musique', 0.8, 0.15); this._bruit(t, 0.09, { f: f * 2, q: 2, v: v * 0.16, bus: 'musique' }); for (const x of [o, h, l]) { x.start(t); x.stop(t + d + 0.7); } },
  _tambour(t, v, f = 70) { this._osc(f * 1.9, t, 0.42, { vers: f * 0.6, v, bus: 'musique', rev: 0.35 }); this._bruit(t, 0.09, { type: 'lowpass', f: 900, v: v * 0.4, bus: 'musique', rev: 0.3 }); },

  /* ----------------------------------------------------------- musique */
  /* Une couleur par lieu : fondamentale, mode, battements par minute, accords en degrés, voix employées. */
  COULEURS: {
    titre: [50, 'dor', 66, [0, 5, 3, 4], 'hnf'], taverne: [55, 'ion', 104, [0, 3, 4, 0], 'hb'], village: [57, 'dor', 84, [0, 3, 6, 0], 'hnf'], foret: [52, 'lyd', 72, [0, 1, 5, 1], 'hnf'], pont: [50, 'mix', 76, [0, 6, 3, 0], 'hn'], abbaye: [49, 'eol', 54, [0, 5, 2, 4], 'nfc'],
    camp: [48, 'phr', 70, [0, 1, 0, 6], 'nt'], mines: [45, 'phr', 62, [0, 5, 1, 0], 'nt'], col: [52, 'eol', 58, [0, 2, 6, 5], 'nf'], antre: [43, 'phr', 60, [0, 1, 5, 4], 'nt'], fin: [50, 'ion', 72, [0, 4, 5, 3], 'hnf'], triste: [50, 'eol', 52, [0, 5, 3, 4], 'nf'],
  },
  MODES: { ion: [0, 2, 4, 5, 7, 9, 11], dor: [0, 2, 3, 5, 7, 9, 10], phr: [0, 1, 3, 5, 7, 8, 10], lyd: [0, 2, 4, 6, 7, 9, 11], mix: [0, 2, 4, 5, 7, 9, 10], eol: [0, 2, 3, 5, 7, 8, 10] },
  /* Le thème des Braises, en degrés et en temps : on l'entend au titre, il revient partout en morceaux. */
  THEME: [[4, 1.5], [3, 0.5], [2, 1], [0, 1], [1, 1.5], [2, 0.5], [0, 2], [4, 1.5], [5, 0.5], [7, 1], [6, 1], [4, 3], [null, 1]],
  _note(d, o = 0) { const m = this.MODES[this.coul[1]], n = m.length; return this.coul[0] + o * 12 + m[((d % n) + n) % n] + 12 * Math.floor(d / n); },
  _joue() {
    const c = this.c; if (!c || c.state !== 'running' || this.vol.musique <= 0) { if (c) this.t0 = Math.max(this.t0, c.currentTime + 0.1); return; }
    if (this.t0 < c.currentTime - 1) this.t0 = c.currentTime + 0.1; while (this.t0 < c.currentTime + 0.35) { const id = this.etat === 'explore' ? this.lieu : this.etat; this.coul = this.COULEURS[id] || this.COULEURS[this.lieu] || this.COULEURS.titre; this.t0 += this.etat === 'combat' ? this._combat(this.t0) : this._calme(this.t0); this.mesure++; }
  },
  _calme(t) {
    const [, , bpm, acc, voix] = this.coul, b = 60 / bpm, k = this.mesure, deg = acc[(k >> 1) % acc.length], r = Math.random, dur = b * 4;
    if (voix.includes('n') && k % 2 === 0) this._nappe([this._note(deg, 0), this._note(deg + 4, 0), this._note(deg + 2, 1)], t, dur * 2, 0.075, 700 + r() * 500);
    if (voix.includes('h')) { const M = k % 8 < 6 ? [0, 2, 4, 7, 4, 2, 4, 2] : [0, 4, 7, 9, 7, 4, 2, 0]; M.forEach((d, i) => { if (i === 0 || r() < 0.7) this._corde(this._note(deg + d, 1), t + i * b / 2 + r() * 0.012, i === 0 ? 0.2 : 0.1 + r() * 0.05, Math.sin(i) * 0.4, 0.55); }); if (k % 2 === 0) this._corde(this._note(deg, 0), t, 0.2, 0, 0.8); }
    if (voix.includes('b')) { for (const i of [0, 2]) this._tambour(t + i * b, 0.05, 90); for (let i = 1; i < 8; i += 2) this._bruit(t + i * b / 2, 0.04, { f: 6000, type: 'highpass', v: 0.012, bus: 'musique' }); if (k % 4 < 2) [0, 1, 1.5, 2, 3, 3.5].forEach(q => { if (r() < 0.75) this._corde(this._note(deg + pioche([4, 5, 7, 9, 11]), 1), t + q * b, 0.16, 0.25, 0.25); }); }
    if (voix.includes('f') && k % 8 === 0) { let q = t; const o = this.lieu === 'titre' || this.etat === 'fin' ? 1 : 1, tout = this.lieu === 'titre' || this.etat === 'fin' || r() < 0.4; for (const [d, l] of tout ? this.THEME : this.THEME.slice(0, 7)) { if (d != null) this._flute(this._note(d, o), q, l * b * 0.92, 0.075); q += l * b; } }
    if (voix.includes('t')) { if (k % 2 === 0) { this._tambour(t, 0.15, 48); this._tambour(t + b * 0.75, 0.07, 48); } if (r() < 0.3) this._flute(this._note(pioche([0, 1, 4]), 0), t + b, b * 2.4, 0.045); }
    if (voix.includes('c') && r() < 0.35) this.cloche(t + r() * dur, this._note(pioche([0, 2, 4, 7]), 2), 0.05, 'musique');
    return dur;
  },
  _combat(t) {
    const b = 60 / 132, k = this.mesure, D = [0, 0, 5, 6], deg = D[(k >> 1) % 4], r = Math.random; this.coul = [this.coul[0] > 50 ? this.coul[0] - 12 : this.coul[0], this.coul[1] === 'phr' ? 'phr' : 'eol'];
    const F = k % 4 === 3 ? [1, 0, 0, 0.6, 1, 0, 0.7, 0.7] : [1, 0, 0, 0.7, 0, 0.6, 0.9, 0]; F.forEach((v, i) => { if (v) this._tambour(t + i * b / 2, 0.2 * v, i === 0 ? 44 : 60); }); for (let i = 0; i < 16; i++) if (r() < 0.55) this._bruit(t + i * b / 4, 0.03, { type: 'highpass', f: 5000, v: i % 4 ? 0.01 : 0.022, bus: 'musique', rev: 0.1 });
    for (let i = 0; i < 8; i++) this._corde(this._note(deg + [0, 0, 4, 0, 2, 0, 4, 2][i], 1), t + i * b / 2, i % 4 ? 0.12 : 0.2, i % 2 ? 0.3 : -0.3, 0.3); if (k % 2 === 0) this._nappe([this._note(deg, 0), this._note(deg + 4, 0), this._note(deg, 1)], t, b * 8, 0.09, 1100);
    if (k % 8 === 4) { let q = t; for (const [d, l] of this.THEME.slice(0, 7)) { this._flute(this._note(d, 2), q, l * b * 0.9, 0.07); q += l * b; } } return b * 4;
  },
  musique(e) { if (this.etat === e) return; this.etat = e; this.mesure = 0; if (this.c) this.t0 = Math.max(this.c.currentTime + 0.1, Math.min(this.t0, this.c.currentTime + 0.5)); },

  /* ---------------------------------------------------------- ambiances */
  /* Couches de bruit filtré [type, fréquence, Q, volume, amplitude et vitesse de l'ondulation], puis sons épars. */
  AMB: {
    titre: [[['lowpass', 420, 0.7, 0.16, 0.5, 0.07]], ['vent']], taverne: [[['lowpass', 260, 0.6, 0.1, 0.3, 0.2]], ['crepite', 'crepite', 'chope', 'voix']], village: [[['lowpass', 520, 0.5, 0.09, 0.5, 0.1]], ['oiseau', 'oiseau', 'marteau', 'corbeau']], foret: [[['bandpass', 900, 0.4, 0.06, 0.6, 0.13], ['lowpass', 300, 0.5, 0.08, 0.4, 0.06]], ['oiseau', 'oiseau', 'chouette', 'grillon', 'grillon']], pont: [[['lowpass', 1300, 0.4, 0.17, 0.1, 0.05], ['bandpass', 500, 0.5, 0.1, 0.5, 0.1]], ['corbeau', 'corbeau', 'oiseau']],
    abbaye: [[['lowpass', 380, 0.8, 0.12, 0.7, 0.16]], ['goutte', 'goutte', 'cloche', 'souffle']], camp: [[['lowpass', 480, 0.5, 0.11, 0.6, 0.09]], ['crepite', 'corbeau', 'chope', 'loup']], mines: [[['lowpass', 150, 1.4, 0.5, 0.5, 0.05]], ['bulle', 'bulle', 'goutte', 'crepite', 'toc']], col: [[['bandpass', 620, 1.6, 0.26, 0.8, 0.11], ['lowpass', 300, 0.5, 0.18, 0.5, 0.07]], ['vent', 'loup']], antre: [[['lowpass', 130, 1.6, 0.6, 0.6, 0.06]], ['bulle', 'crepite', 'ronfle']],
  },
  ambiance(id) {
    if (id === this.lieu) return; this.lieu = id; if (!this.c) return; const c = this.c, t = c.currentTime; if (this.couches) for (const [g, s] of this.couches) { g.gain.setTargetAtTime(0.0001, t, 0.5); s.forEach(x => x.stop(t + 3)); } clearTimeout(this.epars); this.mesure = 0;
    const A = this.AMB[id] || this.AMB.titre; this.couches = A[0].map(([ty, f, q, v, amp, vit]) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(), fg = c.createGain(); s.buffer = this.bruitB; s.loop = true; b.type = ty; b.frequency.value = f; b.Q.value = q; l.frequency.value = vit; lg.gain.value = v * amp * 0.5; fg.gain.value = f * 0.3; l.connect(lg).connect(g.gain); l.connect(fg).connect(b.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 2.5); s.connect(b).connect(g).connect(this.bus.ambiance); s.start(); l.start(); return [g, [s, l]]; });
    const suite = () => { this.epars = setTimeout(() => { if (c.state === 'running' && this.vol.ambiance > 0) this._epars(pioche(A[1])); suite(); }, 900 + Math.random() * 4200); }; suite();
  },
  _epars(k) {
    const t = this.c.currentTime + 0.05, r = Math.random, o = { bus: 'ambiance', pan: r() * 1.6 - 0.8, rev: 0.4 };
    switch (k) {
      case 'crepite': for (let i = 0; i < 5; i++) this._bruit(t + r() * 0.9, 0.018, { ...o, type: 'highpass', f: 2200 + r() * 3000, v: 0.05 + r() * 0.1, rev: 0.1 }); break;
      case 'oiseau': { const f = 2200 + r() * 1700, n = 2 + r() * 4 | 0; for (let i = 0; i < n; i++) this._osc(f * (1 + r() * 0.2), t + i * 0.13, 0.08, { ...o, vers: f * (0.8 + r() * 0.5), v: 0.025 }); break; }
      case 'corbeau': for (let i = 0; i < 1 + r() * 3; i++) this._osc(620, t + i * 0.36, 0.22, { ...o, type: 'sawtooth', vers: 430, v: 0.035, filtre: 1500 }); break;
      case 'chouette': [0, 0.5, 0.72].forEach((d, i) => this._osc(392, t + d, i === 0 ? 0.32 : 0.2, { ...o, vers: 360, v: 0.05, a: 0.05, rev: 0.9 })); break;
      case 'grillon': for (let i = 0; i < 9; i++) this._osc(4300, t + i * 0.06, 0.03, { ...o, v: 0.008 }); break; case 'goutte': this._osc(900 + r() * 700, t, 0.09, { ...o, vers: 1900, v: 0.05, rev: 1 }); break; case 'cloche': this.cloche(t, 49 + pioche([12, 19, 24]), 0.035, 'ambiance'); break;
      case 'chope': this._bruit(t, 0.05, { ...o, f: 1500, q: 5, v: 0.09 }); this._osc(420, t, 0.06, { ...o, v: 0.03 }); break; case 'voix': for (let i = 0; i < 5; i++) this._osc(120 + r() * 90, t + i * 0.17, 0.13, { ...o, type: 'sawtooth', filtre: 420 + r() * 300, v: 0.035, a: 0.03 }); break; case 'marteau': for (let i = 0; i < 3; i++) this._osc(1900, t + i * 0.5, 0.32, { ...o, type: 'triangle', v: 0.03, rev: 0.7 }); break;
      case 'loup': this._osc(330, t, 1.8, { ...o, vers: 520, v: 0.035, a: 0.5, rev: 1 }); break; case 'vent': this._bruit(t, 2.6, { ...o, f: 500, vers: 900, q: 4, v: 0.1, a: 1.2 }); break; case 'souffle': this._bruit(t, 1.8, { ...o, f: 900, vers: 400, q: 6, v: 0.07, a: 0.8, rev: 1 }); break;
      case 'bulle': this._osc(70 + r() * 40, t, 0.16, { ...o, vers: 190, v: 0.12 }); break; case 'ronfle': this._bruit(t, 2.6, { ...o, type: 'lowpass', f: 160, vers: 90, v: 0.5, a: 1.1 }); break; case 'toc': this.fx('toc', 0.35); break;
    }
  },

  /* ------------------------------------------------------------- effets */
  cloche(t, m, v = 0.15, bus = 'effets') { const f = 440 * 2 ** ((m - 69) / 12); [[1, 1, 3], [2.01, 0.5, 2], [2.8, 0.36, 1.4], [4.1, 0.2, 0.9], [5.4, 0.12, 0.5]].forEach(([h, a, d]) => this._osc(f * h, t, d, { v: v * a, bus, rev: 0.7, a: 0.002 })); },
  pas(pose) { if (this.c) { const t = this.c.currentTime; this._bruit(t, 0.05, { type: 'lowpass', f: pose ? 700 : 480, v: pose ? 0.3 : 0.16, rev: 0.12 }); this._osc(pose ? 150 : 210, t, 0.06, { vers: 90, v: 0.12, rev: 0.1 }); } }, chute() { this.fx('chute'); }, de(v = 1) { if (this.c) { const t = this.c.currentTime; this._bruit(t, 0.035, { f: 2600 + Math.random() * 1500, q: 3, v: 0.4 * v, rev: 0.2 }); this._osc(330 + Math.random() * 200, t, 0.05, { type: 'triangle', v: 0.18 * v, rev: 0.2 }); } },
  fx(k, v = 1) {
    if (!this.c || this.c.state !== 'running') return; const t = this.c.currentTime + 0.005, A = (l, p, g = 0.2) => l.forEach((m, i) => this._corde(m, t + i * p, g, 0, 0.35, 'effets'));
    switch (k) {
      case 'clic': this._bruit(t, 0.025, { f: 1900, q: 3, v: 0.12, rev: 0 }); break; case 'page': this._bruit(t, 0.2, { type: 'highpass', f: 1400, vers: 4200, v: 0.07, a: 0.05, rev: 0.1 }); break; case 'porte': this._osc(80, t, 0.3, { vers: 45, v: 0.4 }); this._bruit(t, 0.4, { type: 'lowpass', f: 500, v: 0.2 }); break; case 'voyage': this._bruit(t, 1.1, { f: 400, vers: 1500, q: 1.5, v: 0.14, a: 0.5 }); break;
      case 'lame': this._bruit(t, 0.16, { f: 2400, vers: 700, q: 2, v: 0.22, a: 0.03 }); break; case 'fleche': this._bruit(t, 0.22, { f: 3400, vers: 1200, q: 4, v: 0.2, a: 0.02 }); this._osc(190, t, 0.1, { type: 'triangle', v: 0.2 }); break;
      case 'touche': this._osc(150, t, 0.16, { vers: 55, v: 0.55 }); this._bruit(t, 0.12, { type: 'lowpass', f: 1900, v: 0.42 }); break; case 'crit': this._osc(120, t, 0.4, { vers: 38, v: 0.8 }); this._bruit(t, 0.3, { type: 'lowpass', f: 3200, v: 0.55 }); this.cloche(t + 0.02, 79, 0.08); break; case 'rate': this._bruit(t, 0.15, { f: 1100, vers: 500, q: 1.5, v: 0.12, a: 0.04 }); break;
      case 'feu': this._bruit(t, 0.75, { type: 'lowpass', f: 1700, vers: 260, v: 0.55, a: 0.03 }); this._osc(90, t, 0.5, { vers: 40, v: 0.35 }); break; case 'boum': this._bruit(t, 1.2, { type: 'lowpass', f: 2600, vers: 90, v: 0.8 }); this._osc(75, t, 0.9, { vers: 26, v: 0.8 }); break; case 'froid': for (let i = 0; i < 7; i++) this._osc(2100 + Math.random() * 2600, t + i * 0.03, 0.3, { v: 0.045, rev: 0.8 }); this._bruit(t, 0.4, { type: 'highpass', f: 3000, v: 0.1 }); break;
      case 'foudre': this._bruit(t, 0.07, { type: 'highpass', f: 1800, v: 0.8 }); this._bruit(t + 0.04, 0.9, { type: 'lowpass', f: 900, vers: 80, v: 0.7 }); break; case 'radiant': A([74, 78, 81, 86], 0.045, 0.16); this._osc(880, t, 0.7, { v: 0.07, a: 0.1, rev: 0.9 }); break; case 'magie': this._osc(420, t, 0.4, { type: 'triangle', vers: 1500, v: 0.12, rev: 0.8 }); this._bruit(t, 0.3, { f: 2600, q: 6, v: 0.12 }); break; case 'esprit': this._osc(700, t, 0.6, { vers: 180, v: 0.11, rev: 0.9 }); this._osc(706, t, 0.6, { vers: 188, v: 0.11, rev: 0.9 }); break;
      case 'soin': A([69, 73, 76, 81, 85], 0.06, 0.18); break; case 'succes': A([62, 69, 74, 78], 0.07, 0.24); break; case 'echec': A([62, 58, 53], 0.13, 0.22); break; case 'or': for (let i = 0; i < 4; i++) this._osc(2600 + Math.random() * 1500, t + i * 0.055, 0.13, { type: 'triangle', v: 0.06 }); break; case 'objet': A([67, 74, 79], 0.06, 0.2); break; case 'niveau': A([50, 57, 62, 66, 69, 74, 78, 81], 0.075, 0.26); this.cloche(t + 0.55, 74, 0.1); break; case 'journal': this._bruit(t, 0.28, { type: 'highpass', f: 2600, vers: 3800, v: 0.05, a: 0.08 }); break;
      case 'chute': this._osc(110, t, 0.35, { vers: 38, v: 0.6 }); this._bruit(t, 0.2, { type: 'lowpass', f: 700, v: 0.35 }); break; case 'cri': this._osc(110, t, 0.8, { type: 'sawtooth', vers: 70, v: 0.22, filtre: 900, a: 0.08 }); this._bruit(t, 0.7, { type: 'bandpass', f: 500, v: 0.3, a: 0.08 }); break; case 'rugit': this._osc(72, t, 2.1, { type: 'sawtooth', vers: 34, v: 0.5, filtre: 620, a: 0.22, rev: 0.7 }); this._osc(109, t, 1.8, { type: 'sawtooth', vers: 50, v: 0.32, filtre: 900, a: 0.3, rev: 0.7 }); this._bruit(t, 2, { type: 'lowpass', f: 1300, vers: 200, v: 0.6, a: 0.25 }); break;
      case 'toc': for (const d of [0, 0.34]) { this._osc(230, t + d, 0.09, { vers: 130, v: 0.5 * v, rev: 0.6 }); this._bruit(t + d, 0.03, { f: 1300, q: 2, v: 0.35 * v }); } break; case 'craque': for (let i = 0; i < 6; i++) this._bruit(t + i * 0.07 + Math.random() * 0.05, 0.03, { f: 2600, q: 2, v: 0.4 }); break; case 'cloche': this.cloche(t, 67, 0.18); break; case 'tour': this._corde(74, t, 0.2, 0, 0.3, 'effets'); this._corde(81, t + 0.07, 0.16, 0, 0.3, 'effets'); break;
    }
  },
};
