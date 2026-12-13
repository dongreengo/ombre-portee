/* Patron carton : les panneaux à l'échelle 1, sur des pages A4, avec des languettes de collage sur les
   arêtes communes, pour monter un prototype en carton (avec la lampe du téléphone) avant le laser.
   Produit une page HTML à imprimer à 100 %. Fonction pure (texte HTML). */
import { boite } from '../geometrie/polygone.js';
import { planches, cheminFerme, transformationPiece } from './svg.js';
import { aretesCommunes } from '../geometrie/assemblage.js';

const A4 = { l: 210, h: 297 }, MARGE = 10, LANGUETTE = 8;
const n2 = (x) => String(Math.round(x * 100) / 100);
const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export { aretesCommunes };

/* Le point q est-il sur le segment [a, b] ? */
function surSegment(q, a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / L;
  return Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / L < 1e-6 && t > -1e-6 && t < L + 1e-6;
}

/* Languette trapézoïdale à l'extérieur de l'arête i du contour. */
function languette(contour, i) {
  const a = contour[i], b = contour[(i + 1) % contour.length];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const cx = contour.reduce((s, q) => s + q[0], 0) / contour.length, cy = contour.reduce((s, q) => s + q[1], 0) / contour.length;
  let n = [-d[1], d[0]];
  if ((cx - a[0]) * n[0] + (cy - a[1]) * n[1] > 0) n = [-n[0], -n[1]];
  const t = Math.min(LANGUETTE, L / 4), r = Math.min(t, L * 0.2);
  return [a, b, [b[0] + n[0] * t - d[0] * r, b[1] + n[1] * t - d[1] * r], [a[0] + n[0] * t + d[0] * r, a[1] + n[1] * t + d[1] * r]];
}

export function patronCarton(scene, pochoirs, { titre = 'Ombre Portée' } = {}) {
  const aretes = aretesCommunes(scene);
  // Languette sur le premier des deux panneaux de chaque arête commune.
  const languettes = new Map();
  for (const ar of aretes) {
    if (!languettes.has(ar.a.id)) languettes.set(ar.a.id, []);
    languettes.get(ar.a.id).push(ar.a.i);
  }
  // Chaque pièce : contour + languettes, vue de l'extérieur (le carton se monte face imprimée dehors).
  // Les n° d'arêtes sont ceux du contour du panneau (une applique a des points en plus sur son bord libre découpé).
  const pieces = pochoirs.map((po) => {
    const base = scene.panneaux.find((P) => P.id === po.id)?.contour || po.contour;
    const tabs = (languettes.get(po.id) || []).map((i) => languette(base, i));
    const pts = po.contour.concat(...tabs);
    return { ...po, contour: po.contour, base, tabs, cadre: boite(pts) };
  });
  // Rangement sur les pages : on range des « pièces » dont le contour est le cadre (avec languettes).
  const rangement = planches(pieces.map((p) => ({
    id: p.id, nom: p.nom, boucles: [], ilots: [],
    contour: [[p.cadre.x0, p.cadre.y0], [p.cadre.x1, p.cadre.y0], [p.cadre.x1, p.cadre.y1], [p.cadre.x0, p.cadre.y1]],
  })), { plaque: { l: A4.l - 2 * MARGE, h: A4.h - 2 * MARGE - 22 }, espacement: 6 });

  const pages = rangement.map((pl, ip) => {
    let corps = '';
    for (const pc of pl.pieces) {
      const p = pieces.find((x) => x.id === pc.po.id);
      const T = transformationPiece(pc), f = (q) => { const [x, y] = T(q); return [MARGE + x, MARGE + y]; };
      for (const t of p.tabs) {
        corps += `<path d="${cheminFerme(t, f)}" fill="#f1f1f1" stroke="#000" stroke-width="0.25"/>`;
        const [a, c] = [f(t[0]), f(t[1])];
        corps += `<line x1="${n2(a[0])}" y1="${n2(a[1])}" x2="${n2(c[0])}" y2="${n2(c[1])}" stroke="#fff" stroke-width="0.6"/><line x1="${n2(a[0])}" y1="${n2(a[1])}" x2="${n2(c[0])}" y2="${n2(c[1])}" stroke="#000" stroke-width="0.3" stroke-dasharray="2 1.2"/>`;
      }
      // Matière en blanc, trous en gris foncé (à découper au cutter), contour en trait plein.
      corps += `<path d="${cheminFerme(p.contour, f)}${p.boucles.map((bb) => cheminFerme(bb, f)).join('')}" fill="#fff" fill-rule="evenodd" stroke="none"/>`;
      if (p.boucles.length) corps += `<path d="${p.boucles.map((bb) => cheminFerme(bb, f)).join('')}" fill="#9a9a9a" fill-rule="evenodd" stroke="#000" stroke-width="0.2"/>`;
      // Les languettes recouvrent le contour sur les arêtes communes : le pli reste en pointillé.
      const tabsI = [...new Set(languettes.get(p.id) || [])];
      const surTab = (a, c) => tabsI.some((i) => { const s = p.base[i], e = p.base[(i + 1) % p.base.length]; return surSegment(a, s, e) && surSegment(c, s, e); });
      p.contour.forEach((a, i) => {
        if (surTab(a, p.contour[(i + 1) % p.contour.length])) return;
        const c = p.contour[(i + 1) % p.contour.length], [x1, y1] = f(a), [x2, y2] = f(c);
        corps += `<line x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}" stroke="#000" stroke-width="0.35"/>`;
      });
      const cc = boite(p.contour.map(f));
      corps += `<text x="${n2(cc.x0 + cc.l / 2)}" y="${n2(cc.y0 + cc.h * (p.led ? 0.3 : 0.5))}" font-size="${n2(Math.min(5, cc.l / 10))}" text-anchor="middle" dominant-baseline="middle" fill="#c00" font-family="sans-serif" font-weight="700" opacity=".55">${echapper(p.nom)}</text>`;
      if (p.led) {
        const [x, y] = f(p.led);
        corps += `<circle cx="${n2(x)}" cy="${n2(y)}" r="2.5" fill="none" stroke="#c00" stroke-width="0.3"/><path d="M${n2(x - 4)} ${n2(y)}h8M${n2(x)} ${n2(y - 4)}v8" stroke="#c00" stroke-width="0.3"/>`;
      }
    }
    // Contrôle d'échelle : 100 mm et un carré de 50 mm.
    const yb = A4.h - MARGE - 8;
    let regle = `<path d="M${MARGE} ${yb}h100" stroke="#000" stroke-width="0.4"/>`;
    for (let k = 0; k <= 100; k += 10) regle += `<path d="M${MARGE + k} ${yb - (k % 50 ? 1.5 : 3)}V${yb}" stroke="#000" stroke-width="0.3"/>`;
    regle += `<text x="${MARGE}" y="${yb + 4.5}" font-size="3" font-family="sans-serif">100 mm : vérifie à la règle avant de découper (impression à 100 %, sans « ajuster à la page »)</text>`;
    regle += `<text x="${A4.l - MARGE}" y="${MARGE - 3}" font-size="3" text-anchor="end" font-family="sans-serif">${echapper(titre)} · patron carton · page ${ip + 1} / ${rangement.length}</text>`;
    return `<section class="page"><svg xmlns="http://www.w3.org/2000/svg" width="${A4.l}mm" height="${A4.h}mm" viewBox="0 0 ${A4.l} ${A4.h}">${corps}${regle}</svg></section>`;
  });

  const notice = `<section class="notice"><h1>${echapper(titre)} : patron carton</h1>
<ol>
<li>Imprime à <b>100 %</b> (taille réelle, sans « ajuster à la page »). Vérifie la règle de 100 mm au bas de chaque page.</li>
<li>Colle les pages sur du carton fin (1 à 2 mm), ou imprime directement sur du papier épais.</li>
<li>Découpe au cutter les <b>zones grises</b> (ce sont les trous qui laissent passer la lumière), puis le contour de chaque panneau.</li>
<li>Plie les languettes le long des pointillés et colle-les à l'intérieur du panneau voisin.</li>
<li>Peins l'intérieur en noir mat si possible, puis place la lampe du téléphone (ou la LED) au repère rouge du fond.</li>
<li>Chaque panneau est dessiné <b>vu de l'extérieur</b> : la face imprimée va dehors.</li>
</ol>
<p>Les ponts (fines attaches dans les trous) tiennent les îlots : ne les coupe pas.</p></section>`;

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${echapper(titre)} · patron carton</title>
<style>@page { size: A4 portrait; margin: 0 } html, body { margin: 0; background: #888 } .page { width: 210mm; height: 297mm; background: #fff; margin: 0 auto 8mm; overflow: hidden; break-after: page }
.page svg { display: block } .notice { width: 190mm; margin: 0 auto 8mm; padding: 10mm; background: #fff; font: 11pt/1.45 sans-serif; box-sizing: border-box; break-after: page } .notice h1 { font-size: 16pt; margin-top: 0 }
@media print { html, body { background: #fff } .page, .notice { margin: 0 } }</style></head><body>${notice}${pages.join('')}</body></html>`;
}
