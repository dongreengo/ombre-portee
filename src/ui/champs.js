/* Champs de réglage liés au projet par un « chemin » (ex. 'boite.face.l').
   Chaque modification passe par projet.modifier : elle est enregistrée et annulable.
   Les frappes successives dans un même champ ne font qu'une seule annulation.
   Chaque champ a, si les Paramètres le permettent : une bulle d'aide (bouton « i », texte dans aides.js)
   et un curseur. Des champs peuvent être liés (chaîne) : en changer un change les autres dans la même
   proportion, pour garder la forme. */
import { h, fmtNombre, lireNombre } from '../noyau/utils.js';
import { lire, ecrire } from '../noyau/modele.js';
import * as projet from '../noyau/projet.js';
import { APP } from '../config.js';
import { aideDe } from './aides.js';
import { icone } from './icones.js';

let compteur = 0;
const nouvelId = () => 'c' + (++compteur);

/* Regroupe les fonctions de mise à jour des champs d'un panneau. */
export function creerLiaisons() {
  const maj = [];
  return { maj, rafraichir: (p) => { for (const f of maj) f(p); } };
}

/* ---------- Bulles d'aide ---------- */
let bulle = null, bulleDe = null, minuterie = 0;
function elementBulle(doc) {
  if (bulle && bulle.ownerDocument === doc) return bulle;
  bulle = h('div', { class: 'bulle', role: 'tooltip', hidden: true });
  doc.body.append(bulle);
  return bulle;
}
function montrerBulle(bt, texte) {
  const b = elementBulle(bt.ownerDocument), w = bt.ownerDocument.defaultView;
  b.textContent = texte;
  b.hidden = false;
  bulleDe = bt;
  const r = bt.getBoundingClientRect(), L = Math.min(300, w.innerWidth - 16);
  b.style.maxWidth = L + 'px';
  const bw = b.offsetWidth, bh = b.offsetHeight;
  let x = Math.min(Math.max(8, r.left + r.width / 2 - bw / 2), w.innerWidth - bw - 8);
  let y = r.bottom + 8;
  if (y + bh > w.innerHeight - 8) y = Math.max(8, r.top - bh - 8);
  b.style.left = x + 'px'; b.style.top = y + 'px';
}
function cacherBulle() { if (bulle) bulle.hidden = true; bulleDe = null; }
addEventListener('scroll', cacherBulle, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape') cacherBulle(); });
addEventListener('pointerdown', (e) => { if (bulleDe && !e.target.closest?.('.bt-aide')) cacherBulle(); }, true);

/* Bouton « i » d'un réglage. texte : la bulle (ou null : pas de bouton). */
export function boutonAide(texte, nom = '') {
  if (!texte) return null;
  // Nom court (« Aide ») : le nom du réglage reste celui du champ ; le détail est dans l'infobulle et la bulle.
  const bt = h('button', { class: 'bt-aide', type: 'button', 'aria-label': 'Aide', title: nom ? `Aide : ${nom}` : 'Aide', html: icone('info', 15) });
  bt.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (bulleDe === bt) cacherBulle(); else montrerBulle(bt, texte); });
  bt.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(minuterie); minuterie = setTimeout(() => montrerBulle(bt, texte), 350); });
  bt.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(minuterie); if (bulleDe === bt) cacherBulle(); });
  bt.addEventListener('blur', () => { if (bulleDe === bt) cacherBulle(); });
  return bt;
}
/* Libellé + bouton d'aide. */
function etiquette(tag, attrs, libelle, chemin, aide) {
  const t = aide === undefined ? aideDe(chemin) : aide;
  return h('span', { class: 'avec-aide' }, h(tag, attrs, libelle), boutonAide(t, libelle));
}

/* ---------- Liens de proportions ---------- */
const CLE_LIENS = APP.cle + ':liens';
function liensActifs() { try { return JSON.parse(localStorage.getItem(CLE_LIENS)) || {}; } catch { return {}; } }
function lienActif(cle) { return liensActifs()[cle] === true; }
function changerLien(cle, oui) { const l = liensActifs(); l[cle] = oui; try { localStorage.setItem(CLE_LIENS, JSON.stringify(l)); } catch { /* rien */ } }

/* Applique un changement proportionnel : la valeur de « chemin » passe de a à b, les autres suivent. */
export function proportionner(p, autres, a, b) {
  if (!(Math.abs(a) > 1e-9)) return;
  const k = b / a;
  for (const c of autres) {
    const v = lire(p, c);
    if (Number.isFinite(v)) ecrire(p, c, Math.round(v * k * 1e4) / 1e4);
  }
}

/* Bornes du curseur : celles du champ si elles sont raisonnables, sinon une plage autour de la valeur. */
function bornesCurseur(min, max, pas, v, imposees) {
  if (imposees) return imposees;
  if (max - min <= 600 * pas) return [min, max];
  const demi = Math.max(Math.abs(v) * 1.2, pas * 60);
  let lo = Math.max(min, v - demi), hi = Math.min(max, v + demi);
  if (min >= 0) lo = Math.max(min, 0);
  return [Math.round(lo / pas) * pas, Math.round(hi / pas) * pas];
}

/* Champ numérique (texte + virgule acceptée, flèches haut / bas, Maj = ×10) et son curseur. */
/* apres(p) : retouche facultative du projet juste après l'écriture (ex. oublier le préréglage). */
/* versChamp / depuisChamp : valeur affichée ≠ valeur rangée (ex. hauteur au-dessus du fond = −Z). */
/* curseur : [min, max] du curseur, ou false pour ne pas en mettre. lie : () => chemins à garder en proportion. */
export function champ(L, { libelle, chemin, unite = 'mm', min = -1e9, max = 1e9, pas = 1, dec = 1, titre, apres, versChamp = (x) => x, depuisChamp = (x) => x, aide, curseur, lie }) {
  const id = nouvelId();
  const input = h('input', { class: 'champ', id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', title: titre || null });
  let moi = false, glisse = false;
  const borner = (v) => Math.min(max, Math.max(min, v));
  const envoyer = (v) => {
    moi = true;
    try {
      projet.modifier(libelle, (p) => {
        const autres = lie?.();
        const avant = lire(p, chemin);
        ecrire(p, chemin, depuisChamp(v));
        if (autres?.length) proportionner(p, autres, avant, lire(p, chemin));
        apres?.(p);
      }, chemin);
    } finally { moi = false; }
  };
  input.addEventListener('input', () => {
    const v = lireNombre(input.value);
    if (!Number.isFinite(v) || v < min || v > max) {
      input.setAttribute('aria-invalid', 'true');
      input.title = `Valeur entre ${fmtNombre(min, 3)} et ${fmtNombre(max, 3)} ${unite}`;
      return;
    }
    input.removeAttribute('aria-invalid');
    input.title = titre || '';
    envoyer(v);
  });
  input.addEventListener('blur', () => { input.removeAttribute('aria-invalid'); input.value = fmtNombre(versChamp(lire(projet.courant(), chemin)), dec); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { input.blur(); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const pasEff = pas * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
    const v = borner(Math.round((versChamp(lire(projet.courant(), chemin)) + pasEff) * 1e6) / 1e6);
    envoyer(v);
    input.value = fmtNombre(v, dec);
  });

  // Curseur : envoie au plus une valeur par image d'écran ; sa plage se recentre quand on le lâche.
  let range = null;
  if (curseur !== false) {
    // Curseur : un double du champ pour la souris et le doigt ; les lecteurs d'écran et le clavier utilisent le champ.
    range = h('input', { type: 'range', class: 'curseur', step: String(pas), 'aria-hidden': 'true', tabindex: '-1', title: libelle });
    let enAttente = null, image = 0;
    range.addEventListener('input', () => {
      glisse = true;
      enAttente = borner(Number(range.value));
      input.value = fmtNombre(enAttente, dec);
      if (!image) image = requestAnimationFrame(() => { image = 0; if (enAttente != null) { const v = enAttente; enAttente = null; envoyer(v); } });
    });
    const fin = () => { glisse = false; recentrer(versChamp(lire(projet.courant(), chemin))); };
    range.addEventListener('change', fin);
    range.addEventListener('pointerup', fin);
  }
  function recentrer(v) {
    if (!range || glisse) return;
    const [lo, hi] = bornesCurseur(min, max, pas, v, curseur);
    range.min = String(lo); range.max = String(hi);
    range.value = String(v);
  }

  L.maj.push((p) => {
    const v = versChamp(lire(p, chemin));
    recentrer(v);
    if (moi && !glisse) return;
    if (document.activeElement === input && lireNombre(input.value) === v) return;
    if (!glisse) input.value = fmtNombre(v, dec);
  });
  return h('div', { class: 'ligne' }, etiquette('label', { for: id }, libelle, chemin, aide), input, h('span', { class: 'unite' }, unite), range);
}

/* Champs liés : une chaîne à droite garde leurs proportions (largeur, hauteur, profondeur…).
   defs : options de champ() ; cle : nom du lien (mémorisé sur l'appareil). */
export function lies(L, { cle, defs, libelle = 'Garder les proportions' }) {
  const chemins = defs.map((d) => d.chemin);
  let actif = lienActif(cle);
  const champs = defs.map((d) => champ(L, { ...d, lie: () => (actif ? chemins.filter((c) => c !== d.chemin) : null) }));
  const bt = h('button', { type: 'button', class: 'bt-lien', 'aria-pressed': String(actif) });
  const maj = () => {
    bt.setAttribute('aria-pressed', String(actif));
    bt.innerHTML = icone(actif ? 'lien' : 'lienCoupe', 16);
    bt.title = actif ? `${libelle} : oui (les valeurs bougent ensemble). Clic pour les délier.` : `${libelle} : non. Clic pour lier les valeurs (elles bougeront ensemble).`;
    bt.setAttribute('aria-label', actif ? 'Délier les valeurs' : 'Lier les valeurs (garder les proportions)');
  };
  bt.addEventListener('click', () => { actif = !actif; changerLien(cle, actif); maj(); });
  maj();
  return h('div', { class: 'lies' + (actif ? ' actif' : '') }, h('div', { class: 'lies-champs' }, champs), h('div', { class: 'lies-chaine' }, h('span', { class: 'accolade' }), bt));
}

/* Valeur calculée (non modifiable), affichée comme un champ. */
export function calcule(L, { libelle, valeur, unite = 'mm', dec = 1, aide }) {
  const v = h('span', { class: 'valeur' });
  L.maj.push((p) => { v.textContent = fmtNombre(valeur(p), dec); });
  return h('div', { class: 'ligne calcule' }, h('span', { class: 'avec-aide' }, h('span', { class: 'etiquette-ligne' }, libelle), boutonAide(aide, libelle)), v, h('span', { class: 'unite' }, unite));
}

/* Liste déroulante. options : [[valeur, libellé], …]. appliquer(p, valeur) remplace l'écriture simple. */
export function choix(L, { libelle, chemin, options, appliquer, aide }) {
  const id = nouvelId();
  const sel = h('select', { class: 'champ', id }, options.map(([v, t]) => h('option', { value: v }, t)));
  sel.addEventListener('change', () => {
    const v = sel.value;
    projet.modifier(libelle, (p) => (appliquer ? appliquer(p, v) : ecrire(p, chemin, v)));
  });
  L.maj.push((p) => { const v = lire(p, chemin); sel.value = options.some(([o]) => String(o) === String(v)) ? String(v) : ''; });
  return h('div', { class: 'ligne-choix' }, etiquette('label', { class: 'etiquette', for: id }, libelle, chemin, aide), sel);
}

export function caseACocher(L, { libelle, chemin, aide }) {
  const input = h('input', { type: 'checkbox' });
  input.addEventListener('change', () => projet.modifier(libelle, (p) => ecrire(p, chemin, input.checked)));
  L.maj.push((p) => { input.checked = !!lire(p, chemin); });
  const t = aide === undefined ? aideDe(chemin) : aide;
  return h('div', { class: 'case-ligne' }, h('label', { class: 'case' }, input, libelle), boutonAide(t, libelle));
}

export function couleur(L, { libelle, chemin, aide }) {
  const id = nouvelId();
  const input = h('input', { type: 'color', id });
  input.addEventListener('input', () => projet.modifier(libelle, (p) => ecrire(p, chemin, input.value), chemin));
  L.maj.push((p) => { input.value = lire(p, chemin); });
  return h('div', { class: 'ligne-couleur' }, etiquette('label', { for: id }, libelle, chemin, aide), input);
}

/* Boutons segmentés. options : [[valeur, libellé], …]. Avec « titre » : un libellé au-dessus, et sa bulle d'aide. */
export function segmente(L, { libelle, chemin, options, appliquer, titre, aide }) {
  const boutons = options.map(([v, t]) => h('button', {
    type: 'button', 'aria-pressed': 'false',
    onclick: () => projet.modifier(libelle, (p) => (appliquer ? appliquer(p, v) : ecrire(p, chemin, v))),
  }, t));
  L.maj.push((p) => { const v = lire(p, chemin); boutons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v))); });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': libelle }, boutons);
  const t = aide === undefined ? aideDe(chemin) : aide;
  if (titre) return h('div', { class: 'ligne-choix' }, etiquette('span', { class: 'etiquette' }, titre, chemin, t), seg);
  if (!t) return seg;
  return h('div', { class: 'seg-aide' }, seg, boutonAide(t, libelle));
}

export function groupe(titre, ...enfants) {
  return h('div', { class: 'groupe' }, titre ? h('div', { class: 'groupe-titre' }, titre) : null, ...enfants);
}
