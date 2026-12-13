/* Export SVG en millimètres réels, avec les calques LightBurn (une couleur = un calque) :
     00 noir  #000000 : gravure des repères (nom du panneau, face, position de la LED) — faible puissance ;
     01 bleu  #0000FF : découpes intérieures (les trous du pochoir) — à couper en premier ;
     02 rouge #FF0000 : contour extérieur du panneau — à couper en dernier ;
     03 vert  #00E000 : acrylique peint — zones où la lumière doit passer, peinture à enlever (remplissage) ;
     06 cyan  #00E0E0 : découpe en biais — contour des trous sur la face extérieure (repère, ne pas couper).
   Le dessin est celui de la face posée vers le laser : face extérieure (par défaut), ou intérieure
   (dessin retourné gauche ↔ droite). Fonctions pures : pas d'affichage. */
import { boite, aire as aireSignee, couperDemiPlan } from '../geometrie/polygone.js';
import { texteTrait, largeurTexte } from './police-trait.js';

export const CALQUES = {
  gravure: { couleur: '#000000', nom: '00 Gravure (repères)' },
  interieur: { couleur: '#0000FF', nom: '01 Découpe intérieure (pochoir)' },
  exterieur: { couleur: '#FF0000', nom: '02 Découpe extérieure (contour)' },
  peinture: { couleur: '#00E000', nom: '03 Gravure de la peinture (lumière)' },
  biais: { couleur: '#00E0E0', nom: '06 Repère de biais (face extérieure)' },
};
const TRAIT = 0.1; // épaisseur du trait dans le fichier (mm) : LightBurn l'ignore pour la découpe

const n3 = (x) => String(Math.round(x * 1000) / 1000);
const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const cheminFerme = (poly, f) => 'M' + poly.map((q) => { const [x, y] = f(q); return n3(x) + ' ' + n3(y); }).join('L') + 'Z';
const cheminOuvert = (pl, f) => 'M' + pl.map((q) => { const [x, y] = f(q); return n3(x) + ' ' + n3(y); }).join('L');

/* Géométrie d'un pochoir pour la face posée vers le laser, en (u, v) : u vers la droite, v vers le haut. */
export function geometrieFace(po, face = 'exterieure') {
  const m = face === 'interieure';
  const tf = (q) => [m ? -q[0] : q[0], q[1]];
  return {
    contour: po.contour.map(tf),
    interieur: (po.interieur || po.contour).map(tf),
    boucles: po.boucles.map((b) => b.map(tf)),
    trous: (po.trous || []).map((b) => b.map(tf)),
    biais: po.biais ? po.biais.map((b) => b.map(tf)) : null,
    lettres: po.lettres || [],
    gravure: po.mode === 'gravure',
    ilots: po.ilots,
    led: po.led ? tf(po.led) : null,
  };
}

/* Repères gravés : le nom du panneau et la face, écrits dans le bord plein le long de l'arête du bas,
   lisibles à l'endroit quand le panneau est vu du côté gravé, posé dans le bon sens. */
export function reperes(po, g, face, bord) {
  const lignes = [];
  if (g.led) {
    const [x, y] = g.led, r = 2.5;
    lignes.push([[x - r * 1.6, y], [x + r * 1.6, y]], [[x, y - r * 1.6], [x, y + r * 1.6]]);
    const c = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * 2 * Math.PI; c.push([x + r * Math.cos(a), y + r * Math.sin(a)]); }
    lignes.push(c);
  }
  const hTexte = Math.min(3, bord * 0.55);
  if (!(hTexte >= 1.2)) return lignes;
  const C = g.interieur || g.contour;
  let ib = 0, vMin = Infinity;
  C.forEach((a, i) => { const b = C[(i + 1) % C.length], vm = (a[1] + b[1]) / 2; if (vm < vMin - 1e-9) { vMin = vm; ib = i; } });
  let a = C[ib], b = C[(ib + 1) % C.length];
  if (b[0] < a[0]) [a, b] = [b, a];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1e-6) return lignes;
  const dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  let haut = [-dir[1], dir[0]];
  const cx = C.reduce((s, q) => s + q[0], 0) / C.length, cy = C.reduce((s, q) => s + q[1], 0) / C.length;
  if ((cx - a[0]) * haut[0] + (cy - a[1]) * haut[1] < 0) haut = [-haut[0], -haut[1]];
  // Lettres d'arêtes : la même lettre sur les deux pièces qui se touchent, près du début de l'arête.
  const sens = aireSignee(C) >= 0 ? 1 : -1;
  for (const le of g.lettres || []) {
    const p = C[le.i], q = C[(le.i + 1) % C.length], Lq = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (Lq < 1e-6) continue;
    const d = [(q[0] - p[0]) / Lq, (q[1] - p[1]) / Lq], dedans = sens > 0 ? [-d[1], d[0]] : [d[1], -d[0]];
    const sens2 = [dedans[1], -dedans[0]], lw = largeurTexte(le.lettre, hTexte);
    const c = [p[0] + d[0] * Lq * le.t + dedans[0] * le.decal, p[1] + d[1] * Lq * le.t + dedans[1] * le.decal];
    lignes.push(...texteTrait(le.lettre, hTexte, [c[0] - sens2[0] * lw / 2 - dedans[0] * hTexte / 2, c[1] - sens2[1] * lw / 2 - dedans[1] * hTexte / 2], sens2, dedans));
  }
  const marque = face === 'interieure' ? 'INT' : 'EXT', num = po.numero ? `${po.numero} ` : '';
  const max = L * (g.lettres?.length ? 0.6 : 0.8);
  let texte = '', lt = Infinity;
  for (const essai of [`${num}${po.nom} - ${marque} ^`, `${num}- ${marque} ^`, num.trim()]) {
    if (!essai) continue;
    texte = essai; lt = largeurTexte(texte, hTexte);
    if (lt <= max) break;
  }
  if (!(lt <= max)) return lignes;
  const decal = (bord - hTexte) / 2, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const origine = [m[0] - dir[0] * lt / 2 + haut[0] * decal, m[1] - dir[1] * lt / 2 + haut[1] * decal];
  return lignes.concat(texteTrait(texte, hTexte, origine, dir, haut));
}

/* Corps SVG (calques) d'un pochoir, avec la transformation f (u, v) → (x, y) du fichier. */
function calques(po, g, face, bord, f, gravure) {
  let s = '';
  if (gravure) {
    const r = reperes(po, g, face, bord);
    if (r.length) s += `<g id="calque-00-gravure" fill="none" stroke="${CALQUES.gravure.couleur}" stroke-width="${TRAIT}" stroke-linecap="round" stroke-linejoin="round"><path d="${r.map((pl) => cheminOuvert(pl, f)).join('')}"/></g>`;
  }
  if (g.boucles.length && g.gravure) {
    // Acrylique : zones à graver (remplissage pair-impair : un îlot reste peint).
    s += `<g id="calque-03-gravure-peinture" fill="${CALQUES.peinture.couleur}" fill-rule="evenodd" stroke="${CALQUES.peinture.couleur}" stroke-width="${TRAIT}"><path d="${g.boucles.map((b) => cheminFerme(b, f)).join('')}"/></g>`;
  }
  const coupes = (g.gravure ? [] : g.boucles).concat(g.trous || []);
  if (coupes.length) s += `<g id="calque-01-decoupe-interieure" fill="none" stroke="${CALQUES.interieur.couleur}" stroke-width="${TRAIT}"><path d="${coupes.map((b) => cheminFerme(b, f)).join('')}"/></g>`;
  if (!g.gravure && g.boucles.length && g.biais?.length) s += `<g id="calque-06-repere-biais" fill="none" stroke="${CALQUES.biais.couleur}" stroke-width="${TRAIT}"><path d="${g.biais.map((b) => cheminFerme(b, f)).join('')}"/></g>`;
  s += `<g id="calque-02-decoupe-exterieure" fill="none" stroke="${CALQUES.exterieur.couleur}" stroke-width="${TRAIT}"><path d="${cheminFerme(g.contour, f)}"/></g>`;
  return s;
}

/* Un panneau seul, à sa taille réelle : width / height en mm, viewBox en mm. */
export function svgPanneau(po, { face = 'exterieure', bord = 6, gravure = true } = {}) {
  const g = geometrieFace(po, face);
  const b = boite(g.contour);
  const f = (q) => [q[0] - b.x0, b.y1 - q[1]];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${n3(b.l)}mm" height="${n3(b.h)}mm" viewBox="0 0 ${n3(b.l)} ${n3(b.h)}">`
    + `<title>${echapper(po.nom)} — face ${face === 'interieure' ? 'intérieure' : 'extérieure'} vers le laser</title>`
    + calques(po, g, face, bord, f, gravure) + '</svg>\n';
}

/* ---------- Planches : imbrication des pièces sur des plaques ----------
   Chaque pièce (et chacune de ses copies) est rangée à la première place libre, en essayant 4 rotations
   (0°, 90°, 180°, 270°), sur une grille de 1 mm environ. La place retenue est celle qui laisse le plus de
   plaque libre à droite (puis la plus basse) : les trapèzes s'emboîtent tête-bêche. Le contour réel de la
   pièce est utilisé (pas son rectangle), élargi de la moitié de l'espacement de chaque côté. */
const tourner = ([x, y], k) => (k === 0 ? [x, y] : k === 1 ? [-y, x] : k === 2 ? [-x, -y] : [y, -x]);

function rasteriser(pts, b, cell, e) {
  const mw = Math.max(1, Math.ceil((b.l + e) / cell)), mh = Math.max(1, Math.ceil((b.h + e) / cell));
  const a = new Int32Array(mh), z = new Int32Array(mh);
  for (let j = 0; j < mh; j++) {
    const y0 = b.y0 - e / 2 + j * cell - e / 2, y1 = y0 + cell + e;
    const bande = couperDemiPlan(couperDemiPlan(pts, 0, 1, -y0), 0, -1, y1);
    if (bande.length < 2) { a[j] = 1; z[j] = 0; continue; }
    let x0 = Infinity, x1 = -Infinity;
    for (const p of bande) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; }
    a[j] = Math.max(0, Math.floor((x0 - b.x0) / cell));
    z[j] = Math.min(mw - 1, Math.ceil((x1 - b.x0 + e) / cell) - 1);
  }
  return { mw, mh, a, z };
}

function nouvellePlaque(W, H) {
  return { occ: new Uint8Array(W * H), pre: new Int32Array((W + 1) * H), W, H };
}
function majPrefixes(pl, y0, y1) {
  const { occ, pre, W } = pl;
  for (let y = y0; y < y1; y++) { let s = 0; const o = y * W, q = y * (W + 1); pre[q] = 0; for (let x = 0; x < W; x++) { s += occ[o + x]; pre[q + x + 1] = s; } }
}
function chercher(pl, m) {
  const { pre, W, H } = pl;
  for (let x = 0; x + m.mw <= W; x++) {
    for (let y = 0; y + m.mh <= H; y++) {
      let ok = true;
      for (let j = 0; j < m.mh && ok; j++) {
        if (m.a[j] > m.z[j]) continue;
        const q = (y + j) * (W + 1);
        if (pre[q + x + m.z[j] + 1] - pre[q + x + m.a[j]]) ok = false;
      }
      if (ok) return { x, y };
    }
  }
  return null;
}
function poser(pl, m, x, y) {
  for (let j = 0; j < m.mh; j++) for (let i = m.a[j]; i <= m.z[j]; i++) pl.occ[(y + j) * pl.W + x + i] = 1;
  majPrefixes(pl, y, y + m.mh);
}

export function planches(pochoirs, { plaque = { l: 600, h: 400 }, espacement = 4, face = 'exterieure' } = {}) {
  const e = Math.max(0, +espacement || 0);
  const cell = Math.max(0.5, Math.max(plaque.l, plaque.h) / 700);
  const W = Math.floor(plaque.l / cell + 1e-9), H = Math.floor(plaque.h / cell + 1e-9);
  const liste = [];
  for (const po of pochoirs) {
    const g = geometrieFace(po, face), q = Math.max(1, Math.round(po.quantite || 1));
    const formes = [0, 1, 2, 3].map((rot) => {
      const pts = g.contour.map((p) => tourner([p[0], -p[1]], rot)), b = boite(pts);
      return { rot, b, m: rasteriser(pts, b, cell, e) };
    });
    for (let k = 0; k < q; k++) liste.push({ po, g, copie: q > 1 ? k + 1 : 0, formes, aire: Math.abs(aireSignee(g.contour)) });
  }
  liste.sort((a, c) => c.aire - a.aire);
  const res = [];
  const placer = (pl, it, f, x, y) => {
    poser(pl.grille, f.m, x, y);
    const ox = x * cell - (f.b.x0 - e / 2), oy = y * cell - (f.b.y0 - e / 2);
    pl.pieces.push({ po: it.po, g: it.g, copie: it.copie, rot: f.rot, ox, oy, x: ox + f.b.x0, y: oy + f.b.y0, lp: f.b.l, hp: f.b.h });
  };
  for (const it of liste) {
    let fait = false;
    for (const pl of res) {
      if (pl.trop) continue;
      let best = null;
      for (const f of it.formes) {
        const p = chercher(pl.grille, f.m);
        if (p && (!best || p.x + f.m.mw < best.p.x + best.f.m.mw || (p.x + f.m.mw === best.p.x + best.f.m.mw && p.y < best.p.y))) best = { p, f };
      }
      if (best) { placer(pl, it, best.f, best.p.x, best.p.y); fait = true; break; }
    }
    if (fait) continue;
    const vide = nouvellePlaque(W, H);
    let best = null;
    for (const f of it.formes) {
      const p = chercher(vide, f.m);
      if (p && (!best || f.m.mw < best.f.m.mw || (f.m.mw === best.f.m.mw && f.m.mh < best.f.m.mh))) best = { p, f };
    }
    if (best) {
      const pl = { l: plaque.l, h: plaque.h, pieces: [], trop: false, grille: vide };
      res.push(pl); placer(pl, it, best.f, best.p.x, best.p.y);
    } else {
      // Pièce plus grande que la plaque : une plaque à sa taille, signalée « hors format ».
      const f = it.formes[0], pl = { l: f.b.l + e, h: f.b.h + e, pieces: [], trop: true };
      pl.pieces.push({ po: it.po, g: it.g, copie: it.copie, rot: 0, ox: e / 2 - f.b.x0, oy: e / 2 - f.b.y0, x: e / 2, y: e / 2, lp: f.b.l, hp: f.b.h });
      res.push(pl);
    }
  }
  for (const pl of res) delete pl.grille;
  return res;
}

/* Transformation (u, v) → (x, y) de la plaque pour une pièce placée (rotation par quarts de tour). */
export function transformationPiece(pc) {
  return (q) => { const s = tourner([q[0], -q[1]], pc.rot); return [s[0] + pc.ox, s[1] + pc.oy]; };
}
export function svgPlanche(pl, { face = 'exterieure', bord = 6, gravure = true, titre = '' } = {}) {
  let corps = '';
  for (const pc of pl.pieces) corps += `<g id="${echapper(pc.po.id + (pc.copie ? "-" + pc.copie : ""))}">${calques(pc.po, pc.g, face, bord, transformationPiece(pc), gravure)}</g>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${n3(pl.l)}mm" height="${n3(pl.h)}mm" viewBox="0 0 ${n3(pl.l)} ${n3(pl.h)}">`
    + `<title>${echapper(titre)}</title>${corps}</svg>\n`;
}

/* Longueur de coupe totale d'un pochoir (contour + trous), en mm. */
export function longueurCoupe(po) {
  const per = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0);
  return (per(po.contour) + (po.mode === 'gravure' ? 0 : po.boucles.reduce((s, b) => s + per(b), 0)) + (po.trous || []).reduce((s, b) => s + per(b), 0)) * Math.max(1, po.quantite || 1);
}
