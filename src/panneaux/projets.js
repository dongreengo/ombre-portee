/* Dialogue « Projets » : renommer, nouveau, dupliquer, exporter / importer en JSON, ouvrir, supprimer. */
import { h, fmtDate, telecharger } from '../noyau/utils.js';
import * as projet from '../noyau/projet.js';
import { icone } from '../ui/icones.js';
import { toast } from '../ui/toast.js';

let dlg = null;

export function nomFichier(nom) {
  return (nom || 'projet').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'projet';
}

function remplir() {
  const p = projet.courant();
  const nom = h('input', { class: 'champ', value: p.nom, 'aria-label': 'Nom du projet', maxlength: 80 });
  nom.addEventListener('change', () => { projet.renommer(nom.value); remplir(); });
  const fichier = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  fichier.addEventListener('change', async () => {
    const f = fichier.files[0];
    if (!f) return;
    try { const n = await projet.importerJSON(await f.text()); toast(`Projet importé : ${n}`); dlg.close(); }
    catch (e) { toast(e.message); }
  });
  const liste = projet.liste().map((x) => h('li', { 'aria-current': String(x.id === p.id) },
    h('span', { class: 'nom' }, x.nom), h('span', { class: 'date' }, fmtDate(x.maj)),
    x.id === p.id ? h('span', { class: 'petit muet' }, 'ouvert') : h('button', { class: 'btn petit', type: 'button', onclick: () => { projet.ouvrir(x.id); dlg.close(); } }, 'Ouvrir'),
    h('button', {
      class: 'btn-ico petit', type: 'button', title: 'Supprimer', 'aria-label': `Supprimer ${x.nom}`, html: icone('corbeille', 18),
      onclick: () => { if (confirm(`Supprimer définitivement le projet « ${x.nom} » de cet appareil ?\nPense à l'exporter avant si tu veux le garder.`)) { projet.supprimer(x.id); remplir(); } },
    })));
  dlg.replaceChildren(h('div', { class: 'dialogue-corps' },
    h('div', { class: 'dialogue-tete' }, h('h2', {}, 'Projets'), h('button', { class: 'btn-ico', type: 'button', 'aria-label': 'Fermer', html: icone('fermer'), onclick: () => dlg.close() })),
    h('label', { class: 'etiquette' }, 'Nom du projet ouvert'), nom,
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', html: icone('plus', 18) + ' Nouveau', onclick: () => { projet.nouveau(); dlg.close(); toast('Nouveau projet'); } }),
      h('button', { class: 'btn', type: 'button', html: icone('copier', 18) + ' Dupliquer', onclick: () => { projet.dupliquer(); dlg.close(); toast('Projet dupliqué'); } }),
      h('button', { class: 'btn', type: 'button', html: icone('telecharger', 18) + ' Exporter (JSON)', onclick: async () => { telecharger(nomFichier(p.nom) + '.ombre-portee.json', await projet.exporterJSON()); toast('Fichier JSON exporté (avec les images)'); } }),
      h('button', { class: 'btn', type: 'button', html: icone('envoyer', 18) + ' Importer (JSON)', onclick: () => fichier.click() }),
      fichier),
    h('div', { class: 'etiquette' }, 'Sur cet appareil'),
    h('ul', { class: 'liste-projets' }, liste),
    h('p', { class: 'aide' }, 'Les projets sont enregistrés automatiquement dans ce navigateur. Exporte-les en JSON pour les sauvegarder ou les passer sur un autre appareil.')));
}

export function ouvrirProjets() {
  if (!dlg) {
    dlg = h('dialog', { class: 'dialogue', 'aria-label': 'Projets' });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
  }
  remplir();
  dlg.showModal();
}
