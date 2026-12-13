/* Mise en page : sur PC, des panneaux dans deux colonnes autour de la vue centrale ;
   sur téléphone, des onglets en bas qui ouvrent un tiroir (feuille) avec le panneau choisi.
   Un panneau = { id, titre, icone, zone: 'gauche' | 'droite', corps: élément }. */
import { h } from '../noyau/utils.js';
import { LARGEUR_PC, APP } from '../config.js';
import { icone } from './icones.js';

const panneaux = [];
let mode = null, ouvert = null;
const el = {};
const CLE_REPLIS = APP.cle + ':replis';

function lireReplis() { try { return JSON.parse(localStorage.getItem(CLE_REPLIS)) || {}; } catch { return {}; } }
function ecrireReplis(r) { try { localStorage.setItem(CLE_REPLIS, JSON.stringify(r)); } catch { /* rien */ } }

function creerPanneau(p) {
  const replis = lireReplis();
  const bt = h('button', { class: 'btn-ico petit bt-replier', type: 'button', 'aria-label': 'Replier', title: 'Replier / déplier', html: icone('replier', 18) });
  p.el = h('section', { class: 'panneau' + (replis[p.id] ? ' replie' : ''), 'aria-label': p.titre },
    h('div', { class: 'panneau-tete' }, h('span', { class: 'panneau-ico', html: icone(p.icone, 18) }), h('h2', {}, p.titre), bt),
    h('div', { class: 'panneau-corps' }, p.corps));
  bt.addEventListener('click', () => {
    const r = lireReplis();
    r[p.id] = p.el.classList.toggle('replie');
    ecrireReplis(r);
  });
  p.onglet = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => basculerFeuille(p.id) },
    h('span', { html: icone(p.icone, 22) }), h('span', { class: 'onglet-nom' }, p.court || p.titre));
}

export function construire(racine, { barre, centre, liste }) {
  panneaux.push(...liste);
  liste.forEach(creerPanneau);
  el.gauche = h('aside', { class: 'colonne', 'data-zone': 'gauche' });
  el.droite = h('aside', { class: 'colonne', 'data-zone': 'droite' });
  el.onglets = h('nav', { class: 'onglets seul-mobile', 'aria-label': 'Réglages' }, liste.map((p) => p.onglet));
  el.voile = h('div', { class: 'voile', onclick: fermerFeuille });
  el.feuilleCorps = h('div', { class: 'feuille-corps' });
  const poignee = h('div', { class: 'feuille-poignee', 'aria-hidden': 'true' }, h('span'));
  el.feuille = h('div', { class: 'feuille', role: 'dialog', 'aria-modal': 'false' }, poignee, el.feuilleCorps);
  glisserPourFermer(poignee);
  racine.replaceChildren(barre, h('div', { class: 'plan' }, el.gauche, h('main', { class: 'centre' }, centre), el.droite), el.onglets, el.voile, el.feuille);
  appliquerMode();
  addEventListener('resize', appliquerMode);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && ouvert) fermerFeuille(); });
}

function appliquerMode() {
  const m = innerWidth >= LARGEUR_PC ? 'pc' : 'mobile';
  if (m === mode) return;
  mode = m;
  const r = document.documentElement;
  r.classList.toggle('mode-pc', m === 'pc');
  r.classList.toggle('mode-mobile', m === 'mobile');
  if (m === 'pc') {
    fermerFeuille();
    for (const p of panneaux) (p.zone === 'droite' ? el.droite : el.gauche).append(p.el);
  }
  dispatchEvent(new CustomEvent('mise-en-page:mode', { detail: m }));
}

export const modeActuel = () => mode;

function basculerFeuille(id) { if (ouvert === id) fermerFeuille(); else ouvrirFeuille(id); }

export function ouvrirFeuille(id) {
  const p = panneaux.find((x) => x.id === id);
  if (!p || mode !== 'mobile') return;
  ouvert = id;
  p.el.classList.remove('replie');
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
  ouvert = null;
  el.feuille?.classList.remove('ouverte');
  el.voile?.classList.remove('visible');
  for (const x of panneaux) x.onglet?.setAttribute('aria-pressed', 'false');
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
