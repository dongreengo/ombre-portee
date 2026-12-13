/* Assemblage de la boîte : pièces complètes à découper (créneaux ou biseaux sur les arêtes communes),
   compensation du trait laser (kerf), fond équipé (support de LED, passage de câble, interrupteur, trappe),
   numéros et lettres d'arêtes, formes 3D pour la vue éclatée. Fonctions pures, testées.

   Créneaux sur l'arête commune aux panneaux A et B (angle intérieur θ entre eux, épaisseur e) :
   - l'arête est partagée en n segments (n impair) ; le panneau « prioritaire » a les créneaux des segments
     pairs (dont les deux bouts), l'autre ceux des segments impairs ;
   - un créneau dépasse de l'arête intérieure de e · max(1 / sin θ, 1 / tan(θ/2)) : il traverse toute
     l'épaisseur du voisin (s'il dépasse un peu, quand θ ≠ 90°, on ponce) ;
   - une encoche recule de max(0, −e / tan θ) : juste assez pour que le voisin, incliné, ne touche pas.
   Avec une priorité fixe entre panneaux, chaque coin de la boîte est rempli par un seul panneau, et deux
   pièces ne se chevauchent jamais (vérifié par les tests en 3D).
   Biseaux : chaque pièce est découpée à la taille de sa face extérieure ; l'arête intérieure est en retrait
   de e / tan(θ/2), et la coupe est inclinée de 90° − θ/2 par rapport à la verticale. */
import { RAD, soustraire, ajouter, fois, scalaire, unitaire, moyenne } from './vec.js';
import { aire, boite, retrecirConvexe, insererProfil } from './polygone.js';

const PRIORITE = ['gauche', 'droite', 'haut', 'bas', 'face', 'fond'];
const ORDRE = ['fond', 'bas', 'gauche', 'droite', 'haut', 'face'];
export const JEU_COUVERCLE = 0.15; // jeu des créneaux d'un fond amovible (mm)
const RECOUVREMENT = 8;            // la trappe dépasse de l'ouverture de 8 mm tout autour
const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const lettreArete = (k) => (k < LETTRES.length ? LETTRES[k] : LETTRES[Math.floor(k / LETTRES.length) - 1] + LETTRES[k % LETTRES.length]);

export function reglagesAssemblage(a = {}) {
  return {
    joint: 'creneaux', largeurCreneau: 12, nombreCreneaux: 0, kerf: 0.1, acces: 'couvercle',
    support: true, largeurSupport: 20, hauteurPuce: 1.5, cable: 5, interrupteur: 'rond', tige: 4, fixation: true,
    ...a, inter: { d: 12, l: 19, h: 13, ...(a.inter || {}) },
  };
}

/* Arêtes communes entre panneaux (repère de la boîte) : [{ a: {id, i}, b: {id, i} }] (i : n° du côté). */
export function aretesCommunes(scene) {
  const liste = scene.panneaux.filter((P) => P.role !== 'ouverture');
  const proche = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6;
  const res = [];
  for (let x = 0; x < liste.length; x++) for (let y = x + 1; y < liste.length; y++) {
    const A = liste[x].coinsBoite, B = liste[y].coinsBoite;
    for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) {
      const a0 = A[i], a1 = A[(i + 1) % A.length], b0 = B[j], b1 = B[(j + 1) % B.length];
      if ((proche(a0, b0) && proche(a1, b1)) || (proche(a0, b1) && proche(a1, b0))) res.push({ a: { id: liste[x].id, i }, b: { id: liste[y].id, i: j } });
    }
  }
  return res;
}

/* Angle intérieur (degrés) entre le panneau A (arête i) et le panneau B qui la partage. */
export function angleEntre(PA, i, PB) {
  const C = PA.coinsBoite, e0 = C[i], e = unitaire(soustraire(C[(i + 1) % C.length], e0));
  const vers = (P) => { let d = soustraire(moyenne(P.coinsBoite), e0); d = soustraire(d, fois(e, scalaire(d, e))); return unitaire(d); };
  return Math.acos(Math.max(-1, Math.min(1, scalaire(vers(PA), vers(PB))))) / RAD;
}

/* Côtés d'un polygone 2D : origine, direction, normale vers l'extérieur, longueur. */
function cotes(poly) {
  const s = aire(poly) >= 0 ? 1 : -1, n = poly.length;
  return poly.map((a, i) => {
    const b = poly[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-12;
    const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    return { a, d, n: s > 0 ? [d[1], -d[0]] : [-d[1], d[0]], L };
  });
}
const point = (c, t, o) => [c.a[0] + c.d[0] * t + c.n[0] * o, c.a[1] + c.d[1] * t + c.n[1] * o];
function croisement(c1, o1, c2, o2) {
  const p = point(c1, 0, o1), q = point(c2, 0, o2), det = c1.d[0] * c2.d[1] - c1.d[1] * c2.d[0];
  if (Math.abs(det) < 1e-9) return point(c1, c1.L, o1);
  const k = ((q[0] - p[0]) * c2.d[1] - (q[1] - p[1]) * c2.d[0]) / det;
  return [p[0] + c1.d[0] * k, p[1] + c1.d[1] * k];
}
/* Enlève les points doublés et les points alignés. */
function nettoyer(pts) {
  let r = pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-7; });
  r = r.filter((p, i) => {
    const a = r[(i - 1 + r.length) % r.length], b = r[(i + 1) % r.length];
    return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-9;
  });
  return r;
}

/* Contour complet d'une pièce : chaque côté i suit son profil [{t0, t1, o}] (o : décalage vers l'extérieur,
   positif = créneau ou biseau, négatif = encoche) ; les coins sont à l'intersection des lignes décalées. */
export function construireContour(contour, profils) {
  const C = cotes(contour), n = C.length, pts = [];
  for (let i = 0; i < n; i++) {
    const c = C[i], s = profils[i];
    for (let k = 1; k < s.length; k++) pts.push(point(c, s[k].t0, s[k - 1].o), point(c, s[k].t0, s[k].o));
    pts.push(croisement(c, s[s.length - 1].o, C[(i + 1) % n], profils[(i + 1) % n][0].o));
  }
  return nettoyer(pts);
}

function profilCreneaux(L, n, proprio, sortie, recul, jeu) {
  const s = [];
  for (let k = 0; k < n; k++) {
    const doigt = (k % 2 === 0) === proprio;
    let t0 = k * L / n, t1 = (k + 1) * L / n;
    if (k > 0) t0 += doigt ? jeu / 2 : -jeu / 2;
    if (k < n - 1) t1 -= doigt ? jeu / 2 : -jeu / 2;
    s.push({ t0, t1, o: doigt ? sortie : -recul });
  }
  return s;
}
function nombreSegments(L, A, ep) {
  let n;
  if (A.nombreCreneaux > 0) n = Math.max(3, Math.round(A.nombreCreneaux) | 1);
  else { const x = L / Math.max(1, A.largeurCreneau); n = Math.round(x); if (n % 2 === 0) n += x >= n ? 1 : -1; n = Math.max(3, n); }
  const mini = Math.max(2, ep);
  while (n > 3 && L / n < mini) n -= 2;
  return L / n < mini ? 0 : n;
}

/* Décale une ligne fermée de d vers sa droite (sens de parcours), avec des coins en onglet limités. */
export function decalerDroite(poly, d) {
  if (!d) return poly.map((p) => [p[0], p[1]]);
  const p = poly.filter((q, i) => { const r = poly[(i + 1) % poly.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-9; });
  const n = p.length;
  if (n < 3) return p;
  const N = p.map((a, i) => { const b = p[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; });
  const out = [];
  for (let i = 0; i < n; i++) {
    const n1 = N[(i - 1 + n) % n], n2 = N[i], c = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    if (c < 0.2) { // coin très aigu : deux points (onglet coupé)
      out.push([p[i][0] + n1[0] * d, p[i][1] + n1[1] * d], [p[i][0] + n2[0] * d, p[i][1] + n2[1] * d]);
    } else out.push([p[i][0] + (n1[0] + n2[0]) * d / c, p[i][1] + (n1[1] + n2[1]) * d / c]);
  }
  return out;
}
/* Pièce (matière à l'intérieur) agrandie de k/2 ; trous (lumière à gauche du sens de parcours) réduits de k/2. */
export const kerfContour = (poly, k) => decalerDroite(poly, (aire(poly) >= 0 ? 1 : -1) * k / 2);
export function kerfTrous(boucles, k) {
  if (!(k > 0)) return boucles;
  return boucles.map((b) => ({ b, r: decalerDroite(b, -k / 2) })).filter(({ b, r }) => {
    const a0 = aire(b), a1 = aire(r);
    return r.length >= 3 && Math.sign(a0) === Math.sign(a1) && Math.abs(a1) > 1e-4 && Math.abs(a1) < Math.abs(a0) + 1e-9;
  }).map(({ r }) => r);
}

/* Formes simples (sens direct : l'intérieur du trou à gauche). */
export function cercle(c, d) {
  const n = Math.max(24, Math.ceil(Math.PI * d / 0.6)), r = d / 2, pts = [];
  for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  return pts;
}
export const rectangle = (cx, cy, l, h) => [[cx - l / 2, cy - h / 2], [cx + l / 2, cy - h / 2], [cx + l / 2, cy + h / 2], [cx - l / 2, cy + h / 2]];
function dansConvexe(poly, p) {
  const s = aire(poly) >= 0 ? 1 : -1;
  return poly.every((a, i) => { const b = poly[(i + 1) % poly.length]; return s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= -1e-9; });
}
const rectDans = (poly, cx, cy, l, h) => !!poly && rectangle(cx, cy, l, h).every((p) => dansConvexe(poly, p));
const chevauche = (a, b, m = 0) => Math.abs(a.cx - b.cx) * 2 < a.l + b.l + 2 * m && Math.abs(a.cy - b.cy) * 2 < a.h + b.h + 2 * m;

/* Support de LED en croix : deux plaques w × H qui s'emboîtent à mi-hauteur, avec deux tenons chacune
   qui traversent le fond (ou la trappe). Repère de la plaque : x le long de la plaque, y vers la LED. */
function plaqueSupport(w, H, ep, fenteEnHaut) {
  const t = Math.min(6, w / 4), x1 = w / 2 - 1.5, x0 = x1 - t, e2 = ep / 2;
  const bas = [[-w / 2, 0], [-x1, 0], [-x1, -ep], [-x0, -ep], [-x0, 0]];
  if (!fenteEnHaut) bas.push([-e2, 0], [-e2, H / 2], [e2, H / 2], [e2, 0]);
  bas.push([x0, 0], [x0, -ep], [x1, -ep], [x1, 0], [w / 2, 0], [w / 2, H]);
  if (fenteEnHaut) bas.push([e2, H], [e2, H / 2], [-e2, H / 2], [-e2, H]);
  bas.push([-w / 2, H]);
  return { contour: bas, tenons: [-(x0 + x1) / 2, (x0 + x1) / 2], t };
}

/* ---------- Calcul complet ---------- */
export function calculerAssemblage(scene, pochoirs, projet = scene.projet) {
  const A = reglagesAssemblage(projet.assemblage);
  const applique = projet.boite.type === 'applique';
  if (applique) A.acces = 'colle'; // applique : la LED est accessible par l'ouverture, le cadre est collé
  const ep = Math.max(0, +projet.boite.epaisseur || 0), bord = projet.boite.bord, kerf = Math.max(0, +A.kerf || 0);
  const alertes = [];
  const panneaux = scene.panneaux.filter((P) => P.role !== 'ouverture');
  const parId = new Map(panneaux.map((P) => [P.id, P]));
  const rangDe = (liste, id) => { const k = liste.indexOf(id); return k < 0 ? 100 + panneaux.findIndex((P) => P.id === id) : k; };
  const profils = new Map(panneaux.map((P) => [P.id, cotes(P.contour).map((c) => [{ t0: 0, t1: c.L, o: 0 }])]));
  const reculs = new Map(panneaux.map((P) => [P.id, P.contour.map(() => 0)]));
  const lettres = new Map(panneaux.map((P) => [P.id, []]));

  // Arêtes : créneaux, biseaux ou bords droits
  const aretes = aretesCommunes(scene).map((ar, k) => {
    const PA = parId.get(ar.a.id), PB = parId.get(ar.b.id);
    const angle = angleEntre(PA, ar.a.i, PB), th = angle * RAD, L = cotes(PA.contour)[ar.a.i].L;
    const info = { lettre: lettreArete(k), a: ar.a, b: ar.b, angle, longueur: L, joint: ep > 0 ? A.joint : 'droit' };
    if (info.joint === 'biseau') {
      const d = ep / Math.tan(th / 2);
      info.biseau = 90 - angle / 2; info.retrait = d;
      profils.get(PA.id)[ar.a.i] = [{ t0: 0, t1: L, o: d }];
      profils.get(PB.id)[ar.b.i] = [{ t0: 0, t1: L, o: d }];
    } else if (info.joint === 'creneaux') {
      const n = nombreSegments(L, A, ep);
      if (!n) {
        info.joint = 'droit';
        alertes.push({ niveau: 'info', texte: `Arête ${info.lettre} (${PA.nom} – ${PB.nom}) trop courte pour des créneaux : bords droits.` });
      } else {
        const sortie = ep * Math.max(1 / Math.sin(th), 1 / Math.tan(th / 2)), recul = Math.max(0, -ep / Math.tan(th));
        const jeu = A.acces === 'couvercle' && (PA.role === 'fond' || PB.role === 'fond') ? JEU_COUVERCLE : 0;
        const aProprio = rangDe(PRIORITE, PA.id) < rangDe(PRIORITE, PB.id);
        profils.get(PA.id)[ar.a.i] = profilCreneaux(L, n, aProprio, sortie, recul, jeu);
        profils.get(PB.id)[ar.b.i] = profilCreneaux(L, n, !aProprio, sortie, recul, jeu);
        reculs.get(PA.id)[ar.a.i] = recul; reculs.get(PB.id)[ar.b.i] = recul;
        Object.assign(info, { n, largeur: L / n, sortie, recul, jeu, proprio: aProprio ? PA.id : PB.id, depasse: sortie - ep / Math.sin(th) });
        if (angle < 55 || angle > 125) alertes.push({ niveau: 'attention', texte: `Arête ${info.lettre} (${PA.nom} – ${PB.nom}) : angle de ${fmt(angle)}°, les créneaux y sont longs ou creux. Les biseaux conviennent mieux.` });
        if (recul > 0 && recul + 1 > bord) alertes.push({ niveau: 'attention', texte: `Arête ${info.lettre} : les encoches reculent de ${fmt(recul, 2)} mm, presque autant que le bord non découpé (${fmt(bord)} mm). Élargis le bord.` });
      }
    }
    for (const [id, i] of [[PA.id, ar.a.i], [PB.id, ar.b.i]]) lettres.get(id).push({ i, lettre: info.lettre });
    return info;
  });
  if (!aretes.length && panneaux.length > 1) alertes.push({ niveau: 'info', texte: 'Les panneaux n\'ont pas d\'arête commune : pièces à bords droits, à fixer sur un support.' });

  // Numéros : dans l'ordre du montage
  const ordre = [...panneaux].sort((p, q) => rangDe(ORDRE, p.id) - rangDe(ORDRE, q.id));
  const pieces = ordre.map((P, k) => {
    const po = pochoirs.find((x) => x.id === P.id) || null;
    let nominal = construireContour(P.contour, profils.get(P.id));
    // Bord libre découpé (applique) : le contour de la pièce suit le profil.
    if (po?.profil && P.bordLibre != null) nominal = insererProfil(nominal, P.contour[P.bordLibre], P.contour[(P.bordLibre + 1) % P.contour.length], po.profil);
    const gravure = po?.mode === 'gravure';
    const rec = reculs.get(P.id);
    return {
      id: P.id, nom: P.nom, numero: k + 1, role: P.role, type: 'panneau', couleur: P.couleur, mode: po?.mode || 'decoupe',
      contourNominal: nominal, contour: kerfContour(nominal, kerf), interieur: P.contour,
      boucles: po ? (gravure ? po.boucles : kerfTrous(po.boucles, kerf)) : [], biais: po?.biais || null,
      trousNominal: [], trous: [], led: po?.led || null, ilots: [], quantite: 1, stats: po?.stats || null,
      lettres: lettres.get(P.id).map((l) => ({ ...l, t: 0.14, decal: rec[l.i] + Math.max(1, (bord - rec[l.i]) / 2) })),
    };
  });

  // Fond : trappe, support de LED, passage de câble, interrupteur
  const fond = panneaux.find((P) => P.role === 'fond');
  const fondInfo = !fond ? null : applique ? equiperFondApplique(fond, pieces.find((p) => p.id === fond.id), A, ep, bord, alertes)
    : equiperFond(fond, pieces.find((p) => p.id === fond.id), pieces, A, ep, bord, kerf, alertes);

  for (const pc of pieces) {
    if (pc.trousNominal.length) pc.trous = kerfTrous(pc.trousNominal, kerf);
    pc.taille = boite(pc.contourNominal);
  }
  return { reglages: A, kerf, epaisseur: ep, aretes, pieces, fond: fondInfo, alertes, formes3D: formes3D(scene, pieces, fondInfo, ep) };
}

function equiperFond(fond, pf, pieces, A, ep, bord, kerf, alertes) {
  const O = fond.repere.O, led = [-scalaire(O, fond.repere.u), -scalaire(O, fond.repere.v)];
  const zLed = fond.distance;
  const zone = retrecirConvexe(fond.contour, bord + 2);
  const info = { led, zLed, support: { type: 'aucun' }, trappe: null, interrupteur: null, obstacles: [] };
  const w = Math.max(8, A.largeurSupport);
  let num = pieces.length;

  // Trappe vissée sur la face extérieure du fond, centrée sur la LED (elle porte le support).
  if (A.acces === 'trappe') {
    let ouv = Math.max(40, w + 24);
    while (ouv >= 30 && !rectDans(zone, led[0], led[1], ouv + 2 * RECOUVREMENT, ouv + 2 * RECOUVREMENT)) ouv -= 2;
    if (ouv < 30) alertes.push({ niveau: 'attention', texte: 'Pas assez de place sur le fond pour une trappe autour de la LED : fond amovible conseillé.' });
    else {
      const porte = ouv + 2 * RECOUVREMENT, v = porte / 2 - 4;
      const vis = [[-v, -v], [v, -v], [v, v], [-v, v]].map(([x, y]) => [led[0] + x, led[1] + y]);
      info.trappe = { ouverture: ouv, porte, vis };
      pf.trousNominal.push(rectangle(led[0], led[1], ouv, ouv), ...vis.map((c) => cercle(c, 1.5)));
      const contour = rectangle(led[0], led[1], porte, porte);
      pieces.push({
        id: 'trappe', nom: 'Trappe', numero: ++num, role: 'trappe', type: 'accessoire', couleur: fond.couleur, mode: 'decoupe',
        contourNominal: contour, contour: kerfContour(contour, kerf), trousNominal: vis.map((c) => cercle(c, 2.5)), trous: [],
        boucles: [], biais: null, led, ilots: [], lettres: [], quantite: 1,
      });
      info.obstacles.push({ cx: led[0], cy: led[1], l: porte, h: porte });
    }
  }
  const porteur = info.trappe ? pieces.find((p) => p.id === 'trappe') : pf;
  const H = zLed - A.hauteurPuce + (info.trappe ? ep : 0);
  let cable = led;
  if (A.support && ep > 0) {
    if (H < ep / 2) alertes.push({ niveau: 'info', texte: `LED à ${fmt(zLed)} mm du fond : pas besoin de support, colle-la directement au repère.` });
    else if (H < 3 * ep) {
      const N = Math.max(1, Math.round(H / ep)), c = rectangle(0, 0, w, w);
      const zObtenu = N * ep + A.hauteurPuce - (info.trappe ? ep : 0);
      info.support = { type: 'pile', n: N, hauteur: N * ep, zObtenu, ecart: zObtenu - zLed, largeur: w };
      pieces.push({
        id: 'cale', nom: 'Cale du support', numero: ++num, role: 'support', type: 'accessoire', couleur: '#b08968', mode: 'decoupe',
        contourNominal: c, contour: kerfContour(c, kerf), trousNominal: A.cable > 0 ? [cercle([0, 0], A.cable)] : [], trous: [],
        boucles: [], biais: null, led: null, ilots: [], lettres: [], quantite: N,
      });
      if (Math.abs(zObtenu - zLed) > 0.3) alertes.push({ niveau: 'info', texte: `Support : ${N} cale${N > 1 ? 's' : ''} de ${fmt(ep)} mm, la LED sera à ${fmt(zObtenu)} mm du fond au lieu de ${fmt(zLed)} mm (règle la position Z de la LED à ${fmt(zObtenu)} mm, ou la hauteur de la puce).` });
    } else {
      const pa = plaqueSupport(w, H, ep, true), pb = plaqueSupport(w, H, ep, false);
      info.support = { type: 'croix', hauteur: H, zObtenu: zLed, ecart: 0, largeur: w };
      for (const [id, nom, p] of [['support-a', 'Support de LED A', pa], ['support-b', 'Support de LED B', pb]]) {
        pieces.push({
          id, nom, numero: ++num, role: 'support', type: 'accessoire', couleur: '#b08968', mode: 'decoupe',
          contourNominal: p.contour, contour: kerfContour(p.contour, kerf), trousNominal: [], trous: [],
          boucles: [], biais: null, led: null, ilots: [], lettres: [], quantite: 1, hauteur: H,
        });
      }
      // Mortaises des tenons : plaque A le long de u, plaque B le long de v.
      for (const x of pa.tenons) porteur.trousNominal.push(rectangle(led[0] + x, led[1], pa.t, ep), rectangle(led[0], led[1] + x, ep, pa.t));
      const d = ep / 2 + A.cable / 2 + 1.2;
      cable = [led[0] + d, led[1] - d];
    }
    if (info.support.type !== 'aucun' && !info.trappe) info.obstacles.push({ cx: led[0], cy: led[1], l: w + 6, h: w + 6 });
  }
  if (A.cable > 0) { porteur.trousNominal.push(cercle(cable, A.cable)); info.cable = { centre: cable, d: A.cable, sur: porteur.id }; }
  if (!info.obstacles.length) info.obstacles.push({ cx: led[0], cy: led[1], l: Math.max(12, A.cable + 6), h: Math.max(12, A.cable + 6) });

  // Interrupteur : sur le fond, à la première place libre (bas, haut, côtés, coins).
  if (A.interrupteur !== 'aucun') {
    const rond = A.interrupteur === 'rond', l = rond ? A.inter.d : A.inter.l, h = rond ? A.inter.d : A.inter.h;
    const z2 = retrecirConvexe(fond.contour, bord + 3);
    const b = z2 ? boite(z2) : null;
    const essais = b ? [[led[0], b.y0 + h / 2], [led[0], b.y1 - h / 2], [b.x0 + l / 2, led[1]], [b.x1 - l / 2, led[1]],
      [b.x0 + l / 2, b.y0 + h / 2], [b.x1 - l / 2, b.y0 + h / 2], [b.x0 + l / 2, b.y1 - h / 2], [b.x1 - l / 2, b.y1 - h / 2]] : [];
    const place = essais.find(([x, y]) => rectDans(z2, x, y, l, h) && !info.obstacles.some((o) => chevauche({ cx: x, cy: y, l, h }, o, 4)));
    if (!place) alertes.push({ niveau: 'attention', texte: 'Pas de place sur le fond pour l\'interrupteur : choisis-en un plus petit, ou mets-le sur le câble.' });
    else {
      info.interrupteur = { centre: place, l, h, rond };
      pf.trousNominal.push(rond ? cercle(place, l) : rectangle(place[0], place[1], l, h));
    }
  }
  return info;
}

/* Trou de suspension « en trou de serrure » : tête de vis Ø D en bas, fente de s mm qui monte de « montee » mm.
   Sens direct (l'intérieur du trou à gauche). */
export function trouSerrure(c, D = 8, s = 4, montee = 7) {
  const R = D / 2, r = s / 2, yc = Math.sqrt(Math.max(0, R * R - r * r)), pts = [[r, yc], [r, montee]];
  for (let k = 1; k < 12; k++) { const a = k / 12 * Math.PI; pts.push([r * Math.cos(a), montee + r * Math.sin(a)]); }
  pts.push([-r, montee], [-r, yc]);
  const a1 = Math.atan2(yc, -r), a2 = Math.atan2(yc, r) + 2 * Math.PI, n = 36;
  for (let k = 1; k < n; k++) { const a = a1 + (a2 - a1) * k / n; pts.push([R * Math.cos(a), R * Math.sin(a)]); }
  return pts.map(([x, y]) => [c[0] + x, c[1] + y]);
}

/* Fond d'une applique : plaqué contre le mur. La LED est au bout d'une tige rigide plantée dans le fond
   (le câble passe dedans ou le long) ; deux trous de suspension en trou de serrure pour les vis du mur.
   Pas d'interrupteur sur le fond (il est contre le mur) : il se met sur le câble. */
function equiperFondApplique(fond, pf, A, ep, bord, alertes) {
  const O = fond.repere.O, led = [-scalaire(O, fond.repere.u), -scalaire(O, fond.repere.v)];
  const zLed = fond.distance;
  const zone = retrecirConvexe(fond.contour, bord + 2);
  const d = Math.max(0, +A.tige || 0);
  const info = { led, zLed, applique: true, support: { type: 'tige', hauteur: Math.max(0, zLed - A.hauteurPuce), zObtenu: zLed, ecart: 0 }, trappe: null, interrupteur: null, obstacles: [], fixations: [] };
  if (d > 0) {
    // La tige traverse le fond : longueur = hauteur au-dessus du fond + épaisseur du fond.
    info.tige = { d, longueur: Math.max(0, zLed - A.hauteurPuce) + ep, centre: led };
    pf.trousNominal.push(cercle(led, d));
    info.cable = { centre: led, d, sur: pf.id };
  }
  info.obstacles.push({ cx: led[0], cy: led[1], l: Math.max(12, d + 8), h: Math.max(12, d + 8) });
  if (A.fixation) {
    const b = zone ? boite(zone) : null, haut = 13;
    const y = b ? b.y1 - haut + 4 : 0; // centre de la tête de vis ; la fente monte de 7 mm
    const libre = (x) => rectDans(zone, x, y + 1.5, 9, haut + 1) && !info.obstacles.some((o) => chevauche({ cx: x, cy: y + 1.5, l: 9, h: haut + 1 }, o, 3));
    let places = [];
    if (b) {
      const dx = Math.max(10, Math.min(b.l / 2 - 8, b.l / 4));
      places = [led[0] - dx, led[0] + dx].filter(libre);
      if (places.length < 2) places = [b.x0 + b.l / 2].filter(libre);
    }
    if (!places.length) alertes.push({ niveau: 'attention', texte: 'Pas de place sur le fond pour les trous de suspension : fixe le cadre autrement (adhésif double face, crochet).' });
    for (const x of places) { pf.trousNominal.push(trouSerrure([x, y])); info.fixations.push([x, y]); }
  }
  return info;
}

/* Formes 3D (repère de la boîte) pour la vue éclatée : chaque pièce, à mi-épaisseur, avec sa normale. */
function formes3D(scene, pieces, fondInfo, ep) {
  const res = [];
  const vecteur = (X) => soustraire(scene.versBoite(X), scene.versBoite([0, 0, 0]));
  const reperes = new Map();
  for (const P of scene.panneaux) {
    if (P.role === 'ouverture') continue;
    const r = { O: scene.versBoite(P.repere.O), u: vecteur(P.repere.u), v: vecteur(P.repere.v), n: vecteur(P.repere.n) };
    reperes.set(P.id, r);
  }
  const en3D = (r, q, z) => ajouter(r.O, ajouter(fois(r.u, q[0]), ajouter(fois(r.v, q[1]), fois(r.n, z))));
  for (const pc of pieces) {
    const r = reperes.get(pc.id);
    if (!r) continue;
    res.push({ id: pc.id, numero: pc.numero, couleur: pc.couleur, role: pc.role, n: r.n, poly: pc.contourNominal.map((q) => en3D(r, q, ep / 2)), interieur: pc.interieur.map((q) => en3D(r, q, 0)) });
  }
  const rf = fondInfo && reperes.get(pieces.find((p) => p.role === 'fond')?.id);
  if (rf) {
    const tr = pieces.find((p) => p.id === 'trappe');
    if (tr) res.push({ id: 'trappe', numero: tr.numero, couleur: tr.couleur, role: 'trappe', n: rf.n, poly: tr.contourNominal.map((q) => en3D(rf, q, ep * 1.5)), suit: 'fond' });
    const base = fondInfo.trappe ? ep : 0, L = fondInfo.led;
    const dedans = fois(rf.n, -1);
    const plaque = (pc, axe) => pc.contourNominal.map(([x, y]) => ajouter(en3D(rf, [L[0] + axe[0] * x, L[1] + axe[1] * x], base), fois(dedans, y)));
    for (const pc of pieces.filter((p) => p.role === 'support')) {
      if (pc.id === 'cale') {
        const H = fondInfo.support.hauteur, w = fondInfo.support.largeur;
        res.push({ id: pc.id, numero: pc.numero, couleur: pc.couleur, role: 'support', n: rf.u, poly: [[-w / 2, 0], [w / 2, 0], [w / 2, H], [-w / 2, H]].map(([x, y]) => ajouter(en3D(rf, [L[0] + x, L[1]], base), fois(dedans, y))), suit: 'support', quantite: pc.quantite });
      } else res.push({ id: pc.id, numero: pc.numero, couleur: pc.couleur, role: 'support', n: pc.id === 'support-a' ? rf.v : rf.u, poly: plaque(pc, pc.id === 'support-a' ? [1, 0] : [0, 1]), suit: 'support' });
    }
  }
  return res;
}

const fmt = (n, d = 1) => (Number.isFinite(n) ? n.toLocaleString('fr-FR', { maximumFractionDigits: d }) : '—');
