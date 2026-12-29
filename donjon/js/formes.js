'use strict';
/* Sculpture : tout ce que l'on voit est modelé ici, sans aucun fichier 3D.
   Kit assemble des centaines de petites formes en une seule maille par matière. */

const T = THREE;
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const U = { t: { value: 0 }, vent: { value: 1 }, rim: { value: new T.Color(0.3, 0.5, 0.5) }, voile: { value: new T.Vector4(1, 1, 0, 0) }, sol: { value: 0 } };

/* ------------------------------------------------------------ matières */

function matiere(params, { sway, rim, basique } = {}) {
  const m = new (basique ? T.MeshBasicMaterial : T.MeshStandardMaterial)({ vertexColors: true, ...params });
  m.onBeforeCompile = s => {
    s.uniforms.uT = U.t; s.uniforms.uVent = U.vent; s.uniforms.uRim = U.rim;
    if (sway) s.vertexShader = 'attribute float sw; uniform float uT, uVent;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp0 = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        wp0 = instanceMatrix * wp0;
      #endif
      wp0 = modelMatrix * wp0;
      float ph = wp0.x * .7 + wp0.z * .9;
      transformed.x += sw * uVent * (sin(uT * 1.6 + ph) + .5 * sin(uT * 3.7 + ph * 2.3));
      transformed.z += sw * uVent * .7 * cos(uT * 1.3 + ph * 1.3);`);
    // gros plan : le décor placé entre la caméra et les personnages s'efface en pointillés
    if (!rim && !basique) { s.uniforms.uVoile = U.voile; s.uniforms.uSol = U.sol; s.fragmentShader = 'uniform vec4 uVoile; uniform float uSol;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uVoile.w > .01 && vViewPosition.z < uVoile.z - 1. && cameraPosition.y - dot(viewMatrix[1].xyz, vViewPosition) > uSol + .28) {
        float rv = length(vViewPosition.xy / (uVoile.xy * vViewPosition.z / uVoile.z)), bruit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        if (bruit < uVoile.w * (1. - smoothstep(.8, 1.25, rv))) discard;
      }`); }
    if (rim) s.fragmentShader = 'uniform vec3 uRim;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
      float fr = pow(1. - saturate(dot(normalize(normal), normalize(vViewPosition))), 3.);
      outgoingLight += uRim * fr * (.25 + .75 * saturate(normal.y * .6 + .5));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `m${+!!sway}${+!!rim}${+!!basique}`;
  return m;
}
const MATIERES = {
  mat: () => matiere({ roughness: 0.88 }),
  metal: () => matiere({ roughness: 0.34, metalness: 0.72 }),
  poli: () => matiere({ roughness: 0.28, metalness: 0.05 }),
  tissu: () => matiere({ roughness: 0.95, side: T.DoubleSide }, { sway: 1 }),
  feuille: () => matiere({ roughness: 0.8, side: T.DoubleSide }, { sway: 1 }),
  lueur: () => matiere({ fog: true }, { basique: 1 }),
  // versions « figurine » : un liseré de lumière les détache du décor
  fmat: () => matiere({ roughness: 0.78 }, { rim: 1 }),
  fmetal: () => matiere({ roughness: 0.32, metalness: 0.78 }, { rim: 1 }),
  ftissu: () => matiere({ roughness: 0.92, side: T.DoubleSide }, { sway: 1, rim: 1 }),
  fpeau: () => matiere({ roughness: 0.55 }, { rim: 1 }),
  spectre: () => matiere({ roughness: 0.4, transparent: true, opacity: 0.42, depthWrite: false, side: T.DoubleSide, emissive: 0x2f8f86, emissiveIntensity: 0.6 }, { sway: 1, rim: 1 }),
  verre: () => matiere({ roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.55 }),
};
const partage = {};
const mat = k => partage[k] || (partage[k] = MATIERES[k]());

/* ----------------------------------------------------------------- Kit */

const tmpC = new T.Color(), tmpC2 = new T.Color(), QUAT = new T.Quaternion(), EUL = new T.Euler();

class Kit {
  constructor(g = 7) { this.lots = {}; this.r = graine(g); this.M = null; }
  /** Applique une transformation commune à tout ce qui est ajouté dans fn. */
  groupe(p, r, s, fn) {
    const m = new T.Matrix4().compose(V(...(p || [0, 0, 0])), new T.Quaternion().setFromEuler(new T.Euler(...(r || [0, 0, 0]))), typeof s === 'number' ? V(s, s, s) : V(...(s || [1, 1, 1])));
    const avant = this.M; this.M = avant ? avant.clone().multiply(m) : m;
    fn(this); this.M = avant; return this;
  }
  /** o : p position, r rotation, s échelle, m matière, bas couleur du pied, amb assombrissement du pied, jit variation, lisse, sw souplesse au vent */
  add(geo, couleur, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (o.lisse && !geo.attributes.normal) { const t = geo.clone(); t.computeVertexNormals(); g = t.index ? t.toNonIndexed() : t; }
    const s = o.s == null ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
    const m = new T.Matrix4().compose(V(...(o.p || [0, 0, 0])), QUAT.setFromEuler(EUL.set(...(o.r || [0, 0, 0]))), V(...s));
    if (this.M) m.premultiply(this.M);
    g.applyMatrix4(m);
    if (!o.lisse) g.computeVertexNormals();
    const P = g.attributes.position, n = P.count, C = new Float32Array(n * 3), S = new Float32Array(n);
    g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, dy = Math.max(1e-4, g.boundingBox.max.y - y0);
    const c = tmpC.set(couleur), b = o.bas ? tmpC2.set(o.bas) : tmpC2.copy(c).multiplyScalar(o.amb ?? 0.72);
    const k = o.eclat || 1, jit = o.jit ?? 0.05;
    const D = o.dessus ? new T.Color(o.dessus) : null, NO = g.attributes.normal;
    let f = 1, neige = 0;
    for (let i = 0; i < n; i++) {
      if (i % 3 === 0) { f = 1 + (this.r() - 0.5) * 2 * jit; if (D) neige = borne((NO.getY(i) - (o.seuil ?? 0.45)) * 4, 0, 1); }
      const t = o.lisse ? doux((P.getY(i) - y0) / dy) : (P.getY(i) - y0) / dy;
      C[i * 3] = mele(b.r, c.r, t) * f * k; C[i * 3 + 1] = mele(b.g, c.g, t) * f * k; C[i * 3 + 2] = mele(b.b, c.b, t) * f * k;
      if (neige) { C[i * 3] = mele(C[i * 3], D.r * f, neige); C[i * 3 + 1] = mele(C[i * 3 + 1], D.g * f, neige); C[i * 3 + 2] = mele(C[i * 3 + 2], D.b * f, neige); }
      S[i] = o.sw ? (typeof o.sw === 'function' ? o.sw(P.getX(i), P.getY(i), P.getZ(i), t) : o.sw * t) : 0;
    }
    (this.lots[o.m || this.defaut || 'mat'] ||= []).push([P.array, g.attributes.normal.array, C, S]);
    return this;
  }
  /** Maille finale : une par matière. */
  fait({ ombre = true, recoit = true, propre } = {}) {
    const G = new T.Group();
    for (const k in this.lots) {
      const l = this.lots[k], n = l.reduce((a, x) => a + x[3].length, 0);
      const A = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n)];
      let i = 0;
      for (const x of l) { A[0].set(x[0], i * 3); A[1].set(x[1], i * 3); A[2].set(x[2], i * 3); A[3].set(x[3], i); i += x[3].length; }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(A[0], 3)); g.setAttribute('normal', new T.BufferAttribute(A[1], 3));
      g.setAttribute('color', new T.BufferAttribute(A[2], 3)); g.setAttribute('sw', new T.BufferAttribute(A[3], 1));
      const maille = new T.Mesh(g, propre ? (propre[k] ||= MATIERES[k]()) : mat(k));
      const opaque = k !== 'lueur' && k !== 'spectre' && k !== 'verre';
      maille.castShadow = ombre && opaque; maille.receiveShadow = recoit && opaque;
      maille.userData.cle = k; G.add(maille);
    }
    return G;
  }
}

/* -------------------------------------------------------- formes de base */

const SPH = new T.SphereGeometry(1, 14, 10), SPHb = new T.SphereGeometry(1, 8, 6), ICO = new T.IcosahedronGeometry(1, 1), ICO0 = new T.IcosahedronGeometry(1, 0);
const BOITE = new T.BoxGeometry(1, 1, 1), OCTA = new T.OctahedronGeometry(1, 0);
const cyl = (a, b, h, n = 10, ouvert) => new T.CylinderGeometry(a, b, h, n, 1, !!ouvert);
const cone = (r, h, n = 8) => new T.ConeGeometry(r, h, n);
const tore = (r, e, n = 18, m = 6, arc = 6.2832) => new T.TorusGeometry(r, e, m, n, arc);
const tour = (profil, n = 12) => new T.LatheGeometry(profil.map(p => new T.Vector2(p[0], p[1])), n);

/** Peau tendue sur une suite de cercles : troncs, membres, cornes, corps. */
function boudin(P, R, { seg = 7, n = 0, haut = [0, 0, 1] } = {}) {
  let pts = P.map(p => V(...p)), ra = R.map(r => Array.isArray(r) ? r : [r, r]);
  if (n) {
    const c = new T.CatmullRomCurve3(pts, false, 'centripetal'), q = [], s = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, f = t * (ra.length - 1), k = Math.min(Math.floor(f), ra.length - 2), u = f - k;
      q.push(c.getPoint(t)); s.push([mele(ra[k][0], ra[k + 1][0], u), mele(ra[k][1], ra[k + 1][1], u)]);
    }
    pts = q; ra = s;
  }
  const pos = [], idx = [], N = V(...haut), B = V(), t = V();
  pts.forEach((p, i) => {
    t.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    N.addScaledVector(t, -N.dot(t));
    if (N.lengthSq() < 1e-6) N.set(1, 0, 0).addScaledVector(t, -t.x);
    N.normalize(); B.crossVectors(t, N);
    for (let k = 0; k < seg; k++) {
      const a = k / seg * 6.28319, x = Math.cos(a) * ra[i][0], y = Math.sin(a) * ra[i][1];
      pos.push(p.x + B.x * x + N.x * y, p.y + B.y * x + N.y * y, p.z + B.z * x + N.z * y);
    }
  });
  const L = pts.length;
  for (let i = 0; i < L - 1; i++) for (let k = 0; k < seg; k++) {
    const a = i * seg + k, b = i * seg + (k + 1) % seg, c = a + seg, d = b + seg;
    idx.push(a, c, b, b, c, d);
  }
  const c0 = pos.length / 3; pos.push(...pts[0].toArray()); const c1 = c0 + 1; pos.push(...pts[L - 1].toArray());
  for (let k = 0; k < seg; k++) { idx.push(c0, k, (k + 1) % seg); idx.push(c1, (L - 1) * seg + (k + 1) % seg, (L - 1) * seg + k); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Nappe définie par une fonction (u,v) → [x,y,z]. */
function nappe(f, nu, nv) {
  const pos = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...f(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Cape : ouverte devant, plis verticaux, ourlet irrégulier. */
function cape(k, c, doublure, { y0 = 0.82, y1 = 0.14, r0 = 0.17, r1 = 0.36, ouv = 1.5, z = -0.02, plis = 7 } = {}) {
  const f = d => (u, v) => {
    const a = mele(ouv, 6.283 - ouv, u) , pl = Math.sin(u * plis * 6.28) * 0.032 * v, r = mele(r0, r1, v ** 0.8) + pl - d;
    const y = mele(y0, y1, v) + (v > 0.95 ? Math.sin(u * 23) * 0.018 : 0) + Math.cos(a) * 0.05 * (1 - v);
    return [Math.sin(a) * r * 1.06, y, Math.cos(a) * r * 0.95 + z - v * 0.05];
  };
  const sw = (x, y) => borne((y0 - y) / (y0 - y1), 0, 1) ** 2 * 0.022;
  k.add(nappe(f(0), 22, 7), c, { m: 'ftissu', amb: 0.45, sw, lisse: 1 });
  if (doublure) k.add(nappe(f(0.012), 22, 7), doublure, { m: 'ftissu', amb: 0.5, sw, lisse: 1 });
}

/* --------------------------------------------------------------- armes */

const ACIER = '#c3ccd1', LAITON = '#c99b4a', BOIS = '#6b4428', CUIR = '#5b3a24', OS = '#e6dcc3';

/** Arme modelée la poignée à l'origine, la pointe vers +Y. */
function arme(k, type, c = '#58d1b2') {
  const A = (g, col, o) => k.add(g, col, { m: 'fmetal', jit: 0.03, amb: 0.8, ...o });
  const B = (g, col, o) => k.add(g, col, { m: 'fmat', ...o });
  const lame = (l, w, y = 0.07, e = 0.012) => {
    A(cyl(w * 0.8, w, l, 4), ACIER, { p: [0, y + l / 2, 0], r: [0, 0.785, 0], s: [1, 1, e / w] });
    A(cone(w * 0.8, w * 2.6, 4), '#dfe6e9', { p: [0, y + l + w * 1.3, 0], r: [0, 0.785, 0], s: [1, 1, e / w] });
  };
  switch (type) {
    case 'epee': case 'rapiere': {
      const fin = type === 'rapiere';
      lame(fin ? 0.52 : 0.44, fin ? 0.018 : 0.034);
      A(BOITE, LAITON, { p: [0, 0.06, 0], s: [fin ? 0.09 : 0.17, 0.025, 0.035] });
      if (fin) A(tore(0.045, 0.008, 14, 5), LAITON, { p: [0, 0.02, 0.03], r: [0, 1.57, 0] });
      B(cyl(0.016, 0.018, 0.11, 7), CUIR, { p: [0, 0, 0] }); A(SPHb, LAITON, { p: [0, -0.07, 0], s: 0.026 }); break;
    }
    case 'espadon':
      lame(0.66, 0.046, 0.1); A(BOITE, LAITON, { p: [0, 0.09, 0], s: [0.24, 0.03, 0.04] });
      B(cyl(0.018, 0.02, 0.2, 7), CUIR, { p: [0, -0.02, 0] }); A(SPHb, LAITON, { p: [0, -0.13, 0], s: 0.032 }); break;
    case 'hache': {
      B(boudin([[0, -0.28, 0], [0.01, 0.1, 0], [0, 0.52, 0]], [0.018, 0.02, 0.018], { n: 6 }), BOIS);
      const L = nappe((u, v) => { const a = (u - 0.5) * 1.9, r = mele(0.03, 0.2, v); return [Math.cos(a) * r + 0.01, 0.42 + Math.sin(a) * r * 1.15, 0]; }, 8, 3);
      for (const s of [1, -1]) for (const z of [0.012, -0.012]) A(L, ACIER, { r: [0, s > 0 ? 0 : 3.1416, 0], p: [0, 0, z] });
      A(cone(0.022, 0.12, 5), ACIER, { p: [0, 0.6, 0] }); break;
    }
    case 'hachette':
      B(cyl(0.015, 0.018, 0.4, 7), BOIS, { p: [0, 0.1, 0] });
      for (const z of [0.01, -0.01]) A(nappe((u, v) => { const a = (u - 0.5) * 1.7, r = mele(0.02, 0.13, v); return [Math.cos(a) * r, 0.25 + Math.sin(a) * r, 0]; }, 6, 2), ACIER, { p: [0, 0, z] }); break;
    case 'masse':
      B(cyl(0.016, 0.02, 0.44, 7), BOIS, { p: [0, 0.1, 0] }); A(ICO, ACIER, { p: [0, 0.37, 0], s: 0.066 });
      for (let i = 0; i < 6; i++) A(BOITE, LAITON, { p: [Math.cos(i * 1.047) * 0.07, 0.37, Math.sin(i * 1.047) * 0.07], r: [0, -i * 1.047, 0], s: [0.05, 0.11, 0.014] }); break;
    case 'marteau':
      B(cyl(0.02, 0.022, 0.62, 7), BOIS, { p: [0, 0.12, 0] }); A(BOITE, '#8f9aa2', { p: [0, 0.44, 0], s: [0.28, 0.14, 0.14] });
      for (const s of [1, -1]) A(BOITE, LAITON, { p: [s * 0.13, 0.44, 0], s: [0.035, 0.16, 0.16] }); break;
    case 'dague':
      lame(0.17, 0.024, 0.05); A(BOITE, LAITON, { p: [0, 0.045, 0], s: [0.09, 0.016, 0.026] }); B(cyl(0.013, 0.014, 0.08, 6), CUIR); break;
    case 'lance':
      B(cyl(0.014, 0.016, 1.15, 7), BOIS, { p: [0, 0.12, 0] }); A(cone(0.036, 0.17, 4), ACIER, { p: [0, 0.77, 0], s: [1, 1, 0.45] }); break;
    case 'baton': case 'sceptre': {
      const l = type === 'baton' ? 1 : 0.45;
      B(boudin([[0, -0.42 * l, 0], [0.015, 0, 0], [-0.012, 0.4 * l, 0], [0, 0.62 * l, 0]], [0.018, 0.021, 0.019, 0.026], { n: 9 }), BOIS);
      for (let i = 0; i < 3; i++) B(boudin([[0, 0.58 * l, 0], [Math.cos(i * 2.1) * 0.07, 0.64 * l + 0.02, Math.sin(i * 2.1) * 0.07], [Math.cos(i * 2.1) * 0.035, 0.64 * l + 0.13, Math.sin(i * 2.1) * 0.035]], [0.018, 0.014, 0.004], { n: 6, seg: 5 }), BOIS);
      k.add(OCTA, c, { m: 'lueur', p: [0, 0.64 * l + 0.06, 0], s: [0.04, 0.062, 0.04], eclat: 2.6, amb: 0.8 }); break;
    }
    case 'racine':
      B(boudin([[0, -0.5, 0], [0.03, -0.1, 0.01], [-0.02, 0.3, 0], [0.05, 0.55, 0], [0.12, 0.62, 0], [0.13, 0.54, 0], [0.08, 0.52, 0]], [0.02, 0.024, 0.024, 0.026, 0.02, 0.014, 0.006], { n: 20 }), '#7a5a35');
      for (let i = 0; i < 6; i++) k.add(ICO0, '#6fae4a', { m: 'ftissu', p: [0.03 + Math.cos(i) * 0.05, 0.42 + i * 0.03, Math.sin(i * 2) * 0.04], s: [0.035, 0.012, 0.022], r: [i, i, 0], sw: 0.004 }); break;
    case 'arc': {
      B(boudin([[0, -0.44, -0.12], [0, -0.3, 0.02], [0, 0, 0.06], [0, 0.3, 0.02], [0, 0.44, -0.12]], [0.008, 0.016, 0.021, 0.016, 0.008], { n: 18, seg: 6 }), '#7a4a2a');
      k.add(cyl(0.0035, 0.0035, 0.88, 4), '#efe9d8', { m: 'fmat', p: [0, 0, -0.12] });
      B(cyl(0.026, 0.026, 0.12, 7), CUIR, { p: [0, 0, 0.058] }); break;
    }
    case 'arbalete':
      B(BOITE, BOIS, { p: [0, 0.1, 0], s: [0.045, 0.42, 0.05] });
      A(boudin([[-0.2, 0.18, 0], [-0.1, 0.27, 0], [0, 0.29, 0], [0.1, 0.27, 0], [0.2, 0.18, 0]], [0.01, 0.015, 0.017, 0.015, 0.01], { n: 12, seg: 6 }), '#8f9aa2');
      k.add(cyl(0.004, 0.004, 0.4, 4), '#efe9d8', { m: 'fmat', p: [0, 0.18, 0], r: [0, 0, 1.57] }); break;
    case 'luth':
      B(SPH, '#a8632f', { p: [0, 0, 0], s: [0.12, 0.16, 0.065], lisse: 1 }); B(cyl(0.02, 0.024, 0.32, 6), '#5a3319', { p: [0, 0.28, 0.02] });
      B(BOITE, '#5a3319', { p: [0, 0.45, 0], r: [-0.6, 0, 0], s: [0.06, 0.09, 0.02] }); B(cyl(0.035, 0.035, 0.01, 12), '#2c170b', { p: [0, 0.03, 0.062], r: [1.57, 0, 0] });
      for (const x of [-0.012, 0, 0.012]) k.add(cyl(0.002, 0.002, 0.42, 3), '#fff3d6', { m: 'fmat', p: [x, 0.18, 0.07] }); break;
    case 'griffe': break;
  }
}

function bouclier(k, c, embleme) {
  const f = nappe((u, v) => {
    const x = (u - 0.5) * 2, w = 0.17 * (v < 0.55 ? 1 : Math.sqrt(Math.max(0, 1 - ((v - 0.55) / 0.45) ** 1.7)));
    return [x * w, 0.2 - v * 0.42, 0.055 * (1 - x * x) - 0.01];
  }, 8, 10);
  k.add(f, '#8f9aa2', { m: 'fmetal', s: [1.12, 1.1, 0.9], p: [0, 0, -0.008] });
  k.add(f, c, { m: 'fmat', amb: 0.7 });
  k.add(f, '#40403e', { m: 'fmat', r: [0, Math.PI, 0], p: [0, 0, 0.02], s: [1, 1, 0.3] });
  const E = { soleil: () => { k.add(cyl(0.05, 0.05, 0.02, 14), LAITON, { m: 'fmetal', p: [0, 0.03, 0.055], r: [1.57, 0, 0] }); for (let i = 0; i < 8; i++) k.add(cone(0.014, 0.05, 4), LAITON, { m: 'fmetal', p: [Math.cos(i * 0.785) * 0.075, 0.03 + Math.sin(i * 0.785) * 0.075, 0.048], r: [0, 0, i * 0.785 - 1.57] }); },
    croix: () => { k.add(BOITE, LAITON, { m: 'fmetal', p: [0, 0, 0.05], s: [0.035, 0.3, 0.02] }); k.add(BOITE, LAITON, { m: 'fmetal', p: [0, 0.05, 0.046], s: [0.22, 0.035, 0.02] }); },
    umbo: () => k.add(SPH, ACIER, { m: 'fmetal', p: [0, 0.02, 0.04], s: [0.055, 0.055, 0.04], lisse: 1 }) };
  (E[embleme] || E.umbo)();
}

/* ---------------------------------------------------- apparence des peuples */

const PEUPLES = {
  humain: { h: 1, l: 1, tete: 1, oreilles: 0.02 },
  elfe: { h: 1.05, l: 0.88, tete: 0.96, oreilles: 0.16 },
  demielfe: { h: 1.02, l: 0.93, tete: 0.98, oreilles: 0.085 },
  nain: { h: 0.78, l: 1.22, tete: 1.22, oreilles: 0.03, nez: 1.5 },
  halfelin: { h: 0.72, l: 1, tete: 1.25, oreilles: 0.05, pieds: 1 },
  gnome: { h: 0.68, l: 0.98, tete: 1.36, oreilles: 0.075, nez: 1.8 },
  demiorc: { h: 1.09, l: 1.2, tete: 1.02, oreilles: 0.07, crocs: 1, nez: 1.25 },
  drakeide: { h: 1.08, l: 1.15, tete: 1.05, museau: 1, queue: 1, crete: 1 },
  tieffelin: { h: 1.02, l: 0.94, tete: 0.97, oreilles: 0.09, cornes: 1, queue: 1, yeux: 1 },
  gobelin: { h: 0.68, l: 0.95, tete: 1.35, oreilles: 0.26, crocs: 0.6, nez: 2, yeux: 1 },
  kobold: { h: 0.62, l: 0.85, tete: 1.25, museau: 0.8, queue: 1, crete: 0.5, yeux: 1 },
};
const PEAUX = {
  defaut: ['#f3cfb3', '#e5b18c', '#cf9468', '#a86f47', '#7d4d30', '#53321f'],
  demiorc: ['#9aa978', '#7f9367', '#6b8071', '#a3a08a', '#5c6f52', '#7c8f94'],
  drakeide: ['#a83a2c', '#b8862f', '#3e7f63', '#3c6a96', '#8d9499', '#3a3d44'],
  tieffelin: ['#c9554d', '#a53a55', '#7d5aa8', '#4f72a6', '#d98f86', '#6e3b4b'],
};
const peaux = race => PEAUX[race] || PEAUX.defaut;
const CHEVEUX = ['#1d1512', '#4a2a18', '#8a4a22', '#b5502a', '#d9a950', '#efe3c4', '#8d9499', '#e8edf0', '#2f6f78', '#8c2f4b'];
const ETOFFES = ['#8e2b2f', '#c4552d', '#c08a2e', '#4d7a3a', '#1f6d63', '#2a5c8a', '#4a3f86', '#7a3a6d', '#3b3a40', '#cfc6b2'];

const TENUES = {
  barbare: { style: 'fourrure', arme: 'hache' }, barde: { style: 'cuir', arme: 'rapiere', dos: 'luth' }, clerc: { style: 'maille', arme: 'masse', bouclier: 'soleil', tabard: 1 },
  druide: { style: 'robe', arme: 'racine', bois: 1 }, ensorceleur: { style: 'robe', arme: 'dague', orbe: 1 }, guerrier: { style: 'plate', arme: 'epee', bouclier: 'umbo' },
  magicien: { style: 'robe', arme: 'baton', livre: 1 }, moine: { style: 'moine', arme: 'baton' }, occultiste: { style: 'robe', arme: 'sceptre', col: 1 },
  paladin: { style: 'plate', arme: 'epee', bouclier: 'croix', tabard: 1 }, rodeur: { style: 'cuir', arme: 'arc', carquois: 1 }, roublard: { style: 'cuir', arme: 'dague', arme2: 'dague' },
};

/* ---------------------------------------------------------- la figurine */

/** a : { race, genre, peau, cheveux, coupe, barbe, c1, c2, classe, arme, capuche } */
function figurine(a) {
  const P = PEUPLES[a.race] || PEUPLES.humain, tn = { ...TENUES[a.classe] || {}, ...(a.tenue || {}) };
  const fem = a.genre === 'f' ? 1 : a.genre === 'n' ? 0.5 : 0;
  const G = new T.Group(), corps = new T.Group(), propre = {};
  const peau = a.peau || '#e5b18c', c1 = a.c1 || '#8e2b2f', c2 = a.c2 || '#1f6d63', ch = a.cheveux || '#4a2a18';
  const style = tn.style || 'cuir', robe = style === 'robe', plate = style === 'plate', armeType = a.arme || tn.arme;
  const manche = plate ? '#a9b4ba' : style === 'fourrure' ? peau : style === 'maille' ? '#8f9aa2' : c1;
  const L = P.l;
  const K = new Kit(3); K.defaut = 'fmat';

  // jambes et bottes
  const botte = plate ? '#98a3a9' : P.pieds ? peau : CUIR;
  for (const s of [-1, 1]) {
    const av = s < 0 ? 0.05 : -0.03;
    K.add(boudin([[s * 0.075 * L, 0.5, 0], [s * 0.09 * L, 0.3, av * 0.7], [s * 0.1 * L, 0.15, av]], [0.078 * L, 0.066 * L, 0.055 * L], { n: 5, seg: 8 }), plate ? '#8b969c' : style === 'fourrure' ? '#6b4a33' : '#3d342e', { m: plate ? 'fmetal' : 'fmat' });
    K.add(cyl(0.066 * L, 0.06 * L, 0.13, 8), botte, { m: plate ? 'fmetal' : P.pieds ? 'fpeau' : 'fmat', p: [s * 0.1 * L, 0.165, av] });
    K.add(SPHb, botte, { m: plate ? 'fmetal' : P.pieds ? 'fpeau' : 'fmat', p: [s * 0.105 * L, 0.112, av + 0.045], s: [0.062 * L, 0.045, 0.1] });
    if (plate) K.add(SPHb, ACIER, { m: 'fmetal', p: [s * 0.09 * L, 0.3, av + 0.055], s: [0.05, 0.06, 0.04] });
    if (style === 'fourrure') K.add(tore(0.066 * L, 0.02, 9, 5), '#cbb693', { p: [s * 0.1 * L, 0.235, av], r: [1.57, 0, 0], jit: 0.2 });
  }
  // jupe, tunique ou robe
  const y0 = robe ? 0.085 : style === 'moine' ? 0.24 : 0.33, r0 = robe ? 0.29 : 0.205;
  const jupe = nappe((u, v) => {
    const an = u * 6.2832, pl = Math.sin(an * 8) * 0.014 * v, r = (mele(0.128, r0, v ** 0.85) + pl) * L;
    return [Math.sin(an) * r, mele(0.56, y0 + (v > 0.95 && !robe ? Math.abs(Math.sin(an * 3)) * 0.02 : 0), v), Math.cos(an) * r * 0.86];
  }, 32, 5);
  K.add(jupe, plate || style === 'maille' ? c1 : style === 'fourrure' ? '#7a5636' : c1, { m: 'ftissu', amb: 0.5, lisse: 1, sw: (x, y) => (0.56 - y) * 0.018 });
  if (robe || style === 'moine') K.add(nappe((u, v) => { const an = u * 6.2832, r = (r0 + Math.sin(an * 8) * 0.014 + 0.008) * L; return [Math.sin(an) * r, y0 + v * 0.035, Math.cos(an) * r * 0.86]; }, 32, 1), c2, { m: 'ftissu', amb: 0.9 });
  // torse
  const poit = style === 'fourrure' ? peau : plate ? '#b4bfc5' : style === 'maille' ? '#87929a' : c1;
  const taille = mele(0.138, 0.118, fem), epaule = mele(0.178, 0.156, fem);
  K.add(tour([[taille * 0.98, 0.5], [taille, 0.56], [mele(0.172, 0.162, fem), 0.69], [epaule, 0.78], [0.115, 0.85], [0.058, 0.875], [0.052, 0.93]].map(p => [p[0] * L, p[1]]), 14), poit, { m: plate ? 'fmetal' : style === 'fourrure' ? 'fpeau' : 'fmat', s: [1, 1, 0.76], lisse: 1, amb: 0.62 });
  if (style !== 'fourrure') K.add(SPHb, poit, { m: plate ? 'fmetal' : 'fmat', p: [0, 0.715, 0.062], s: [0.122 * L, 0.082, 0.062], lisse: 1, amb: 0.8, jit: 0.02 });
  if (style === 'fourrure') {
    if (fem) K.add(tour([[0.166, 0.65], [0.176, 0.7], [0.166, 0.755]].map(p => [p[0] * L, p[1]]), 14), '#6b4a33', { s: [1, 1, 0.8] });
    K.add(boudin([[-0.15 * L, 0.8, 0.05], [0, 0.68, 0.145], [0.13 * L, 0.56, 0.08]], [0.022, 0.024, 0.022], { n: 8, seg: 5 }), CUIR);
    K.add(cyl(0.028, 0.028, 0.02, 9), LAITON, { m: 'fmetal', p: [0, 0.685, 0.165], r: [1.4, 0, 0] });
    for (let i = 0; i < 13; i++) { const an = 1 + i / 12 * 4.28; K.add(ICO0, i % 2 ? '#a58a66' : '#7c6345', { p: [Math.sin(an) * 0.17 * L, 0.82 + (i % 3) * 0.012, Math.cos(an) * 0.12], s: [0.07, 0.055, 0.06], r: [i, i * 2, 0], jit: 0.18 }); }
  }
  if (style === 'cuir') { K.add(tour([[0.142, 0.53], [0.172, 0.68], [0.166, 0.76]].map(p => [p[0] * L * mele(1, 0.93, fem), p[1]]), 12), CUIR, { s: [1, 1, 0.8] }); for (const y of [0.58, 0.65, 0.72]) K.add(BOITE, LAITON, { m: 'fmetal', p: [0, y, 0.138], s: [0.045, 0.014, 0.014] }); }
  if (plate) { K.add(BOITE, LAITON, { m: 'fmetal', p: [0, 0.7, 0.132], s: [0.018, 0.2, 0.02] }); K.add(tore(0.066 * L, 0.016, 14, 5), LAITON, { m: 'fmetal', p: [0, 0.875, 0], r: [1.57, 0, 0] }); }
  if (tn.tabard) K.add(nappe((u, v) => { const x = (u - 0.5) * 2; return [x * mele(0.075, 0.1, v) * L, mele(0.8, 0.26, v), 0.152 + v * 0.035 - x * x * 0.02 - (v > 0.45 && v < 0.55 ? 0.012 : 0)]; }, 4, 8), c2, { m: 'ftissu', amb: 0.6, sw: (x, y) => Math.max(0, 0.5 - y) * 0.03 });
  if (style === 'moine' || robe) for (const s of [-1, 1]) K.add(boudin([[s * 0.07, 0.87, 0.02], [s * 0.055, 0.75, 0.13], [-s * 0.03, 0.57, 0.115]], [0.02, 0.022, 0.018], { n: 7, seg: 5 }), c2);
  // ceinture
  K.add(tore(0.128 * L, 0.021, 18, 6), CUIR, { p: [0, 0.545, 0], r: [1.57, 0, 0], s: [1, 0.86, 1.3] });
  K.add(BOITE, LAITON, { m: 'fmetal', p: [0, 0.545, 0.128 * L * 0.86 + 0.018], s: [0.05, 0.045, 0.018] });
  K.add(ICO, '#6e4a2d', { p: [0.125 * L, 0.5, 0.05], s: [0.042, 0.052, 0.034] });
  if (tn.livre) K.groupe([-0.15 * L, 0.46, 0.02], [0, 1.4, 0.1], 1, k => { k.add(BOITE, '#7d2a2a', { s: [0.1, 0.13, 0.045] }); k.add(BOITE, '#efe3c4', { s: [0.09, 0.12, 0.05], p: [0.008, 0, 0] }); });
  // cape
  if (style !== 'moine' && a.cape !== false) {
    cape(K, a.capeC || c2, null, { r0: 0.158 * L, r1: (robe ? 0.37 : 0.33) * L, y1: robe ? 0.12 : 0.16, ouv: robe ? 1.75 : 1.65 });
    if (style !== 'fourrure') K.add(SPHb, LAITON, { m: 'fmetal', p: [0, 0.845, 0.1], s: 0.022 });
  }
  if (tn.col) K.add(nappe((u, v) => { const an = mele(1.25, 5.03, u), r = mele(0.1, 0.21, v) * L; return [Math.sin(an) * r, 0.85 + v * 0.17, Math.cos(an) * r * 0.9]; }, 14, 2), c2, { m: 'ftissu', amb: 0.7 });
  if (P.queue) K.add(boudin([[0, 0.46, -0.1], [0.05, 0.25, -0.28], [0.16, 0.14, -0.4], [0.3, 0.17, -0.42], [0.36, 0.28, -0.36]], P.museau ? [0.06, 0.05, 0.036, 0.024, 0.006] : [0.026, 0.022, 0.019, 0.016, 0.012], { n: 14, seg: 7 }), peau, { m: 'fpeau', amb: 0.8 });
  if (P.queue && !P.museau) K.add(cone(0.032, 0.075, 4), peau, { m: 'fpeau', p: [0.37, 0.31, -0.35], s: [1, 1, 0.4] });
  if (tn.carquois) K.groupe([0.09, 0.7, -0.17], [0.15, 0, -0.45], 1, k => { k.add(cyl(0.05, 0.04, 0.34, 8), CUIR); for (let i = 0; i < 5; i++) { const x = Math.cos(i * 1.3) * 0.025, z = Math.sin(i * 1.3) * 0.025; k.add(cyl(0.005, 0.005, 0.12, 4), BOIS, { p: [x, 0.2, z] }); k.add(cone(0.02, 0.06, 4), i % 2 ? '#e9e2d0' : c1, { p: [x, 0.25, z], s: [1, 1, 0.3] }); } });
  if (tn.dos === 'luth' && armeType !== 'luth') K.groupe([0, 0.62, -0.19], [0, Math.PI, 0.7], 1, k => arme(k, 'luth'));
  // épaulières
  const ep = plate ? ['#bcc7cd', 'fmetal'] : style === 'cuir' ? [CUIR, 'fmat'] : style === 'maille' ? ['#98a3a9', 'fmetal'] : null;
  if (ep) for (const s of [-1, 1]) { K.add(SPH, ep[0], { m: ep[1], p: [s * 0.185 * L, 0.795, 0], s: [plate ? 0.092 : 0.07, plate ? 0.07 : 0.05, plate ? 0.095 : 0.075], r: [0, 0, -s * 0.35], lisse: 1 }); if (plate) K.add(tore(0.082, 0.01, 14, 5), LAITON, { m: 'fmetal', p: [s * 0.195 * L, 0.77, 0], r: [1.57, s * 0.35, 0] }); }
  if (tn.bois) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) K.add(ICO0, i % 2 ? '#5f8f3e' : '#87a94a', { m: 'ftissu', p: [s * (0.13 + i * 0.016), 0.82 - i * 0.015, Math.sin(i * 2.4) * 0.06], s: [0.06, 0.016, 0.035], r: [i, i * 1.7, s * 0.5], sw: 0.003 });
  corps.add(K.fait({ propre }));

  // bras
  const bras = s => {
    const g = new T.Group(); g.position.set(s * 0.178 * L, 0.775, 0);
    const k = new Kit(5); k.defaut = 'fmat';
    const leve = s < 0 ? (armeType === 'arc' ? 0.12 : 0.14) : (tn.bouclier || a.bouclier ? 0.13 : 0.06);
    const main = [s * 0.075, s < 0 ? -0.2 : -0.215, leve];
    k.add(boudin([[0, 0, 0], [s * 0.07, -0.13, -0.01], main], [0.056 * L, 0.048 * L, 0.036 * L], { n: 8, seg: 8 }), manche, { m: plate || style === 'maille' ? 'fmetal' : style === 'fourrure' ? 'fpeau' : 'fmat' });
    if (robe) k.add(boudin([[s * 0.06, -0.1, 0], [s * 0.075, -0.17, leve * 0.6], [main[0], main[1] - 0.012, leve - 0.03]], [0.05, 0.062, 0.078], { n: 5, seg: 9 }), c1, { amb: 0.5 });
    else if (!plate) k.add(boudin([[s * 0.074, -0.15, leve * 0.35], [main[0], main[1] + 0.01, leve - 0.02]], [0.048 * L, 0.043 * L], { seg: 8 }), CUIR);
    k.add(SPHb, plate ? '#98a3a9' : peau, { m: plate ? 'fmetal' : 'fpeau', p: main, s: [0.04, 0.043, 0.046], lisse: 1 });
    if (s < 0 && armeType) k.groupe(main, armeType === 'arc' ? [0, 0, 0] : armeType === 'baton' || armeType === 'racine' || armeType === 'lance' ? [0.06, 0, 0.05] : [0.5, 0, 0.32], 1 / Math.max(P.h, 0.8) * (P.h < 0.85 ? 0.9 : 1), kk => arme(kk, armeType, a.lueur || '#4fe0bd'));
    if (s > 0 && (a.bouclier ?? tn.bouclier)) k.groupe([main[0] + 0.03, main[1] + 0.03, leve + 0.05], [0, 0.35, 0], 1, kk => bouclier(kk, c1, a.bouclier || tn.bouclier));
    if (s > 0 && tn.arme2) k.groupe(main, [1.1, 0, -0.35], 1, kk => arme(kk, tn.arme2));
    if (s > 0 && tn.orbe) { k.add(ICO, a.lueur || '#ff7a4a', { m: 'lueur', p: [main[0], main[1] + 0.1, leve + 0.03], s: 0.045, eclat: 2.6 }); for (let i = 0; i < 3; i++) k.add(OCTA, a.lueur || '#ff7a4a', { m: 'lueur', p: [main[0] + Math.cos(i * 2.1) * 0.085, main[1] + 0.11 + i * 0.02, leve + 0.03 + Math.sin(i * 2.1) * 0.085], s: 0.014, eclat: 3 }); }
    g.add(k.fait({ propre })); corps.add(g); return g;
  };
  const brasD = bras(-1), brasG = bras(1);

  // tête
  const tete = new T.Group(); tete.position.set(0, 0.92, 0.005);
  const k = new Kit(9); k.defaut = 'fpeau';
  const zt = P.tete;
  k.groupe([0, 0.02, 0], [0, 0, 0], [zt, zt / Math.sqrt(P.h), zt], k => {
    const y = 0.15;
    k.add(SPH, peau, { p: [0, y - (P.museau ? 0.015 : 0), 0], s: P.museau ? [0.15, 0.135, 0.165] : [0.158, 0.172, 0.16], lisse: 1, amb: 0.7 });
    k.add(SPH, peau, { p: [0, y - 0.085, 0.045], s: [mele(0.105, 0.086, fem), 0.075, 0.095], lisse: 1, amb: 0.75 });
    if (P.museau) {
      const m = P.museau;
      k.add(boudin([[0, y - 0.01, 0.08], [0, y - 0.03, 0.2 * m + 0.02], [0, y - 0.05, 0.3 * m]], [[0.11, 0.095], [0.082, 0.068], [0.05, 0.042]], { n: 6, seg: 9 }), peau, { amb: 0.7 });
      k.add(boudin([[0, y - 0.085, 0.06], [0, y - 0.11, 0.18 * m + 0.02], [0, y - 0.1, 0.27 * m]], [[0.09, 0.05], [0.065, 0.032], [0.036, 0.022]], { n: 5, seg: 8 }), peau, { amb: 0.6 });
      for (const s of [-1, 1]) { k.add(SPHb, '#20100c', { p: [s * 0.024, y - 0.022, 0.3 * m + 0.01], s: 0.01 }); for (let i = 0; i < 3; i++) k.add(cone(0.009, 0.03, 4), OS, { p: [s * (0.055 - i * 0.008), y - 0.083, 0.15 * m + i * 0.045], r: [3.14, 0, 0] }); }
    } else {
      k.add(boudin([[0, y + 0.03, 0.15], [0, y - 0.012, 0.166 + 0.012 * (P.nez || 1)], [0, y - 0.034, 0.17 + 0.016 * (P.nez || 1)], [0, y - 0.045, 0.15]], [0.008, 0.014 * (P.nez || 1), 0.019 * (P.nez || 1), 0.012], { n: 7, seg: 7 }), peau, { amb: 0.86, lisse: 1, jit: 0 });
      k.add(boudin([[-0.036, y - 0.092, 0.142], [0, y - 0.098, 0.152], [0.036, y - 0.092, 0.142]], [0.004, 0.0085, 0.004], { n: 6, seg: 5 }), a.genre === 'f' ? '#a8433f' : '#8a4a3c', { amb: 1 });
    }
    const oy = y + 0.014, oz = P.museau ? 0.118 : 0.136, ox = P.museau ? 0.09 : 0.06;
    const iris = a.yeux || (P.yeux ? '#ffd65a' : '#2f5d53');
    for (const s of [-1, 1]) {
      k.add(SPHb, P.yeux ? iris : '#f6f1e6', { m: P.yeux ? 'lueur' : 'fpeau', p: [s * ox, oy, oz], s: [0.027, 0.031, 0.018], lisse: 1, amb: 1, eclat: P.yeux ? 1.5 : 1 });
      k.add(SPHb, P.yeux ? '#3a1508' : iris, { p: [s * ox * 0.97, oy, oz + 0.0115], s: [P.yeux ? 0.008 : 0.0165, 0.0225, 0.0095], lisse: 1, amb: 1 });
      if (!P.yeux) k.add(SPHb, '#120b09', { p: [s * ox * 0.96, oy, oz + 0.0165], s: [0.0085, 0.0125, 0.006], amb: 1 });
      k.add(SPHb, '#ffffff', { m: 'lueur', p: [s * ox * 0.96 + 0.007, oy + 0.01, oz + 0.021], s: 0.0042, amb: 1 });
      k.add(new T.SphereGeometry(1, 9, 5, 0, 6.2832, 0, 1.3), peau, { p: [s * ox, oy + 0.001, oz - 0.002], s: [0.031, 0.0345, 0.0235], r: [0.3, 0, a.genre === 'f' ? -s * 0.1 : s * 0.05], lisse: 1, amb: 0.86, jit: 0 });
      if (!P.museau) k.add(BOITE, ch, { p: [s * 0.062, oy + 0.05, oz + 0.014], s: [0.052, 0.012, 0.014], r: [0, s * 0.35, s * (a.genre === 'f' ? 0.1 : -0.08)] });
      else k.add(cone(0.026, 0.07, 5), peau, { p: [s * ox, oy + 0.045, oz], r: [-0.9, 0, -s * 0.4], amb: 0.6 });
      if (P.oreilles) { const l = P.oreilles; k.add(SPHb, peau, { p: [s * 0.158, y, 0], s: [0.022, 0.042, 0.032] }); if (l > 0.04) k.add(boudin([[s * 0.15, y - 0.01, 0.005], [s * (0.155 + l * 0.55), y + l * 0.42, -0.03], [s * (0.155 + l), y + l * 0.85, -0.055]], [[0.034, 0.016], [0.026, 0.011], [0.003, 0.003]], { n: 5, seg: 6 }), peau, { amb: 0.8 }); }
      if (P.cornes) k.add(boudin([[s * 0.075, y + 0.11, 0.09], [s * 0.13, y + 0.21, 0.05], [s * 0.19, y + 0.24, -0.07], [s * 0.2, y + 0.17, -0.17], [s * 0.17, y + 0.14, -0.2]], [0.036, 0.032, 0.026, 0.016, 0.004], { n: 14, seg: 7 }), '#4a3a35', { amb: 1.3, jit: 0.15 });
      if (P.crocs) k.add(cone(0.012, 0.045 * P.crocs, 5), OS, { p: [s * 0.036, y - 0.078, 0.148] });
      if (P.crete) for (let i = 0; i < 3; i++) k.add(cone(0.02, 0.11 * P.crete - i * 0.015, 5), peau, { p: [s * (0.1 + i * 0.02), y + 0.11 - i * 0.06, -0.09 - i * 0.02], r: [-1.1, 0, -s * 0.5], amb: 0.5 });
    }
    if (P.museau) for (let i = 0; i < 5; i++) k.add(cone(0.024, 0.1 - Math.abs(i - 1.5) * 0.014, 4), peau, { p: [0, y + 0.12 - i * i * 0.007, 0.07 - i * 0.055], r: [-0.55 - i * 0.22, 0, 0], s: [0.5, 1, 1.3], amb: 0.45 });
    // chevelure
    const H = (g, o) => k.add(g, ch, { m: 'fmat', amb: 0.55, jit: 0.13, ...o }), casque = a.casque;
    const coupe = P.museau || casque ? '' : a.capuche ? 'capuche' : a.coupe || 'court';
    const calotte = (r, th, incl, s = [1, 1, 1]) => H(new T.SphereGeometry(r, 13, 8, 0, 6.2832, 0, th), { p: [0, y + 0.006, -0.006], r: [incl, 0, 0], s });
    const meche = (P_, R_, n = 6) => H(boudin(P_, R_, { n, seg: 5 }));
    const frange = () => { for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.047; meche([[x * 0.5, y + 0.17, 0.05], [x * 1.05, y + 0.145, 0.135], [x * 1.25 + 0.012, y + 0.075 + Math.abs(i - 2.5) * -0.012, 0.155 - Math.abs(x) * 0.32]], [0.03, 0.034, 0.006]); } };
    if (coupe === 'court') { calotte(0.18, 1.72, -0.5); frange(); for (const s of [-1, 1]) meche([[s * 0.15, y + 0.08, 0.05], [s * 0.168, y, 0.045], [s * 0.158, y - 0.06, 0.04]], [0.03, 0.022, 0.006]); }
    if (coupe === 'rase') calotte(0.17, 1.5, -0.42, [1, 1.06, 1]);
    if (coupe === 'long' || coupe === 'tresse') {
      calotte(0.184, 1.78, -0.52); frange();
      if (coupe === 'long') for (let i = 0; i < 11; i++) { const an = mele(1.25, 5.03, i / 10), x = Math.sin(an), z = Math.cos(an); meche([[x * 0.15, y + 0.08, z * 0.14], [x * 0.19, y - 0.08, z * 0.18 - 0.01], [x * 0.2, y - 0.25, z * 0.19 - 0.02], [x * 0.17, y - 0.37 - (i % 3) * 0.03, z * 0.18 - 0.03]], [0.05, 0.052, 0.04, 0.005], 7); }
      else { for (let i = 0; i < 7; i++) H(ICO, { p: [0.02 * Math.sin(i * 3.1) + 0.1 + i * 0.008, y - 0.1 - i * 0.052, i < 2 ? 0.02 : 0.06 + Math.min(i, 5) * 0.012], s: [0.042 - i * 0.002, 0.038, 0.042 - i * 0.002] }); k.add(tore(0.026, 0.009, 9, 5), LAITON, { m: 'fmetal', p: [0.15, y - 0.44, 0.125], r: [1.57, 0, 0] }); }
    }
    if (coupe === 'chignon') { calotte(0.182, 1.7, -0.5); frange(); H(ICO, { p: [0, y + 0.19, -0.1], s: 0.085 }); k.add(cyl(0.006, 0.006, 0.26, 5), LAITON, { m: 'fmetal', p: [0, y + 0.2, -0.1], r: [0, 0, 1.2] }); }
    if (coupe === 'boucles') for (let i = 0; i < 34; i++) { const u = i / 33, th = Math.acos(1 - 1.35 * u), ph = i * 2.4, x = Math.sin(th) * Math.sin(ph), yy = Math.cos(th), z = Math.sin(th) * Math.cos(ph); if (z > 0.35 && yy < 0.62) continue; H(ICO, { p: [x * 0.17, y + 0.02 + yy * 0.175, z * 0.165 - 0.015], s: 0.062 + (i % 3) * 0.008, r: [i, i, i] }); }
    if (coupe === 'crete') { calotte(0.169, 1.45, -0.42, [1, 1.06, 1]); for (let i = 0; i < 9; i++) { const an = mele(0.9, -1.9, i / 8); k.add(cone(0.035, 0.17 - Math.abs(i - 3) * 0.012, 5), ch, { m: 'fmat', p: [0, y + Math.cos(an) * 0.2, Math.sin(an) * 0.2], r: [an, 0, 0], s: [0.6, 1, 1.2], amb: 0.5 }); } }
    if (coupe === 'capuche') {
      const cc = a.capeC || c2;
      k.add(new T.SphereGeometry(0.205, 14, 9, 0, 6.2832, 0, 1.95), cc, { m: 'fmat', p: [0, y + 0.004, -0.012], r: [-0.62, 0, 0], s: [1, 1.08, 1.06], amb: 0.5 });
      k.add(cone(0.075, 0.16, 7), cc, { m: 'fmat', p: [0, y + 0.13, -0.19], r: [-2, 0, 0], amb: 0.7 });
      k.add(tore(0.172, 0.021, 20, 5, 4.4), cc, { m: 'fmat', p: [0, y + 0.012, 0.082], r: [-0.2, 0, -0.63], amb: 1.1 });
      k.add(tour([[0.1, 0.02], [0.185, -0.045], [0.13, 0.075]], 12), cc, { m: 'fmat', p: [0, y - 0.15, 0], amb: 0.6 });
      for (let i = 0; i < 3; i++) meche([[(i - 1) * 0.05, y + 0.15, 0.1], [(i - 1) * 0.07, y + 0.1, 0.158], [(i - 1) * 0.08 + 0.02, y + 0.03, 0.155]], [0.022, 0.022, 0.004]);
    }
    if (casque) {
      k.add(new T.SphereGeometry(0.195, 14, 9, 0, 6.2832, 0, 1.75), casque.c || '#9aa5ab', { m: 'fmetal', p: [0, y, 0], r: [-0.25, 0, 0], lisse: 1 });
      k.add(BOITE, casque.c || '#9aa5ab', { m: 'fmetal', p: [0, y + 0.01, 0.18], s: [0.024, 0.13, 0.02] });
      if (casque.cornes) for (const s of [-1, 1]) k.add(boudin([[s * 0.17, y + 0.07, 0], [s * 0.29, y + 0.12, 0.02], [s * 0.32, y + 0.27, 0.04]], [0.036, 0.028, 0.004], { n: 8 }), '#d9ccac', { m: 'fmat' });
      if (casque.couronne) for (let i = 0; i < 9; i++) { const an = i * 0.698; k.add(cone(0.026, 0.15 + (i % 2) * 0.05, 4), '#ff6a35', { m: 'lueur', p: [Math.sin(an) * 0.19, y + 0.17, Math.cos(an) * 0.19], eclat: 2.2, bas: '#7a1b0c' }); }
      if (casque.panache) for (let i = 0; i < 7; i++) k.add(ICO, c1, { m: 'fmat', p: [0, y + 0.2 - i * i * 0.006, 0.06 - i * 0.055], s: [0.03, 0.055, 0.05], jit: 0.15 });
    }
    // barbe
    const bb = P.museau ? '' : a.barbe;
    if (bb === 'courte' || bb === 'longue' || bb === 'tressee') {
      for (let i = 0; i < 9; i++) { const x = (i - 4) / 4, l = bb === 'courte' ? 0.05 : 0.15 - Math.abs(x) * 0.05; meche([[x * 0.135, y - 0.05 + x * x * 0.05, 0.13 - x * x * 0.08], [x * 0.115, y - 0.12, 0.15 - x * x * 0.05], [x * 0.07, y - 0.13 - l, 0.15 - x * x * 0.03]], [0.03, 0.034, 0.005]); }
      for (const s of [-1, 1]) meche([[0, y - 0.068, 0.165], [s * 0.05, y - 0.075, 0.158], [s * 0.095, y - 0.105, 0.12]], [0.014, 0.02, 0.004]);
      if (bb === 'tressee') for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) H(ICO, { p: [s * 0.045, y - 0.24 - i * 0.045, 0.16], s: [0.028, 0.026, 0.026] }); k.add(tore(0.018, 0.009, 8, 5), LAITON, { m: 'fmetal', p: [s * 0.045, y - 0.4, 0.16], r: [1.57, 0, 0] }); }
    }
    if (bb === 'moustache') for (const s of [-1, 1]) meche([[0, y - 0.066, 0.166], [s * 0.05, y - 0.072, 0.16], [s * 0.105, y - 0.05, 0.128]], [0.013, 0.019, 0.003]);
    if (a.bandeau) { k.add(tore(0.168, 0.012, 20, 4), '#1c1614', { m: 'fmat', p: [0, y + 0.03, 0], r: [1.45, 0.25, 0] }); k.add(SPHb, '#1c1614', { m: 'fmat', p: [-0.06, y + 0.012, 0.145], s: [0.036, 0.042, 0.022] }); }
    if (a.masque) { k.add(new T.SphereGeometry(0.176, 12, 8, 0.35, 2.44, 0.75, 1.55), a.masque, { m: 'fmat', p: [0, y - 0.01, 0.006], amb: 0.8 }); for (const s of [-1, 1]) k.add(SPHb, '#ff7038', { m: 'lueur', p: [s * 0.06, y + 0.012, 0.166], s: [0.02, 0.013, 0.01], eclat: 2.4 }); }
    if (tn.col || a.diademe) k.add(OCTA, a.lueur || '#4fe0bd', { m: 'lueur', p: [0, y + 0.095, 0.163], s: [0.014, 0.02, 0.01], eclat: 2.2 });
  });
  tete.add(k.fait({ propre })); corps.add(tete);

  corps.scale.set(1, P.h, 1); corps.scale.multiplyScalar(1.18);
  corps.position.y = 0.02;
  return monte(G, corps, propre, { brasD, brasG, tete, haut: 1.32 * P.h * 1.18 + 0.12 });
}

/** Socle rond et poignées d'animation communes à toutes les figurines. */
function monte(G, corps, propre, u = {}) {
  G.add(corps);
  Object.assign(G.userData, { corps, propre, haut: 1.4, rayon: 0.4, ...u });
  return G;
}
function socle(G, camp, r = G.userData.rayon) {
  const k = new Kit(1);
  k.add(cyl(r * 0.94, r, 0.075, 28), '#2a2623', { p: [0, 0.0375, 0], amb: 0.6, m: 'poli' });
  k.add(tore(r * 0.955, 0.016, 32, 6), { heros: '#4fd0ae', ami: '#d9c184', ennemi: '#ff4f36', neutre: '#8b8f88' }[camp] || '#8b8f88', { p: [0, 0.07, 0], r: [1.5708, 0, 0], m: 'lueur', eclat: camp === 'neutre' ? 0.35 : 0.95, amb: 1 });
  const s = k.fait(); s.children.forEach(m => m.castShadow = false); G.add(s); G.userData.corps.position.y = 0.05; return G;
}

/* ------------------------------------------------------------ monstres */

const MONSTRES3D = {
  gobelin: () => figurine({ race: 'gobelin', genre: 'm', peau: '#7f9a4a', c1: '#6b4a2f', c2: '#7a3528', classe: 'roublard', coupe: 'rase', cheveux: '#33401f', arme: 'dague', tenue: { arme2: '', style: 'cuir' } }),
  gobelin_arc: () => figurine({ race: 'gobelin', genre: 'm', peau: '#8aa257', c1: '#5a5030', c2: '#4b5a2d', capuche: 1, cheveux: '#33401f', arme: 'arc', tenue: { style: 'cuir', carquois: 1 } }),
  nib: () => figurine({ race: 'gobelin', genre: 'm', peau: '#9ab35c', c1: '#a8632f', c2: '#c08a2e', coupe: 'crete', cheveux: '#b5502a', arme: '', tenue: { style: 'moine' } }),
  kobold: () => figurine({ race: 'kobold', peau: '#a5502f', c1: '#4a3a2c', c2: '#5e2620', arme: 'lance', tenue: { style: 'cuir' } }),
  corbeau: () => figurine({ race: 'humain', genre: 'm', peau: '#cf9468', c1: '#2f3238', c2: '#17191d', capuche: 1, cheveux: '#1d1512', barbe: 'courte', arme: 'epee', tenue: { style: 'cuir' } }),
  corbeau_arc: () => figurine({ race: 'humain', genre: 'f', peau: '#e5b18c', c1: '#3b3a40', c2: '#17191d', capuche: 1, cheveux: '#8a4a22', arme: 'arbalete', tenue: { style: 'cuir' } }),
  capitaine: () => figurine({ race: 'demiorc', genre: 'f', peau: '#7f9367', c1: '#17191d', c2: '#8e2b2f', coupe: 'tresse', cheveux: '#1d1512', arme: 'espadon', tenue: { style: 'plate' } }),
  cultiste: () => figurine({ race: 'humain', genre: 'n', peau: '#cf9468', c1: '#6e1f1c', c2: '#2a1513', capuche: 1, masque: '#d9c9a0', cheveux: '#1d1512', arme: 'sceptre', lueur: '#ff6a35', tenue: { style: 'robe' } }),
  corvane: () => figurine({ race: 'humain', genre: 'm', peau: '#e9d3c4', c1: '#7c1a1f', c2: '#1a1214', casque: { c: '#3b3a40', couronne: 1 }, barbe: 'courte', cheveux: '#e8edf0', arme: 'espadon', yeux: '#d8502a', tenue: { style: 'plate' } }),
  squelette() {
    const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(4); k.defaut = 'fmat'; const o = { amb: 0.6, jit: 0.12 };
    for (const s of [-1, 1]) { k.add(boudin([[s * 0.07, 0.48, 0], [s * 0.085, 0.3, 0.03], [s * 0.09, 0.1, 0]], [0.026, 0.02, 0.018], { n: 6, seg: 6 }), OS, o); k.add(SPHb, OS, { ...o, p: [s * 0.085, 0.3, 0.03], s: 0.03 }); k.add(BOITE, OS, { ...o, p: [s * 0.09, 0.09, 0.04], s: [0.05, 0.03, 0.12] }); }
    k.add(ICO, OS, { ...o, p: [0, 0.49, 0], s: [0.1, 0.05, 0.06] }); k.add(boudin([[0, 0.48, 0], [0, 0.65, -0.03], [0, 0.88, 0]], [0.022, 0.02, 0.018], { n: 8, seg: 5 }), OS, o);
    for (let i = 0; i < 5; i++) k.add(tore(0.115 - Math.abs(i - 2.6) * 0.014, 0.0125, 14, 5, 5.2), OS, { ...o, p: [0, 0.6 + i * 0.05, 0.0], r: [1.57, 0, -1.03 + 3.14], s: [1, 0.72, 1] });
    k.add(boudin([[-0.17, 0.84, 0], [0, 0.85, 0.02], [0.17, 0.84, 0]], [0.02, 0.016, 0.02], { n: 5, seg: 5 }), OS, o);
    k.add(nappe((u, v) => [(u - 0.5) * 0.24, 0.5 - v * 0.3 - Math.abs(Math.sin(u * 14)) * 0.05 * v, 0.075 + v * 0.02], 10, 3), '#4b5a4a', { m: 'ftissu', sw: 0.004 });
    cape(k, '#3c4a40', null, { y0: 0.84, y1: 0.3, r0: 0.14, r1: 0.24, ouv: 1.9 }); corps.add(k.fait({ propre }));
    const bras = s => { const g = new T.Group(); g.position.set(s * 0.17, 0.83, 0); const b = new Kit(2); b.defaut = 'fmat'; b.add(boudin([[0, 0, 0], [s * 0.07, -0.15, -0.01], [s * 0.07, -0.22, 0.14]], [0.02, 0.017, 0.015], { n: 6, seg: 6 }), OS, o); b.add(SPHb, OS, { ...o, p: [s * 0.07, -0.22, 0.14], s: 0.028 }); if (s < 0) b.groupe([s * 0.07, -0.22, 0.14], [0.5, 0, 0.3], 1, q => arme(q, 'epee')); else b.groupe([0.1, -0.18, 0.2], [0, 0.35, 0], 0.9, q => bouclier(q, '#5c4a38', 'umbo')); g.add(b.fait({ propre })); corps.add(g); return g; };
    const brasD = bras(-1), brasG = bras(1), tete = new T.Group(); tete.position.set(0, 0.92, 0); const h = new Kit(6); h.defaut = 'fmat';
    h.add(SPH, OS, { ...o, p: [0, 0.15, -0.01], s: [0.13, 0.135, 0.145], lisse: 1 }); h.add(BOITE, OS, { ...o, p: [0, 0.055, 0.075], s: [0.12, 0.075, 0.1] }); h.add(BOITE, '#2a221a', { p: [0, 0.048, 0.127], s: [0.095, 0.012, 0.004] });
    for (const s of [-1, 1]) { h.add(SPHb, '#17110c', { p: [s * 0.05, 0.135, 0.11], s: [0.038, 0.04, 0.03] }); h.add(SPHb, '#7dffd0', { m: 'lueur', p: [s * 0.05, 0.135, 0.132], s: 0.013, eclat: 2.6 }); }
    h.add(cone(0.017, 0.04, 3), '#17110c', { p: [0, 0.092, 0.132] }); h.add(new T.SphereGeometry(0.15, 12, 7, 0, 6.2832, 0, 1.45), '#6d7468', { m: 'fmetal', p: [0, 0.17, -0.01], r: [-0.2, 0, 0], jit: 0.2 });
    tete.add(h.fait({ propre })); corps.add(tete); corps.scale.setScalar(1.18); return monte(G, corps, propre, { brasD, brasG, tete, haut: 1.62 });
  },
  loup(alpha) {
    const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(8); k.defaut = 'fmat';
    const c = alpha ? '#c9d6dc' : '#6d6a68', f = alpha ? '#8fa3ad' : '#3f3b3a', o = { amb: 0.55, jit: 0.13 };
    k.add(boudin([[0, 0.44, -0.4], [0, 0.48, -0.15], [0, 0.5, 0.12], [0, 0.56, 0.3]], [0.1, 0.13, 0.17, 0.12], { n: 9, seg: 9 }), c, o);
    for (let i = 0; i < 16; i++) k.add(cone(0.05, 0.17, 4), i % 2 ? c : f, { ...o, p: [Math.sin(i * 2.1) * 0.09, 0.56 + (i % 4) * 0.022, 0.26 - (i / 16) * 0.5], r: [-1.9, 0, Math.sin(i * 2.1) * 0.5] });
    k.add(boudin([[0, 0.48, -0.38], [0, 0.42, -0.56], [0.05, 0.3, -0.68]], [0.045, 0.075, 0.012], { n: 6, seg: 6 }), f, o);
    for (const s of [-1, 1]) { k.add(boudin([[s * 0.09, 0.44, 0.17], [s * 0.1, 0.24, 0.15], [s * 0.1, 0.05, 0.19]], [0.062, 0.036, 0.028], { n: 6, seg: 6 }), c, o); k.add(boudin([[s * 0.09, 0.44, -0.32], [s * 0.11, 0.28, -0.4], [s * 0.11, 0.18, -0.46], [s * 0.11, 0.05, -0.39]], [0.082, 0.05, 0.03, 0.028], { n: 8, seg: 6 }), c, o); for (const z of [0.22, -0.36]) k.add(SPHb, f, { ...o, p: [s * 0.1, 0.045, z], s: [0.036, 0.026, 0.055] }); }
    corps.add(k.fait({ propre }));
    const tete = new T.Group(); tete.position.set(0, 0.6, 0.32); const h = new Kit(3); h.defaut = 'fmat';
    h.add(SPHb, c, { ...o, p: [0, 0.03, 0.05], s: [0.11, 0.1, 0.12] }); h.add(boudin([[0, 0.02, 0.1], [0, -0.01, 0.22], [0, -0.02, 0.29]], [[0.066, 0.055], [0.044, 0.036], [0.03, 0.026]], { n: 5, seg: 7 }), c, o); h.add(boudin([[0, -0.045, 0.09], [0, -0.085, 0.25]], [[0.045, 0.02], [0.022, 0.012]], { seg: 6 }), f, o); h.add(SPHb, '#17110f', { p: [0, -0.005, 0.3], s: 0.02 });
    for (const s of [-1, 1]) { h.add(cone(0.042, 0.12, 4), f, { p: [s * 0.065, 0.15, 0.0], r: [-0.15, 0, -s * 0.2] }); h.add(SPHb, alpha ? '#8fe8ff' : '#ffc94a', { m: 'lueur', p: [s * 0.05, 0.05, 0.148], s: [0.016, 0.012, 0.01], eclat: 2.2 }); for (let i = 0; i < 2; i++) h.add(cone(0.008, 0.032, 4), OS, { p: [s * 0.026, -0.052, 0.2 + i * 0.05], r: [3.14, 0, 0] }); }
    for (let i = 0; i < 9; i++) { const an = mele(1.4, 4.9, i / 8); h.add(cone(0.05, 0.16, 4), f, { ...o, p: [Math.sin(an) * 0.11, Math.sin(i * 1.3) * 0.03, Math.cos(an) * 0.08 - 0.02], r: [-1.7, 0, -Math.sin(an)] }); }
    tete.add(h.fait({ propre })); corps.add(tete); corps.scale.setScalar(alpha ? 1.5 : 1.12); return monte(G, corps, propre, { tete, haut: alpha ? 1.45 : 1.1, rayon: alpha ? 0.46 : 0.42 });
  },
  loup_blanc: () => MONSTRES3D.loup(1),
  araignee() {
    const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(8); k.defaut = 'fmat';
    k.add(ICO, '#3a2f3d', { p: [0, 0.42, -0.25], s: [0.25, 0.22, 0.3], jit: 0.15 }); k.add(ICO, '#4c3d49', { p: [0, 0.35, 0.1], s: [0.15, 0.12, 0.17] });
    for (let i = 0; i < 4; i++) k.add(OCTA, '#ff5a3a', { m: 'lueur', p: [Math.sin(i * 1.57) * 0.07, 0.62 - Math.abs(i - 1.5) * 0.02, -0.25 + Math.cos(i * 1.57) * 0.08], s: 0.024, eclat: 1.2 });
    for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) { const a = -0.75 + i * 0.52, x = Math.cos(a), z = Math.sin(a); k.add(boudin([[s * 0.1, 0.36, 0.08 - i * 0.02], [s * x * 0.3, 0.62, z * 0.32 + 0.02], [s * x * 0.5, 0.32, z * 0.52], [s * x * 0.62, 0.04, z * 0.66]], [0.03, 0.026, 0.019, 0.006], { n: 9, seg: 5 }), '#2c2230', { jit: 0.15 }); } for (let i = 0; i < 3; i++) k.add(SPHb, '#ff8a5a', { m: 'lueur', p: [s * (0.03 + i * 0.028), 0.4 - i * 0.018, 0.25 - i * 0.02], s: 0.015, eclat: 2.4 }); k.add(boudin([[s * 0.04, 0.3, 0.24], [s * 0.05, 0.22, 0.31], [s * 0.02, 0.16, 0.29]], [0.024, 0.017, 0.003], { n: 5, seg: 5 }), '#d9ccac'); }
    corps.add(k.fait({ propre })); corps.scale.setScalar(1.05); return monte(G, corps, propre, { haut: 0.95, rayon: 0.45 });
  },
  spectre(c = '#a8f0df') {
    const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(5); k.defaut = 'spectre'; const sw = (x, y) => (1 - y) * 0.05;
    k.add(nappe((u, v) => { const an = u * 6.2832, r = mele(0.1, 0.3, v) + Math.sin(an * 7 + v * 3) * 0.03 * v; return [Math.sin(an) * r, 0.95 - v * 0.8 + Math.sin(an * 5) * 0.08 * v, Math.cos(an) * r * 0.85]; }, 32, 9), c, { sw, amb: 0.25, lisse: 1 });
    for (const s of [-1, 1]) k.add(boudin([[s * 0.13, 0.88, 0], [s * 0.24, 0.72, 0.12], [s * 0.2, 0.66, 0.3]], [0.06, 0.06, 0.02], { n: 7 }), c, { sw });
    k.add(new T.SphereGeometry(0.2, 14, 10, 0, 6.2832, 0, 2), c, { p: [0, 1.08, -0.02], r: [-0.55, 0, 0], sw: 0.01, lisse: 1 });
    k.add(SPH, '#e8fff8', { m: 'fmat', p: [0, 1.06, 0.03], s: [0.12, 0.145, 0.1], lisse: 1 });
    for (const s of [-1, 1]) k.add(SPHb, '#7dffe0', { m: 'lueur', p: [s * 0.045, 1.08, 0.12], s: [0.018, 0.024, 0.012], eclat: 2.4 }); k.add(SPHb, '#0f2a28', { m: 'fmat', p: [0, 1, 0.12], s: [0.016, 0.024, 0.012] });
    corps.add(k.fait({ propre, ombre: false })); return monte(G, corps, propre, { haut: 1.55, flotte: 1 });
  },
  follet() {
    const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(5);
    k.add(ICO, '#7ddcff', { m: 'lueur', p: [0, 0.7, 0], s: [0.12, 0.15, 0.12], eclat: 2.2, bas: '#e8fbff' });
    for (let i = 0; i < 7; i++) k.add(cone(0.05, 0.28, 5), '#3f9fd8', { m: 'lueur', p: [Math.sin(i * 0.9) * 0.08, 0.84, Math.cos(i * 0.9) * 0.08], r: [Math.cos(i * 0.9) * 0.3, 0, -Math.sin(i * 0.9) * 0.3], eclat: 1.3, bas: '#d8f6ff' });
    for (const s of [-1, 1]) k.add(SPHb, '#06202e', { p: [s * 0.045, 0.72, 0.11], s: [0.018, 0.03, 0.014], m: 'fmat' });
    corps.add(k.fait({ propre })); return monte(G, corps, propre, { haut: 1.2, flotte: 1 });
  },
  troll() {
    const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(6), c = '#6f8574', f = '#55685a'; k.defaut = 'fpeau'; const o = { amb: 0.5, jit: 0.09 };
    for (const s of [-1, 1]) { k.add(boudin([[s * 0.17, 0.72, 0], [s * 0.25, 0.4, 0.08], [s * 0.24, 0.1, 0.02]], [0.17, 0.12, 0.11], { n: 6, seg: 8 }), c, o); k.add(SPHb, f, { ...o, p: [s * 0.25, 0.08, 0.1], s: [0.13, 0.075, 0.2] }); }
    k.add(boudin([[0, 0.65, 0], [0, 0.9, 0.05], [0, 1.25, -0.02], [0, 1.48, 0.06]], [[0.25, 0.2], [0.34, 0.29], [0.36, 0.25], [0.17, 0.15]], { n: 9, seg: 11 }), c, o);
    k.add(nappe((u, v) => { const an = u * 6.28; return [Math.sin(an) * (0.29 + v * 0.05), 0.76 - v * 0.34 - Math.abs(Math.sin(u * 22)) * 0.06 * v, Math.cos(an) * (0.25 + v * 0.05)]; }, 28, 3), '#5a4630', { m: 'ftissu', sw: 0.005 });
    for (let i = 0; i < 10; i++) k.add(ICO0, i % 2 ? '#5f7d3f' : '#7c9150', { m: 'fmat', p: [Math.sin(i * 2.2) * 0.26, 1.28 + Math.cos(i * 1.7) * 0.12, -0.16 - (i % 3) * 0.03], s: [0.09, 0.05, 0.08], r: [i, i, 0], jit: 0.2 });
    corps.add(k.fait({ propre }));
    const bras = s => { const g = new T.Group(); g.position.set(s * 0.34, 1.28, 0.02); const b = new Kit(2); b.defaut = 'fpeau'; b.add(boudin([[0, 0, 0], [s * 0.18, -0.35, 0.02], [s * 0.17, -0.74, 0.18]], [0.14, 0.105, 0.09], { n: 7, seg: 8 }), c, o); b.add(ICO, f, { ...o, p: [s * 0.17, -0.8, 0.2], s: 0.115 }); for (let i = 0; i < 3; i++) b.add(cone(0.022, 0.09, 4), '#d9ccac', { m: 'fmat', p: [s * 0.17 + (i - 1) * 0.05, -0.87, 0.28], r: [2.4, 0, 0] }); if (s < 0) b.groupe([s * 0.17, -0.8, 0.22], [1.0, 0, 0.35], 1, q => { q.add(boudin([[0, -0.2, 0], [0, 0.3, 0], [0.02, 0.75, 0]], [0.045, 0.07, 0.13], { n: 7, seg: 7 }), '#5a3f2a', { m: 'fmat', jit: 0.15 }); for (let i = 0; i < 6; i++) q.add(cone(0.024, 0.09, 4), '#aeb6b8', { m: 'fmetal', p: [Math.sin(i * 1.05) * 0.12, 0.6 + (i % 2) * 0.1, Math.cos(i * 1.05) * 0.12], r: [Math.cos(i * 1.05) * 1.57, 0, -Math.sin(i * 1.05) * 1.57] }); }); g.add(b.fait({ propre })); corps.add(g); return g; };
    const brasD = bras(-1), brasG = bras(1), tete = new T.Group(); tete.position.set(0, 1.42, 0.14); const h = new Kit(3); h.defaut = 'fpeau';
    h.add(SPH, c, { ...o, p: [0, 0.12, 0.05], s: [0.2, 0.18, 0.19] }); h.add(ICO, c, { ...o, p: [0, 0, 0.13], s: [0.19, 0.11, 0.14] }); h.add(boudin([[0, 0.13, 0.2], [0, 0.05, 0.36], [0, -0.05, 0.38]], [0.045, 0.06, 0.035], { n: 6 }), '#8a9a83', o);
    for (const s of [-1, 1]) { h.add(SPHb, '#ffe27a', { m: 'lueur', p: [s * 0.08, 0.15, 0.225], s: [0.022, 0.017, 0.012], eclat: 1.7 }); h.add(BOITE, f, { p: [s * 0.08, 0.195, 0.22], s: [0.11, 0.035, 0.05], r: [0, 0, s * -0.22] }); h.add(cone(0.026, 0.12, 5), OS, { m: 'fmat', p: [s * 0.1, 0.05, 0.24] }); h.add(boudin([[s * 0.18, 0.12, 0], [s * 0.34, 0.2, -0.04], [s * 0.42, 0.16, -0.06]], [[0.06, 0.03], [0.05, 0.02], [0.006, 0.006]], { n: 5 }), c, o); }
    for (let i = 0; i < 9; i++) h.add(boudin([[(i - 4) * 0.035, 0.28, 0.02], [(i - 4) * 0.055, 0.36, -0.08], [(i - 4) * 0.07, 0.2, -0.22]], [0.035, 0.03, 0.006], { n: 5, seg: 5 }), '#33452f', { m: 'fmat', jit: 0.2 });
    tete.add(h.fait({ propre })); corps.add(tete); return monte(G, corps, propre, { brasD, brasG, tete, haut: 1.95, rayon: 0.52 });
  },
  golem() {
    const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(12); k.defaut = 'fmat'; const c = '#77716c', o = { amb: 0.55, jit: 0.12 };
    const roc = (q, x, y, z, s, r = 0) => q.add(new T.DodecahedronGeometry(1, 0), c, { ...o, p: [x, y, z], s, r: [r, r * 2, r * 1.3] }), rune = (q, x, y, z, s = [0.03, 0.12, 0.02], r = 0) => q.add(BOITE, '#ff7a3a', { m: 'lueur', p: [x, y, z], s, r: [0, 0, r], eclat: 2.4 });
    for (const s of [-1, 1]) { roc(k, s * 0.2, 0.16, 0.03, [0.17, 0.14, 0.2], s); roc(k, s * 0.18, 0.42, 0, [0.14, 0.17, 0.14], s + 1); }
    roc(k, 0, 0.68, 0, [0.27, 0.17, 0.2], 0.4); roc(k, 0, 1.02, -0.02, [0.42, 0.3, 0.28], 0.2); rune(k, 0, 1.02, 0.262, [0.03, 0.24, 0.03]); rune(k, 0.07, 1.06, 0.255, [0.03, 0.13, 0.03], 0.9); rune(k, -0.07, 1.0, 0.255, [0.03, 0.13, 0.03], 0.9); corps.add(k.fait({ propre }));
    const bras = s => { const g = new T.Group(); g.position.set(s * 0.42, 1.16, 0); const b = new Kit(s + 3); b.defaut = 'fmat'; roc(b, 0, 0, 0, [0.19, 0.18, 0.19], s); roc(b, s * 0.1, -0.3, 0.03, [0.12, 0.18, 0.13], s + 2); roc(b, s * 0.1, -0.64, 0.12, [0.2, 0.2, 0.2], s + 3); rune(b, s * 0.1, -0.32, 0.165, [0.025, 0.13, 0.02], 0.3); g.add(b.fait({ propre })); corps.add(g); return g; };
    const brasD = bras(-1), brasG = bras(1), tete = new T.Group(); tete.position.set(0, 1.32, 0.08); const h = new Kit(4); h.defaut = 'fmat'; roc(h, 0, 0.08, 0, [0.16, 0.14, 0.15], 0.6); for (const s of [-1, 1]) h.add(BOITE, '#ff8a3a', { m: 'lueur', p: [s * 0.055, 0.09, 0.14], s: [0.05, 0.018, 0.02], r: [0, 0, s * -0.2], eclat: 2.8 }); tete.add(h.fait({ propre })); corps.add(tete);
    return monte(G, corps, propre, { brasD, brasG, tete, haut: 1.75, rayon: 0.54 });
  },
  ours() {
    const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(12), c = '#6b4a30', f = '#4d3421'; k.defaut = 'fmat'; const o = { amb: 0.5, jit: 0.13 };
    k.add(boudin([[0, 0.5, -0.45], [0, 0.6, -0.2], [0, 0.66, 0.12], [0, 0.6, 0.32]], [0.17, 0.27, 0.28, 0.18], { n: 9, seg: 10 }), c, o);
    for (const s of [-1, 1]) for (const z of [0.2, -0.3]) { k.add(boudin([[s * 0.17, 0.5, z], [s * 0.2, 0.25, z + 0.02], [s * 0.2, 0.08, z + 0.03]], [0.13, 0.1, 0.09], { n: 5, seg: 7 }), f, o); for (let i = 0; i < 3; i++) k.add(cone(0.014, 0.06, 4), OS, { p: [s * 0.2 + (i - 1) * 0.045, 0.04, z + 0.14], r: [1.8, 0, 0] }); }
    corps.add(k.fait({ propre })); const tete = new T.Group(); tete.position.set(0, 0.68, 0.38); const h = new Kit(3); h.defaut = 'fmat';
    h.add(ICO, c, { ...o, p: [0, 0.06, 0.06], s: [0.17, 0.155, 0.17] }); h.add(boudin([[0, 0.02, 0.15], [0, -0.01, 0.31]], [[0.09, 0.075], [0.06, 0.05]], { seg: 8 }), '#8d6a4a', o); h.add(SPHb, '#17110f', { p: [0, 0.015, 0.32], s: [0.034, 0.025, 0.02] }); for (const s of [-1, 1]) { h.add(SPHb, f, { p: [s * 0.13, 0.2, 0.02], s: [0.055, 0.055, 0.03] }); h.add(SPHb, '#7dffb0', { m: 'lueur', p: [s * 0.065, 0.1, 0.205], s: 0.015, eclat: 1.8 }); }
    tete.add(h.fait({ propre })); corps.add(tete); corps.scale.setScalar(1.1); return monte(G, corps, propre, { tete, haut: 1.3, rayon: 0.46 });
  },
  dryade: () => { const g = figurine({ race: 'elfe', genre: 'f', peau: '#8fb48a', c1: '#5a6b34', c2: '#93a83f', capeC: '#4f7a35', coupe: 'long', cheveux: '#c4632d', yeux: '#ffd65a', arme: 'racine', tenue: { style: 'robe', bois: 1 } }); const k = new Kit(2); k.defaut = 'fmat'; for (const s of [-1, 1]) { k.add(boudin([[s * 0.07, 0.3, 0], [s * 0.18, 0.46, -0.02], [s * 0.17, 0.66, 0.02], [s * 0.26, 0.8, 0]], [0.024, 0.02, 0.014, 0.003], { n: 9, seg: 5 }), '#7a5a35'); k.add(boudin([[s * 0.175, 0.5, 0], [s * 0.3, 0.56, 0.05], [s * 0.34, 0.68, 0.06]], [0.015, 0.011, 0.003], { n: 5, seg: 5 }), '#7a5a35'); } g.userData.tete.add(k.fait({ propre: g.userData.propre })); g.userData.haut += 0.5; return g; },
  vhaera: () => dragon({}),
  dragonnet: () => dragon({ petit: 1 }),
};

/* ------------------------------------------------------------ la dragonne */

function dragon({ petit, c = '#9c2f22', ventre = '#e0a765', membrane = '#c4472a', ailes = 1 } = {}) {
  const G = new T.Group(), corps = new T.Group(), propre = {}, k = new Kit(21); k.defaut = 'fpeau'; const o = { amb: 0.5, jit: 0.1 };
  const dos = [[0.95, 0.1, -1.75], [0.35, 0.12, -1.75], [-0.1, 0.32, -1.25], [0, 0.62, -0.7], [0, 0.82, -0.1], [0, 1.0, 0.42], [0, 1.45, 0.72], [0, 1.95, 0.72], [0, 2.22, 0.95]];
  const ray = [0.01, 0.07, 0.14, 0.27, 0.37, 0.34, 0.2, 0.145, 0.13], N = 44;
  const g = boudin(dos, ray.map(r => [r, r * 1.08]), { n: N, seg: 12, haut: [0, 1, 0] });
  k.add(g, c, o);
  const courbe = new T.CatmullRomCurve3(dos.map(p => V(...p)), false, 'centripetal');
  const rayon = t => { const f = t * (ray.length - 1), i = Math.min(Math.floor(f), ray.length - 2); return mele(ray[i], ray[i + 1], f - i); };
  for (let i = 3; i < N - 1; i++) {
    const t = i / N, p = courbe.getPoint(t), d = courbe.getTangent(t), r = rayon(t), n = V(0, 1, 0).addScaledVector(d, -d.y).normalize(), a = Math.atan2(n.z, n.y);
    k.add(cone(0.035 + r * 0.13, 0.1 + r * 0.55, 4), '#3f1814', { p: [p.x + n.x * r, p.y + n.y * r, p.z + n.z * r], r: [a - 0.45, 0, -n.x], s: [0.5, 1, 1], amb: 1.4 });
    if (t > 0.3) k.add(SPHb, ventre, { p: [p.x - n.x * r * 0.52, p.y - n.y * r * 0.52, p.z - n.z * r * 0.52], s: [r * 0.72, r * 0.55, 0.075 + r * 0.12], r: [a, 0, 0], amb: 0.7, jit: 0.06 });
  }
  for (const s of [-1, 1]) {
    k.add(boudin([[s * 0.24, 0.72, -0.62], [s * 0.45, 0.62, -0.42], [s * 0.43, 0.32, -0.72], [s * 0.45, 0.08, -0.56]], [0.24, 0.2, 0.1, 0.085], { n: 9, seg: 8 }), c, o);
    k.add(boudin([[s * 0.24, 0.9, 0.36], [s * 0.42, 0.62, 0.3], [s * 0.4, 0.34, 0.5], [s * 0.42, 0.08, 0.5]], [0.17, 0.14, 0.085, 0.075], { n: 9, seg: 8 }), c, o);
    for (const [x, z] of [[0.45, -0.5], [0.42, 0.56]]) for (let i = 0; i < 3; i++) { k.add(boudin([[s * x + (i - 1) * 0.05, 0.08, z], [s * x + (i - 1) * 0.1, 0.06, z + 0.14]], [0.045, 0.03], { seg: 5 }), c, o); k.add(cone(0.026, 0.11, 5), '#efe3c4', { m: 'fmat', p: [s * x + (i - 1) * 0.105, 0.045, z + 0.19], r: [1.75, 0, 0] }); }
  }
  corps.add(k.fait({ propre }));
  // tête
  const tete = new T.Group(); tete.position.set(0, 2.24, 0.98); const h = new Kit(8); h.defaut = 'fpeau';
  h.add(ICO, c, { ...o, p: [0, 0.03, 0.04], s: [0.19, 0.17, 0.22] });
  h.add(boudin([[0, 0.05, 0.1], [0, 0.02, 0.32], [0, 0.0, 0.52], [0, -0.01, 0.6]], [[0.16, 0.12], [0.115, 0.085], [0.09, 0.07], [0.05, 0.045]], { n: 8, seg: 9 }), c, o);
  const mach = new T.Group(); mach.position.set(0, -0.05, 0.1); const m = new Kit(4); m.defaut = 'fpeau';
  m.add(boudin([[0, -0.03, 0], [0, -0.06, 0.2], [0, -0.05, 0.42]], [[0.12, 0.05], [0.085, 0.036], [0.045, 0.025]], { n: 6, seg: 8 }), c, o); m.add(boudin([[0, -0.01, 0.05], [0, -0.015, 0.25], [0, 0.005, 0.36]], [[0.05, 0.012], [0.04, 0.012], [0.01, 0.004]], { n: 5, seg: 6 }), '#e0574a');
  for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { h.add(cone(0.014, 0.065 - i * 0.004, 4), '#fff3d6', { m: 'fmat', p: [s * (0.105 - i * 0.012), -0.045, 0.24 + i * 0.075], r: [3.14, 0, 0] }); if (i < 4) m.add(cone(0.012, 0.05, 4), '#fff3d6', { m: 'fmat', p: [s * (0.08 - i * 0.01), 0.0, 0.14 + i * 0.075] }); }
    h.add(SPHb, '#ffd23a', { m: 'lueur', p: [s * 0.125, 0.085, 0.17], s: [0.022, 0.032, 0.036], eclat: 2.1 }); h.add(SPHb, '#1a0a05', { p: [s * 0.142, 0.085, 0.178], s: [0.01, 0.03, 0.009] });
    h.add(boudin([[s * 0.07, 0.14, 0.26], [s * 0.14, 0.17, 0.14], [s * 0.16, 0.17, 0]], [0.02, 0.045, 0.03], { n: 5, seg: 6 }), c, { ...o, amb: 0.7 }); h.add(SPHb, '#2a0d08', { p: [s * 0.045, 0.045, 0.57], s: [0.014, 0.012, 0.016] });
    h.add(boudin([[s * 0.1, 0.13, -0.04], [s * 0.18, 0.28, -0.22], [s * 0.2, 0.33, -0.46], [s * 0.15, 0.42, -0.64]], [0.06, 0.05, 0.032, 0.004], { n: 12, seg: 7 }), '#e6d3ab', { m: 'fmat', amb: 0.4, jit: 0.14 });
    h.add(boudin([[s * 0.15, 0.02, -0.02], [s * 0.26, 0.05, -0.16], [s * 0.3, 0.02, -0.32]], [0.036, 0.026, 0.003], { n: 7, seg: 6 }), '#e6d3ab', { m: 'fmat', amb: 0.4 });
    h.add(nappe((u, v) => [s * mele(0.14, 0.3, v) * (0.8 + 0.2 * Math.sin(u * 9)), 0.05 - u * 0.16 + v * 0.02, 0.02 - v * 0.2], 6, 3), membrane, { m: 'ftissu', sw: 0.004 }); }
  mach.add(m.fait({ propre })); mach.rotation.x = 0.16; tete.add(h.fait({ propre }), mach); tete.rotation.x = 0.18; corps.add(tete);
  // ailes
  const voiles = [];
  if (ailes) for (const s of [-1, 1]) {
    const aile = new T.Group(); aile.position.set(s * 0.2, 1.12, 0.12); const w = new Kit(6 + s); w.defaut = 'fpeau';
    const coude = [s * 0.75, 0.72, -0.18], poignet = [s * 1.35, 1.25, 0.12];
    w.add(boudin([[0, 0, 0], coude, poignet], [0.1, 0.07, 0.05], { n: 10, seg: 7 }), c, o); w.add(cone(0.03, 0.16, 5), '#e6d3ab', { m: 'fmat', p: [poignet[0], poignet[1] + 0.09, 0.14] });
    const bouts = [[2.75, 1.25, -0.25], [2.55, 0.35, -0.75], [1.95, -0.25, -1.15], [1.05, -0.5, -1.25]].map(p => [s * p[0], p[1], p[2]]);
    const doigt = (b, t) => { const q = poignet.map((v, i) => mele(v, b[i], t)); q[1] += Math.sin(t * Math.PI) * 0.16; return q; };
    for (const b of bouts) w.add(boudin([0, 0.33, 0.66, 1].map(t => doigt(b, t)), [0.04, 0.03, 0.02, 0.004], { n: 8, seg: 5 }), c, o);
    const pan = (A, B) => w.add(nappe((u, v) => { const a = A(v), b = B(v), cr = Math.sin(u * Math.PI); return [mele(a[0], b[0], u) * 1, mele(a[1], b[1], u) - cr * 0.07 * v + cr * v * v * 0.06, mele(a[2], b[2], u) + cr * v ** 3 * 0.24]; }, 7, 7), membrane, { m: 'ftissu', bas: '#7a2318', lisse: 1, sw: 0 });
    for (let i = 0; i < 3; i++) pan(v => doigt(bouts[i], v), v => doigt(bouts[i + 1], v));
    pan(v => doigt(bouts[3], v), v => [mele(poignet[0], 0, v ** 0.5), mele(poignet[1], -0.35, v), mele(poignet[2], -0.75, v)]);
    aile.add(w.fait({ propre })); corps.add(aile); voiles.push(aile); aile.userData.s = s;
  }
  corps.scale.setScalar(petit ? 0.42 : 1.25);
  return monte(G, corps, propre, { tete, machoire: mach, ailes: voiles, haut: petit ? 1.2 : 3.2, rayon: petit ? 0.42 : 1.3, dragon: 1 });
}

const modele = (id, arg) => (MONSTRES3D[id] || MONSTRES3D.gobelin)(arg);
