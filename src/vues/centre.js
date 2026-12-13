/* Zone centrale : onglets Mur / Pochoirs / Boîte / Ensemble / 3D, dessin zoomable, légende. */
import { h, fmtNombre } from '../noyau/utils.js';
import * as projet from '../noyau/projet.js';
import { ecouter } from '../noyau/bus.js';
import { icone } from '../ui/icones.js';
import { APP } from '../config.js';
import { creerVisionneuse } from './visionneuse.js';
import { dessinerMur, dessinerBoite, dessinerEnsemble, dessinerPochoirs, dessinerEclate, pieceSous } from './dessins.js';
import { dimensionsArriere, anglesPyramide } from '../geometrie/lampe.js';
import { creerVue3D } from './vue3d.js';
import { anime, couleurA } from '../noyau/couleur-led.js';

const VUES = [
  ['mur', 'Mur'],
  ['pochoirs', 'Pochoirs'],
  ['boite', 'Boîte'],
  ['ensemble', 'Ensemble'],
  ['3d', '3D'],
];
const AFFICHAGES = [['lumiere', 'Lumière'], ['image', 'Image'], ['comparer', 'Comparer'], ['zones', 'Zones']];
const MODES_3D = [['piece', 'Pièce'], ['lampe', 'Lampe'], ['mur', 'Mur']];
const EDITIONS = [['voir', 'Voir'], ['ajouter', '+ Pont'], ['retirer', '− Pont']];
const MODES_BOITE = [['vues', 'Trois vues'], ['eclatee', 'Éclatée']];
const CLE = APP.cle + ':vue', CLE_AFF = APP.cle + ':affichage-mur', CLE_BOITE = APP.cle + ':vue-boite';

export function creerCentre() {
  let vue = 'mur', affichage = 'lumiere', scene = null, calcul = null, edition = 'voir', pointA = null, places = [], modeBoite = 'vues', comparer = 0.5, rayons = true;
  try { vue = localStorage.getItem(CLE) || 'mur'; affichage = localStorage.getItem(CLE_AFF) || 'lumiere'; modeBoite = localStorage.getItem(CLE_BOITE) || 'vues'; } catch { /* rien */ }
  if (!VUES.some(([id]) => id === vue)) vue = 'mur';
  const visionneuses = Object.fromEntries(VUES.filter(([id]) => id !== '3d').map(([id]) => [id, creerVisionneuse()]));
  const vue3d = creerVue3D();
  const active = () => (vue === '3d' ? vue3d : visionneuses[vue]);
  const legende = h('div', { class: 'legende' });
  const etat = h('div', { class: 'etat-calcul', role: 'status', hidden: true }, h('span', { class: 'rond' }), 'Calcul…');
  const boutons = VUES.map(([id, t]) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => choisir(id) }, t));
  const boutonsAff = AFFICHAGES.map(([id, t]) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => choisirAffichage(id) }, t));
  const barreAff = h('div', { class: 'seg vue-affichage', role: 'group', 'aria-label': 'Afficher sur le mur' }, boutonsAff);
  const boutonsEd = EDITIONS.map(([id, t]) => h('button', { type: 'button', 'aria-pressed': String(id === 'voir'), title: id === 'ajouter' ? 'Ajouter un pont : deux clics sur la pièce (Échap pour annuler)' : id === 'retirer' ? 'Retirer un pont : un clic dessus (un clic sur une croix le remet)' : 'Regarder, zoomer, déplacer', onclick: () => choisirEdition(id) }, t));
  const barreEd = h('div', { class: 'seg vue-affichage', role: 'group', 'aria-label': 'Ponts à la main', hidden: true }, boutonsEd);
  const boutonsBoite = MODES_BOITE.map(([id, t]) => h('button', { type: 'button', 'aria-pressed': String(id === modeBoite), onclick: () => choisirBoite(id) }, t));
  const barreBoite = h('div', { class: 'seg vue-affichage', role: 'group', 'aria-label': 'Vue de la boîte', hidden: true }, boutonsBoite);
  const boutonRayons = h('button', { type: 'button', 'aria-pressed': 'true', title: 'Rayons de la LED aux coins des zones éclairées', onclick: () => { rayons = !rayons; boutonRayons.setAttribute('aria-pressed', String(rayons)); vue3d.rayons(rayons); } }, 'Rayons');
  const barre3d = h('div', { class: 'seg vue-affichage', role: 'group', 'aria-label': 'Point de vue 3D', hidden: true },
    ...MODES_3D.map(([id, t]) => h('button', { type: 'button', 'data-mode': id, title: id === 'piece' ? 'Toute la pièce' : id === 'lampe' ? 'La lampe de près' : 'Le mur (ou le sol) en grand', onclick: () => vue3d.preReglage(id) }, t)), boutonRayons);
  // Avant / après : curseur entre l'image voulue (à gauche) et la projection simulée (à droite).
  const curseur = h('input', { type: 'range', min: '0', max: '1000', value: '500', class: 'curseur-comparer', 'aria-label': 'Curseur avant / après', hidden: true, oninput: (e) => { comparer = +e.target.value / 1000; placerCurseur(); } });
  const cadre = h('div', { class: 'vue-cadre' },
    ...Object.values(visionneuses).map((v) => v.el), vue3d.el,
    barreAff, barreEd, barreBoite, barre3d, curseur, etat, legende,
    h('div', { class: 'vue-outils' },
      h('button', { class: 'btn-ico', type: 'button', title: 'Zoom avant', 'aria-label': 'Zoom avant', html: '<b style="font-size:20px;line-height:1">+</b>', onclick: () => active().zoomer(1 / 1.3) }),
      h('button', { class: 'btn-ico', type: 'button', title: 'Zoom arrière', 'aria-label': 'Zoom arrière', html: '<b style="font-size:20px;line-height:1">−</b>', onclick: () => active().zoomer(1.3) }),
      h('button', { class: 'btn-ico', type: 'button', title: 'Tout voir (double-clic)', 'aria-label': 'Tout voir', html: icone('cible'), onclick: () => active().ajuster() })));

  function choisir(id) {
    vue = id;
    try { localStorage.setItem(CLE, id); } catch { /* rien */ }
    boutons.forEach((b, i) => b.setAttribute('aria-pressed', String(VUES[i][0] === id)));
    for (const [k, v] of Object.entries(visionneuses)) v.el.style.display = k === id ? '' : 'none';
    vue3d.el.style.display = id === '3d' ? '' : 'none';
    barreAff.hidden = id !== 'mur';
    barreBoite.hidden = id !== 'boite';
    barre3d.hidden = id !== '3d';
    curseur.hidden = !(id === 'mur' && affichage === 'comparer');
    majBarreEd();
    dessiner();
    animerLed();
  }
  function choisirAffichage(id) {
    affichage = id;
    try { localStorage.setItem(CLE_AFF, id); } catch { /* rien */ }
    boutonsAff.forEach((b, i) => b.setAttribute('aria-pressed', String(AFFICHAGES[i][0] === id)));
    curseur.hidden = !(vue === 'mur' && id === 'comparer');
    dessiner();
  }

  function choisirBoite(id) {
    modeBoite = id;
    try { localStorage.setItem(CLE_BOITE, id); } catch { /* rien */ }
    boutonsBoite.forEach((b, i) => b.setAttribute('aria-pressed', String(MODES_BOITE[i][0] === id)));
    dessiner();
    visionneuses.boite.ajuster();
  }
  function choisirEdition(id) {
    edition = id; pointA = null;
    boutonsEd.forEach((b, i) => b.setAttribute('aria-pressed', String(EDITIONS[i][0] === id)));
    visionneuses.pochoirs.el.classList.toggle('en-edition', id !== 'voir');
    dessiner();
  }
  // Ponts à la main : seulement pour la découpe (l'acrylique gravé n'a pas de ponts).
  function majBarreEd() {
    const ok = vue === 'pochoirs' && scene?.projet?.fabrication?.mode !== 'gravure';
    barreEd.hidden = !ok;
    if (!ok && edition !== 'voir') choisirEdition('voir');
  }
  function clicPochoirs(x, y) {
    if (edition === 'voir' || !calcul) return;
    const c = pieceSous(places, x, y);
    if (!c) return;
    const po = calcul.pochoirs.find((q) => q.id === c.id);
    if (!po || po.role !== 'pochoir') return;
    const arrondi = (n) => Math.round(n * 100) / 100;
    if (edition === 'ajouter') {
      if (!pointA || pointA.id !== c.id) { pointA = c; dessiner(); return; }
      const s = [pointA.u, pointA.v, c.u, c.v].map(arrondi);
      pointA = null;
      if (Math.hypot(s[2] - s[0], s[3] - s[1]) < 0.2) { dessiner(); return; }
      projet.modifier('Ajouter un pont', (q) => { (q.fabrication.manuels[c.id] ||= []).push(s); });
      return;
    }
    // Retirer : la croix la plus proche (pont remis), sinon le pont le plus proche.
    const tol = Math.max(2, visionneuses.pochoirs.mmParPixel() * 16);
    const p = projet.courant();
    const croix = (p.fabrication.retires[c.id] || []).map((q, i) => ({ i, d: Math.hypot(q[0] - c.u, q[1] - c.v) })).sort((a, b) => a.d - b.d)[0];
    if (croix && croix.d < tol) { projet.modifier('Remettre un pont', (q) => { q.fabrication.retires[c.id].splice(croix.i, 1); if (!q.fabrication.retires[c.id].length) delete q.fabrication.retires[c.id]; }); return; }
    let meilleur = null;
    for (const pt of po.ponts || []) {
      const d = distanceLigne(pt.chemin, [c.u, c.v]);
      if (d < tol && (!meilleur || d < meilleur.d)) meilleur = { pt, d };
    }
    if (!meilleur) return;
    const ch = meilleur.pt.chemin;
    if (meilleur.pt.manuel) {
      projet.modifier('Retirer un pont', (q) => {
        const l = q.fabrication.manuels[c.id] || [];
        const i = l.findIndex((s) => Math.hypot(s[0] - ch[0][0], s[1] - ch[0][1]) < 0.02 && Math.hypot(s[2] - ch[1][0], s[3] - ch[1][1]) < 0.02);
        if (i >= 0) l.splice(i, 1);
        if (!l.length) delete q.fabrication.manuels[c.id];
      });
    } else {
      const m = milieuLigne(ch).map(arrondi);
      projet.modifier('Retirer un pont', (q) => { (q.fabrication.retires[c.id] ||= []).push(m); });
    }
  }
  visionneuses.pochoirs.surClic(clicPochoirs);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && pointA) { pointA = null; dessiner(); } });

  /* Déplace le curseur avant / après sans tout redessiner. */
  function placerCurseur() {
    const svg = visionneuses.mur.el, rect = svg.querySelector('#rect-comparer'), ligne = svg.querySelector('#ligne-comparer'), img = svg.querySelector('image[clip-path]');
    if (!rect || !ligne || !img) return;
    const x = +img.getAttribute('x') + +img.getAttribute('width') * comparer;
    rect.setAttribute('x', x); ligne.setAttribute('x1', x); ligne.setAttribute('x2', x);
    for (const tx of svg.querySelectorAll('#etiq-comparer text')) tx.setAttribute('x', x);
  }

  let enRetard = false;
  addEventListener('mise-en-page:rendu', (e) => { if (!e.detail && enRetard) { enRetard = false; requestAnimationFrame(() => { for (const v of Object.values(visionneuses)) v.ajuster(); dessiner(); }); } });
  function dessiner() {
    if (!scene) return;
    if (document.documentElement.classList.contains('rendu-detache')) { enRetard = true; return; }
    if (vue === '3d') { vue3d.majScene(scene, calcul); legende.textContent = texteLegende(scene, vue, affichage, calcul); return; }
    const v = visionneuses[vue], r = cadre.getBoundingClientRect(), portrait = r.height > r.width * 1.15;
    const d = vue === 'mur' ? dessinerMur(scene, { affichage, calcul, comparer })
      : vue === 'pochoirs' ? dessinerPochoirs(calcul, portrait, { pointA })
        : vue === 'boite' ? (modeBoite === 'eclatee' ? dessinerEclate(calcul) : dessinerBoite(scene, portrait)) : dessinerEnsemble(scene, portrait);
    v.dessiner(d.html, d.boite);
    if (vue === 'pochoirs') places = d.pieces || [];
    legende.textContent = texteLegende(scene, vue, affichage, calcul, edition, pointA, modeBoite);
  }

  ecouter('scene:change', (s) => {
    scene = s; majBarreEd();
    const b = boutons[VUES.findIndex(([id]) => id === 'mur')], t = s.sol ? 'Sol' : 'Mur';
    if (b && b.textContent !== t) b.textContent = t;
    const b3 = barre3d.querySelector('[data-mode=mur]');
    if (b3 && b3.textContent !== t) b3.textContent = t;
    dessiner(); animerLed();
  });
  /* LED RGB : la simulation est dessinée en blanc, on change la teinte du filtre ~20 fois par seconde. */
  let animLed = 0;
  function animerLed() {
    clearTimeout(animLed);
    const led = scene?.projet?.led;
    if (!anime(led) || vue !== 'mur' || document.documentElement.classList.contains('sans-animations')) {
      const m0 = visionneuses.mur.el.querySelector('#matrice-led');
      if (m0 && led) { const [r0, g0, b0] = couleurA(led, 0); m0.setAttribute('values', `${r0} 0 0 0 0 0 ${g0} 0 0 0 0 0 ${b0} 0 0 0 0 0 1 0`); }
      return;
    }
    const m = visionneuses.mur.el.querySelector('#matrice-led');
    if (m && cadre.isConnected && cadre.offsetParent !== null) { const [r, g, b] = couleurA(led, performance.now() / 1000); m.setAttribute('values', `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`); }
    animLed = setTimeout(animerLed, 50);
  }
  ecouter('parametres:change', () => animerLed());
  ecouter('pochoirs:change', (c) => { calcul = c; if (vue === 'mur' || vue === 'pochoirs' || vue === '3d' || (vue === 'boite' && modeBoite === 'eclatee')) dessiner(); else legende.textContent = texteLegende(scene, vue, affichage, calcul, edition, null, modeBoite); });
  let minuteur = 0;
  ecouter('calcul:etat', (e) => {
    clearTimeout(minuteur);
    // On n'affiche « Calcul… » que si ça dure un peu, pour éviter le clignotement.
    if (e.etat === 'en-cours') minuteur = setTimeout(() => { etat.hidden = false; }, 250);
    else etat.hidden = true;
    etat.classList.toggle('erreur', e.etat === 'erreur');
    if (e.etat === 'erreur') { etat.hidden = false; etat.lastChild.textContent = 'Calcul impossible'; etat.title = e.message || ''; }
    else etat.lastChild.textContent = 'Calcul…';
  });
  addEventListener('mise-en-page:mode', () => requestAnimationFrame(() => { for (const v of Object.values(visionneuses)) v.ajuster(); dessiner(); }));
  requestAnimationFrame(() => { choisirAffichage(affichage); choisir(vue); });

  return h('div', { class: 'vue', style: 'display:flex;flex-direction:column;flex:1;min-height:0' },
    h('div', { class: 'vue-barre' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Vue' }, boutons)), cadre);
}

/* Distance d'un point à une ligne brisée, et milieu (à mi-longueur) de la ligne. */
function distanceLigne(pl, p) {
  if (pl.length === 1) return Math.hypot(p[0] - pl[0][0], p[1] - pl[0][1]);
  let d = Infinity;
  for (let i = 0; i + 1 < pl.length; i++) {
    const a = pl[i], b = pl[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
    d = Math.min(d, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return d;
}
function milieuLigne(pl) {
  const L = [];
  let tot = 0;
  for (let i = 0; i + 1 < pl.length; i++) { const l = Math.hypot(pl[i + 1][0] - pl[i][0], pl[i + 1][1] - pl[i][1]); L.push(l); tot += l; }
  let reste = tot / 2;
  for (let i = 0; i < L.length; i++) {
    if (reste <= L[i] && L[i] > 0) { const t = reste / L[i]; return [pl[i][0] + t * (pl[i + 1][0] - pl[i][0]), pl[i][1] + t * (pl[i + 1][1] - pl[i][1])]; }
    reste -= L[i];
  }
  return pl[0];
}

function texteLegende(scene, vue, affichage, calcul, edition = 'voir', pointA = null, modeBoite = 'vues') {
  const p = scene.projet, b = p.boite, f = (n) => fmtNombre(n, 1), asm = calcul?.assemblage;
  if (vue === 'mur') {
    const sim = calcul?.simulation, iou = sim?.iou, iouP = sim?.iouPenombre;
    const score = iou != null ? ` · ressemblance ${fmtNombre(iou * 100, 1)} %${iouP != null && sim.echantillons > 1 ? ` (${fmtNombre(iouP * 100, 1)} % avec la pénombre)` : ''}` : '';
    if (affichage === 'lumiere') return `Lumière simulée : pochoirs actuels, LED de ${f(p.led.taille)} mm (pénombre${sim?.echantillons > 1 ? `, ${sim.echantillons} points` : ''}), épaisseur, couleur${score}`;
    if (affichage === 'comparer') return `Avant / après : image voulue à gauche du curseur, simulation à droite${score}`;
    if (affichage === 'image') return 'Image visée, en noir et blanc · le cadre orange est l\'image entière';
    return scene.sol ? `Sol à ${f(p.mur.distance)} mm sous la LED, vu d'en haut · cotes en mm · molette ou pincement pour zoomer` : `Mur à ${f(p.mur.distance)} mm de la LED · cotes en mm · molette ou pincement pour zoomer`;
  }
  if (vue === 'pochoirs') {
    const po = calcul?.pochoirs || [];
    if (edition === 'ajouter') return pointA ? 'Clique le 2ᵉ bout du pont, sur la même pièce (Échap pour annuler)' : 'Ajouter un pont : clique le 1ᵉʳ bout, dans la matière, puis le 2ᵉ de l\'autre côté du trou';
    if (edition === 'retirer') return 'Retirer un pont : clique dessus (un autre est cherché ailleurs) · clique une croix pour le remettre';
    const c = new Set(po.flatMap((x) => Object.keys(x.controles || {})));
    const n = asm ? asm.pieces.reduce((s, x) => s + x.quantite, 0) : po.length;
    const joint = asm ? { creneaux: 'avec créneaux', biseau: 'à la cote extérieure (biseaux)', droit: 'à bords droits' }[asm.reglages.joint] : '';
    const parts = [`${n} pièce${n > 1 ? 's' : ''}${joint && asm.aretes.length ? ' ' + joint : ''}, vues de l'extérieur, cotes en mm`];
    if (asm?.aretes.length && asm.reglages.joint !== 'droit') parts.push('pointillé : arête intérieure');
    if (po.some((x) => x.ponts?.length)) parts.push('vert : ponts');
    if (c.has('flou')) parts.push('orange : plus fin que le flou de la LED');
    if (c.has('casse')) parts.push('violet : matière trop fine');
    if (c.has('bouche')) parts.push('rouge plein : trou refermé par l\'épaisseur');
    if (po.some((x) => x.mode !== 'gravure' && x.stats.ilots)) parts.push('contour rouge : îlot sans pont');
    if (po.some((x) => x.biais)) parts.push('cyan : contour sur la face extérieure');
    return parts.join(' · ');
  }
  if (vue === 'boite' && modeBoite === 'eclatee') {
    if (!asm) return 'Vue éclatée : en attente du calcul';
    const t = { creneaux: 'créneaux', biseau: 'biseaux', droit: 'bords droits' }[asm.reglages.joint];
    return `Montage : ${asm.pieces.reduce((s, x) => s + x.quantite, 0)} pièces numérotées · ${asm.aretes.length} arêtes (${t}) · la notice de montage est dans Export`;
  }
  if (vue === '3d') return 'Glisser pour tourner · molette ou pincement pour zoomer · clic droit ou deux doigts pour déplacer · double-clic pour revenir · ombres calculées par rayons depuis la surface de la LED';
  if (vue === 'ensemble') return scene.sol ? `Lampe à ${f(p.mur.distance)} mm au-dessus du sol, ${Math.abs(Math.abs(p.mur.tangage) - 180) < 0.01 ? 'posée, fond en bas' : Math.abs(p.mur.tangage) < 0.01 ? 'suspendue, face en bas' : `inclinée de ${f(p.mur.tangage)}°`}` : `Lampe tournée de ${f(p.mur.lacet)}° et inclinée de ${f(p.mur.tangage)}°`;
  if (b.type === 'pyramide') {
    const a = dimensionsArriere(b), an = anglesPyramide(b);
    return `Face ${f(b.face.l)} × ${f(b.face.h)} · arrière ${f(a.l)} × ${f(a.h)} · profondeur ${f(b.profondeur)} · panneaux à ${f(an.cotes)}° / ${f(an.hautBas)}° (cotes intérieures)`;
  }
  if (b.type === 'boite') return `Boîte ${f(b.face.l)} × ${f(b.face.h)} × ${f(b.profondeur)} mm (cotes intérieures)`;
  if (b.type === 'plat') return `Panneau ${f(b.plat.l)} × ${f(b.plat.h)} mm à ${f(b.distancePlat)} mm de la LED`;
  if (b.type === 'applique') return `Applique : cadre ${f(b.face.l)} × ${f(b.face.h)} mm, côtés de ${f(b.profondeur)} mm, fond contre le mur (Z = 0) · ligne grise : la tige de la LED`;
  return `${b.libres.length} panneau${b.libres.length > 1 ? 'x' : ''} placé${b.libres.length > 1 ? 's' : ''} à la main`;
}
