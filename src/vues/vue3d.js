/* Vue 3D (WebGL, sans bibliothèque) : la pièce (mur, sol, plafond), la boîte avec ses pochoirs, la LED et
   les rayons. On tourne autour en glissant, on zoome à la molette ou au pincement, on déplace avec le clic
   droit (ou deux doigts).

   L'ombre sur le mur n'est pas une « ombre portée » approchée : pour chaque pixel du mur, du sol et du
   plafond, la carte graphique suit les rayons venant de plusieurs points de la LED (pénombre) à travers
   les deux faces de chaque panneau (épaisseur), en lisant les découpes réelles dans une texture.
   Repère : celui de la scène (LED à l'origine, X à droite, Y en haut, Z vers le mur), en mm. */
import { pointSurface } from '../geometrie/homographie.js';
import { pointsLed } from '../geometrie/pochoir.js';
import { boite as boiteDe } from '../geometrie/polygone.js';
import { reglagesAssemblage } from '../geometrie/assemblage.js';
import { h } from '../noyau/utils.js';
import { couleurA, anime } from '../noyau/couleur-led.js';

/* Sol : la caméra travaille dans un repère « d'affichage » où le sol est en bas.
   monde (x, y, z) → affichage (x, -z, y) ; et retour : affichage (a, b, c) → monde (a, c, -b). */
const M_SOL = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
const versMondeAff = (q) => [q[0], q[2], -q[1]];
const versAff = (X) => [X[0], -X[2], X[1]];
const animationsCoupees = () => document.documentElement.classList.contains('sans-animations');

const MAX_PANNEAUX = 8, MAX_LED = 16;
const ALBEDO = { tige: [0.55, 0.55, 0.58], image: [0.86, 0.83, 0.76], mur: [0.86, 0.84, 0.8], sol: [0.45, 0.42, 0.4], plafond: [0.8, 0.8, 0.8], mdf: [0.62, 0.47, 0.33], interieur: [0.12, 0.12, 0.12], acrylique: [0.08, 0.08, 0.09] };

const VS = `attribute vec3 aPos;
uniform mat4 uVP;
varying vec3 vPos;
void main() { vPos = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`;

const FS = `precision highp float;
varying vec3 vPos;
uniform vec3 uN, uCam, uCouleur, uLed, uAxe;
uniform float uMode, uAmbiant, uExpo;
uniform sampler2D uAtlas;
uniform int uNP, uNL;
uniform vec3 uO[${MAX_PANNEAUX}], uU[${MAX_PANNEAUX}], uV[${MAX_PANNEAUX}], uNn[${MAX_PANNEAUX}];
uniform float uDist[${MAX_PANNEAUX}], uEp[${MAX_PANNEAUX}];
uniform vec4 uA[${MAX_PANNEAUX}], uB[${MAX_PANNEAUX}], uBiais[${MAX_PANNEAUX}];
uniform vec3 uE[${MAX_LED}];
uniform vec3 uMoiO, uMoiU, uMoiV;
uniform vec4 uMoiA, uMoiB;

bool dansCase(vec2 a, vec4 b) { return a.x >= b.x && a.y >= b.y && a.x <= b.z && a.y <= b.w; }

/* Part de lumière qui passe du point e (sur la LED) au point Y, à travers tous les panneaux.
   Écrit sans « continue » ni « return » dans la boucle, et avec les lectures de texture hors des
   conditions : certaines cartes graphiques de téléphone (et l'émulateur Android) se trompent sinon. */
float transmis(vec3 e, vec3 Y) {
  vec3 d = Y - e;
  float T = 1.0;
  for (int i = 0; i < ${MAX_PANNEAUX}; i++) {
    if (i < uNP) {
      float den = dot(uNn[i], d);
      float sur = max(den, 1e-6);
      float ne = dot(uNn[i], e), t = (uDist[i] - ne) / sur;
      vec3 X = e + d * t - uO[i];
      vec2 a = vec2(dot(X, uU[i]), dot(X, uV[i])) * uA[i].xy + uA[i].zw;
      vec4 c = texture2D(uAtlas, clamp(a, 0.0, 1.0));
      float t2 = (uDist[i] + uEp[i] - ne) / sur;
      vec3 Z = e + d * t2 - uO[i];
      vec2 w = vec2(dot(Z, uU[i]), dot(Z, uV[i]));
      if (uBiais[i].x > 0.5) w = uBiais[i].zw + (w - uBiais[i].zw) / (1.0 + uBiais[i].y);
      vec2 b = w * uA[i].xy + uA[i].zw;
      vec4 c2 = texture2D(uAtlas, clamp(b, 0.0, 1.0));
      bool coupe = den > 1e-6 && t > 0.0 && t < 1.0 && dansCase(a, uB[i]) && c.g >= 0.5;
      if (coupe) {
        float f = c.r;
        if (uEp[i] > 0.0 && t2 < 1.0) f *= (dansCase(b, uB[i]) && c2.g >= 0.5) ? c2.r : 0.0;
        T *= f;
      }
    }
  }
  return T < 0.004 ? 0.0 : T;
}

void main() {
  vec3 vue = uCam - vPos;
  if (dot(uN, vue) < 0.0) discard; // face vue de dos
  vec3 L = -normalize(vPos);
  float r2 = max(dot(vPos, vPos), 1.0);
  float g = max(0.0, dot(uN, L)) * max(0.0, dot(uAxe, -L)) / r2 * uExpo;
  vec3 col;
  if (uMode > 2.5) {
    // Pièce pleine sans découpe (tige de l'applique) : couleur et éclairage simples.
    float tete2 = 0.35 + 0.65 * max(0.0, dot(uN, normalize(vue)));
    col = uCouleur * tete2;
  } else if (uMode > 0.5) {
    // Panneau : on ne dessine que la matière (ni les trous, ni hors du contour).
    vec3 X = vPos - uMoiO;
    vec2 a = vec2(dot(X, uMoiU), dot(X, uMoiV)) * uMoiA.xy + uMoiA.zw;
    if (!dansCase(a, uMoiB)) discard;
    vec4 c = texture2D(uAtlas, a);
    if (c.g < 0.5 || c.r > 0.5) discard;
    float tete = 0.45 + 0.55 * max(0.0, dot(uN, normalize(vue)));
    float e = uMode < 1.5 ? pow(min(g, 1.0), 1.0 / 2.2) : 0.0;
    col = uCouleur * (uAmbiant * 4.0 * tete) + uCouleur * uLed * e;
  } else {
    float V = 0.0;
    for (int k = 0; k < ${MAX_LED}; k++) { if (k < uNL) V += transmis(uE[k], vPos); }
    V /= float(uNL);
    col = uCouleur * uAmbiant + uCouleur * uLed * pow(min(V * g, 1.0), 1.0 / 2.2);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const VS_LIGNE = `attribute vec3 aPos;
uniform mat4 uVP;
void main() { gl_Position = uVP * vec4(aPos, 1.0); }`;
const FS_LIGNE = `precision mediump float;
uniform vec4 uCouleur;
void main() { gl_FragColor = uCouleur; }`;

const VS_LED = `attribute vec3 aPos;
attribute vec2 aCoin;
uniform mat4 uVP;
varying vec2 vCoin;
void main() { vCoin = aCoin; gl_Position = uVP * vec4(aPos, 1.0); }`;
const FS_LED = `precision mediump float;
varying vec2 vCoin;
uniform vec3 uLed;
void main() { float d = length(vCoin); if (d > 1.0) discard; float a = exp(-d * d * 5.0); gl_FragColor = vec4(mix(uLed, vec3(1.0), 0.6) * a, a); }`;

/* ---------- Petites matrices (colonnes, comme WebGL) ---------- */
const sous = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pscal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/* Caméra : repère « main gauche » (X droite, Y haut, Z devant), comme la scène. */
function matriceVue(oeil, cible) {
  const f = unit(sous(cible, oeil));
  let d = croix([0, 1, 0], f);
  if (Math.hypot(...d) < 1e-6) d = [1, 0, 0];
  d = unit(d);
  const hh = croix(f, d);
  return { f, d, h: hh, m: [d[0], hh[0], f[0], 0, d[1], hh[1], f[1], 0, d[2], hh[2], f[2], 0, -pscal(d, oeil), -pscal(hh, oeil), -pscal(f, oeil), 1] };
}
function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (far - near), 1, 0, 0, -2 * far * near / (far - near), 0];
}
function multiplier(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}

function compiler(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'programme');
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i), nom = info.name.replace(/\[0\]$/, ''); u[nom] = gl.getUniformLocation(p, info.name); }
  return { p, u, a: (nom) => gl.getAttribLocation(p, nom) };
}

/* ---------- Texture des découpes : une case par panneau ----------
   Rouge = la lumière passe (trou découpé ou gravé), vert = dans le contour du panneau. */
export function atlasDecoupes(panneaux, pochoirs, taille = 2048) {
  const n = Math.max(1, panneaux.length), col = Math.ceil(Math.sqrt(n)), lig = Math.ceil(n / col);
  const cw = taille / col, ch = taille / lig, marge = 3;
  const c = document.createElement('canvas');
  c.width = taille; c.height = taille;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, taille, taille);
  const parId = new Map((pochoirs || []).map((p) => [p.id, p]));
  const cases = panneaux.map((P, i) => {
    const b = boiteDe(P.contour), cx = (i % col) * cw, cy = Math.floor(i / col) * ch;
    const s = Math.min((cw - 2 * marge) / b.l, (ch - 2 * marge) / b.h);
    const ox = cx + marge - b.x0 * s, oy = cy + marge - b.y0 * s;
    const chemin = (boucles) => { x.beginPath(); for (const bo of boucles) { bo.forEach((q, k) => (k ? x.lineTo(ox + q[0] * s, oy + q[1] * s) : x.moveTo(ox + q[0] * s, oy + q[1] * s))); x.closePath(); } };
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#00ff00'; chemin([P.contour]); x.fill();
    const po = parId.get(P.id);
    // Trous, et zone ouverte au bord libre (applique) : la lumière passe.
    const trous = po ? (po.ouvert ? po.boucles.concat([po.ouvert]) : po.boucles) : [];
    if (P.role === 'pochoir' && trous.length) {
      x.globalCompositeOperation = 'lighter';
      x.fillStyle = '#ff0000'; chemin(trous); x.fill('evenodd');
    }
    return { A: [s / taille, s / taille, ox / taille, oy / taille], B: [(cx + 1) / taille, (cy + 1) / taille, (cx + cw - 1) / taille, (cy + ch - 1) / taille] };
  });
  x.globalCompositeOperation = 'source-over';
  return { canvas: c, cases };
}

export function creerVue3D() {
  const canvas = h('canvas', { class: 'vue3d', 'aria-label': 'Vue 3D de la lampe et de la pièce' });
  const message = h('div', { class: 'vue3d-message', hidden: true });
  const el = h('div', { class: 'vue3d-cadre' }, canvas, message);
  let gl = null, prog = null, progL = null, progLed = null, atlas = null, cases = [], tampons = null;
  let scene = null, calcul = null, panneaux = [], donneesPochoirs = null, rayons = true, demande = 0, interaction = 0, qualite = 'fine';
  const cam = { lacet: -0.6, tangage: 0.32, distance: 3000, cible: [0, 0, 1000], fov: 1 };
  let ajuste = true;

  function initialiser() {
    if (gl) return true;
    try {
      gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true }) || canvas.getContext('experimental-webgl');
      if (!gl) throw new Error('WebGL indisponible');
      prog = compiler(gl, VS, FS);
      progL = compiler(gl, VS_LIGNE, FS_LIGNE);
      progLed = compiler(gl, VS_LED, FS_LED);
      atlas = gl.createTexture();
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; tampons = null; montrerMessage('La vue 3D a été interrompue par le navigateur. Change de vue puis reviens.'); });
      return true;
    } catch (e) {
      gl = null;
      montrerMessage(`La vue 3D a besoin de WebGL, que ce navigateur ne fournit pas (${e.message}).`);
      return false;
    }
  }
  function montrerMessage(t) { message.hidden = false; message.textContent = t; }

  /* Géométrie : refaite quand la scène ou les pochoirs changent. */
  function construire() {
    if (!gl || !scene) return;
    const p = scene.projet, m = p.mur, D = m.distance, W2 = m.largeur / 2, bas = -m.hauteurLed, haut = m.distancePlafond, z0 = -Math.max(600, 1.7 * D), sol = !!scene.sol;
    panneaux = scene.panneaux.filter((P) => P.role !== 'ouverture').slice(0, MAX_PANNEAUX);
    if (donneesPochoirs !== calcul?.pochoirs || !cases.length || cases.length !== panneaux.length) {
      const t = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      const a = atlasDecoupes(panneaux, calcul?.pochoirs, t);
      cases = a.cases;
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a.canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      donneesPochoirs = calcul?.pochoirs || null;
    }
    const quads = [];
    const quad = (a, b, c, d, info) => quads.push({ pts: [a, b, c, a, c, d], ...info });
    if (sol) {
      // Sol (ou table) sous la lampe : un seul plan, z = D (normale vers la LED).
      const P2 = (m.profondeur || 3000) / 2;
      quad([-W2, -P2, D], [W2, -P2, D], [W2, P2, D], [-W2, P2, D], { n: [0, 0, -1], couleur: ALBEDO.mur, mode: 0 });
    } else {
      // Pièce : mur, sol, plafond (normales vers la LED).
      quad([-W2, bas, D], [W2, bas, D], [W2, haut, D], [-W2, haut, D], { n: [0, 0, -1], couleur: ALBEDO.mur, mode: 0 });
      quad([-W2, bas, z0], [W2, bas, z0], [W2, bas, D], [-W2, bas, D], { n: [0, 1, 0], couleur: ALBEDO.sol, mode: 0 });
      quad([-W2, haut, z0], [W2, haut, z0], [W2, haut, D], [-W2, haut, D], { n: [0, -1, 0], couleur: ALBEDO.plafond, mode: 0 });
    }
    // Panneaux : face intérieure (éclairée par la LED, peinte en noir) et face extérieure.
    const ep = Math.max(0, +p.boite.epaisseur || 0), acry = p.fabrication.mode === 'gravure', app = p.boite.type === 'applique';
    panneaux.forEach((P, i) => {
      const R = P.repere, b = boiteDe(P.contour);
      const coin = (x, y, z) => [0, 1, 2].map((k) => R.O[k] + R.u[k] * x + R.v[k] * y + R.n[k] * z);
      const neg = [-R.n[0], -R.n[1], -R.n[2]];
      quad(coin(b.x0, b.y0, 0), coin(b.x1, b.y0, 0), coin(b.x1, b.y1, 0), coin(b.x0, b.y1, 0), { n: neg, couleur: app && P.role === 'fond' ? ALBEDO.image : acry ? ALBEDO.acrylique : ALBEDO.interieur, mode: 1, i, O: R.O }); // applique : le fond porte l'image
      const Oe = coin(0, 0, ep);
      quad(coin(b.x0, b.y0, ep), coin(b.x1, b.y0, ep), coin(b.x1, b.y1, ep), coin(b.x0, b.y1, ep), { n: R.n, couleur: acry ? ALBEDO.acrylique : ALBEDO.mdf, mode: 2, i, O: Oe });
    });
    // Applique : la tige qui porte la LED, de la LED au fond (section carrée du diamètre de la tige).
    if (p.boite.type === 'applique') {
      const fond = panneaux.find((P) => P.role === 'fond');
      const r = Math.max(1, reglagesAssemblage(p.assemblage).tige || 3) / 2, z1 = fond ? fond.distance : 0;
      if (z1 > 0) {
        const T = ALBEDO.tige;
        quad([-r, -r, 0], [r, -r, 0], [r, -r, z1], [-r, -r, z1], { n: [0, -1, 0], couleur: T, mode: 3 });
        quad([-r, r, 0], [-r, r, z1], [r, r, z1], [r, r, 0], { n: [0, 1, 0], couleur: T, mode: 3 });
        quad([-r, -r, 0], [-r, -r, z1], [-r, r, z1], [-r, r, 0], { n: [-1, 0, 0], couleur: T, mode: 3 });
        quad([r, -r, 0], [r, r, 0], [r, r, z1], [r, -r, z1], { n: [1, 0, 0], couleur: T, mode: 3 });
        quad([-r, -r, 0], [-r, r, 0], [r, r, 0], [r, -r, 0], { n: [0, 0, -1], couleur: T, mode: 3 });
      }
    }
    // Sol : la tour (ou le pied) sous la lampe, du dessous de la boîte jusqu'au sol (sans ombre calculée).
    if (sol && m.tour > 0) {
      // Le haut de la tour touche le point le plus bas de la boîte (côté sol), sous le fond s'il existe.
      const fond = panneaux.find((P) => P.role === 'fond');
      let bas0 = -Infinity;
      for (const P of panneaux) for (const X of P.coins) bas0 = Math.max(bas0, X[2]);
      const c = fond ? fond.repere.O : [0, 0, bas0];
      const zt = bas0 + ep, r = m.tour / 2, T = ALBEDO.tige;
      if (zt < D) {
        const [cx, cy] = c;
        quad([cx - r, cy - r, zt], [cx + r, cy - r, zt], [cx + r, cy - r, D], [cx - r, cy - r, D], { n: [0, -1, 0], couleur: T, mode: 3 });
        quad([cx - r, cy + r, zt], [cx - r, cy + r, D], [cx + r, cy + r, D], [cx + r, cy + r, zt], { n: [0, 1, 0], couleur: T, mode: 3 });
        quad([cx - r, cy - r, zt], [cx - r, cy - r, D], [cx - r, cy + r, D], [cx - r, cy + r, zt], { n: [-1, 0, 0], couleur: T, mode: 3 });
        quad([cx + r, cy - r, zt], [cx + r, cy + r, zt], [cx + r, cy + r, D], [cx + r, cy - r, D], { n: [1, 0, 0], couleur: T, mode: 3 });
        quad([cx - r, cy - r, zt], [cx - r, cy + r, zt], [cx + r, cy + r, zt], [cx + r, cy - r, zt], { n: [0, 0, -1], couleur: T, mode: 3 });
      }
    }
    // Rayons : de la LED aux coins des zones éclairées, et contour des zones sur les surfaces.
    const lignes = [];
    for (const P of scene.panneaux) for (const z of P.zones) {
      const S = scene.surfaces.find((x) => x.id === z.surface);
      const pts3 = z.poly.map((q) => pointSurface(S, q));
      pts3.forEach((X, k) => { lignes.push(0, 0, 0, ...X); const Y = pts3[(k + 1) % pts3.length]; lignes.push(...X, ...Y); });
    }
    if (tampons) { for (const q of tampons.quads) gl.deleteBuffer(q.buf); gl.deleteBuffer(tampons.lignes); }
    tampons = {
      quads: quads.map((q) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q.pts.flat()), gl.STATIC_DRAW); return { ...q, buf }; }),
      lignes: (() => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lignes), gl.STATIC_DRAW); return buf; })(),
      nLignes: lignes.length / 3,
      led: gl.createBuffer(),
    };
  }

  function ajusterCamera() {
    if (!scene) return;
    const D = scene.projet.mur.distance;
    if (scene.sol) { cam.cible = [0, -D * 0.55, 0]; cam.distance = D * 2.6; cam.lacet = -0.55; cam.tangage = 0.42; cam.fov = 1.05; }
    else if (scene.projet.boite.type === 'applique') {
      // Applique : le cadre est contre le mur, l'image l'entoure. On regarde le mur de trois quarts.
      const e = etendueImage();
      cam.cible = [0, 0, D * 0.8]; cam.distance = Math.max(300, e * 2.6); cam.lacet = -0.42; cam.tangage = 0.22; cam.fov = 1.05;
    } else { cam.cible = [0, 0, D * 0.5]; cam.distance = D * 2.3; cam.lacet = -0.55; cam.tangage = 0.28; cam.fov = 1.05; }
    ajuste = true;
  }
  /* Demi-largeur de la zone éclairée sur les surfaces (pour cadrer la caméra). */
  function etendueImage() {
    let e = 0;
    for (const P of scene.panneaux) for (const z of P.zones) for (const q of z.poly) e = Math.max(e, Math.abs(q[0]), Math.abs(q[1]));
    return Math.min(e || 300, scene.projet.mur.largeur / 2);
  }
  function preReglage(id) {
    if (!scene) return;
    const D = scene.projet.mur.distance, t = Math.max(...panneaux.map((P) => Math.max(P.taille.l, P.taille.h)), 100);
    if (id === 'piece') ajusterCamera();
    else if (id === 'lampe' && scene.sol) { cam.cible = versAff(scene.axe.map((x) => x * t * 0.3)); cam.distance = t * 4.2; cam.lacet = -0.7; cam.tangage = 0.45; cam.fov = 0.8; }
    else if (id === 'mur' && scene.sol) { cam.cible = [0, -D, 0]; cam.distance = Math.max(D * 1.6, etendueImage() * 2.2); cam.lacet = 0; cam.tangage = 1.42; cam.fov = 1.1; }
    else if (id === 'lampe' && scene.projet.boite.type === 'applique') { cam.cible = [0, 0, D * 0.75]; cam.distance = Math.max(D * 3, t * 3.4); cam.lacet = -0.5; cam.tangage = 0.3; cam.fov = 0.8; }
    else if (id === 'lampe') { cam.cible = [0, 0, t * 0.3]; cam.distance = t * 4.2; cam.lacet = -0.7; cam.tangage = 0.45; cam.fov = 0.8; }
    // Le mur vu de derrière la lampe, en grand angle (l'image est bien plus large que la distance au mur).
    else if (id === 'mur') {
      const app = scene.projet.boite.type === 'applique';
      cam.cible = [0, 0, D]; cam.distance = app ? Math.max(D * 2.4, etendueImage() * 1.9) : D * 2.4; cam.lacet = 0; cam.tangage = app ? 0 : 0.06; cam.fov = 1.3;
    }
    ajuste = id === 'piece';
    rafraichir();
  }

  function dessinerMaintenant() {
    demande = 0;
    if (!gl || !scene || !tampons) return;
    const p0 = scene.projet, enAnim = anime(p0.led) && !animationsCoupees();
    const dpr = Math.min(window.devicePixelRatio || 1, qualite === 'rapide' || enAnim ? 1 : 1.75);
    const L = Math.max(1, Math.round(canvas.clientWidth * dpr)), H = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== L || canvas.height !== H) { canvas.width = L; canvas.height = H; }
    gl.viewport(0, 0, L, H);
    gl.clearColor(0.03, 0.03, 0.04, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const ct = Math.cos(cam.tangage), oeil = [cam.cible[0] + cam.distance * ct * Math.sin(cam.lacet), cam.cible[1] + cam.distance * Math.sin(cam.tangage), cam.cible[2] - cam.distance * ct * Math.cos(cam.lacet)];
    const v0 = matriceVue(oeil, cam.cible);
    const near = Math.max(1, cam.distance * 0.004), far = cam.distance * 4 + scene.projet.mur.distance * 3;
    // Sol : la caméra est dans le repère d'affichage ; les calculs d'éclairage restent dans celui de la scène.
    const v = scene.sol ? { m: multiplier(v0.m, M_SOL), d: versMondeAff(v0.d), h: versMondeAff(v0.h) } : v0;
    const oeilMonde = scene.sol ? versMondeAff(oeil) : oeil;
    const VP = multiplier(perspective(cam.fov, L / H, near, far), v.m);
    const p = p0, led = enAnim ? couleurA(p.led, performance.now() / 1000) : rgb(p.led.couleur);
    const nl = qualite === 'rapide' ? 4 : enAnim ? 8 : (matchMedia('(pointer: coarse)').matches ? 8 : MAX_LED);
    const pts = pointsLed(scene.axe, Math.max(0, +p.led.taille || 0), nl);
    const ref = calcul?.simulation?.reference;
    const expo = ref > 0 ? 1 / ref : p.mur.distance ** 2;

    // Surfaces et panneaux
    gl.useProgram(prog.p);
    const u = prog.u;
    gl.uniformMatrix4fv(u.uVP, false, VP);
    gl.uniform3fv(u.uCam, oeilMonde);
    gl.uniform3fv(u.uLed, led);
    gl.uniform3fv(u.uAxe, scene.axe);
    gl.uniform1f(u.uExpo, expo);
    gl.uniform1f(u.uAmbiant, 0.07);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.uniform1i(u.uAtlas, 0);
    gl.uniform1i(u.uNP, panneaux.length);
    const tab = (f, n) => new Float32Array(Array.from({ length: n }, (_, i) => (i < panneaux.length ? f(panneaux[i], i) : f(null, i))).flat());
    const ep = Math.max(0, +p.boite.epaisseur || 0), biais = p.fabrication.epaisseurCorrection === 'biais' && p.fabrication.mode !== 'gravure';
    const parId = new Map((calcul?.pochoirs || []).map((x) => [x.id, x]));
    const epP = (P) => (!P ? 0 : P.role === 'pochoir' ? (parId.get(P.id)?.fab?.epaisseur ?? 0) : ep);
    gl.uniform3fv(u.uO, tab((P) => (P ? P.repere.O : [0, 0, 0]), MAX_PANNEAUX));
    gl.uniform3fv(u.uU, tab((P) => (P ? P.repere.u : [1, 0, 0]), MAX_PANNEAUX));
    gl.uniform3fv(u.uV, tab((P) => (P ? P.repere.v : [0, 1, 0]), MAX_PANNEAUX));
    gl.uniform3fv(u.uNn, tab((P) => (P ? P.repere.n : [0, 0, 1]), MAX_PANNEAUX));
    gl.uniform1fv(u.uDist, tab((P) => [P ? P.distance : 0], MAX_PANNEAUX));
    gl.uniform1fv(u.uEp, tab((P) => [epP(P)], MAX_PANNEAUX));
    gl.uniform4fv(u.uA, tab((P, i) => (P ? cases[i].A : [0, 0, 0, 0]), MAX_PANNEAUX));
    gl.uniform4fv(u.uB, tab((P, i) => (P ? cases[i].B : [1, 1, 0, 0]), MAX_PANNEAUX));
    gl.uniform4fv(u.uBiais, tab((P) => {
      if (!P || !biais || P.role !== 'pochoir') return [0, 0, 0, 0];
      const pied = [-pscal(P.repere.O, P.repere.u), -pscal(P.repere.O, P.repere.v)];
      return [1, P.distance > 1e-9 ? epP(P) / P.distance : 0, pied[0], pied[1]];
    }, MAX_PANNEAUX));
    gl.uniform1i(u.uNL, pts.length);
    gl.uniform3fv(u.uE, new Float32Array(Array.from({ length: MAX_LED }, (_, i) => pts[i] || [0, 0, 0]).flat()));
    const aPos = prog.a('aPos');
    gl.enableVertexAttribArray(aPos);
    for (const q of tampons.quads) {
      gl.uniform3fv(u.uN, q.n);
      gl.uniform3fv(u.uCouleur, q.couleur);
      gl.uniform1f(u.uMode, q.mode);
      if (q.mode > 0.5 && q.mode < 2.5) {
        const P = panneaux[q.i];
        gl.uniform3fv(u.uMoiO, q.O); gl.uniform3fv(u.uMoiU, P.repere.u); gl.uniform3fv(u.uMoiV, P.repere.v);
        gl.uniform4fv(u.uMoiA, cases[q.i].A); gl.uniform4fv(u.uMoiB, cases[q.i].B);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, q.buf);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disableVertexAttribArray(aPos);

    gl.enable(gl.BLEND);
    // Rayons
    if (rayons && tampons.nLignes) {
      gl.useProgram(progL.p);
      gl.uniformMatrix4fv(progL.u.uVP, false, VP);
      gl.uniform4fv(progL.u.uCouleur, [led[0] * 0.5, led[1] * 0.5, led[2] * 0.5, 0.5]);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      const a = progL.a('aPos');
      gl.enableVertexAttribArray(a);
      gl.bindBuffer(gl.ARRAY_BUFFER, tampons.lignes);
      gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.LINES, 0, tampons.nLignes);
      gl.disableVertexAttribArray(a);
      gl.depthMask(true);
    }
    // LED : un petit halo toujours tourné vers nous
    const t = Math.max(4, (+p.led.taille || 1) * 2.5, cam.distance * 0.006);
    const dd = v.d.map((x) => x * t), hh = v.h.map((x) => x * t);
    const coin = (sx, sy) => [dd[0] * sx + hh[0] * sy, dd[1] * sx + hh[1] * sy, dd[2] * sx + hh[2] * sy, sx, sy];
    const qs = [coin(-1, -1), coin(1, -1), coin(1, 1), coin(-1, -1), coin(1, 1), coin(-1, 1)].flat();
    gl.useProgram(progLed.p);
    gl.uniformMatrix4fv(progLed.u.uVP, false, VP);
    gl.uniform3fv(progLed.u.uLed, led);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false); // caché par les panneaux pleins, mais visible à travers les trous
    gl.bindBuffer(gl.ARRAY_BUFFER, tampons.led);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(qs), gl.DYNAMIC_DRAW);
    const a1 = progLed.a('aPos'), a2 = progLed.a('aCoin');
    gl.enableVertexAttribArray(a1); gl.enableVertexAttribArray(a2);
    gl.vertexAttribPointer(a1, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(a2, 2, gl.FLOAT, false, 20, 12);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(a1); gl.disableVertexAttribArray(a2);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    el.dataset.rendu = String((+el.dataset.rendu || 0) + 1);
    // LED RGB : on redessine tant que la vue est affichée (environ 20 images par seconde).
    if (enAnim && el.isConnected && el.offsetParent !== null) { clearTimeout(minuteurAnim); minuteurAnim = setTimeout(rafraichir, 50); }
  }
  let minuteurAnim = 0;

  function rafraichir() { if (!demande) demande = requestAnimationFrame(dessinerMaintenant); }
  /* Pendant qu'on tourne : rendu rapide (moins de points de LED) ; à l'arrêt, rendu fin. */
  function bouger() {
    qualite = 'rapide';
    clearTimeout(interaction);
    interaction = setTimeout(() => { qualite = 'fine'; rafraichir(); }, 220);
    rafraichir();
  }

  // Souris et doigts
  const pointeurs = new Map();
  let ecart0 = 0, mode = 'tourner';
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    mode = e.button === 2 || e.shiftKey ? 'deplacer' : 'tourner';
    if (pointeurs.size === 2) { const [a, b] = [...pointeurs.values()]; ecart0 = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  canvas.addEventListener('pointermove', (e) => {
    const q = pointeurs.get(e.pointerId);
    if (!q) return;
    const dx = e.clientX - q.x, dy = e.clientY - q.y;
    if (pointeurs.size === 1) {
      if (mode === 'tourner') {
        cam.lacet -= dx * 0.006;
        cam.tangage = Math.max(-1.45, Math.min(1.45, cam.tangage + dy * 0.006));
      } else deplacer(dx, dy);
    } else if (pointeurs.size === 2) {
      q.x = e.clientX; q.y = e.clientY;
      const [a, b] = [...pointeurs.values()], ecart = Math.hypot(a.x - b.x, a.y - b.y);
      if (ecart0 > 0 && ecart > 0) cam.distance *= ecart0 / ecart;
      ecart0 = ecart;
      deplacer(dx / 2, dy / 2);
      ajuste = false; bouger();
      return;
    }
    q.x = e.clientX; q.y = e.clientY;
    ajuste = false; bouger();
  });
  const lacher = (e) => { pointeurs.delete(e.pointerId); ecart0 = 0; };
  canvas.addEventListener('pointerup', lacher);
  canvas.addEventListener('pointercancel', lacher);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomer(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  canvas.addEventListener('dblclick', () => { ajusterCamera(); rafraichir(); });
  function deplacer(dx, dy) {
    const ct = Math.cos(cam.tangage), oeil = [cam.distance * ct * Math.sin(cam.lacet), cam.distance * Math.sin(cam.tangage), -cam.distance * ct * Math.cos(cam.lacet)];
    const v = matriceVue(oeil, [0, 0, 0]), k = cam.distance * 0.0016; // repère d'affichage, comme cam.cible
    for (let i = 0; i < 3; i++) cam.cible[i] += (-v.d[i] * dx + v.h[i] * dy) * k;
  }
  function zoomer(f) { cam.distance = Math.max(30, Math.min(60000, cam.distance * f)); ajuste = false; bouger(); }
  new ResizeObserver(() => rafraichir()).observe(canvas);

  return {
    el,
    /* Nouvelle scène ou nouveaux pochoirs : géométrie refaite, caméra gardée (sauf si on n'a pas bougé). */
    majScene(s, c) {
      const premiere = !scene;
      scene = s; calcul = c;
      if (!initialiser()) return;
      message.hidden = true;
      if (premiere || ajuste) ajusterCamera();
      construire();
      rafraichir();
    },
    zoomer: (f) => zoomer(f),
    ajuster: () => { ajusterCamera(); rafraichir(); },
    preReglage,
    rayons: (oui) => { rayons = oui; rafraichir(); },
    /* Image PNG de la vue (export, tests). */
    image: () => { dessinerMaintenant(); return canvas.toDataURL('image/png'); },
    pret: () => !!gl && !!tampons,
  };
}

function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xfff2d8;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
