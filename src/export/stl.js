/* Export STL pour l'impression 3D (millimètres).
   - « Pièces à plat » : chaque pièce de l'assemblage (créneaux compris, sans compensation du laser) extrudée
     de l'épaisseur, rangée sur des plateaux d'imprimante ; face extérieure vers le haut.
   - « Boîte d'un bloc » : tous les panneaux à leur place, joints en onglet (coupe à mi-angle) pour former une
     seule pièce ; le fond est à part (bouchon avec ses trous, un peu plus petit pour entrer), pour pouvoir
     mettre la LED. La boîte est posée sur sa face avant.
   Les trous des pochoirs traversent la matière tout droit. */
import { trianguler } from './triangulation.js';
import { planches, transformationPiece } from './svg.js';
import { retrecirConvexe } from '../geometrie/polygone.js';

const aireSignee = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const sens = (p, direct) => ((aireSignee(p) > 0) === direct ? p : p.slice().reverse());
const propre = (p) => {
  const r = [];
  for (const q of p) { const d = r[r.length - 1]; if (!d || Math.hypot(q[0] - d[0], q[1] - d[1]) > 1e-6) r.push(q); }
  while (r.length > 2 && Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) <= 1e-6) r.pop();
  // Points exactement alignés : la triangulation les ignorerait, ce qui laisserait une fente entre le dessus et les côtés.
  for (let k = 0, encore = true; encore && r.length > 3 && k < 4; k++) {
    encore = false;
    for (let i = r.length - 1; i >= 0 && r.length > 3; i--) {
      const a = r[(i - 1 + r.length) % r.length], q = r[i], b = r[(i + 1) % r.length];
      if ((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0]) === 0) { r.splice(i, 1); encore = true; }
    }
  }
  return r;
};

/* Solide extrudé : bas (z = 0) et haut (z = ep) peuvent avoir des contours extérieurs différents (onglets),
   à condition d'avoir le même nombre de sommets. f(q, z) → point 3D. Triangles orientés vers l'extérieur
   (si f conserve l'orientation ; sinon, inverser). */
function solide(bas, haut, trous, ep, f) {
  const tris = [];
  const B = sens(bas, true), direct = aireSignee(bas) > 0, H = direct ? haut : haut.slice().reverse();
  const T = trous.map((t) => sens(t, false));
  for (const [a, b, c] of trianguler(H, T)) tris.push([f(a, ep), f(b, ep), f(c, ep)]);
  for (const [a, b, c] of trianguler(B, T)) tris.push([f(a, 0), f(c, 0), f(b, 0)]);
  const murs = (r0, r1) => {
    for (let i = 0; i < r0.length; i++) {
      const j = (i + 1) % r0.length, a0 = f(r0[i], 0), b0 = f(r0[j], 0), a1 = f(r1[i], ep), b1 = f(r1[j], ep);
      tris.push([a0, b0, b1], [a0, b1, a1]);
    }
  };
  murs(B, H);
  for (const t of T) murs(t, t);
  return tris;
}
function volume(tris) {
  let v = 0;
  for (const [a, b, c] of tris) v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  return v;
}
const retourner = (tris) => tris.map(([a, b, c]) => [a, c, b]);
const oriente = (tris) => (volume(tris) < 0 ? retourner(tris) : tris);

/* ---------- Pièces à plat ---------- */
/* Géométrie nominale (sans kerf) des pièces, au format attendu par planches(). */
function piecesNominales(r) {
  const parId = new Map((r.pochoirs || []).map((x) => [x.id, x]));
  const src = r.assemblage?.pieces || r.pochoirs;
  return src.map((pc) => {
    const po = parId.get(pc.id);
    return {
      ...pc,
      contour: pc.contourNominal || pc.contour,
      boucles: pc.type === 'panneau' || !r.assemblage ? (po?.boucles || pc.boucles || []) : [],
      trous: pc.trousNominal || [],
    };
  });
}
/* Renvoie [{ nom, tris, pieces }] : un fichier par plateau. */
export function piecesAPlat(r, { plateau = { l: 220, h: 220 }, espacement = 5, ep }) {
  const pl = planches(piecesNominales(r), { plaque: plateau, espacement, face: 'exterieure' });
  return pl.map((P, k) => {
    let tris = [];
    for (const pc of P.pieces) {
      const t = transformationPiece(pc), f = (q, z) => { const [x, y] = t(q); return [x, P.h - y, z]; };
      // La transformation de la planche retourne l'axe vertical deux fois : l'orientation est conservée.
      const g = pc.g;
      const trous = [...g.boucles, ...g.trous].map(propre).filter((x) => x.length >= 3);
      const c = propre(g.contour);
      if (c.length < 3) continue;
      tris = tris.concat(oriente(solide(c, c, trous, ep, f)));
    }
    return { nom: `plateau-${k + 1}${P.trop ? '-trop-grand' : ''}`, tris, pieces: P.pieces.length, trop: P.trop };
  });
}

/* ---------- Boîte d'un bloc ---------- */
const sous = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const pscal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const pvect = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const proches = (a, b, tol) => Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol && Math.abs(a[2] - b[2]) < tol;

/* Contour extérieur en onglet : chaque côté décalé vers l'extérieur de d[i] (dans le plan du panneau). */
function decaler(poly, d) {
  const n = poly.length, lignes = poly.map((a, i) => {
    const b = poly[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nr = [dy / l, -dx / l];
    return { p: [a[0] + nr[0] * d[i], a[1] + nr[1] * d[i]], v: [dx / l, dy / l], nr };
  });
  return poly.map((q, j) => {
    const A = lignes[(j - 1 + n) % n], B = lignes[j], den = A.v[0] * B.v[1] - A.v[1] * B.v[0];
    if (Math.abs(den) < 1e-9) return [q[0] + B.nr[0] * d[j], q[1] + B.nr[1] * d[j]];
    const t = ((B.p[0] - A.p[0]) * B.v[1] - (B.p[1] - A.p[1]) * B.v[0]) / den;
    return [A.p[0] + A.v[0] * t, A.p[1] + A.v[1] * t];
  });
}

/* scene : calculerScene(projet) ; r : résultat du calcul. Renvoie { boite: tris, fond: tris | null, alertes }. */
export function boiteDunBloc(scene, r, { ep, jeu = 0.2 }) {
  const alertes = [];
  const parId = new Map((r.pochoirs || []).map((x) => [x.id, x]));
  const panneaux = scene.panneaux.filter((P) => P.role !== 'ouverture');
  const fond = panneaux.find((P) => P.role === 'fond');
  const bloc = panneaux.filter((P) => P !== fond);
  const echelle = Math.max(...panneaux.flatMap((P) => [P.taille.l, P.taille.h]), 1), tol = echelle * 1e-5;
  // Repère d'impression : repère de la boîte tourné d'un demi-tour (face avant sur le plateau).
  const versImpr = (X) => { const b = scene.versBoite(X); return [-b[0], b[1], -b[2]]; };
  let tris = [];
  const solides = [];
  for (const P of bloc) {
    const { O, u, v, n } = P.repere;
    // Côtés partagés avec un autre panneau du bloc : onglet à mi-angle ; ailleurs (bord libre, fond) : droit.
    const d = P.coins.map((a, i) => {
      const b = P.coins[(i + 1) % P.coins.length];
      for (const Q of bloc) {
        if (Q === P) continue;
        for (let k = 0; k < Q.coins.length; k++) {
          const c = Q.coins[k], e = Q.coins[(k + 1) % Q.coins.length];
          if ((proches(a, c, tol) && proches(b, e, tol)) || (proches(a, e, tol) && proches(b, c, tol))) {
            const angle = Math.acos(Math.max(-1, Math.min(1, pscal(P.repere.n, Q.repere.n))));
            return ep * Math.tan(angle / 2);
          }
        }
      }
      return 0;
    });
    const direct = aireSignee(P.contour) > 0;
    const interieur = sens(P.contour, true), dd = direct ? d : d.slice().reverse().map((_, i, x) => x[(i + 1) % x.length]);
    const exterieur = decaler(interieur, dd);
    const po = parId.get(P.id);
    if (po?.ouvert) alertes.push(`${P.nom} : la découpe du bord libre n'est pas reprise dans la boîte d'un bloc.`);
    const trous = (po && P.role === 'pochoir' ? po.boucles : []).map(propre).filter((x) => x.length >= 3);
    const f = (q, z) => versImpr([O[0] + u[0] * q[0] + v[0] * q[1] + n[0] * z, O[1] + u[1] * q[0] + v[1] * q[1] + n[1] * z, O[2] + u[2] * q[0] + v[2] * q[1] + n[2] * z]);
    const s = oriente(solide(interieur, exterieur, trous, ep, f));
    solides.push({ id: P.id, tris: s });
    tris = tris.concat(s);
  }
  // Fond : un bouchon à part, à plat, qui entre dans l'ouverture (contour intérieur moins le jeu).
  let trisFond = null;
  if (fond) {
    const pf = r.assemblage?.pieces.find((x) => x.id === fond.id);
    const c = retrecirConvexe(fond.contour, jeu) || fond.contour;
    const trous = (pf?.trousNominal || []).map(propre).filter((x) => x.length >= 3);
    trisFond = oriente(solide(c, c, trous, ep, (q, z) => [q[0], q[1], z]));
    trisFond = poser(trisFond);
  }
  return { boite: poser(tris), fond: trisFond, alertes, solides };
}
/* Pose un solide sur le plateau (z min = 0) et le centre en X / Y. */
function poser(tris) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of tris) for (const p of t) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); z0 = Math.min(z0, p[2]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return tris.map((t) => t.map((p) => [p[0] - cx, p[1] - cy, p[2] - z0]));
}

/* ---------- Fichier STL binaire ---------- */
export function stlBinaire(tris, nom = 'Ombre Portee') {
  const buf = new ArrayBuffer(84 + tris.length * 50), dv = new DataView(buf);
  const entete = `Ombre Portee - ${nom}`.replace(/[^\x20-\x7e]/g, '_').slice(0, 80);
  for (let i = 0; i < entete.length; i++) dv.setUint8(i, entete.charCodeAt(i));
  dv.setUint32(80, tris.length, true);
  let o = 84;
  for (const [a, b, c] of tris) {
    const nv = pvect(sous(b, a), sous(c, a)), l = Math.hypot(...nv) || 1;
    for (const x of [nv[0] / l, nv[1] / l, nv[2] / l, ...a, ...b, ...c]) { dv.setFloat32(o, x, true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

/* Contrôles (tests) : arêtes non appariées (0 = solide fermé) et volume. */
export function controler(tris) {
  const cle = (p) => p.map((x) => Math.round(x * 1e4)).join(',');
  const aretes = new Map();
  for (const t of tris) for (let i = 0; i < 3; i++) {
    const a = cle(t[i]), b = cle(t[(i + 1) % 3]), k = a < b ? a + '|' + b : b + '|' + a, s = a < b ? 1 : -1;
    aretes.set(k, (aretes.get(k) || 0) + s);
  }
  let ouvertes = 0;
  for (const v of aretes.values()) if (v !== 0) ouvertes++;
  return { triangles: tris.length, aretesOuvertes: ouvertes, volume: volume(tris) };
}
