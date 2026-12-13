/* Retouche d'image, directement dans l'appli : pour rendre une image importée « bonne pour un pochoir ».
   Pivoter, retourner, recadrer ; luminosité, contraste, gamma, flou, netteté ; niveaux automatiques ;
   noir et blanc, inverser, seuil ; épaissir le noir ou le blanc ; ne garder que les contours ; effacer un fond
   uni (pot de peinture) ; pinceau noir ou blanc. Aperçu « comme le pochoir » (noir et blanc au seuil).
   Le résultat est enregistré comme une nouvelle image (l'originale est gardée). */
import { h, fmtNombre } from '../noyau/utils.js';
import * as images from '../noyau/images.js';
import { flou } from '../image/traitement.js';
import { icone } from '../ui/icones.js';
import { boutonAide } from '../ui/champs.js';
import { toast } from '../ui/toast.js';

const MAX = images.TAILLE_MAX, PILE = 6;

/* ---------- Opérations sur les pixels (ImageData RGBA) ---------- */
const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
const c255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

export function ajusterCouleurs(im, { luminosite = 0, contraste = 0, gamma = 1 }) {
  const d = im.data, c = Math.max(-99, Math.min(99, contraste)) * 2.55, f = (259 * (c + 255)) / (255 * (259 - c)), l = luminosite * 2.55, g = 1 / Math.max(0.05, gamma);
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) table[v] = c255(255 * Math.pow(c255(f * (v - 128) + 128 + l) / 255, g));
  for (let i = 0; i < d.length; i += 4) { d[i] = table[d[i]]; d[i + 1] = table[d[i + 1]]; d[i + 2] = table[d[i + 2]]; }
  return im;
}
function canaux(im) {
  const n = im.width * im.height, d = im.data, r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
  for (let k = 0, i = 0; k < n; k++, i += 4) { r[k] = d[i]; g[k] = d[i + 1]; b[k] = d[i + 2]; }
  return [r, g, b];
}
function remettre(im, [r, g, b]) {
  const d = im.data;
  for (let k = 0, i = 0; k < r.length; k++, i += 4) { d[i] = c255(r[k]); d[i + 1] = c255(g[k]); d[i + 2] = c255(b[k]); }
  return im;
}
export function flouter(im, s) { if (!(s > 0.15)) return im; return remettre(im, canaux(im).map((c) => flou(c, im.width, im.height, s))); }
export function accentuer(im, k) {
  if (!(k > 0)) return im;
  return remettre(im, canaux(im).map((c) => { const f = flou(c, im.width, im.height, 1.4); for (let i = 0; i < c.length; i++) c[i] += k * (c[i] - f[i]); return c; }));
}
export function niveauxAuto(im) {
  const d = im.data, hist = new Uint32Array(256), n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) hist[Math.round(lum(d, i))]++;
  let a = 0, b = 255, s = 0;
  for (let v = 0; v < 256; v++) { s += hist[v]; if (s > n * 0.01) { a = v; break; } }
  s = 0;
  for (let v = 255; v >= 0; v--) { s += hist[v]; if (s > n * 0.01) { b = v; break; } }
  if (b - a < 8) return im;
  const k = 255 / (b - a);
  for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) d[i + j] = c255((d[i + j] - a) * k);
  return im;
}
export function enGris(im) { const d = im.data; for (let i = 0; i < d.length; i += 4) { const v = lum(d, i); d[i] = d[i + 1] = d[i + 2] = v; } return im; }
export function inverserCouleurs(im) { const d = im.data; for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } return im; }
export function seuiller(im, s) { const d = im.data; for (let i = 0; i < d.length; i += 4) { const v = lum(d, i) >= s ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } return im; }

/* Épaissir le noir (blanc = false) ou le blanc (blanc = true) de r pixels : minimum / maximum glissant (séparable). */
export function epaissir(im, r, blanc) {
  r = Math.round(r);
  if (r < 1) return im;
  const w = im.width, hh = im.height, d = im.data, g = new Float32Array(w * hh), t = new Float32Array(w * hh);
  for (let k = 0, i = 0; k < g.length; k++, i += 4) g[k] = lum(d, i);
  const pire = blanc ? Math.max : Math.min;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let v = g[y * w + x];
    for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) v = pire(v, g[y * w + k]);
    t[y * w + x] = v;
  }
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let v = t[y * w + x];
    for (let k = Math.max(0, y - r); k <= Math.min(hh - 1, y + r); k++) v = pire(v, t[k * w + x]);
    const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v;
  }
  return im;
}
/* Ne garder que les contours (traits noirs sur blanc), d'épaisseur e pixels. */
export function contours(im, seuil = 40, e = 2) {
  const w = im.width, hh = im.height, d = im.data, g = new Float32Array(w * hh);
  for (let k = 0, i = 0; k < g.length; k++, i += 4) g[k] = lum(d, i);
  const lisse = flou(g, w, hh, 1);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const v = (xx, yy) => lisse[Math.min(hh - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))];
    const gx = v(x + 1, y - 1) + 2 * v(x + 1, y) + v(x + 1, y + 1) - v(x - 1, y - 1) - 2 * v(x - 1, y) - v(x - 1, y + 1);
    const gy = v(x - 1, y + 1) + 2 * v(x, y + 1) + v(x + 1, y + 1) - v(x - 1, y - 1) - 2 * v(x, y - 1) - v(x + 1, y - 1);
    const i = (y * w + x) * 4, bord = Math.hypot(gx, gy) > seuil * 4;
    d[i] = d[i + 1] = d[i + 2] = bord ? 0 : 255; d[i + 3] = 255;
  }
  return epaissir(im, Math.max(0, e - 1), false);
}
/* Pot de peinture : remplit la zone de couleur proche du point (x, y) (tolérance 0 à 255). */
export function remplir(im, x, y, couleur, tolerance = 40) {
  const w = im.width, hh = im.height, d = im.data;
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= hh) return im;
  const i0 = (y * w + x) * 4, r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2], t2 = tolerance * tolerance * 3;
  const vu = new Uint8Array(w * hh), pile = [x, y];
  const proche = (k) => { const i = k * 4, a = d[i] - r0, b = d[i + 1] - g0, c = d[i + 2] - b0; return a * a + b * b + c * c <= t2; };
  while (pile.length) {
    const yy = pile.pop(), xx = pile.pop();
    let g = xx;
    while (g >= 0 && !vu[yy * w + g] && proche(yy * w + g)) g--;
    g++;
    let haut = false, bas = false;
    for (let k = g; k < w; k++) {
      const n = yy * w + k;
      if (vu[n] || !proche(n)) break;
      vu[n] = 1;
      if (yy > 0) { const m = n - w; if (!vu[m] && proche(m)) { if (!haut) { pile.push(k, yy - 1); haut = true; } } else haut = false; }
      if (yy < hh - 1) { const m = n + w; if (!vu[m] && proche(m)) { if (!bas) { pile.push(k, yy + 1); bas = true; } } else bas = false; }
    }
  }
  for (let k = 0; k < vu.length; k++) if (vu[k]) { const i = k * 4; d[i] = couleur[0]; d[i + 1] = couleur[1]; d[i + 2] = couleur[2]; d[i + 3] = 255; }
  return im;
}

/* ---------- Dialogue ---------- */
let dlg = null;

/* ref : image à retoucher ; quand(nouvelleRef) : appelé avec l'image enregistrée. */
export async function ouvrirRetouche(ref, quand) {
  const rec = await images.lire(ref.id);
  if (!rec) { toast('Image introuvable sur cet appareil.'); return; }
  let bmp;
  try { bmp = await createImageBitmap(rec.blob); } catch { toast('Image illisible.'); return; }
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const img = document.createElement('canvas');
  img.width = Math.max(1, Math.round(bmp.width * k)); img.height = Math.max(1, Math.round(bmp.height * k));
  const ix = img.getContext('2d', { willReadFrequently: true });
  ix.fillStyle = '#fff'; ix.fillRect(0, 0, img.width, img.height); // transparent = blanc (lumière), comme le calcul
  ix.drawImage(bmp, 0, 0, img.width, img.height);
  bmp.close?.();
  const original = ix.getImageData(0, 0, img.width, img.height);
  const pile = [];
  let modifie = false;
  const memoriser = () => { pile.push(ix.getImageData(0, 0, img.width, img.height)); if (pile.length > PILE) pile.shift(); majBoutons(); };
  const reglages = { luminosite: 0, contraste: 0, gamma: 1, flou: 0, nettete: 0 };
  const defaut = { ...reglages };
  let outil = 'voir', couleurOutil = 'blanc', taille = 20, tolerance = 40, seuilApercu = 128, apercuNB = false, cadrage = null;

  // Vue : l'image ajustée à la place disponible, avec l'aperçu des réglages en cours (calculé en petit).
  const vue = h('canvas', { class: 'retouche-vue', 'aria-label': 'Image à retoucher' });
  const vx = vue.getContext('2d');
  let echelle = 1, ox = 0, oy = 0;
  function dessiner() {
    const zone = vue.parentElement?.getBoundingClientRect();
    if (!zone || !zone.width) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    vue.width = Math.round(zone.width * dpr); vue.height = Math.round(zone.height * dpr);
    echelle = Math.min(vue.width / img.width, vue.height / img.height);
    const L = Math.max(1, Math.round(img.width * echelle)), H = Math.max(1, Math.round(img.height * echelle));
    ox = (vue.width - L) / 2; oy = (vue.height - H) / 2;
    const t = document.createElement('canvas'); t.width = L; t.height = H;
    const tx = t.getContext('2d', { willReadFrequently: true });
    tx.imageSmoothingQuality = 'high';
    tx.drawImage(img, 0, 0, L, H);
    const enCours = JSON.stringify(reglages) !== JSON.stringify(defaut);
    if (enCours || apercuNB) {
      let im = tx.getImageData(0, 0, L, H);
      if (enCours) im = appliquerReglages(im, echelle);
      if (apercuNB) seuiller(im, seuilApercu);
      tx.putImageData(im, 0, 0);
    }
    vx.fillStyle = getComputedStyle(vue).getPropertyValue('--damier') ? '#888' : '#777';
    vx.clearRect(0, 0, vue.width, vue.height);
    vx.drawImage(t, ox, oy);
    vx.strokeStyle = 'rgba(128,128,128,.6)'; vx.lineWidth = 1; vx.strokeRect(ox + 0.5, oy + 0.5, L - 1, H - 1);
    if (cadrage) {
      const [a, b] = [versVue(cadrage.x0, cadrage.y0), versVue(cadrage.x1, cadrage.y1)];
      vx.fillStyle = 'rgba(0,0,0,.45)';
      vx.beginPath(); vx.rect(ox, oy, L, H); vx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); vx.fill('evenodd');
      vx.strokeStyle = '#ffb547'; vx.lineWidth = 2 * dpr; vx.setLineDash([6 * dpr, 4 * dpr]);
      vx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      vx.setLineDash([]);
    }
    infoTaille.textContent = `${img.width} × ${img.height} px`;
  }
  const versVue = (x, y) => [ox + x * echelle, oy + y * echelle];
  const versImage = (e) => { const r = vue.getBoundingClientRect(), dpr = vue.width / r.width; return [((e.clientX - r.left) * dpr - ox) / echelle, ((e.clientY - r.top) * dpr - oy) / echelle]; };
  function appliquerReglages(im, s = 1) {
    ajusterCouleurs(im, reglages);
    if (reglages.flou > 0) flouter(im, reglages.flou * s);
    if (reglages.nettete > 0) accentuer(im, reglages.nettete);
    return im;
  }
  function operation(nom, fn) {
    memoriser();
    try {
      const im = ix.getImageData(0, 0, img.width, img.height);
      const r = fn(im);
      if (r instanceof HTMLCanvasElement) { img.width = r.width; img.height = r.height; ix.drawImage(r, 0, 0); }
      else ix.putImageData(im, 0, 0);
      modifie = true;
    } catch (e) { console.error(e); toast(`${nom} impossible : ${e.message}`); }
    dessiner();
  }
  function transformer(fn) {
    memoriser();
    const t = document.createElement('canvas');
    fn(t, t.getContext('2d'));
    img.width = t.width; img.height = t.height;
    ix.drawImage(t, 0, 0);
    modifie = true; cadrage = null;
    dessiner();
  }
  const pivoter = (sens) => transformer((t, x) => { t.width = img.height; t.height = img.width; x.translate(t.width / 2, t.height / 2); x.rotate(sens * Math.PI / 2); x.drawImage(img, -img.width / 2, -img.height / 2); });
  const retourner = (horiz) => transformer((t, x) => { t.width = img.width; t.height = img.height; x.translate(horiz ? t.width : 0, horiz ? 0 : t.height); x.scale(horiz ? -1 : 1, horiz ? 1 : -1); x.drawImage(img, 0, 0); });
  function recadrer() {
    if (!cadrage) return;
    const x0 = Math.max(0, Math.round(Math.min(cadrage.x0, cadrage.x1))), y0 = Math.max(0, Math.round(Math.min(cadrage.y0, cadrage.y1)));
    const x1 = Math.min(img.width, Math.round(Math.max(cadrage.x0, cadrage.x1))), y1 = Math.min(img.height, Math.round(Math.max(cadrage.y0, cadrage.y1)));
    if (x1 - x0 < 8 || y1 - y0 < 8) { toast('Cadre trop petit.'); return; }
    transformer((t, x) => { t.width = x1 - x0; t.height = y1 - y0; x.drawImage(img, -x0, -y0); });
    choisirOutil('voir');
  }

  // Souris / doigt sur l'image : recadrage, pinceau, pot de peinture.
  let trait = null;
  vue.addEventListener('pointerdown', (e) => {
    const [x, y] = versImage(e);
    if (outil === 'recadrer') { vue.setPointerCapture(e.pointerId); cadrage = { x0: x, y0: y, x1: x, y1: y }; trait = 'cadre'; dessiner(); }
    else if (outil === 'pinceau') {
      vue.setPointerCapture(e.pointerId); memoriser(); modifie = true; trait = [x, y];
      ix.fillStyle = couleurOutil === 'blanc' ? '#fff' : '#000';
      ix.beginPath(); ix.arc(x, y, taille / 2, 0, 2 * Math.PI); ix.fill(); dessiner();
    } else if (outil === 'remplir') operation('Remplissage', (im) => remplir(im, x, y, couleurOutil === 'blanc' ? [255, 255, 255] : [0, 0, 0], tolerance));
  });
  vue.addEventListener('pointermove', (e) => {
    if (!trait) return;
    const [x, y] = versImage(e);
    if (trait === 'cadre') { cadrage.x1 = x; cadrage.y1 = y; dessiner(); return; }
    ix.strokeStyle = couleurOutil === 'blanc' ? '#fff' : '#000'; ix.lineWidth = taille; ix.lineCap = 'round';
    ix.beginPath(); ix.moveTo(trait[0], trait[1]); ix.lineTo(x, y); ix.stroke();
    trait = [x, y]; dessiner();
  });
  const lacher = () => { if (trait === 'cadre') btRecadrer.disabled = !cadrage; trait = null; };
  vue.addEventListener('pointerup', lacher); vue.addEventListener('pointercancel', lacher);

  // Commandes
  const infoTaille = h('span', { class: 'muet petit' });
  const btAnnuler = h('button', { class: 'btn petit', type: 'button', html: icone('annuler', 16) + ' Annuler', onclick: () => { const im = pile.pop(); if (!im) return; img.width = im.width; img.height = im.height; ix.putImageData(im, 0, 0); cadrage = null; dessiner(); majBoutons(); } });
  const btRecadrer = h('button', { class: 'btn petit principal', type: 'button', disabled: true, onclick: recadrer }, 'Recadrer');
  function majBoutons() { btAnnuler.disabled = !pile.length; }
  const boutonsOutil = [['voir', 'Voir'], ['recadrer', 'Cadre'], ['pinceau', 'Pinceau'], ['remplir', 'Remplir']].map(([id, t]) => h('button', { type: 'button', 'aria-pressed': String(id === outil), onclick: () => choisirOutil(id) }, t));
  const optionsOutil = h('div', { class: 'retouche-options' });
  function choisirOutil(id) {
    outil = id; if (id !== 'recadrer') cadrage = null;
    boutonsOutil.forEach((b, i) => b.setAttribute('aria-pressed', String(['voir', 'recadrer', 'pinceau', 'remplir'][i] === id)));
    vue.style.cursor = id === 'voir' ? 'default' : 'crosshair';
    const couleurs = h('div', { class: 'seg', role: 'group', 'aria-label': 'Couleur' }, [['blanc', 'Blanc (lumière)'], ['noir', 'Noir (ombre)']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(couleurOutil === v), onclick: (e) => { couleurOutil = v; for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, t)));
    optionsOutil.replaceChildren(...(id === 'recadrer' ? [h('span', { class: 'aide' }, 'Trace un cadre sur l\'image, puis :'), btRecadrer]
      : id === 'pinceau' ? [couleurs, curseur('Taille', 1, 200, 1, taille, (v) => { taille = v; }, 'px')]
        : id === 'remplir' ? [couleurs, curseur('Tolérance', 0, 160, 1, tolerance, (v) => { tolerance = v; }, ''), h('span', { class: 'aide' }, 'Clique sur un fond uni pour le peindre d\'un coup.')]
          : [h('span', { class: 'aide' }, 'Choisis un outil, ou règle l\'image à droite.')]));
    btRecadrer.disabled = true;
    dessiner();
  }
  function curseur(libelle, min, max, pas, v, fn, unite, aide) {
    const sortie = h('output', {}, fmtNombre(v, 2) + (unite ? ' ' + unite : ''));
    const r = h('input', { type: 'range', min, max, step: pas, value: v, 'aria-label': libelle, oninput: () => { fn(+r.value); sortie.textContent = fmtNombre(+r.value, 2) + (unite ? ' ' + unite : ''); } });
    return h('label', { class: 'retouche-curseur' }, h('span', { class: 'avec-aide' }, h('span', {}, libelle), boutonAide(aide, libelle)), sortie, r);
  }
  let rafale = 0;
  const redessinerBientot = () => { cancelAnimationFrame(rafale); rafale = requestAnimationFrame(dessiner); };
  const curseursReglages = h('div', { class: 'retouche-reglages' },
    curseur('Luminosité', -100, 100, 1, 0, (v) => { reglages.luminosite = v; redessinerBientot(); }, '', 'Éclaircit ou assombrit toute l\'image.'),
    curseur('Contraste', -100, 100, 1, 0, (v) => { reglages.contraste = v; redessinerBientot(); }, '', 'Sépare les clairs des foncés : utile pour une photo terne.'),
    curseur('Gamma', 0.3, 3, 0.05, 1, (v) => { reglages.gamma = v; redessinerBientot(); }, '', 'Éclaircit (au-dessus de 1) ou fonce (en dessous) les gris, sans toucher au noir et au blanc.'),
    curseur('Flou', 0, 12, 0.5, 0, (v) => { reglages.flou = v; redessinerBientot(); }, 'px', 'Adoucit le grain et les détails trop fins pour un pochoir.'),
    curseur('Netteté', 0, 3, 0.1, 0, (v) => { reglages.nettete = v; redessinerBientot(); }, '', 'Renforce les contours d\'une image un peu floue.'));
  const btAppliquer = h('button', { class: 'btn petit principal', type: 'button', onclick: () => {
    if (JSON.stringify(reglages) === JSON.stringify(defaut)) return;
    operation('Réglages', (im) => appliquerReglages(im, 1));
    Object.assign(reglages, defaut);
    for (const [i, r] of [...curseursReglages.querySelectorAll('input')].entries()) { r.value = Object.values(defaut)[i]; r.dispatchEvent(new Event('input')); }
  } }, 'Appliquer les réglages');
  const seuilR = curseur('Seuil', 0, 255, 1, seuilApercu, (v) => { seuilApercu = v; if (apercuNB) redessinerBientot(); }, '', 'Gris au-dessus duquel la lumière passe : c\'est ce que fera le pochoir.');
  const caseNB = h('input', { type: 'checkbox', onchange: () => { apercuNB = caseNB.checked; dessiner(); } });
  const effets = [
    ['Niveaux auto', 'Étire les gris de l\'image du noir au blanc.', () => operation('Niveaux', niveauxAuto)],
    ['Noir et blanc', 'Enlève les couleurs (niveaux de gris).', () => operation('Gris', enGris)],
    ['Inverser', 'Le noir devient blanc et le blanc noir.', () => operation('Inverser', inverserCouleurs)],
    ['Seuil (2 tons)', 'Transforme l\'image en noir pur et blanc pur, au seuil choisi.', () => operation('Seuil', (im) => seuiller(im, seuilApercu))],
    ['Épaissir le noir', 'Les traits et zones noirs grossissent de 2 px (ombre plus large, ponts plus solides).', () => operation('Épaissir', (im) => epaissir(im, 2, false))],
    ['Épaissir le blanc', 'Les zones blanches grossissent de 2 px (trous plus larges).', () => operation('Épaissir', (im) => epaissir(im, 2, true))],
    ['Contours seulement', 'Ne garde que les bords des formes, en traits noirs : pour une photo trop chargée.', () => operation('Contours', (im) => contours(im, 30, 3))],
  ].map(([t, aide, fn]) => h('span', { class: 'avec-aide' }, h('button', { class: 'btn petit', type: 'button', onclick: fn }, t), boutonAide(aide, t)));

  async function enregistrer() {
    // Réglages en cours pas encore appliqués : on les applique (c'est ce que montre l'aperçu).
    if (JSON.stringify(reglages) !== JSON.stringify(defaut)) { const im = appliquerReglages(ix.getImageData(0, 0, img.width, img.height), 1); ix.putImageData(im, 0, 0); }
    const blob = await new Promise((ok) => img.toBlob(ok, 'image/png'));
    const nom = String(rec.nom || 'image').replace(/\.[a-z0-9]+$/i, '').replace(/ \(retouchée\)$/, '') + ' (retouchée).png';
    try { const r = await images.ajouter(blob, nom); dlg.close(); quand?.(r); toast('Image retouchée enregistrée'); }
    catch (e) { toast(e.message); }
  }
  const zone = h('div', { class: 'retouche-zone' }, vue);
  if (!dlg) { dlg = h('dialog', { class: 'dialogue retouche', 'aria-label': 'Retoucher l\'image' }); document.body.append(dlg); }
  dlg.onclose = () => { obs.disconnect(); };
  dlg.oncancel = (e) => { if (modifie && !confirm('Fermer sans enregistrer la retouche ?')) e.preventDefault(); };
  dlg.replaceChildren(h('div', { class: 'retouche-corps' },
    h('div', { class: 'dialogue-tete' }, h('h2', {}, 'Retoucher l\'image'), infoTaille,
      h('button', { class: 'btn-ico', type: 'button', 'aria-label': 'Fermer', html: icone('fermer'), onclick: () => { if (!modifie || confirm('Fermer sans enregistrer la retouche ?')) dlg.close(); } })),
    h('div', { class: 'retouche-plan' },
      h('div', { class: 'retouche-gauche' },
        h('div', { class: 'retouche-outils' },
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Outil' }, boutonsOutil),
          h('button', { class: 'btn-ico petit', type: 'button', title: 'Pivoter à gauche', 'aria-label': 'Pivoter à gauche', html: '<span style="display:inline-block;transform:scaleX(-1)">' + icone('tourner', 18) + '</span>', onclick: () => pivoter(-1) }),
          h('button', { class: 'btn-ico petit', type: 'button', title: 'Pivoter à droite', 'aria-label': 'Pivoter à droite', html: icone('tourner', 18), onclick: () => pivoter(1) }),
          h('button', { class: 'btn petit', type: 'button', title: 'Retourner gauche ↔ droite', onclick: () => retourner(true) }, '↔'),
          h('button', { class: 'btn petit', type: 'button', title: 'Retourner haut ↕ bas', onclick: () => retourner(false) }, '↕')),
        optionsOutil, zone,
        h('label', { class: 'case' }, caseNB, 'Voir comme le pochoir (noir et blanc au seuil)')),
      h('div', { class: 'retouche-droite' },
        h('div', { class: 'groupe-titre' }, 'Réglages'), curseursReglages, btAppliquer,
        h('div', { class: 'groupe-titre' }, 'Effets'), seuilR, h('div', { class: 'retouche-effets' }, effets))),
    h('div', { class: 'actions retouche-pied' },
      btAnnuler,
      h('button', { class: 'btn petit', type: 'button', onclick: () => { memoriser(); img.width = original.width; img.height = original.height; ix.putImageData(original, 0, 0); cadrage = null; modifie = true; dessiner(); } }, 'Repartir de l\'original'),
      h('span', { style: 'flex:1' }),
      h('button', { class: 'btn', type: 'button', onclick: () => { if (!modifie || confirm('Fermer sans enregistrer la retouche ?')) dlg.close(); } }, 'Fermer'),
      h('button', { class: 'btn principal', type: 'button', html: icone('telecharger', 18) + ' Enregistrer et utiliser', onclick: enregistrer }))));
  const obs = new ResizeObserver(() => dessiner());
  dlg.showModal();
  obs.observe(zone);
  choisirOutil('voir');
  majBoutons();
}
