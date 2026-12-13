/* Dessins SVG des trois vues (en mm) : le mur (avec le plafond déplié), la boîte en trois vues,
   et l'ensemble lampe + mur vu de dessus et de côté. Chaque fonction renvoie { html, boite }. */
import { boite as boiteDe, unionBoites, centroide } from '../geometrie/polygone.js';
import { pointSurface } from '../geometrie/homographie.js';
import { fmtNombre } from '../noyau/utils.js';
import { estOpaque } from '../geometrie/lampe.js';
import { rasterSimulation } from './rasters.js';
import { vueEclatee } from '../export/eclate.js';
import { anime } from '../noyau/couleur-led.js';

const NSE = 'vector-effect="non-scaling-stroke"';
const pts = (poly, f) => poly.map((p) => { const [x, y] = f(p); return `${r(x)},${r(y)}`; }).join(' ');
const r = (n) => Math.round(n * 100) / 100;
const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* Texte de taille fixe à l'écran (px), quel que soit le zoom : la visionneuse fournit --k (mm par pixel).
   dy : décalage vertical en « em » (hauteurs de texte), pour empiler des lignes sans dépendre du zoom. */
function texte(x, y, t, px, { ancre = 'middle', gras = false, couleur, opacite = 1, base = 'middle', dy = 0, dx = 0 } = {}) {
  const style = `font-size:calc(var(--k,1)*${px}px);stroke-width:calc(var(--k,1)*${r(px * 0.28)}px)${couleur ? `;fill:${couleur}` : ''}`;
  return `<text x="${r(x)}" y="${r(y)}"${dy ? ` dy="${dy}em"` : ''}${dx ? ` dx="${dx}em"` : ''} style="${style}" text-anchor="${ancre}" dominant-baseline="${base}"${gras ? ' font-weight="700"' : ''} opacity="${opacite}" paint-order="stroke" stroke="var(--surface)" stroke-linejoin="round">${echapper(t)}</text>`;
}
const mm = (n) => fmtNombre(n, 0);

/* ---------- Vue du mur ---------- */
/* affichage : 'zones' (zones colorées et cotes), 'lumiere' (simulation), 'image' (image visée)
   ou 'comparer' (curseur entre l'image visée et la simulation ; comparer = position du curseur, 0 à 1). */
export function dessinerMur(scene, { affichage = 'zones', calcul = null, comparer = 0.5 } = {}) {
  const f = (p) => [p[0], -p[1]];
  const cadres = scene.surfaces.map((S) => boiteDe(S.cadre));
  const tout = unionBoites(cadres);
  // Applique : l'image entoure un petit cadre fixé au mur ; on cadre la vue sur elle, pas sur toute la pièce.
  const app = scene.projet.boite.type === 'applique';
  let vue = tout;
  if (app) {
    const bs = scene.panneaux.flatMap((P) => P.zones.map((z) => boiteDe(z.poly)));
    const im0 = scene.projet.image;
    if (im0.mode === 'continue' && im0.source) { const l = im0.largeur, hh = l * im0.source.h / im0.source.l; bs.push({ x0: im0.x - l / 2, y0: im0.y - hh / 2, x1: im0.x + l / 2, y1: im0.y + hh / 2 }); }
    if (bs.length) {
      const b = unionBoites(bs), m = Math.max(b.l, b.h) * 0.08;
      const x0 = Math.max(tout.x0, b.x0 - m), x1 = Math.min(tout.x1, b.x1 + m), y0 = Math.max(tout.y0, b.y0 - m), y1 = Math.min(tout.y1, b.y1 + m);
      if (x1 > x0 && y1 > y0) vue = { x0, y0, x1, y1, l: x1 - x0, h: y1 - y0 };
    }
  }
  const u = Math.max(vue.l, vue.h) / 75;
  // LED RGB : simulation en blanc, teintée en direct par un filtre (centre.js change la couleur à chaque image).
  const anim = anime(scene.projet.led) && (affichage === 'lumiere' || affichage === 'comparer');
  const coulSim = anim ? '#ffffff' : scene.led.couleur, filtre = anim ? ' filter="url(#teinte-led)"' : '';
  let html = `<defs><filter id="teinte-led" color-interpolation-filters="sRGB"><feColorMatrix id="matrice-led" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0"/></filter><pattern id="hachure" width="${r(u * 0.8)}" height="${r(u * 0.8)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${r(u * 0.3)}" height="${r(u * 0.8)}" fill="var(--danger)" opacity=".6"/></pattern></defs>`;

  scene.surfaces.forEach((S, i) => {
    const b = cadres[i];
    html += `<rect x="${r(b.x0)}" y="${r(-b.y1)}" width="${r(b.l)}" height="${r(b.h)}" fill="var(--mur)" stroke="var(--mur-trait)" stroke-width="1.5" ${NSE}/>`;
    let g = '';
    for (let x = Math.ceil(b.x0 / 100) * 100; x <= b.x1; x += 100) g += `<line x1="${x}" y1="${r(-b.y1)}" x2="${x}" y2="${r(-b.y0)}" stroke-width="${x % 500 === 0 ? 1 : 0.5}" ${NSE}/>`;
    for (let y = Math.ceil(b.y0 / 100) * 100; y <= b.y1; y += 100) g += `<line x1="${r(b.x0)}" y1="${-y}" x2="${r(b.x1)}" y2="${-y}" stroke-width="${y % 500 === 0 ? 1 : 0.5}" ${NSE}/>`;
    html += `<g stroke="var(--mur-trait)" opacity=".7">${g}</g>`;
    html += texte(b.x0, -b.y1, S.nom + (S.id === 'plafond' ? ' (déplié au-dessus du mur)' : ''), 13, { ancre: 'start', gras: true, opacite: 0.75, dx: 0.6, dy: 1.1 });
  });
  const murB = cadres[0];
  // Lumière simulée ou image visée, posées sur le mur
  const sim = calcul?.simulation;
  const image = (ra, attr = '') => (ra ? `<image href="${ra.url}" x="${r(ra.x)}" y="${r(ra.y)}" width="${r(ra.l)}" height="${r(ra.h)}" preserveAspectRatio="none"${attr}/>` : '');
  if (affichage === 'comparer' && sim) {
    // Avant / après : image voulue à gauche du curseur, projection simulée à droite.
    const rc = rasterSimulation(sim, 'cible', coulSim), rl = rasterSimulation(sim, 'lumiere', coulSim);
    const xc = rl.x + rl.l * comparer;
    html += image(rc) + `<clipPath id="clip-comparer"><rect id="rect-comparer" x="${r(xc)}" y="${r(rl.y - 1e5)}" width="${r(2e5)}" height="${r(2e5 + rl.h)}"/></clipPath>`;
    html += image(rl, ' clip-path="url(#clip-comparer)"' + filtre);
    html += `<line id="ligne-comparer" x1="${r(xc)}" x2="${r(xc)}" y1="${r(rl.y)}" y2="${r(rl.y + rl.h)}" stroke="var(--accent)" stroke-width="2.5" ${NSE}/>`;
    html += `<g id="etiq-comparer">${texte(xc, rl.y, 'Image voulue', 12, { ancre: 'end', gras: true, dx: -0.6, dy: 1.2, couleur: 'var(--accent)' })}${texte(xc, rl.y, 'Simulation', 12, { ancre: 'start', gras: true, dx: 0.6, dy: 1.2, couleur: 'var(--accent)' })}</g>`;
  } else if (affichage !== 'zones' && sim) {
    html += image(rasterSimulation(sim, affichage === 'image' ? 'cible' : 'lumiere', coulSim), affichage === 'image' ? '' : filtre);
  }
  if (!scene.sol) html += texte(murB.x0, -murB.y0, 'Sol', 12, { ancre: 'start', opacite: 0.6, dx: 0.6, dy: -0.9 });
  // Applique : le cadre posé sur le mur (le fond et l'épaisseur des côtés) cache le mur derrière lui.
  let cadreApplique = '';
  if (app) {
    const fd = scene.panneaux.find((P) => P.role === 'fond');
    if (fd) {
      const e = Math.max(0, +scene.projet.boite.epaisseur || 0), b = boiteDe(fd.coins.map((X) => [X[0], X[1]]));
      cadreApplique = `<rect x="${r(b.x0 - e)}" y="${r(-b.y1 - e)}" width="${r(b.l + 2 * e)}" height="${r(b.h + 2 * e)}" fill="var(--materiau)" stroke="var(--fg)" stroke-width="1.5" ${NSE}/>`
        + `<rect x="${r(b.x0)}" y="${r(-b.y1)}" width="${r(b.l)}" height="${r(b.h)}" fill="none" stroke="var(--fg)" stroke-opacity=".5" stroke-width="0.8" ${NSE}/>`
        + texte(b.x0 + b.l / 2, -b.y0, 'Cadre', 11, { opacite: 0.75, dy: -0.9 });
    }
  }

  // Zones éclairées par chaque panneau
  let etiquettes = '';
  const zones = affichage === 'zones';
  for (const P of scene.panneaux) for (const z of P.zones) {
    html += zones
      ? `<polygon points="${pts(z.poly, f)}" fill="${P.couleur}" fill-opacity=".28" stroke="${P.couleur}" stroke-width="1.5" stroke-linejoin="round" ${NSE}/>`
      : `<polygon points="${pts(z.poly, f)}" fill="none" stroke="${P.couleur}" stroke-width="1.2" stroke-opacity=".8" stroke-dasharray="5 4" stroke-linejoin="round" ${NSE}/>`;
    if (!zones) continue;
    const c = centroide(z.poly);
    etiquettes += texte(c[0], -c[1], P.nom, 12, { gras: true, dy: -0.5 });
    etiquettes += texte(c[0], -c[1], `×${fmtNombre(z.mesures.grossissement, 1)}`, 11, { opacite: 0.8, dy: 0.9 });
  }
  if (zones) for (const rc of scene.recouvrements) html += `<polygon points="${pts(rc.poly, f)}" fill="url(#hachure)" stroke="var(--danger)" stroke-width="1" ${NSE}/>`;

  // Cadre de l'image continue
  const p = scene.projet;
  if (affichage === 'image' && p.image.mode === 'continue' && p.image.source) {
    const l = p.image.largeur, hh = l * p.image.source.h / p.image.source.l, x0 = p.image.x - l / 2, y1 = p.image.y + hh / 2;
    html += `<rect x="${r(x0)}" y="${r(-y1)}" width="${r(l)}" height="${r(hh)}" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="8 5" ${NSE}/>`;
    etiquettes += texte(x0 + l / 2, -y1, `Image : ${mm(l)} × ${mm(hh)} mm`, 12, { gras: true, couleur: 'var(--accent)', dy: -0.9 });
  }

  // Taille de l'image et du carré central
  const im = scene.mesures.imageMur;
  if (im && zones) {
    html += `<rect x="${r(im.x0)}" y="${r(-im.y1)}" width="${r(im.l)}" height="${r(im.h)}" fill="none" stroke="var(--fg)" stroke-dasharray="6 5" stroke-width="1" opacity=".55" ${NSE}/>`;
    const limite = scene.mesures.imageLimitee ? (scene.sol ? ' (coupée par le bord de la zone)' : ' (coupée par la pièce)') : '';
    etiquettes += texte(im.x0 + im.l / 2, -im.y0, `Image : ${mm(im.l)} × ${mm(im.h)} mm${limite}`, 12, { gras: true, dy: 1.4 });
  }
  const c = scene.mesures.centrale;
  if (c && c.surface === 'mur' && zones) etiquettes += texte(c.boite.x0 + c.boite.l / 2, -c.boite.y1, `${mm(c.boite.l)} × ${mm(c.boite.h)} mm`, 12, { dy: -0.8 });

  html += cadreApplique;
  // Repères : point en face de la LED, axe de la lampe
  const cr = u * 0.6;
  html += `<path d="M${-cr} 0H${cr}M0 ${-cr}V${cr}" stroke="var(--fg)" stroke-width="1.5" ${NSE}/>`;
  const ax = scene.mesures.axeMur;
  if (ax && Math.hypot(ax[0], ax[1]) > 1) html += `<circle cx="${r(ax[0])}" cy="${r(-ax[1])}" r="${r(cr * 0.8)}" fill="none" stroke="var(--accent)" stroke-width="2" ${NSE}/>`;

  // Échelle
  const ech = app ? 100 : 500, ex = vue.x1 - u * 1 - ech, ey = -vue.y0 - u * 1.2;
  html += `<path d="M${r(ex)} ${r(ey)}h${ech}" stroke="var(--fg)" stroke-width="3" ${NSE}/>` + texte(ex + ech / 2, ey, `${ech} mm`, 11, { dy: -0.9 });

  return { html: html + etiquettes, boite: { x: vue.x0, y: -vue.y1, l: vue.l, h: vue.h } };
}

/* ---------- Vue de la boîte (trois vues, repère de la boîte) ---------- */
const VUES_BOITE = [
  { titre: 'Vue de derrière (le mur est au fond)', f: (p) => [p[0], -p[1]] },
  { titre: 'Vue de dessus (le mur est en haut)', f: (p) => [p[0], -p[2]] },
  { titre: 'Vue de droite (le mur est à droite)', f: (p) => [p[2], -p[1]] },
];

export function dessinerBoite(scene, portrait) {
  const L = scene.led.boite;
  const tous = scene.panneaux.flatMap((P) => P.coinsBoite).concat([L]);
  const tailleBoite = Math.max(...['0', '1', '2'].map((k) => Math.max(...tous.map((p) => p[k])) - Math.min(...tous.map((p) => p[k]))), 1);
  const u = tailleBoite / 22;
  const portee = tailleBoite * 0.75;
  // Rayons : depuis la LED, vers les coins des parties de fenêtres qui atteignent une surface
  const rayons = [];
  for (const P of scene.panneaux) for (const z of P.zones) for (const X of z.poly3) {
    const B = scene.versBoite(X), d = [B[0] - L[0], B[1] - L[1], B[2] - L[2]], n = Math.hypot(...d) || 1;
    rayons.push({ couleur: P.couleur, fin: [L[0] + d[0] / n * (n + portee), L[1] + d[1] / n * (n + portee), L[2] + d[2] / n * (n + portee)] });
  }
  let html = '', x0 = 0, y0 = 0;
  const morceaux = [];
  for (const V of VUES_BOITE) {
    const b = boiteDe(tous.map(V.f));
    let s = '';
    for (const ray of rayons) {
      const a = V.f(L), e = V.f(ray.fin);
      s += `<line x1="${r(a[0])}" y1="${r(a[1])}" x2="${r(e[0])}" y2="${r(e[1])}" stroke="${ray.couleur}" stroke-width="1" opacity=".35" ${NSE}/>`;
    }
    const ordre = [...scene.panneaux].sort((a, b2) => (estOpaque(a) ? -1 : 0) - (estOpaque(b2) ? -1 : 0));
    for (const P of ordre) {
      if (P.fenetreBoite && !estOpaque(P)) s += `<polygon points="${pts(P.fenetreBoite, V.f)}" fill="${P.couleur}" fill-opacity=".12" stroke="${P.couleur}" stroke-dasharray="4 3" stroke-width="1" ${NSE}/>`;
      s += `<polygon points="${pts(P.coinsBoite, V.f)}" fill="none" stroke="${estOpaque(P) ? 'var(--muted)' : P.couleur}" stroke-width="${P.role === 'ouverture' ? 1 : 2}" stroke-linejoin="round" ${NSE}/>`;
    }
    // Applique : la tige qui porte la LED, plantée dans le fond (Z = 0).
    if (scene.projet.boite.type === 'applique') {
      const a = V.f(L), e = V.f([L[0], L[1], 0]);
      s += `<line x1="${r(a[0])}" y1="${r(a[1])}" x2="${r(e[0])}" y2="${r(e[1])}" stroke="var(--muted)" stroke-width="3" stroke-linecap="round" ${NSE}/>`;
    }
    const l = V.f(L), rl = Math.max(scene.led.taille / 2, u * 0.25);
    s += `<circle cx="${r(l[0])}" cy="${r(l[1])}" r="${r(rl * 2.2)}" fill="${scene.led.couleur}" opacity=".35"/><circle cx="${r(l[0])}" cy="${r(l[1])}" r="${r(rl)}" fill="${scene.led.couleur}" stroke="var(--accent)" stroke-width="1.5" ${NSE}/>`;
    morceaux.push({ s, b, titre: V.titre });
  }
  const ecart = tailleBoite * 0.45;
  const boites = [];
  for (const m of morceaux) {
    const dx = x0 - m.b.x0, dy = y0 - m.b.y0;
    html += `<g transform="translate(${r(dx)} ${r(dy)})">${m.s}</g>`;
    html += texte(x0 + m.b.l / 2, y0, m.titre, 12, { opacite: 0.75, gras: true, dy: -1.3 });
    boites.push({ x0, y0: y0 - u * 2.2, x1: x0 + m.b.l, y1: y0 + m.b.h });
    if (portrait) y0 += m.b.h + ecart + u * 2; else x0 += m.b.l + ecart;
  }
  const tb = unionBoites(boites);
  return { html, boite: { x: tb.x0, y: tb.y0, l: tb.l, h: tb.h } };
}

/* ---------- Vue éclatée (montage) : pièces numérotées, écartées le long de leur normale ---------- */
export function dessinerEclate(calcul) {
  const v = vueEclatee(calcul?.assemblage);
  if (!v) return { html: texte(0, 0, 'Vue éclatée : en attente du calcul des pièces…', 13, { opacite: 0.7 }), boite: { x: -150, y: -40, l: 300, h: 80 } };
  let html = '';
  for (const f of v.formes) {
    html += `<polygon points="${pts(f.pts, (p) => p)}" fill="${f.couleur}" fill-opacity="${f.dos ? 0.32 : 0.55}" stroke="${f.couleur}" stroke-width="1.6" stroke-linejoin="round" ${NSE}/>`;
    html += `<polygon points="${pts(f.pts, (p) => p)}" fill="none" stroke="var(--fg)" stroke-opacity=".45" stroke-width="0.8" stroke-linejoin="round" ${NSE}/>`;
  }
  // Numéros au-dessus de tout, dans une pastille.
  for (const f of v.formes) {
    const [x, y] = f.centre;
    html += `<circle cx="${r(x)}" cy="${r(y)}" style="r:calc(var(--k,1)*11px)" fill="var(--surface)" stroke="${f.couleur}" stroke-width="2" ${NSE}/>`;
    html += texte(x, y, String(f.numero), 12, { gras: true });
  }
  const b = v.boite, m = v.taille * 0.08;
  html += texte(b.x0 + b.l / 2, b.y0 - m, 'Vue éclatée · numéros gravés sur les pièces', 12, { gras: true, opacite: 0.75 });
  return { html, boite: { x: b.x0 - m, y: b.y0 - m * 2.2, l: b.l + 2 * m, h: b.h + m * 3.2 } };
}

/* ---------- Vue d'ensemble : lampe et mur, de dessus et de côté (repère monde) ---------- */
function enveloppe(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const croix = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const bas = [], haut = [];
  for (const q of p) { while (bas.length >= 2 && croix(bas.at(-2), bas.at(-1), q) <= 0) bas.pop(); bas.push(q); }
  for (const q of p.reverse()) { while (haut.length >= 2 && croix(haut.at(-2), haut.at(-1), q) <= 0) haut.pop(); haut.push(q); }
  return bas.slice(0, -1).concat(haut.slice(0, -1));
}

export function dessinerEnsemble(scene, portrait) {
  if (scene.sol) return dessinerEnsembleSol(scene, portrait);
  const m = scene.projet.mur, D = m.distance;
  // Applique : la lampe est collée au mur, on cadre sur l'image qui l'entoure (et pas sur toute la pièce).
  const app = scene.projet.boite.type === 'applique';
  let E = 0;
  if (app) for (const P of scene.panneaux) for (const z of P.zones) for (const q of z.poly) E = Math.max(E, Math.abs(q[0]), Math.abs(q[1]));
  E = Math.min(Math.max(E * 1.1, 150), m.largeur / 2);
  const Hc = app ? Math.min(m.distancePlafond, E) : m.distancePlafond, Hs = app ? Math.min(m.hauteurLed, E) : m.hauteurLed;
  const W2 = app ? E : m.largeur / 2, recul = app ? E * 0.45 : Math.max(300, D * 0.35);
  const vues = [
    { titre: 'Vue de dessus (le mur est en haut)', f: (p) => [p[0], -p[2]], cadre: [[-W2, app ? -recul : -D * 0.25], [W2, D * 1.05]].map(([x, z]) => [x, -z]) },
    { titre: 'Vue de côté (le mur est à droite)', f: (p) => [p[2], -p[1]], cadre: [[-recul, -Hs], [D, Hc]].map(([z, y]) => [z, -y]) },
  ];
  const u = (app ? E : Math.max(D, m.largeur / 2, Hc + m.hauteurLed)) / 40;
  let html = '', x0 = 0, y0 = 0;
  const boites = [];
  vues.forEach((V, i) => {
    let s = '';
    const bc = boiteDe(V.cadre);
    if (i === 0) {
      s += `<line x1="${-W2}" y1="${-D}" x2="${W2}" y2="${-D}" stroke="var(--fg)" stroke-width="3" ${NSE}/>` + texte(W2, -D, 'Mur', 13, { ancre: 'end', gras: true, dy: -0.8 });
    } else {
      const zmin = bc.x0;
      if (app) s += `<line x1="${r(D)}" y1="${r(Hs)}" x2="${r(D)}" y2="${r(-Hc)}" stroke="var(--fg)" stroke-width="3" ${NSE}/>` + texte(D, -Hc, 'Mur', 13, { ancre: 'end', gras: true, dx: -0.4, dy: 1.1 });
      else {
        s += `<path d="M${r(zmin)} ${m.hauteurLed}H${D}V${-Hc}H${r(zmin)}" fill="none" stroke="var(--fg)" stroke-width="3" ${NSE}/>`;
        s += texte(D, -Hc / 2, 'Mur', 13, { ancre: 'end', gras: true, dx: -0.4 }) + texte(zmin, m.hauteurLed, 'Sol', 12, { ancre: 'start', opacite: 0.7, dx: 0.4, dy: -0.8 }) + texte(zmin, -Hc, m.plafond ? 'Plafond (projeté)' : 'Plafond', 12, { ancre: 'start', opacite: 0.7, dx: 0.4, dy: 1.1 });
      }
    }
    // Faisceaux : du point LED vers chaque zone éclairée
    for (const P of scene.panneaux) for (const z of P.zones) {
      const S = scene.surfaces.find((x) => x.id === z.surface);
      const coins = z.poly.map((q) => V.f(pointSurface(S, q)));
      const env = enveloppe([[0, 0], ...coins]);
      s += `<polygon points="${pts(env, (p) => p)}" fill="${P.couleur}" fill-opacity=".14" stroke="${P.couleur}" stroke-opacity=".5" stroke-width="1" ${NSE}/>`;
    }
    for (const P of scene.panneaux) s += `<polygon points="${pts(P.coins, V.f)}" fill="none" stroke="${estOpaque(P) ? 'var(--muted)' : P.couleur}" stroke-width="2" ${NSE}/>`;
    if (app) { const fd = scene.panneaux.find((P) => P.role === 'fond'), e = V.f([0, 0, fd ? fd.distance : 0]); s += `<line x1="0" y1="0" x2="${r(e[0])}" y2="${r(e[1])}" stroke="var(--muted)" stroke-width="3" stroke-linecap="round" ${NSE}/>`; }
    s += `<circle cx="0" cy="0" r="${r(u * 0.3)}" fill="${scene.led.couleur}" stroke="var(--accent)" stroke-width="1.5" ${NSE}/>`;
    s += texte(0, 0, 'LED', 11, { ancre: 'start', dx: 0.8, dy: 1.1 });
    const dx = x0 - bc.x0, dy = y0 - bc.y0;
    html += `<g transform="translate(${r(dx)} ${r(dy)})">${s}</g>`;
    html += texte(x0 + bc.l / 2, y0, V.titre, 12, { opacite: 0.75, gras: true, dy: -1.3 });
    boites.push({ x0, y0: y0 - u * 2.2, x1: x0 + bc.l, y1: y0 + bc.h });
    if (portrait) y0 += bc.h + u * 4; else x0 += bc.l + u * (app ? 14 : 3); // applique : vues étroites, titres plus larges
  });
  const tb = unionBoites(boites);
  return { html, boite: { x: tb.x0, y: tb.y0, l: tb.l, h: tb.h } };
}

/* Sol : la lampe au-dessus du sol, vue de face et de côté (le sol en bas), et la tour s'il y en a une. */
function dessinerEnsembleSol(scene, portrait) {
  const m = scene.projet.mur, D = m.distance;
  let E = 0;
  for (const P of scene.panneaux) for (const z of P.zones) for (const q of z.poly) E = Math.max(E, Math.abs(q[0]), Math.abs(q[1]));
  E = Math.min(Math.max(E * 1.1, D * 0.6, 200), Math.max(m.largeur, m.profondeur || 0) / 2);
  let haut = 0;
  for (const P of scene.panneaux) for (const X of P.coins) haut = Math.min(haut, X[2]);
  const recul = Math.max(-haut * 1.3, D * 0.2);
  const vues = [
    { titre: 'Vue de face (le sol est en bas)', f: (p) => [p[0], p[2]], k: 0 },
    { titre: 'Vue de côté (le sol est en bas)', f: (p) => [p[1], p[2]], k: 1 },
  ];
  const u = Math.max(E, D) / 40;
  let html = '', x0 = 0, y0 = 0;
  const boites = [];
  const ep = Math.max(0, +scene.projet.boite.epaisseur || 0);
  let bas0 = -Infinity;
  for (const P of scene.panneaux) for (const X of P.coins) bas0 = Math.max(bas0, X[2]);
  for (const V of vues) {
    const bc = { x0: -E, y0: -recul, x1: E, y1: D * 1.04 }; bc.l = bc.x1 - bc.x0; bc.h = bc.y1 - bc.y0;
    let s = `<line x1="${r(-E)}" y1="${r(D)}" x2="${r(E)}" y2="${r(D)}" stroke="var(--fg)" stroke-width="3" ${NSE}/>` + texte(E, D, 'Sol', 13, { ancre: 'end', gras: true, dy: 1.1 });
    for (const P of scene.panneaux) for (const z of P.zones) {
      const S = scene.surfaces.find((x) => x.id === z.surface);
      const env = enveloppe([[0, 0], ...z.poly.map((q) => V.f(pointSurface(S, q)))]);
      s += `<polygon points="${pts(env, (p) => p)}" fill="${P.couleur}" fill-opacity=".14" stroke="${P.couleur}" stroke-opacity=".5" stroke-width="1" ${NSE}/>`;
    }
    for (const P of scene.panneaux) s += `<polygon points="${pts(P.coins, V.f)}" fill="none" stroke="${estOpaque(P) ? 'var(--muted)' : P.couleur}" stroke-width="2" ${NSE}/>`;
    if (m.tour > 0 && bas0 + ep < D) {
      const fd = scene.panneaux.find((P) => P.role === 'fond'), cx = fd ? V.f(fd.repere.O)[0] : 0, w = m.tour / 2;
      s += `<rect x="${r(cx - w)}" y="${r(bas0 + ep)}" width="${r(m.tour)}" height="${r(D - bas0 - ep)}" fill="var(--muted)" fill-opacity=".35" stroke="var(--muted)" stroke-width="1.5" ${NSE}/>`;
      s += texte(cx + w, (bas0 + D) / 2, 'Tour', 11, { ancre: 'start', dx: 0.5, opacite: 0.8 });
    } else if (!(m.tour > 0)) s += `<line x1="0" y1="${r(-recul)}" x2="0" y2="${r(Math.min(0, haut))}" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 3" ${NSE}/>`;
    s += `<circle cx="0" cy="0" r="${r(u * 0.3)}" fill="${scene.led.couleur}" stroke="var(--accent)" stroke-width="1.5" ${NSE}/>` + texte(0, 0, 'LED', 11, { ancre: 'start', dx: 0.8, dy: -0.9 });
    s += texte(-E, D / 2, `${mm(D)} mm`, 11, { ancre: 'start', dx: 0.4, opacite: 0.7 });
    html += `<g transform="translate(${r(x0 - bc.x0)} ${r(y0 - bc.y0)})">${s}</g>`;
    html += texte(x0 + bc.l / 2, y0, V.titre, 12, { opacite: 0.75, gras: true, dy: -1.3 });
    boites.push({ x0, y0: y0 - u * 2.2, x1: x0 + bc.l, y1: y0 + bc.h });
    if (portrait) y0 += bc.h + u * 4; else x0 += bc.l + u * 3;
  }
  const tb = unionBoites(boites);
  return { html, boite: { x: tb.x0, y: tb.y0, l: tb.l, h: tb.h } };
}

/* ---------- Pochoirs à plat, vus de l'extérieur, avec leurs cotes ----------
   Avec les ponts (vert : automatiques, orange : ajoutés à la main), les zones signalées
   (orange : détail plus fin que le flou de la LED ; violet : matière trop fine ; rouge : trou refermé
   par l'épaisseur), le repère de biais (cyan) et les ponts retirés (croix).
   Renvoie aussi la place de chaque pièce, pour retrouver le point (u, v) cliqué. */
export const COULEURS_CONTROLES = { flou: 'var(--attention)', casse: '#a855f7', bouche: 'var(--danger)' };
export function dessinerPochoirs(calcul, portrait, { pointA = null } = {}) {
  // Pièces complètes (créneaux, trous du fond) si l'assemblage est calculé, puis les accessoires (support, trappe).
  const asm = calcul?.assemblage, parId = new Map((asm?.pieces || []).map((p) => [p.id, p]));
  const pieces = (calcul?.pochoirs || []).map((po) => { const pc = parId.get(po.id) || null, contour = pc?.contourNominal || po.contour; return { po, pc, contour, b: boiteDe(contour) }; })
    .concat((asm?.pieces || []).filter((p) => p.type === 'accessoire').map((pc) => ({ po: null, pc, contour: pc.contourNominal, b: boiteDe(pc.contourNominal) })));
  if (!pieces.length) return { html: '', boite: { x: 0, y: 0, l: 100, h: 100 }, pieces: [] };
  const retires = calcul?.projet?.fabrication?.retires || {};
  const taille = Math.max(...pieces.map((x) => Math.max(x.b.l, x.b.h)));
  const ecart = taille * 0.32, parLigne = portrait ? 2 : Math.min(3, Math.ceil(Math.sqrt(pieces.length)));
  let html = '', x0 = 0, y0 = 0, hLigne = 0;
  const boites = [], places = [];
  pieces.forEach((pc, i) => {
    if (i && i % parLigne === 0) { x0 = 0; y0 += hLigne + ecart * 1.6; hLigne = 0; }
    const { b } = pc, piece = pc.pc;
    const dx = x0 - b.x0, dy = y0 + b.y1; // (u, v) → (u + dx, −v + dy)
    const g = (q) => [q[0] + dx, -q[1] + dy];
    const chemin = (poly) => 'M' + poly.map((q) => { const [x, y] = g(q); return `${r(x)} ${r(y)}`; }).join('L') + 'Z';
    const ligne = (pl) => 'M' + pl.map((q) => { const [x, y] = g(q); return `${r(x)} ${r(y)}`; }).join('L');
    const trous = piece?.trousNominal || [];
    const cx = x0 + b.l / 2, e = taille * 0.05;
    const titre = (piece?.numero ? `${piece.numero} · ` : '') + (pc.po?.nom || piece.nom) + (piece?.quantite > 1 ? ` ×${piece.quantite}` : '');
    if (!pc.po) {
      // Accessoire : trappe, plaques du support, cales.
      html += `<path d="${chemin(pc.contour)}${trous.map(chemin).join('')}" fill="var(--materiau)" fill-rule="evenodd" stroke="var(--fg)" stroke-opacity=".6" stroke-width="1.2" stroke-linejoin="round" ${NSE}/>`;
      if (piece.led) { const [lx, ly] = g(piece.led); html += `<circle cx="${r(lx)}" cy="${r(ly)}" r="${r(taille / 60)}" fill="var(--accent)"/>`; }
      html += texte(cx, y0 + b.h, titre, 12, { gras: true, dy: 1.3 });
      html += texte(cx, y0 + b.h, `${mm1(b.l)} × ${mm1(b.h)} mm`, 11, { dy: 2.7, opacite: 0.8 });
      boites.push({ x0: x0 - e, y0: y0 - e, x1: x0 + b.l, y1: y0 + b.h + taille * 0.18 });
      x0 += b.l + ecart;
      hLigne = Math.max(hLigne, b.h);
      return;
    }
    const po = pc.po;
    places.push({ id: po.id, dx, dy, x0, y0, l: b.l, h: b.h });
    const matiere = estOpaque(po) || po.role === 'pochoir';
    html += `<path d="${chemin(pc.contour)}${po.boucles.map(chemin).join('')}${trous.map(chemin).join('')}" fill="var(--materiau)" fill-rule="evenodd" stroke="${po.couleur}" stroke-width="1.5" stroke-linejoin="round" ${NSE}/>`;
    if (piece && pc.contour !== po.contour) html += `<path d="${chemin(po.contour)}" fill="none" stroke="var(--fg)" stroke-opacity=".35" stroke-width="0.8" stroke-dasharray="2 3" ${NSE}/>`;
    if (trous.length) html += `<path d="${trous.map(chemin).join('')}" fill="none" stroke="var(--fg)" stroke-width="0.8" stroke-opacity=".7" ${NSE}/>`;
    if (po.boucles.length) html += `<path d="${po.boucles.map(chemin).join('')}" fill="none" stroke="var(--fg)" stroke-width="0.8" stroke-opacity=".7"${po.mode === 'gravure' ? ' stroke-dasharray="2 2"' : ''} ${NSE}/>`;
    for (const [cle, coul] of Object.entries(COULEURS_CONTROLES)) {
      const c = po.controles?.[cle];
      if (c?.boucles?.length) html += `<path d="${c.boucles.map(chemin).join('')}" fill="${coul}" fill-opacity="${cle === 'bouche' ? 0.45 : 0.75}" fill-rule="evenodd" stroke="${coul}" stroke-width="0.6" ${NSE}/>`;
    }
    if (po.biais?.length) html += `<path d="${po.biais.map(chemin).join('')}" fill="none" stroke="#00b8c8" stroke-width="1" stroke-dasharray="3 2" ${NSE}/>`;
    for (const k of po.ilots) if (po.mode !== 'gravure') html += `<path d="${chemin(po.boucles[k])}" fill="none" stroke="var(--danger)" stroke-width="2.2" ${NSE}/>`;
    for (const pt of po.ponts || []) html += `<path d="${ligne(pt.chemin)}" fill="none" stroke="${pt.manuel ? 'var(--accent)' : 'var(--ok)'}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".9" ${NSE}/>`;
    const croix = taille / 70;
    for (const q of retires[po.id] || []) {
      const [x, y] = g(q);
      html += `<path d="M${r(x - croix)} ${r(y - croix)}L${r(x + croix)} ${r(y + croix)}M${r(x - croix)} ${r(y + croix)}L${r(x + croix)} ${r(y - croix)}" stroke="var(--danger)" stroke-width="2.2" stroke-linecap="round" ${NSE}/>`;
    }
    if (pointA && pointA.id === po.id) { const [x, y] = g([pointA.u, pointA.v]); html += `<circle cx="${r(x)}" cy="${r(y)}" r="${r(croix * 1.2)}" fill="var(--accent)" stroke="var(--surface)" stroke-width="1.5" ${NSE}/>`; }
    if (po.fenetre && matiere && po.role === 'pochoir') html += `<polygon points="${pts(po.fenetre, g)}" fill="none" stroke="var(--muted)" stroke-width="0.8" stroke-dasharray="3 3" ${NSE}/>`;
    if (po.led) { const [lx, ly] = g(po.led); html += `<circle cx="${r(lx)}" cy="${r(ly)}" r="${r(taille / 60)}" fill="var(--accent)"/>`; }
    // Cotes : largeur au-dessus, hauteur à gauche
    const haut = y0, gauche = x0;
    html += `<path d="M${r(x0)} ${r(haut - e)}h${r(b.l)}M${r(x0)} ${r(haut - e * 1.5)}v${r(e)}M${r(x0 + b.l)} ${r(haut - e * 1.5)}v${r(e)}" stroke="var(--muted)" stroke-width="1" ${NSE}/>`;
    html += texte(cx, haut - e, `${mm1(b.l)} mm`, 11, { dy: -0.7, opacite: 0.85 });
    html += `<path d="M${r(gauche - e)} ${r(y0)}v${r(b.h)}M${r(gauche - e * 1.5)} ${r(y0)}h${r(e)}M${r(gauche - e * 1.5)} ${r(y0 + b.h)}h${r(e)}" stroke="var(--muted)" stroke-width="1" ${NSE}/>`;
    html += `<g transform="translate(${r(gauche - e)} ${r(y0 + b.h / 2)}) rotate(-90)">${texte(0, 0, `${mm1(b.h)} mm`, 11, { dy: -0.7, opacite: 0.85 })}</g>`;
    // Nom et bilan sous la pièce
    const s = po.stats, gravure = po.mode === 'gravure', ilots = gravure ? 0 : s.ilots;
    let bilan;
    if (po.role !== 'pochoir') {
      const sp = asm?.fond?.support;
      bilan = po.role === 'fond' ? (sp?.type === 'tige' ? 'fond · tige de la LED, suspension' : sp && sp.type !== 'aucun' ? `fond · support ${sp.type === 'croix' ? 'en croix' : 'en cales'}` : 'fond · repère LED') : 'plein';
    }
    else {
      bilan = `${s.trous} ${gravure ? 'zone' : 'trou'}${s.trous > 1 ? 's' : ''}`;
      if (s.ponts) bilan += ` · ${s.ponts} pont${s.ponts > 1 ? 's' : ''}`;
      if (ilots) bilan += ` · ${ilots} îlot${ilots > 1 ? 's' : ''} !`;
      if (s.passe != null && s.passe < 0.9) bilan += ` · ${fmtNombre(s.passe * 100, 0)} % lum.`;
    }
    html += texte(cx, y0 + b.h, titre, 12, { gras: true, dy: 1.3 });
    html += texte(cx, y0 + b.h, bilan, 11, { dy: 2.7, opacite: 0.8, couleur: ilots ? 'var(--danger)' : undefined });
    boites.push({ x0: x0 - e * 3, y0: y0 - e * 3, x1: x0 + b.l, y1: y0 + b.h + taille * 0.18 });
    x0 += b.l + ecart;
    hLigne = Math.max(hLigne, b.h);
  });
  const tb = unionBoites(boites);
  return { html, boite: { x: tb.x0, y: tb.y0, l: tb.l, h: tb.h }, pieces: places };
}

/* Pièce et point (u, v) sous un point du dessin (x, y). */
export function pieceSous(pieces, x, y) {
  const p = pieces.find((q) => x >= q.x0 - 1 && x <= q.x0 + q.l + 1 && y >= q.y0 - 1 && y <= q.y0 + q.h + 1);
  return p ? { id: p.id, u: x - p.dx, v: p.dy - y } : null;
}
const mm1 = (n) => fmtNombre(n, 1);