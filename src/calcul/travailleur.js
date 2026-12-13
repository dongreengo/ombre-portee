/* Travailleur de calcul (Web Worker) : les pochoirs et la simulation sont calculés ici, en arrière-plan,
   pour que l'interface reste fluide pendant qu'on règle la lampe. */
import { calculerTout } from './calcul.js';

const sources = new Map(), cache = new Map();

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'image') { sources.set(m.id, { l: m.l, h: m.h, gris: m.gris }); return; }
  if (m.type !== 'calcul') return;
  try {
    const r = calculerTout(m.projet, sources, cache, m.pixels);
    const tr = r.simulation ? [r.simulation.lumiere.buffer, r.simulation.cible.buffer, r.simulation.region.buffer, r.simulation.visibilite.buffer, r.simulation.eclairement.buffer] : [];
    self.postMessage({ num: m.num, ...r }, tr);
  } catch (err) {
    self.postMessage({ num: m.num, erreur: err && err.message ? err.message : String(err) });
  }
};
