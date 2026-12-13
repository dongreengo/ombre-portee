/* Point d'entrée d'Ombre Portée : projet, thème, mise en page, calcul de la scène à chaque changement. */
import { APP } from './config.js';
import { h, $ } from './noyau/utils.js';
import { ecouter, emettre } from './noyau/bus.js';
import * as projet from './noyau/projet.js';
import * as historique from './noyau/historique.js';
import * as theme from './ui/theme.js';
import * as miseEnPage from './ui/mise-en-page.js';
import { icone } from './ui/icones.js';
import { toast } from './ui/toast.js';
import { calculerScene } from './geometrie/scene.js';
import { creerCentre } from './vues/centre.js';
import { panneauLampe } from './panneaux/lampe.js';
import { panneauLed } from './panneaux/led.js';
import { panneauMur } from './panneaux/mur.js';
import { panneauMesures } from './panneaux/mesures.js';
import { ouvrirProjets } from './panneaux/projets.js';
import { panneauImage } from './panneaux/image.js';
import { panneauExport } from './panneaux/export.js';
import { panneauFabrication } from './panneaux/fabrication.js';
import { panneauMontage } from './panneaux/montage.js';
import * as calculateur from './calcul/calculateur.js';
import * as images from './noyau/images.js';

/* Barre du haut : nom, projet ouvert, état de la sauvegarde, annuler/rétablir, thème. */
function creerBarre() {
  const btAnnuler = h('button', { class: 'btn-ico', type: 'button', disabled: true, 'aria-label': 'Annuler', title: 'Annuler (Ctrl+Z)', html: icone('annuler'), onclick: () => faireAnnuler() });
  const btRetablir = h('button', { class: 'btn-ico', type: 'button', disabled: true, 'aria-label': 'Rétablir', title: 'Rétablir (Ctrl+Y)', html: icone('retablir'), onclick: () => faireRetablir() });
  const btTheme = h('button', { class: 'btn-ico', type: 'button', 'aria-label': 'Changer de thème', onclick: () => theme.suivant() });
  const nomProjet = h('span', {}, '');
  const btProjet = h('button', { class: 'bt-projet', type: 'button', title: 'Projets : nouveau, ouvrir, exporter, importer', onclick: ouvrirProjets }, h('span', { html: icone('dossier', 18), style: 'flex:none' }), nomProjet);
  const etatSauv = h('span', { class: 'etat-sauvegarde', role: 'status', title: 'Tout est enregistré dans ce navigateur' },
    h('span', { html: icone('nuage', 16) }), h('span', { class: 'libelle' }, 'Enregistré'));

  ecouter('historique:change', (e) => {
    btAnnuler.disabled = !e.peutAnnuler;
    btRetablir.disabled = !e.peutRetablir;
    btAnnuler.title = e.peutAnnuler ? `Annuler « ${e.prochainAnnuler} » (Ctrl+Z)` : 'Annuler (Ctrl+Z)';
    btRetablir.title = e.peutRetablir ? `Rétablir « ${e.prochainRetablir} » (Ctrl+Y)` : 'Rétablir (Ctrl+Y)';
  });
  const iconesTheme = { auto: ['auto', 'Thème : automatique'], clair: ['soleil', 'Thème : clair'], sombre: ['lune', 'Thème : sombre'] };
  const majTheme = (t) => { const [ico, lib] = iconesTheme[t]; btTheme.innerHTML = icone(ico); btTheme.title = lib; };
  ecouter('theme:change', majTheme);
  majTheme(theme.themeActuel());
  ecouter('projet:change', (p) => { nomProjet.textContent = p.nom; document.title = `${p.nom} · ${APP.nom}`; });
  ecouter('sauvegarde:etat', (e) => {
    etatSauv.dataset.etat = e;
    etatSauv.querySelector('.libelle').textContent = { enCours: 'Enregistrement…', ok: 'Enregistré', erreur: 'Non enregistré !' }[e];
    if (e === 'erreur') toast('Impossible d’enregistrer dans ce navigateur (espace plein ?). Exporte le projet en JSON.');
  });

  return h('header', { class: 'barre' },
    h('div', { class: 'marque' }, h('img', { src: 'icones/icon-192.png', alt: '', width: 28, height: 28 }), h('span', {}, APP.nom)),
    btProjet, etatSauv,
    h('div', { class: 'barre-actions' }, btAnnuler, btRetablir, btTheme));
}

async function faireAnnuler() { const l = await historique.annuler(); if (l) toast(`Annulé : ${l}`); }
async function faireRetablir() { const l = await historique.retablir(); if (l) toast(`Rétabli : ${l}`); }

/* Ctrl+Z / Ctrl+Y gérés par l'appli partout (y compris dans les champs), comme dans My Studio. */
function raccourcis() {
  addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); faireAnnuler(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); faireRetablir(); }
  });
}

/* Mode hors ligne : le « service worker » garde une copie de l'appli. */
let majDemandee = false;
function installerHorsLigne() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nouveau = reg.installing;
      nouveau?.addEventListener('statechange', () => {
        if (nouveau.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Nouvelle version disponible', { libelle: 'Mettre à jour', fn: () => { majDemandee = true; nouveau.postMessage('activer'); } });
        }
      });
    });
  }).catch((e) => console.warn('[sw] enregistrement impossible', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (majDemandee) { majDemandee = false; location.reload(); } });
}

/* Calcul de la scène : à chaque modification du projet, regroupé sur une image d'écran. */
let attente = 0;
function recalculer(p) {
  cancelAnimationFrame(attente);
  attente = requestAnimationFrame(() => {
    try { emettre('scene:change', calculerScene(p)); }
    catch (e) { console.error(e); toast('Calcul impossible avec ces réglages : ' + e.message); }
  });
}

function demarrer() {
  const racine = $('#app');
  theme.demarrer();
  const panneaux = [panneauImage(), panneauLampe(), panneauLed(), panneauFabrication(), panneauMontage(), panneauMur(), panneauMesures(), panneauExport()];
  miseEnPage.construire(racine, { barre: creerBarre(), centre: creerCentre(), liste: panneaux });
  ecouter('projet:change', recalculer);
  calculateur.demarrer();
  try {
    projet.demarrer();
  } catch (e) {
    console.error(e);
    racine.replaceChildren(h('div', { class: 'erreur-demarrage' },
      h('h1', {}, 'Ombre Portée ne peut pas démarrer'),
      h('p', {}, 'Le stockage du navigateur est indisponible (navigation privée ?). Ouvre l’appli dans une fenêtre normale de Chrome ou Edge.')));
    return;
  }
  raccourcis();
  installerHorsLigne();
  document.documentElement.classList.add('pret');
  window.ombrePortee = { projet, calculerScene, calculateur, images }; // pour le débogage et les tests d'interface
  // Ménage : images qu'aucun projet enregistré n'utilise plus (au démarrage, quand l'historique est vide).
  const debut = Date.now(), utilisees = projet.imagesDeTousLesProjets();
  setTimeout(() => images.nettoyerOrphelines(utilisees, debut).catch((e) => console.warn('[images] ménage', e)), 3000);
}

demarrer();
