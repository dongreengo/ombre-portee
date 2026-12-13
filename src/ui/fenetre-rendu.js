/* Le rendu (vue centrale) dans une autre fenêtre, pour un deuxième écran : réglages sur un écran, rendu sur
   l'autre. La fenêtre de rendu est une 2ᵉ copie de l'appli (index.html?fenetre=rendu) qui reçoit le projet de
   la fenêtre principale à chaque changement (BroadcastChannel) et calcule elle-même sa vue. Ce qu'on y modifie
   (ponts à la main) repart vers la fenêtre principale, qui l'enregistre et le rend annulable.
   Les images sont partagées (même stockage IndexedDB). */
import { APP } from '../config.js';
import { ecouter } from '../noyau/bus.js';
import * as projet from '../noyau/projet.js';
import { toast } from './toast.js';

const NOM_CANAL = APP.cle + ':rendu', CLE_POS = APP.cle + ':fenetre-rendu';
export const estFenetreRendu = () => new URLSearchParams(location.search).get('fenetre') === 'rendu';

function canal() {
  try { return new BroadcastChannel(NOM_CANAL); } catch { return null; }
}

/* ---------- Fenêtre principale ---------- */
export function installerPrincipal({ detacher, annuler, retablir }) {
  const c = canal();
  if (!c) return;
  let detache = false, fen = null, vu = 0;
  const fixer = (oui) => { if (detache !== oui) { detache = oui; detacher(oui); } };
  ecouter('projet:change', (p) => { if (detache) c.postMessage({ type: 'projet', projet: p }); });
  c.onmessage = ({ data }) => {
    if (!data) return;
    vu = Date.now();
    if (data.type === 'present') { fixer(true); return; }
    if (data.type === 'bonjour') { fixer(true); c.postMessage({ type: 'projet', projet: projet.courant() }); }
    else if (data.type === 'aurevoir') { fixer(false); fen = null; }
    else if (data.type === 'modifier') projet.remplacer(data.libelle, data.projet, data.fusion);
    else if (data.type === 'annuler') annuler();
    else if (data.type === 'retablir') retablir();
  };
  // Fenêtre de rendu fermée sans prévenir (onglet fermé, plantage) : plus de signe de vie → on reprend le rendu.
  setInterval(() => { if (detache && Date.now() - vu > 6000) { fixer(false); fen = null; } }, 2000);
  // Une fenêtre de rendu déjà ouverte (la fenêtre principale a été rechargée) se signale.
  c.postMessage({ type: 'principal' });
  addEventListener('ombre:ouvrir-rendu', () => {
    if (fen && !fen.closed) { fen.focus(); return; }
    let pos = null;
    try { pos = JSON.parse(localStorage.getItem(CLE_POS)); } catch { /* rien */ }
    const l = pos?.l || Math.round(screen.availWidth * 0.6), hh = pos?.h || Math.round(screen.availHeight * 0.8);
    const url = new URL(location.href); url.search = '?fenetre=rendu'; url.hash = '';
    fen = window.open(url.href, APP.cle + '-rendu', `popup,width=${l},height=${hh}${pos?.x != null ? `,left=${pos.x},top=${pos.y}` : ''}`);
    if (!fen) toast('Fenêtre bloquée par le navigateur : autorise les fenêtres pour Ombre Portée.');
    else toast('Rendu ouvert dans une autre fenêtre : glisse-la sur ton 2ᵉ écran');
  });
  addEventListener('ombre:ramener-rendu', () => {
    c.postMessage({ type: 'fermer' });
    try { fen?.close(); } catch { /* déjà fermée */ }
    fen = null; fixer(false);
  });
  addEventListener('pagehide', () => { if (detache) c.postMessage({ type: 'fermer' }); });
}

/* ---------- Fenêtre de rendu ---------- */
export function demarrerRendu() {
  const c = canal();
  if (!c) throw new Error('Ce navigateur ne sait pas relier deux fenêtres (BroadcastChannel).');
  projet.demarrerMiroir((m) => c.postMessage({ type: 'modifier', ...m }));
  let recu = false;
  c.onmessage = ({ data }) => {
    if (!data) return;
    if (data.type === 'projet') { recu = true; projet.recevoir(data.projet); }
    else if (data.type === 'principal') c.postMessage({ type: 'bonjour' });
    else if (data.type === 'fermer') window.close();
  };
  c.postMessage({ type: 'bonjour' });
  setInterval(() => c.postMessage({ type: 'present' }), 2000);
  // Pas de réponse : la fenêtre principale est fermée.
  setTimeout(() => { if (!recu) document.querySelector('.rendu-attente')?.removeAttribute('hidden'); }, 2500);
  const memoriser = () => { try { localStorage.setItem(CLE_POS, JSON.stringify({ x: screenX, y: screenY, l: outerWidth, h: outerHeight })); } catch { /* rien */ } };
  let t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(memoriser, 500); });
  addEventListener('pagehide', () => { memoriser(); c.postMessage({ type: 'aurevoir' }); });
  addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); c.postMessage({ type: 'annuler' }); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); c.postMessage({ type: 'retablir' }); }
  });
  return { ramener: () => { c.postMessage({ type: 'aurevoir' }); window.close(); } };
}
