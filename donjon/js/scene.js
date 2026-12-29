'use strict';
/* Le théâtre : rendu, ciel, brume, particules, caméra, animations, dés. */

const reduit = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const BRUIT_GLSL = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+vec2(17.1,9.7);a*=.5;}return s/.94;}
`;

const Theatre = {
  pret: false, lieu: null, minis: new Set(), anims: new Set(), qualite: 2,
  cadre: { h: 0, b: 0, d: 0, g: 0 },
  but: { x: 0, y: 0.6, z: 0, large: 13, haut: 8, yaw: 0.5, pitch: 0.62 }, cam: null, derive: 0, secousse: 0,

  init(canvas) {
    const R = this.R = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    R.toneMapping = T.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.autoClear = false;
    this.S = new T.Scene(); this.C = new T.PerspectiveCamera(30, 1, 0.3, 400);
    this.soleil = new T.DirectionalLight('#fff', 2); const L = this.soleil;
    L.castShadow = true; L.shadow.mapSize.set(2048, 2048); Object.assign(L.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 46 }); L.shadow.normalBias = 0.03; L.shadow.bias = -0.0004;
    this.hemi = new T.HemisphereLight('#fff', '#444', 1); this.S.add(L, L.target, this.hemi);
    this.lampes = Array.from({ length: 5 }, () => { const p = new T.PointLight('#fff', 0, 9, 1.8); this.S.add(p); return p; });
    this.eclair = new T.PointLight('#fff', 0, 14, 1.6); this.S.add(this.eclair);
    this.S.fog = new T.Fog('#000', 14, 70); this.monde = new T.Group(); this.S.add(this.monde);
    this.ciel = this._ciel(); this.S.add(this.ciel); this.nuees = this._nuees(); this.S.add(this.nuees);
    this._cases(); this._etincelles(); this._post(); this._des(); this._gestes(canvas);
    this.cam = { ...this.but, yaw: this.but.yaw, k: 1 }; this.horloge = new T.Clock(); this.taille();
    addEventListener('resize', () => this.taille()); this.pret = true;
    const boucle = () => { requestAnimationFrame(boucle); this.image(); }; boucle();
  },

  taille() {
    const w = innerWidth, h = innerHeight; this.W = w; this.H = h;
    const px = Math.min(devicePixelRatio || 1, [1, 1.25, 1.75][this.qualite]) * (this.qualite === 0 ? 0.8 : 1);
    this.px = px; this.R.setPixelRatio(px); this.R.setSize(w, h, false); this.comp.setPixelRatio(px); this.comp.setSize(w, h);
    this.C.aspect = w / h; this.C.updateProjectionMatrix(); this.dC.aspect = w / h; this.dC.updateProjectionMatrix();
    this.fin.uniforms.res.value.set(w * px, h * px);
  },

  /* ---------------------------------------------------------- post-traitement */
  _post() {
    const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
    this.comp = new T.EffectComposer(this.R, rt); this.comp.addPass(new T.RenderPass(this.S, this.C));
    this.bloom = new T.UnrealBloomPass(new T.Vector2(256, 256), 0.55, 0.7, 0.82); this.comp.addPass(this.bloom);
    this.fin = new T.ShaderPass(new T.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, res: { value: new T.Vector2(1, 1) }, t: U.t, foyer: { value: new T.Vector2(0.5, 0.22) }, flou: { value: 1 }, teinte: { value: new T.Color(1, 1, 1) }, ombre: { value: new T.Color(0, 0, 0) }, voile: { value: 0 }, expo: { value: 1 } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform sampler2D tDiffuse;uniform vec2 res,foyer;uniform float t,flou,voile,expo;uniform vec3 teinte,ombre;varying vec2 u;
        vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
        float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        void main(){
          float d=max(0.,abs(u.y-foyer.x)-foyer.y);float r=min(d*d*70.,5.)*flou*res.y/900.;
          vec3 c=texture2D(tDiffuse,u).rgb;
          if(r>.35){float w=1.;for(int i=0;i<12;i++){float a=float(i)*2.39996;vec2 o=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/12.)*r/res;vec3 s=texture2D(tDiffuse,u+o).rgb;c+=s;w+=1.;}c/=w;}
          c*=expo*teinte; c=aces(c*.92); c=pow(c,vec3(1./2.2));
          float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.02); c+=ombre*(1.-l)*(1.-l);
          vec2 q=u-.5; q.x*=min(1.25,res.x/res.y); c*=1.-smoothstep(.32,1.05,length(q))*.62;
          c+=(h(u*res+fract(t)*91.)-.5)*.018; c=mix(c,vec3(.035,.075,.068),voile);
          gl_FragColor=vec4(c,1.);}`, toneMapped: false }));
    this.comp.addPass(this.fin);
  },

  /* --------------------------------------------------------------------- ciel */
  _ciel() {
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { t: U.t, haut: { value: new T.Color() }, mid: { value: new T.Color() }, bas: { value: new T.Color() }, nuage: { value: new T.Color() }, astre: { value: V(0, 0.4, -1) }, cAstre: { value: new T.Color() }, rAstre: { value: 0.05 }, etoiles: { value: 1 }, nuages: { value: 0.5 }, aurore: { value: 0 } },
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 d;uniform float t,rAstre,etoiles,nuages,aurore;uniform vec3 haut,mid,bas,nuage,astre,cAstre;${BRUIT_GLSL}
        void main(){vec3 n=normalize(d);float y=n.y;vec3 c=mix(bas,mid,smoothstep(-.04,.22,y));c=mix(c,haut,smoothstep(.18,.75,y));
          vec3 a=normalize(astre);float k=dot(n,a),an=acos(clamp(k,-1.,1.));
          c+=cAstre*(.09*exp(-an*5.)+.16*exp(-an*16.));
          vec2 g=vec2(atan(n.x,n.z)*26.,asin(y)*30.);vec2 id=floor(g);float s=h21(id);vec2 o=fract(g)-.5-(vec2(h21(id+3.),h21(id+7.))-.5)*.7;
          c+=etoiles*step(.72,s)*smoothstep(.09*s,.0,length(o))*(.6+.5*sin(t*1.5+s*90.))*smoothstep(.0,.25,y)*vec3(.9,1.,1.05);
          if(rAstre>0.){float e=smoothstep(rAstre,rAstre*.965,an);vec3 u=normalize(cross(vec3(0,1,0),a));vec2 p=vec2(dot(n,u),n.y-a.y)/rAstre;float cr=fbm(p*2.3+4.)*.55+fbm(p*6.)*.2;c=mix(c,cAstre*(1.25-cr*.75),e);}
          vec2 q=n.xz/(max(y,.02)+.28);float f=fbm(q*1.5+vec2(t*.012,t*.006));f=smoothstep(.62-nuages*.34,.95,f)*smoothstep(-.02,.14,y);
          c=mix(c,nuage+cAstre*.35*exp(-an*3.5),f*.85);
          if(aurore>0.){float b=0.;for(int i=0;i<3;i++){float fi=float(i);float w=n.x*1.6+fbm(vec2(n.x*2.+fi*5.,t*.05+fi))*1.1+fi*.33-.4;b+=exp(-abs(w)*7.)*smoothstep(.05,.35,y)*smoothstep(.95,.4,y)*(.5+.5*vn(vec2(n.x*30.+fi*9.,t*.4)));}c+=aurore*b*mix(vec3(.15,.95,.65),vec3(.45,.3,.9),smoothstep(.2,.7,y));}
          gl_FragColor=vec4(c,1.);}` });
    const s = new T.Mesh(new T.SphereGeometry(1, 40, 24), m); s.frustumCulled = false; s.renderOrder = -10; return s;
  },
  /** Mer de brume dans laquelle flottent les dioramas. */
  _nuees() {
    const G = new T.Group();
    this.uNuee = { c: { value: new T.Color() }, force: { value: 1 } };
    for (const [y, a, e] of [[-1.5, 0.45, 0.13], [-2.3, 0.7, 0.09], [-3.4, 1, 0.06]]) {
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { t: U.t, a: { value: a }, e: { value: e }, ...this.uNuee },
        vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
        fragmentShader: `varying vec3 w;uniform float t,a,e,force;uniform vec3 c;${BRUIT_GLSL}void main(){float r=length(w.xz);float f=fbm(w.xz*e+vec2(t*.03,-t*.018)+a*7.);f=smoothstep(.22,.8,f+smoothstep(12.,46.,r)*.55);gl_FragColor=vec4(c*(.82+f*.32),f*a*force*smoothstep(5.,10.,r));}` });
      const p = new T.Mesh(new T.RingGeometry(3, 170, 60, 8), m); p.rotation.x = -Math.PI / 2; p.position.y = y; p.renderOrder = 2; G.add(p);
    }
    return G;
  },

  /* ------------------------------------------------------- particules (GPU) */
  /** Particules d'ambiance : neige, braises, lucioles, poussière, pluie, feuilles. */
  poussiere({ n = 200, c = '#fff', v = [0, -0.5, 0], boite = [18, 8, 16], y = 0, taille = 0.05, ondule = 0.4, clignote = 0, eclat = 1, add = 1, etire = 0 }) {
    const g = new T.BufferGeometry(), s = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) s[i] = Math.random();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('s', new T.BufferAttribute(s, 4));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, toneMapped: false,
      uniforms: { t: U.t, c: { value: new T.Color(c).multiplyScalar(eclat) }, v: { value: V(...v) }, b: { value: V(...boite) }, y: { value: y }, taille: { value: taille }, o: { value: ondule }, k: { value: clignote }, e: { value: etire }, h: this.uH },
      vertexShader: `attribute vec4 s;uniform vec3 v,b;uniform float t,taille,o,y,k,h;varying float a;
        void main(){vec3 p=mod(s.xyz*b+v*t*(.6+.8*s.w),b)-vec3(b.x*.5,0.,b.z*.5);p.y+=y;p.x+=sin(t*(.6+s.w)+s.y*40.)*o;p.z+=cos(t*(.5+s.x)+s.z*40.)*o;
          a=1.;if(k>0.)a=pow(.5+.5*sin(t*(1.+s.w*2.)*k+s.x*60.),3.);float hh=(p.y-y)/b.y;a*=smoothstep(0.,.12,hh)*smoothstep(1.,.8,hh);
          vec4 q=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=taille*(.6+.8*s.w)*h/-q.z;}`,
      fragmentShader: `uniform vec3 c;uniform float e;varying float a;void main(){vec2 p=gl_PointCoord-.5;p.x*=1.+e*9.;float d=smoothstep(.5,.05,length(p));if(d*a<.01)discard;gl_FragColor=vec4(c,d*a);}` });
    const p = new T.Points(g, m); p.frustumCulled = false; p.renderOrder = 4; return p;
  },
  /** Flammes et fumées : des bouffées qui naissent, montent et meurent à chaque foyer. */
  panache(foyers, { feu = 1, c1 = '#c9fff0', c2 = '#1f9c86', n = 26 } = {}) {
    const N = foyers.length * n, g = new T.BufferGeometry(), o = new Float32Array(N * 4), s = new Float32Array(N * 3);
    foyers.forEach((f, i) => { for (let j = 0; j < n; j++) { o.set(f, (i * n + j) * 4); s.set([Math.random(), Math.random(), Math.random()], (i * n + j) * 3); } });
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('o', new T.BufferAttribute(o, 4)); g.setAttribute('s', new T.BufferAttribute(s, 3));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: feu ? T.AdditiveBlending : T.NormalBlending, toneMapped: false, uniforms: { t: U.t, c1: { value: new T.Color(c1) }, c2: { value: new T.Color(c2) }, h: this.uH },
      vertexShader: `attribute vec4 o;attribute vec3 s;uniform float t,h;varying float l,r;void main(){float e=o.w;
        ${feu ? `l=fract(t*(.75+s.y*.6)+s.x);vec3 p=o.xyz;p.x+=(s.y-.5)*.34*e*(1.-l*.7)+sin(t*5.+s.x*30.)*.05*e*l;p.z+=(s.z-.5)*.34*e*(1.-l*.7)+cos(t*4.3+s.z*30.)*.05*e*l;p.y+=l*e*(.45+.65*s.z);float z=.36*e*(1.-l)*(.55+s.y*.7);`
        : `l=fract(t*(.05+s.y*.03)+s.x);vec3 p=o.xyz;p.y+=l*e*3.2;p.x+=l*l*e*(.9+s.y)+sin(t*.4+s.x*20.)*.12*l;p.z+=(s.z-.5)*l*e*.7;float z=e*(.22+l*1.15);`}
        r=s.y;vec4 q=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=z*h/-q.z;}`,
      fragmentShader: `uniform vec3 c1,c2;varying float l,r;void main(){float d=smoothstep(.5,${feu ? '.0' : '.1'},length(gl_PointCoord-.5));${feu ? 'vec3 c=mix(c1*1.35,c2*1.5,smoothstep(.05,.65,l));gl_FragColor=vec4(c,d*(1.-l)*.62);' : 'gl_FragColor=vec4(mix(c1,c2,l),d*.17*smoothstep(0.,.15,l)*(1.-l));'}}` });
    const p = new T.Points(g, m); p.frustumCulled = false; p.renderOrder = feu ? 5 : 3; return p;
  },
  uH: { value: 800 },

  /** Étincelles calculées à la volée pour les coups et les sorts. */
  _etincelles() {
    const n = this.nE = 500, g = new T.BufferGeometry(); this.E = Array.from({ length: n }, () => ({ v: 0 })); this.iE = 0;
    this.eP = new Float32Array(n * 3).fill(-99); this.eC = new Float32Array(n * 4);
    g.setAttribute('position', new T.BufferAttribute(this.eP, 3)); g.setAttribute('c', new T.BufferAttribute(this.eC, 4));
    this.etinc = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, uniforms: { h: this.uH },
      vertexShader: 'attribute vec4 c;uniform float h;varying vec4 k;void main(){k=c;vec4 q=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*q;gl_PointSize=(.05+.1*c.a)*h/-q.z;}',
      fragmentShader: 'varying vec4 k;void main(){float d=smoothstep(.5,.0,length(gl_PointCoord-.5));gl_FragColor=vec4(k.rgb*1.6,d*k.a);}' }));
    this.etinc.frustumCulled = false; this.etinc.renderOrder = 6; this.S.add(this.etinc);
  },
  gerbe(p, c, n = 30, { v = 2.4, g = -5, vie = 0.8, haut = 1.2, cone: co = 1 } = {}) {
    const k = new T.Color(c);
    for (let i = 0; i < n; i++) { const e = this.E[this.iE++ % this.nE], a = Math.random() * 6.28, r = Math.random() ** 0.5 * v * co; Object.assign(e, { x: p.x, y: p.y, z: p.z, dx: Math.cos(a) * r, dy: Math.random() * v * haut, dz: Math.sin(a) * r, g, v: vie * (0.5 + Math.random() * 0.7), m: vie, c: k }); }
  },
  _majE(dt) {
    for (let i = 0; i < this.nE; i++) { const e = this.E[i]; if (e.v <= 0) { if (this.eC[i * 4 + 3]) { this.eC[i * 4 + 3] = 0; } continue; } e.v -= dt; e.dy += e.g * dt; e.x += e.dx * dt; e.y += e.dy * dt; e.z += e.dz * dt; if (e.y < 0.04 && e.g < 0) { e.y = 0.04; e.dy *= -0.4; e.dx *= 0.7; e.dz *= 0.7; } this.eP.set([e.x, e.y, e.z], i * 3); this.eC.set([e.c.r, e.c.g, e.c.b, borne(e.v / e.m, 0, 1)], i * 4); }
    this.etinc.geometry.attributes.position.needsUpdate = true; this.etinc.geometry.attributes.c.needsUpdate = true;
  },

  /* ------------------------------------------------------- cases de combat */
  _cases() {
    const g = new T.PlaneGeometry(0.94, 0.94); g.rotateX(-Math.PI / 2);
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { t: U.t },
      vertexShader: 'attribute vec4 teinte;varying vec4 c;varying vec2 u;void main(){u=uv;c=teinte;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec4 c;varying vec2 u;uniform float t;void main(){vec2 q=abs(u-.5);float r=length(max(q-.36,0.))-.09;float b=smoothstep(.03,.0,abs(r+.015));float f=smoothstep(.02,-.02,r);gl_FragColor=vec4(c.rgb*(1.+b*.6),(f*.3+b*.85)*c.a*(.88+.12*sin(t*3.)));}' });
    const n = 160, i = this.dalles = new T.InstancedMesh(g, m, n); this.dT = new Float32Array(n * 4); g.setAttribute('teinte', new T.InstancedBufferAttribute(this.dT, 4)); i.count = 0; i.frustumCulled = false; i.renderOrder = 1; this.S.add(i);
  },
  /** liste : [{x, y, c, a}] en coordonnées de grille */
  cases(liste) {
    const M = new T.Matrix4(), c = new T.Color(); this.dalles.count = Math.min(160, liste.length);
    liste.slice(0, 160).forEach((q, i) => { const p = this.lieu.monde(q.x, q.y); M.makeTranslation(p.x, p.y + 0.045, p.z); this.dalles.setMatrixAt(i, M); c.set(q.c); this.dT.set([c.r, c.g, c.b, q.a ?? 0.8], i * 4); });
    this.dalles.instanceMatrix.needsUpdate = true; this.dalles.geometry.attributes.teinte.needsUpdate = true;
  },

  /* ------------------------------------------------------------- caméra */
  _gestes(cv) {
    const pts = new Map(); let dep = 0, ecart = 0;
    cv.addEventListener('pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); dep = 0; cv.setPointerCapture?.(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; dep += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 1) { if (dep > 6) { this.but.yaw -= dx * 0.0065; this.but.pitch = borne(this.but.pitch + dy * 0.004, 0.12, 1.35); this._borneYaw(); this.derive = -6; } }
      else { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (ecart) this.zoom = borne((this.zoom || 1) * ecart / d, 0.45, 1.5); ecart = d; }
    });
    const fin = e => { const seul = pts.size === 1; pts.delete(e.pointerId); ecart = 0; if (seul && dep < 8 && e.type === 'pointerup') this.surClic?.(e.clientX, e.clientY); };
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom = borne((this.zoom || 1) * Math.exp(e.deltaY * 0.0011), 0.45, 1.5); }, { passive: false });
  },
  _borneYaw() { const y = this.lieu?.yaw; if (y && !this.libre) this.but.yaw = borne(this.but.yaw, y[0], y[1]); },
  /** Cadre une portion du décor : centre, largeur et hauteur utiles, angle. */
  vise(o, sec) { Object.assign(this.but, { voile: null }, o); this.zoom = 1; this._borneYaw(); if (sec) this.cam = { ...this.but }; },
  _camera(dt) {
    const b = this.but, c = this.cam, k = 1 - Math.exp(-dt * 3.2), W = this.W, H = this.H, m = this.cadre;
    for (const q of ['x', 'y', 'z', 'large', 'haut', 'yaw', 'pitch']) c[q] = mele(c[q], b[q], k);
    c.zoom = mele(c.zoom || 1, this.zoom || 1, k);
    for (const q of ['h', 'b', 'd', 'g']) { m['_' + q] = mele(m['_' + q] ?? m[q], m[q], 1 - Math.exp(-dt * 6)); }
    const vw = Math.max(120, W - m._d - m._g), vh = Math.max(120, H - m._h - m._b), tan = Math.tan(this.C.fov * Math.PI / 360);
    const dist = Math.max(c.large / 2 / (tan * this.C.aspect * vw / W), c.haut / 2 / (tan * vh / H)) * c.zoom;
    this.derive += dt; const s = reduit ? 0 : borne(this.derive / 4, 0, 1), yaw = c.yaw + Math.sin(U.t.value * 0.16) * 0.045 * s, p = c.pitch + Math.sin(U.t.value * 0.11) * 0.012 * s;
    const X = this.C.position.set(c.x + Math.sin(yaw) * Math.cos(p) * dist, c.y + Math.sin(p) * dist, c.z + Math.cos(yaw) * Math.cos(p) * dist);
    if (this.secousse > 0.001 && !reduit) { X.x += (Math.random() - 0.5) * this.secousse; X.y += (Math.random() - 0.5) * this.secousse; this.secousse *= Math.exp(-dt * 7); }
    this.C.lookAt(c.x, c.y, c.z); this.C.setViewOffset(W, H, (m._d - m._g) / 2, (m._b - m._h) / 2, W, H);
    this.uH.value = H * this.px / (2 * tan); this.fin.uniforms.foyer.value.set(1 - (m._h + vh / 2) / H, 0.2 * vh / H + 0.04);
    const w = U.voile.value, vo = b.voile; if (vo) { w.x = vo[0]; w.y = vo[1]; U.sol.value = vo[2] || 0; } w.z = dist; w.w = mele(w.w, vo ? 1 : 0, k);
    const f = this.S.fog; f.near = dist + 5; f.far = dist + (this.lieu?.def.portee || 60);
  },
  ecran(v) { const p = v.clone().project(this.C); return { x: (p.x * 0.5 + 0.5) * this.W, y: (-p.y * 0.5 + 0.5) * this.H, devant: p.z < 1 }; },
  rayon(x, y) { const r = this.ray ||= new T.Raycaster(); r.setFromCamera(new T.Vector2(x / this.W * 2 - 1, 1 - y / this.H * 2), this.C); return r; },
  /** Case de la grille sous le doigt. Les figurines comptent comme leur case. */
  caseSous(x, y) {
    const r = this.rayon(x, y); let bout = null;
    for (const m of this.minis) { if (!m.visible || m.userData.gx == null) continue; const h = r.intersectObject(m, true)[0]; if (h && (!bout || h.distance < bout.d)) bout = { d: h.distance, x: m.userData.gx, y: m.userData.gy }; }
    if (bout) return bout; const p = r.ray.intersectPlane(new T.Plane(V(0, 1, 0), -0.05), V()); if (!p) return null; return this.lieu.grille(p.x, p.z);
  },

  /* --------------------------------------------------------- changement de lieu */
  installe(id, etat) {
    if (this.lieu) { this.monde.remove(this.lieu.G); this.lieu.jette(); }
    for (const m of [...this.minis]) this.retire(m);
    this.cases([]); const L = this.lieu = new Lieu(id, etat, this); this.monde.add(L.G); this.ambiance(L.def.ciel); this.libre = false; return L;
  },
  ambiance(c) {
    const u = this.ciel.material.uniforms;
    u.haut.value.set(c.haut); u.mid.value.set(c.mid); u.bas.value.set(c.bas); u.nuage.value.set(c.nuage || c.mid); u.nuages.value = c.nuages ?? 0.5; u.etoiles.value = c.etoiles ?? 0; u.aurore.value = c.aurore || 0;
    u.astre.value.set(...(c.astre || [0.3, 0.35, -1])); u.cAstre.value.set(c.cAstre || '#fff').multiplyScalar(c.fAstre ?? 1); u.rAstre.value = c.rAstre ?? 0.05;
    this.S.fog.color.set(c.brume || c.bas); this.uNuee.c.value.set(c.mer || c.brume || c.bas); this.uNuee.force.value = c.fMer ?? 1; this.nuees.visible = (c.fMer ?? 1) > 0;
    this.soleil.position.set(...c.dir).normalize().multiplyScalar(24); this.soleil.color.set(c.jour); this.soleil.intensity = c.force;
    this.hemi.color.set(c.hemi[0]); this.hemi.groundColor.set(c.hemi[1]); this.hemi.intensity = c.hemi[2];
    U.rim.value.set(c.rim || '#7fd8c8').multiplyScalar(c.fRim ?? 0.55); U.vent.value = c.vent ?? 1;
    this.fin.uniforms.teinte.value.set(c.teinte || '#ffffff'); this.fin.uniforms.ombre.value.set(c.ombre || '#000000'); this.fin.uniforms.expo.value = c.expo ?? 1; this.bloom.strength = c.bloom ?? 0.55;
    const e = new T.Scene(), S = new T.Mesh(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({ side: T.BackSide, vertexColors: true })), P = S.geometry.attributes.position, C = new Float32Array(P.count * 3), a = new T.Color(c.haut), b = new T.Color(c.bas), g = new T.Color(c.hemi[1]), q = new T.Color();
    for (let i = 0; i < P.count; i++) { const y = P.getY(i) / 20; q.copy(y > 0 ? b : g).lerp(a, borne(y * 1.6, 0, 1)); C.set([q.r, q.g, q.b], i * 3); } S.geometry.setAttribute('color', new T.BufferAttribute(C, 3)); e.add(S);
    const l = new T.Mesh(BOITE, new T.MeshBasicMaterial({ color: new T.Color(c.jour).multiplyScalar(c.force * 2.5) })); l.position.copy(this.soleil.position).multiplyScalar(0.6); l.scale.setScalar(5); e.add(l);
    this.pm ||= new T.PMREMGenerator(this.R); this.envRT?.dispose(); this.envRT = this.pm.fromScene(e, 0.035); this.S.environment = this.envRT.texture; this.S.environmentIntensity = c.env ?? 0.5; this.dS.environment = this.envRT.texture;
  },
  async fondu(vers, ms = 500) { const u = this.fin.uniforms.voile, a = u.value; if (reduit) ms = 120; await this.anime(ms, t => { u.value = mele(a, vers, t); }); },

  /* ------------------------------------------------------- figurines */
  anime(ms, fn) { return new Promise(r => { const a = { t: 0, ms: Math.max(1, ms / (this.vitesse || 1)), fn, r }; this.anims.add(a); }); },
  pose(m, gx, gy, camp = 'neutre', cap) {
    if (camp && !m.userData.pose) { socle(m, camp); m.userData.pose = 1; }
    const p = this.lieu.monde(gx, gy); m.position.copy(p); Object.assign(m.userData, { gx, gy, phase: Math.random() * 6 }); if (cap != null) m.rotation.y = cap;
    this.S.add(m); this.minis.add(m); return m;
  },
  retire(m) { this.S.remove(m); this.minis.delete(m); m.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); for (const k in m.userData.propre || {}) m.userData.propre[k].dispose(); },
  regarde(m, x, z, ms = 220) { const a = m.rotation.y; let d = Math.atan2(x - m.position.x, z - m.position.z) - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return this.anime(ms, t => { m.rotation.y = a + d * doux(t); }); },
  /** La figurine avance par petits bonds, comme déplacée à la main sur une table. */
  async saute(m, chemin, ms = 190) {
    for (const [gx, gy] of chemin) {
      const a = m.position.clone(), b = this.lieu.monde(gx, gy); this.regarde(m, b.x, b.z, 110); Son?.pas();
      const c = m.userData.corps;
      await this.anime(ms * (reduit ? 0.5 : 1), t => { m.position.lerpVectors(a, b, t); m.position.y = mele(a.y, b.y, t) + Math.sin(t * Math.PI) * 0.2; c.rotation.x = Math.sin(t * Math.PI) * 0.12; });
      c.rotation.x = 0; Object.assign(m.userData, { gx, gy });
    }
  },
  async frappe(m, cible, distance) {
    await this.regarde(m, cible.x, cible.z, 130); const a = m.position.clone(), d = cible.clone().sub(a).setY(0).normalize(), u = m.userData, b = u.brasD, c = u.corps;
    await this.anime(150, t => { if (b) b.rotation.x = -doux(t) * (distance ? 1.25 : 2.1); c.rotation.x = -0.14 * t; });
    const p = this.anime(130, t => { if (b) b.rotation.x = mele(distance ? -1.25 : -2.1, distance ? -1.45 : 0.75, t); c.rotation.x = mele(-0.14, distance ? 0.02 : 0.26, t); if (!distance) m.position.copy(a).addScaledVector(d, 0.38 * t); });
    await p; this.anime(280, t => { const s = doux(t); if (b) b.rotation.x = mele(distance ? -1.45 : 0.75, 0, s); c.rotation.x = mele(distance ? 0.02 : 0.26, 0, s); if (!distance) m.position.copy(a).addScaledVector(d, 0.38 * (1 - s)); });
  },
  async incante(m, c = '#4fe0bd') {
    const u = m.userData; for (let i = 0; i < 3; i++) setTimeout(() => this.gerbe(m.position.clone().setY(m.position.y + u.haut * 0.6), c, 10, { v: 0.9, g: 1.5, vie: 0.7 }), i * 90);
    await this.anime(260, t => { for (const b of [u.brasD, u.brasG]) if (b) b.rotation.x = -doux(t) * 1.9; u.corps.position.y = 0.05 + doux(t) * 0.09; });
    this.anime(420, t => { const s = 1 - doux(t); for (const b of [u.brasD, u.brasG]) if (b) b.rotation.x = -s * 1.9; u.corps.position.y = 0.05 + s * 0.09; });
  },
  flash(m, c, f = 1.1, ms = 260) { const P = Object.values(m.userData.propre || {}).filter(x => x.emissive), k = new T.Color(c); return this.anime(ms, t => { for (const q of P) { q.emissive.copy(k); q.emissiveIntensity = f * (1 - t); } if (t >= 1 && m.userData.propre.spectre) { m.userData.propre.spectre.emissive.set('#2f8f86'); m.userData.propre.spectre.emissiveIntensity = 0.6; } }); },
  async touche(m, c = '#ff3018', fort) {
    const u = m.userData.corps, p = m.position.clone(); this.gerbe(V(p.x, p.y + m.userData.haut * 0.55, p.z), c, fort ? 44 : 20, { v: fort ? 3.4 : 2.4 }); if (fort) this.secousse = 0.28; this.flash(m, c, fort ? 1.8 : 1.1);
    await this.anime(250, t => { const s = Math.sin(t * 22) * (1 - t); u.position.x = s * 0.07; u.rotation.z = s * 0.12; }); u.position.x = 0; u.rotation.z = 0;
  },
  async tombe(m, garde) {
    const c = m.userData.corps; this.gerbe(m.position.clone().setY(m.position.y + 0.3), '#d8cdb8', 22, { v: 1.8 }); const s = Math.random() < 0.5 ? 1 : -1;
    await this.anime(420, t => { const e = t * t; c.rotation.z = s * e * 1.45; c.position.y = 0.05 + Math.sin(t * Math.PI) * 0.12 + e * 0.12; }); Son?.chute(); this.secousse = Math.max(this.secousse, 0.06);
    if (garde) return; await this.anime(650, t => { m.scale.setScalar(1 - doux(t) * 0.999); m.position.y -= 0.004; }); this.retire(m);
  },
  async releve(m) { const c = m.userData.corps, a = c.rotation.z; await this.anime(420, t => { c.rotation.z = a * (1 - doux(t)); c.position.y = mele(0.17, 0.05, t); }); },
  async apparait(m) { m.scale.setScalar(0.001); const p = m.position.clone(); await this.anime(380, t => { const e = 1 - (1 - t) ** 3; m.scale.setScalar(Math.max(0.001, e)); m.position.y = p.y + (1 - e) * 1.6; }); m.position.copy(p); this.gerbe(p, '#d8cdb8', 12, { v: 1.4 }); Son?.pas(1); },

  _vie(dt) {
    const t = U.t.value;
    for (const m of this.minis) {
      const u = m.userData, f = u.phase || 0; if (u.mort) continue;
      if (u.flotte) u.corps.position.y = 0.09 + Math.sin(t * 1.7 + f) * 0.07;
      if (!reduit) { u.corps.scale.y = (u.eY ||= u.corps.scale.y) * (1 + Math.sin(t * 1.9 + f) * 0.008); if (u.tete) { u.tete.rotation.y = Math.sin(t * 0.5 + f) * 0.17 * Math.max(0, Math.sin(t * 0.21 + f * 2)); } }
      if (u.dragon) { const v = u.vol ? 5.5 : 1.1, a = u.vol ? 0.62 : 0.09; u.ailes.forEach(w => { w.rotation.z = -w.userData.s * (Math.sin(t * v + f) * a + (u.vol ? 0.1 : -0.12)); w.rotation.y = w.userData.s * Math.cos(t * v + f) * a * 0.3; }); u.machoire.rotation.x = (u.gueule || 0) * 0.62 + 0.14 + Math.sin(t * 1.3) * 0.04; }
    }
  },

  /* ------------------------------------------------------- effets de sorts */
  centre(m, k = 0.55) { return V(m.position.x, m.position.y + m.userData.haut * k, m.position.z); },
  lampe(p, c, f = 30, ms = 350) { this.eclair.position.copy(p); this.eclair.color.set(c); return this.anime(ms, t => { this.eclair.intensity = f * (1 - t) ** 2; }); },
  lueur(geo, c, o = 1) { return new T.Mesh(geo, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1.8), transparent: true, opacity: o, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false })); },
  async projectile(a, b, c, { taille = 0.12, ms = 320, arc = 0.4, fleche } = {}) {
    const m = fleche ? new Kit(1).add(cyl(0.012, 0.012, 0.6, 5), '#caa67a', { r: [1.57, 0, 0] }).add(cone(0.03, 0.1, 4), ACIER, { p: [0, 0, 0.34], r: [1.57, 0, 0] }).fait() : this.lueur(ICO, c, 0.95);
    if (!fleche) m.scale.setScalar(taille); this.S.add(m); const d = a.distanceTo(b), p = V(), q = V(), P = t => p.lerpVectors(a, b, t).setY(mele(a.y, b.y, t) + Math.sin(t * Math.PI) * arc * d * 0.12);
    await this.anime(ms * borne(d / 5, 0.5, 1.4), t => { P(t); m.position.copy(p); if (fleche) { q.copy(p); P(Math.min(1, t + 0.04)); if (p.distanceTo(q) > 1e-4) m.lookAt(p); } else this.gerbe(m.position, c, 2, { v: 0.4, g: 0, vie: 0.35 }); });
    this.S.remove(m);
  },
  async onde(p, c, r = 1.5, ms = 520) {
    const s = this.lueur(SPH, c, 0.55), a = this.lueur(new T.RingGeometry(0.86, 1, 48), c, 0.9); a.rotation.x = -Math.PI / 2; s.position.copy(p); a.position.set(p.x, 0.1 + (this.lieu?.h(p.x, p.z) || 0), p.z); this.S.add(s, a); this.lampe(p, c, 60, ms); this.gerbe(p, c, 60, { v: 2 + r * 1.3, vie: 0.9 }); this.secousse = Math.max(this.secousse, 0.16);
    await this.anime(ms, t => { const e = 1 - (1 - t) ** 3; s.scale.setScalar(0.05 + r * e * 0.85); s.material.opacity = 0.5 * (1 - t) ** 1.5; a.scale.setScalar(0.05 + r * e * 1.1); a.material.opacity = 1 - t; }); this.S.remove(s, a);
  },
  async foudre(a, b, c = '#bfe9ff') {
    for (let k = 0; k < 3; k++) { const n = 9, P = Array.from({ length: n + 1 }, (_, i) => { const p = a.clone().lerp(b, i / n), e = Math.sin(i / n * Math.PI) * 0.35; return [p.x + (Math.random() - 0.5) * e, p.y + (Math.random() - 0.5) * e, p.z + (Math.random() - 0.5) * e]; }), m = this.lueur(boudin(P, P.map(() => 0.022), { seg: 5 }), c, 1); this.S.add(m); this.lampe(b, c, 40, 90); await this.anime(75, t => { m.material.opacity = 1 - t * 0.5; }); this.S.remove(m); m.geometry.dispose(); }
  },
  async taillade(m, c = '#ffffff') {
    const p = this.centre(m, 0.6), s = Math.random() < 0.5 ? 1 : -1, g = nappe((u, v) => { const a = (u - 0.5) * 2.3, r = 0.5 + v * 0.2 * Math.sin(u * Math.PI); return [Math.sin(a) * r, Math.cos(a) * r - 0.35, 0]; }, 16, 1), q = this.lueur(g, c, 0.9);
    q.position.copy(p); q.quaternion.copy(this.C.quaternion); q.rotateZ(s * 0.9); q.translateZ(0.5); this.S.add(q); await this.anime(190, t => { q.rotateZ(-s * 0.05); q.material.opacity = 0.95 * (1 - t); q.scale.setScalar(0.85 + t * 0.4); }); this.S.remove(q);
  },
  async benit(m, c = '#ffe9a8') {
    const p = m.position, a = this.lueur(new T.CylinderGeometry(0.42, 0.42, 1.8, 24, 1, true), c, 0.35); a.position.set(p.x, p.y + 0.9, p.z); this.S.add(a); this.lampe(this.centre(m), c, 18, 700);
    for (let i = 0; i < 5; i++) setTimeout(() => this.gerbe(V(p.x, p.y + 0.15, p.z), c, 9, { v: 0.55, g: 1.6, vie: 1 }), i * 90); await this.anime(700, t => { a.material.opacity = 0.35 * Math.sin(t * Math.PI); a.rotation.y = t * 2; a.scale.set(1 - t * 0.2, 1, 1 - t * 0.2); }); this.S.remove(a);
  },
  async souffle(a, b, c = '#ff6a2a', ms = 900) {
    const d = b.clone().sub(a); this.lampe(b, c, 90, ms + 300); this.secousse = 0.3; let n = 0;
    await this.anime(ms, () => { if (n++ > 60) return; for (let i = 0; i < 9; i++) { const e = this.E[this.iE++ % this.nE], l = 2 + Math.random() * 1.6, s = 0.34; Object.assign(e, { x: a.x, y: a.y, z: a.z, dx: d.x * l + (Math.random() - 0.5) * s * d.length() * l, dy: d.y * l + Math.random() * 0.8, dz: d.z * l + (Math.random() - 0.5) * s * d.length() * l, g: 0.6, v: 0.55, m: 0.55, c: new T.Color(Math.random() < 0.4 ? '#ffd28a' : c) }); } });
  },

  /* ------------------------------------------------------------- le d20 */
  _des() {
    this.dS = new T.Scene(); this.dC = new T.PerspectiveCamera(26, 1, 0.1, 50); this.dC.position.z = 9; const l = new T.DirectionalLight('#fff3dc', 3.4); l.position.set(-3, 5, 6); this.dS.add(l, new T.HemisphereLight('#cfeee6', '#3a1c14', 1.5));
    const N = 1280, S = N / 5, cv = document.createElement('canvas'); cv.width = N; cv.height = S * 4; this.dCv = cv; const tx = this.dTx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8;
    const g = new T.IcosahedronGeometry(1, 0), P = g.attributes.position, uv = new Float32Array(120); this.faces = [];
    for (let i = 0; i < 20; i++) { const [a, b, c] = [0, 1, 2].map(k => V().fromBufferAttribute(P, i * 3 + k)); this.faces.push({ n: a.clone().add(b).add(c).normalize(), haut: a.clone().sub(b.clone().add(c).multiplyScalar(0.5)).normalize() }); const x = i % 5, y = 3 - Math.floor(i / 5); [[0.5, 0.96], [0.04, 0.163], [0.96, 0.163]].forEach(([u, v], k) => uv.set([(x + u) / 5, (y + v) / 4], (i * 3 + k) * 2)); }
    const num = Array(20); let k = 20; for (let i = 0; i < 20; i++) if (num[i] == null) { const j = this.faces.findIndex(f => f.n.dot(this.faces[i].n) < -0.99); num[i] = k; num[j] = 21 - k; k--; } this.num = num;
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.computeVertexNormals();
    this.d20m = new T.Mesh(g, new T.MeshPhysicalMaterial({ map: tx, roughness: 0.28, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.18, envMapIntensity: 0.9 }));
    this.d20m.add(new T.LineSegments(new T.EdgesGeometry(g), new T.LineBasicMaterial({ color: '#e9cf98' }))); this.dG = new T.Group(); this.dG.visible = false; this.dG.add(this.d20m); this.dS.add(this.dG); this.peintDe('#9c2a20', '#fff2d8');
    document.fonts?.load?.('700 90px "Grenze Gotisch"').then(() => this.peintDe()).catch(() => {});
  },
  peintDe(fond = this._dF, encre = this._dE) {
    this._dF = fond; this._dE = encre; const x = this.dCv.getContext('2d'), S = 256, k = new T.Color(fond), css = m => '#' + k.clone().multiplyScalar(m).getHexString();
    for (let i = 0; i < 20; i++) { const X = (i % 5) * S, Y = Math.floor(i / 5) * S, g = x.createRadialGradient(X + S / 2, Y + S * 0.56, 10, X + S / 2, Y + S * 0.56, S * 0.62); g.addColorStop(0, css(1.35)); g.addColorStop(1, css(0.55)); x.fillStyle = g; x.fillRect(X, Y, S, S); for (let j = 0; j < 26; j++) { x.fillStyle = `rgba(255,240,210,${Math.random() * 0.07})`; x.beginPath(); x.arc(X + Math.random() * S, Y + Math.random() * S, 2 + Math.random() * 16, 0, 7); x.fill(); }
      x.fillStyle = encre; x.font = '700 92px "Grenze Gotisch", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; const n = this.num[i]; x.fillText(n, X + S / 2, Y + S * 0.585); if (n === 6 || n === 9) x.fillRect(X + S / 2 - 20, Y + S * 0.585 + 40, 40, 6); }
    this.dTx.needsUpdate = true;
  },
  /** Fait rouler le dé et l'arrête sur v. o : {x, y} position à l'écran, taille, rapide */
  async roule(v, { x = this.W / 2, y = this.H / 2, taille = 1, rapide } = {}) {
    const i = this.num.indexOf(v), f = this.faces[i], M = new T.Matrix4().makeBasis(V().crossVectors(f.haut, f.n), f.haut, f.n), qf = new T.Quaternion().setFromRotationMatrix(M).invert(), t0 = Math.tan(13 * Math.PI / 180) * 9, X = (x / this.W * 2 - 1) * t0 * this.dC.aspect, Y = (1 - y / this.H * 2) * t0;
    const G = this.dG, D = this.d20m, ax = V(Math.random() - 0.5, 1 + Math.random(), Math.random() - 0.5).normalize(), ax2 = V(1, Math.random() - 0.5, 0).normalize(), q = new T.Quaternion(), q2 = new T.Quaternion(), s = 0.62 * taille * Math.min(1, this.dC.aspect * 1.15); G.visible = true; G.scale.setScalar(s);
    const ms = reduit ? 250 : rapide ? 620 : 1500, X0 = X - 2.2 * t0 * (rapide ? 0.5 : 0.9); let coup = 0;
    await this.anime(ms, t => { const e = 1 - (1 - t) ** 3; q.setFromAxisAngle(ax, (1 - e) * (rapide ? 9 : 21)); q2.setFromAxisAngle(ax2, (1 - e) * -(rapide ? 7 : 17)); D.quaternion.copy(q2).multiply(q).multiply(qf); const b = Math.abs(Math.cos(Math.min(1, t * 1.25) * Math.PI * 2.5)) * (1 - Math.min(1, t * 1.25)) ** 1.4; G.position.set(mele(X0, X, e), Y + b * 1.9, 0); if (t * 1.25 > 0.2 + coup * 0.4 && coup < 3) { coup++; Son?.de(1 - coup * 0.25); } });
    D.quaternion.copy(qf); G.position.set(X, Y, 0); await this.anime(200, t => { G.scale.setScalar(s * (1 + Math.sin(t * Math.PI) * 0.12)); });
  },
  cacheDe() { if (!this.dG.visible) return; const s = this.dG.scale.x; this.anime(180, t => { this.dG.scale.setScalar(s * (1 - t) + 0.0001); if (t >= 1) this.dG.visible = false; }); },

  /* ----------------------------------------- portraits pris sur la figurine */
  portrait(mini) {
    const taille = 160;
    const S = this.pS ||= (() => { const s = new T.Scene(), l = new T.DirectionalLight('#ffe6c4', 3.2); l.position.set(-2, 3, 4); const r = new T.DirectionalLight('#58d6bd', 2.2); r.position.set(3, 2, -3); s.add(l, r, new T.HemisphereLight('#bfe0d8', '#5a3a2a', 1.1)); return s; })();
    const rt = this.pRT ||= new T.WebGLRenderTarget(taille, taille, { samples: 4, type: T.UnsignedByteType }), c = this.pC ||= new T.PerspectiveCamera(20, 1, 0.1, 40), u = mini.userData, p = mini.parent, pos = mini.position.clone(), ry = mini.rotation.y, sc = mini.scale.x;
    mini.position.set(0, 0, 0); mini.rotation.y = 0.32; mini.scale.setScalar(1); mini.updateMatrixWorld(true); const cible = V(); (u.tete || u.corps).getWorldPosition(cible); const g = u.rayon > 1 ? 3.4 : u.haut < 1.15 && !u.brasD ? 1.25 : 1; cible.y += (u.tete ? 0.11 : 0.4) * g; if (u.dragon) cible.z += 0.25;
    c.position.set(cible.x, cible.y + 0.12 * g, cible.z + 2.55 * g); c.lookAt(cible); S.environment = this.S.environment; S.environmentIntensity = 0.6; S.add(mini); const R = this.R, v = R.getClearColor(new T.Color()), a = R.getClearAlpha(); R.setRenderTarget(rt); R.setClearColor('#000', 0); R.clear(); R.render(S, c);
    const px = new Uint8Array(taille * taille * 4); R.readRenderTargetPixels(rt, 0, 0, taille, taille, px); R.setRenderTarget(null); R.setClearColor(v, a); S.remove(mini); if (p) p.add(mini); mini.position.copy(pos); mini.rotation.y = ry; mini.scale.setScalar(sc);
    const cv = document.createElement('canvas'); cv.width = cv.height = taille; const x = cv.getContext('2d'), im = x.createImageData(taille, taille); for (let j = 0; j < taille; j++) for (let i = 0; i < taille; i++) { const s = ((taille - 1 - j) * taille + i) * 4, d = (j * taille + i) * 4; for (let k = 0; k < 3; k++) im.data[d + k] = 255 * Math.pow(px[s + k] / 255, 1 / 2.2); im.data[d + 3] = px[s + 3]; } x.putImageData(im, 0, 0); return cv.toDataURL();
  },

  /* --------------------------------------------------------------- image */
  image() {
    const dt = Math.min(this.horloge.getDelta(), 0.1); if (!this.lieu) return; U.t.value += dt;
    for (const a of [...this.anims]) { a.t += dt * 1000; const t = Math.min(1, a.t / a.ms); a.fn(t); if (t >= 1) { this.anims.delete(a); a.r(); } }
    this._vie(dt); this.lieu.vit(U.t.value, dt); this._majE(dt); this._camera(dt); this.surImage?.(dt);
    if (this.qualite) this.comp.render(dt); else this.comp.render(dt);
    if (this.dG.visible) { this.R.setRenderTarget(null); this.R.clearDepth(); this.R.render(this.dS, this.dC); }
    this._mesure(dt);
  },
  /** Baisse la finesse si l'appareil peine, sans rien demander. */
  _mesure(dt) { if (this.fige) return; const m = this.mes ||= { n: 0, s: 0 }; m.n++; m.s += dt; if (m.n >= 90) { const f = m.n / m.s; m.n = m.s = 0; if (f < 26 && this.qualite > 0) { this.qualite--; if (this.qualite === 0) { this.soleil.shadow.mapSize.set(1024, 1024); this.soleil.shadow.map?.dispose(); this.soleil.shadow.map = null; } this.bloom.enabled = this.qualite > 0; this.taille(); } } },
};
