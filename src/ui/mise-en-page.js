/* Mise en page (reprise de My Studio, avec ses panneaux flottants et ses fenêtres séparées).
   - Sur PC : des panneaux dans deux colonnes autour de la vue centrale. Chaque panneau se replie, change de
     côté, se détache (il flotte au-dessus du rendu : on le déplace par son titre, on l'agrandit par son coin)
     ou part dans une fenêtre séparée (pour un 2ᵉ écran). Les colonnes s'élargissent en tirant leur bord.
     Le rendu central peut lui aussi partir dans une autre fenêtre (fenetre-rendu.js) : les panneaux prennent
     alors toute la place. Tout est mémorisé, sauf les fenêtres, qui se rouvrent d'un clic (un navigateur
     n'ouvre pas de fenêtre tout seul).
   - Sur téléphone : des onglets en bas qui ouvrent un tiroir (feuille) avec le panneau choisi.
   Un panneau = { id, titre, icone, zone: 'gauche' | 'droite', corps: élément, court }. */
import { h, differer } from '../noyau/utils.js';
import { LARGEUR_PC, APP } from '../config.js';
import { icone } from './icones.js';
import { toast } from './toast.js';

const panneaux = [];
let mode = null, ouvert = null;
const el = {};
const CLE = APP.cle + ':disposition', CLE_REPLIS = APP.cle + ':replis';
const LARGEURS = { gauche: 310, droite: 330 };
let disposition = { panneaux: {}, largeurs: { ...LARGEURS } };

function lireDisposition() {
  try {
    const d = JSON.parse(localStorage.getItem(CLE));
    if (d) return { panneaux: d.panneaux || {}, largeurs: { ...LARGEURS, ...(d.largeurs || {}) } };
    // Ancienne version : seulement les panneaux repliés.
    const r = JSON.parse(localStorage.getItem(CLE_REPLIS)) || {};
    return { panneaux: Object.fromEntries(Object.entries(r).map(([id, v]) => [id, { replie: !!v }])), largeurs: { ...LARGEURS } };
  } catch { return { panneaux: {}, largeurs: { ...LARGEURS } }; }
}
const ecrireDisposition = () => { try { localStorage.setItem(CLE, JSON.stringify(disposition)); } catch { /* rien */ } };
const sauver = differer(ecrireDisposition, 300); // pendant un glissement
addEventListener('pagehide', ecrireDisposition);

function creerPanneau(p) {
  const bt = (cls, ico, titre, fn, extra = '') => h('button', { class: `btn-ico petit ${cls}${extra}`, type: 'button', title: titre, 'aria-label': titre, html: icone(ico, 18), onclick: fn });
  p.el = h('section', { class: 'panneau', 'aria-label': p.titre, 'data-id': p.id },
    h('div', { class: 'panneau-tete' },
      h('span', { class: 'panneau-ico', html: icone(p.icone, 18) }), h('h2', {}, p.titre),
      bt('bt-flotter', 'flotter', 'Détacher (panneau flottant, déplaçable)', () => basculerFlottant(p.id), ' seul-pc'),
      bt('bt-fenetre', 'fenetre', 'Ouvrir dans une fenêtre (2ᵉ écran)', () => ouvrirFenetre(p.id), ' seul-pc'),
      bt('bt-cote', 'deplacer', 'Changer de côté', () => changerCote(p.id), ' seul-pc'),
      bt('bt-replier', 'replier', 'Replier / déplier', () => replier(p.id))),
    h('div', { class: 'panneau-corps' }, p.corps));
  installerFlottant(p);
  p.onglet = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => basculerFeuille(p.id) },
    h('span', { html: icone(p.icone, 22) }), h('span', { class: 'onglet-nom' }, p.court || p.titre));
}

export function construire(racine, { barre, centre, liste }) {
  disposition = lireDisposition();
  panneaux.push(...liste);
  liste.forEach(creerPanneau);
  el.gauche = h('aside', { class: 'colonne', 'data-zone': 'gauche' });
  el.droite = h('aside', { class: 'colonne', 'data-zone': 'droite' });
  el.poigneeG = h('div', { class: 'poignee seul-pc', 'data-zone': 'gauche', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Largeur de la colonne de gauche', tabindex: '0' });
  el.poigneeD = h('div', { class: 'poignee seul-pc', 'data-zone': 'droite', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Largeur de la colonne de droite', tabindex: '0' });
  el.calque = h('div', { class: 'calque-flottant' });
  el.ailleurs = h('div', { class: 'rendu-ailleurs', hidden: true },
    h('span', { html: icone('ecran', 28) }),
    h('b', {}, 'Le rendu est dans une autre fenêtre'),
    h('span', { class: 'muet petit' }, 'Glisse-la sur ton deuxième écran. Les réglages faits ici s\'y voient tout de suite.'),
    h('button', { class: 'btn', type: 'button', onclick: () => window.dispatchEvent(new CustomEvent('ombre:ramener-rendu')) }, 'Ramener le rendu ici'));
  el.centre = h('main', { class: 'centre' }, centre, el.ailleurs);
  el.onglets = h('nav', { class: 'onglets seul-mobile', 'aria-label': 'Réglages' }, liste.map((p) => p.onglet));
  el.voile = h('div', { class: 'voile', onclick: fermerFeuille });
  el.feuilleCorps = h('div', { class: 'feuille-corps' });
  const poignee = h('div', { class: 'feuille-poignee', 'aria-hidden': 'true' }, h('span'));
  el.feuille = h('div', { class: 'feuille', role: 'dialog', 'aria-modal': 'false' }, poignee, el.feuilleCorps);
  glisserPourFermer(poignee);
  el.plan = h('div', { class: 'plan' }, el.gauche, el.poigneeG, el.centre, el.poigneeD, el.droite, el.calque);
  racine.replaceChildren(barre, el.plan, el.onglets, el.voile, el.feuille);
  installerPoignees();
  appliquerMode();
  addEventListener('resize', appliquerMode);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && ouvert) fermerFeuille(); });
}

function appliquerMode() {
  const m = innerWidth >= LARGEUR_PC ? 'pc' : 'mobile';
  if (m === mode) { if (m === 'pc') recadrerFlottants(); return; } // fenêtre redimensionnée : les flottants restent dedans
  mode = m;
  const r = document.documentElement;
  r.classList.toggle('mode-pc', m === 'pc');
  r.classList.toggle('mode-mobile', m === 'mobile');
  if (m === 'pc') fermerFeuille();
  placerPanneaux();
  dispatchEvent(new CustomEvent('mise-en-page:mode', { detail: m }));
}

export const modeActuel = () => mode;

/* ---------- PC : colonnes, panneaux flottants ---------- */
function zoneDe(p) {
  const r = disposition.panneaux[p.id] || {};
  return r.cote === 'gauche' || r.cote === 'droite' ? r.cote : p.zone;
}
/* Panneau flottant toujours dans la fenêtre (position gardée d'un écran plus grand, fenêtre rétrécie) : titre visible et attrapable. */
function styleFlottant(p, F) {
  const W = el.plan.clientWidth || innerWidth, H = el.plan.clientHeight || innerHeight;
  const l = Math.max(260, Math.min(F.l || 320, W - 16)), hh = Math.max(160, Math.min(F.h || 400, H - 16));
  const x = Math.max(0, Math.min(F.x || 0, W - l)), y = Math.max(0, Math.min(F.y || 0, H - hh));
  Object.assign(p.el.style, { left: `${x}px`, top: `${y}px`, width: `${l}px`, height: `${hh}px` });
}
function recadrerFlottants() {
  for (const p of panneaux) if (p.el.classList.contains('flottant')) styleFlottant(p, disposition.panneaux[p.id]?.flottant || {});
}
function placerPanneaux() {
  for (const p of panneaux) {
    if (fenetres.has(p.id) || (mode === 'mobile' && ouvert === p.id)) continue;
    const r = disposition.panneaux[p.id] || {};
    const flottant = mode === 'pc' && r.flottant?.actif;
    p.el.classList.toggle('replie', !!r.replie && !flottant && mode === 'pc');
    p.el.classList.toggle('flottant', !!flottant);
    if (flottant) {
      styleFlottant(p, r.flottant);
      if (p.el.parentNode !== el.calque) el.calque.append(p.el);
    } else {
      p.el.style.cssText = '';
      const col = zoneDe(p) === 'droite' ? el.droite : el.gauche;
      if (p.el.parentNode !== col) col.append(p.el);
    }
  }
  // Garde l'ordre d'origine dans chaque colonne.
  for (const col of [el.gauche, el.droite]) {
    const dedans = panneaux.filter((p) => p.el.parentNode === col);
    dedans.forEach((p) => col.append(p.el));
    const visibles = dedans.filter((p) => !p.el.classList.contains('replie')).length;
    col.classList.toggle('vide', !dedans.length);
    col.classList.toggle('tout-replie', !!dedans.length && !visibles);
  }
  const R = document.documentElement.style;
  R.setProperty('--larg-gauche', disposition.largeurs.gauche + 'px');
  R.setProperty('--larg-droite', disposition.largeurs.droite + 'px');
  el.poigneeG.hidden = !!el.gauche.classList.contains('vide');
  el.poigneeD.hidden = !!el.droite.classList.contains('vide');
}
function regler(id, changement) {
  disposition.panneaux[id] = { ...(disposition.panneaux[id] || {}), ...changement };
  placerPanneaux();
  ecrireDisposition();
}
export function replier(id) {
  if (mode !== 'pc') return;
  regler(id, { replie: !disposition.panneaux[id]?.replie });
}
export function changerCote(id) {
  const p = panneaux.find((x) => x.id === id);
  regler(id, { cote: zoneDe(p) === 'gauche' ? 'droite' : 'gauche', replie: false, flottant: { ...(disposition.panneaux[id]?.flottant || {}), actif: false } });
}
export function basculerFlottant(id) {
  const p = panneaux.find((x) => x.id === id), r = disposition.panneaux[id] || {};
  if (r.flottant?.actif) { regler(id, { flottant: { ...r.flottant, actif: false } }); return; }
  const b = p.el.getBoundingClientRect(), plan = el.plan.getBoundingClientRect();
  const f = r.flottant?.l ? r.flottant : { x: Math.round(b.left - plan.left + 40), y: Math.round(b.top - plan.top + 20), l: Math.round(Math.max(300, b.width)), h: Math.round(Math.min(560, plan.height - 60)) };
  f.x = Math.max(0, Math.min(plan.width - 160, f.x)); f.y = Math.max(0, Math.min(plan.height - 60, f.y));
  regler(id, { replie: false, flottant: { ...f, actif: true } });
}
/* Déplacer (par l'en-tête) et mémoriser la taille (coin bas-droit, redimensionnement CSS). */
function installerFlottant(p) {
  const tete = p.el.querySelector('.panneau-tete');
  tete.addEventListener('pointerdown', (e) => {
    if (!p.el.classList.contains('flottant') || e.target.closest('button')) return;
    e.preventDefault();
    tete.setPointerCapture(e.pointerId);
    const plan = el.plan.getBoundingClientRect(), x0 = e.clientX - p.el.offsetLeft, y0 = e.clientY - p.el.offsetTop;
    el.calque.append(p.el); // le dernier panneau touché passe devant
    const bouger = (ev) => {
      p.el.style.left = `${Math.max(0, Math.min(plan.width - 120, ev.clientX - x0))}px`;
      p.el.style.top = `${Math.max(0, Math.min(plan.height - 48, ev.clientY - y0))}px`;
    };
    const finir = () => { tete.removeEventListener('pointermove', bouger); memoriserFlottant(p); };
    tete.addEventListener('pointermove', bouger);
    tete.addEventListener('pointerup', finir, { once: true });
    tete.addEventListener('pointercancel', finir, { once: true });
  });
  new ResizeObserver(differer(() => { if (p.el.classList.contains('flottant')) memoriserFlottant(p); }, 400)).observe(p.el);
}
function memoriserFlottant(p) {
  const f = { actif: true, x: p.el.offsetLeft, y: p.el.offsetTop, l: p.el.offsetWidth, h: p.el.offsetHeight };
  const a = disposition.panneaux[p.id]?.flottant || {};
  if (a.x === f.x && a.y === f.y && a.l === f.l && a.h === f.h) return;
  disposition.panneaux[p.id] = { ...(disposition.panneaux[p.id] || {}), flottant: f };
  sauver();
}
function installerPoignees() {
  for (const poignee of [el.poigneeG, el.poigneeD]) {
    const zone = poignee.dataset.zone, borner = (l) => Math.max(240, Math.min(620, Math.round(l)));
    const fixer = (l) => { disposition.largeurs[zone] = borner(l); document.documentElement.style.setProperty(`--larg-${zone}`, disposition.largeurs[zone] + 'px'); };
    poignee.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      poignee.setPointerCapture(e.pointerId);
      const x0 = e.clientX, l0 = disposition.largeurs[zone];
      const bouger = (ev) => fixer(zone === 'gauche' ? l0 + ev.clientX - x0 : l0 - (ev.clientX - x0));
      const finir = () => { poignee.removeEventListener('pointermove', bouger); sauver(); dispatchEvent(new Event('resize')); };
      poignee.addEventListener('pointermove', bouger);
      poignee.addEventListener('pointerup', finir, { once: true });
      poignee.addEventListener('pointercancel', finir, { once: true });
    });
    poignee.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      fixer(disposition.largeurs[zone] + (e.key === 'ArrowRight' ? 20 : -20) * (zone === 'gauche' ? 1 : -1));
      sauver();
    });
    poignee.addEventListener('dblclick', () => { fixer(LARGEURS[zone]); sauver(); });
  }
}
export function reinitialiserDisposition() {
  for (const w of fenetres.values()) { try { w.close(); } catch { /* déjà fermée */ } }
  disposition = { panneaux: {}, largeurs: { ...LARGEURS } };
  try { localStorage.removeItem(CLE); localStorage.removeItem(CLE_REPLIS); } catch { /* rien */ }
  placerPanneaux();
}

/* ---------- PC : un panneau dans une fenêtre séparée (2ᵉ écran) ---------- */
const fenetres = new Map();
/* Prépare une fenêtre vide avec les mêmes styles, thème et paramètres que la fenêtre principale. */
export function preparerFenetre(w, titre, classe) {
  const d = w.document;
  d.open();
  d.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title></title></head><body></body></html>');
  d.close();
  d.title = titre;
  d.body.className = classe;
  for (const lien of document.querySelectorAll('link[rel="stylesheet"]')) d.head.append(Object.assign(d.createElement('link'), { rel: 'stylesheet', href: lien.href }));
  const copier = () => {
    for (const a of ['data-theme', 'data-accent', 'class', 'style']) {
      const v = document.documentElement.getAttribute(a);
      if (v == null) d.documentElement.removeAttribute(a); else d.documentElement.setAttribute(a, v);
    }
    d.documentElement.classList.remove('mode-mobile'); d.documentElement.classList.add('mode-pc');
  };
  copier();
  const obs = new MutationObserver(copier);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'class', 'style'] });
  // Annuler / rétablir : renvoyés à la fenêtre principale.
  w.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !['z', 'y'].includes(e.key.toLowerCase())) return;
    e.preventDefault();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
  });
  return obs;
}
export function ouvrirFenetre(id) {
  const p = panneaux.find((x) => x.id === id);
  if (!p) return;
  if (fenetres.has(id)) { fenetres.get(id).close(); return; } // dans la fenêtre, le bouton la referme
  const f = disposition.panneaux[id]?.fenetre || { l: 420, h: 760 };
  const w = window.open('', `${APP.cle}-${id}`, `popup,width=${f.l},height=${f.h}${f.x != null ? `,left=${f.x},top=${f.y}` : ''}`);
  if (!w) { toast('Fenêtre bloquée par le navigateur : autorise les fenêtres pour Ombre Portée.'); return; }
  const obs = preparerFenetre(w, `${p.titre} · ${APP.nom}`, 'fenetre-panneau');
  fenetres.set(id, w);
  p.el.classList.remove('replie', 'flottant');
  p.el.style.cssText = '';
  w.document.body.append(w.document.adoptNode(p.el));
  placerPanneaux();
  const memoriser = differer(() => {
    if (w.closed) return;
    disposition.panneaux[id] = { ...(disposition.panneaux[id] || {}), fenetre: { x: w.screenX, y: w.screenY, l: w.outerWidth, h: w.outerHeight } };
    sauver();
  }, 500);
  w.addEventListener('resize', memoriser);
  const rentrer = () => {
    if (!fenetres.has(id)) return;
    fenetres.delete(id);
    obs.disconnect();
    el.gauche.append(document.adoptNode(p.el));
    placerPanneaux();
  };
  w.addEventListener('pagehide', rentrer);
  const veille = setInterval(() => { if (w.closed) { clearInterval(veille); rentrer(); } }, 800);
  addEventListener('pagehide', () => { try { w.close(); } catch { /* déjà fermée */ } });
}

/* ---------- Rendu dans une autre fenêtre ---------- */
export function rendu(detache) {
  document.documentElement.classList.toggle('rendu-detache', !!detache);
  el.ailleurs.hidden = !detache;
  dispatchEvent(new CustomEvent('mise-en-page:rendu', { detail: !!detache }));
}
export function ouvrirRendu() { window.dispatchEvent(new CustomEvent('ombre:ouvrir-rendu')); }

/* ---------- Téléphone : feuille du bas ---------- */
function basculerFeuille(id) { if (ouvert === id) fermerFeuille(); else ouvrirFeuille(id); }

export function ouvrirFeuille(id) {
  const p = panneaux.find((x) => x.id === id);
  if (!p || mode !== 'mobile') return;
  ouvert = id;
  p.el.classList.remove('replie', 'flottant');
  p.el.style.cssText = '';
  el.feuilleCorps.replaceChildren(p.el);
  el.feuilleCorps.scrollTop = 0;
  el.feuille.style.removeProperty('--decalage');
  el.feuille.classList.add('ouverte');
  el.voile.classList.add('visible');
  for (const x of panneaux) x.onglet.setAttribute('aria-pressed', String(x.id === id));
}

/* Bouton retour du téléphone (appli Android) : ferme d'abord un dialogue ou le tiroir ouvert. Renvoie true si
   quelque chose a été fermé, false pour laisser l'appli se fermer. */
window.ombrePorteeRetour = () => {
  const d = document.querySelector('dialog[open]');
  if (d) { d.close(); return true; }
  if (ouvert) { fermerFeuille(); return true; }
  return false;
};

export function fermerFeuille() {
  const id = ouvert;
  ouvert = null;
  el.feuille?.classList.remove('ouverte');
  el.voile?.classList.remove('visible');
  for (const x of panneaux) x.onglet?.setAttribute('aria-pressed', 'false');
  if (id) placerPanneaux(); // le panneau retourne dans sa colonne (cachée sur téléphone)
}

/* Tirer la poignée vers le bas ferme la feuille. */
function glisserPourFermer(poignee) {
  let y0 = null, dy = 0;
  poignee.addEventListener('pointerdown', (e) => { y0 = e.clientY; dy = 0; poignee.setPointerCapture(e.pointerId); el.feuille.classList.add('glisse'); });
  poignee.addEventListener('pointermove', (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.clientY - y0);
    el.feuille.style.setProperty('--decalage', dy + 'px');
  });
  const fin = () => {
    if (y0 == null) return;
    y0 = null;
    el.feuille.classList.remove('glisse');
    el.feuille.style.removeProperty('--decalage');
    if (dy > 70) fermerFeuille();
  };
  poignee.addEventListener('pointerup', fin);
  poignee.addEventListener('pointercancel', fin);
}

