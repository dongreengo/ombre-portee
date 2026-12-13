/* Export PNG d'un pochoir à une résolution connue (pixels par mm, inscrite dans le fichier) :
   noir = matière, blanc = trou, transparent autour du panneau. Ajout de la résolution repris de « Photo → pochoir ». */
import { boite } from '../geometrie/polygone.js';
import { geometrieFace } from './svg.js';
import { crc32 } from './zip.js';

/* Ajoute le bloc pHYs (résolution) juste après l'en-tête IHDR d'un PNG. */
async function pngAvecResolution(blob, pxParMetre) {
  const src = new Uint8Array(await blob.arrayBuffer()), ch = new Uint8Array(21), dv = new DataView(ch.buffer);
  dv.setUint32(0, 9); ch.set([112, 72, 89, 115], 4); dv.setUint32(8, pxParMetre); dv.setUint32(12, pxParMetre); ch[16] = 1;
  dv.setUint32(17, crc32(ch.subarray(4, 17)));
  const at = 33, out = new Uint8Array(src.length + 21);
  out.set(src.subarray(0, at)); out.set(ch, at); out.set(src.subarray(at), at + 21);
  return new Blob([out], { type: 'image/png' });
}

export async function pngPanneau(po, { face = 'exterieure', pxParMm = 10 } = {}) {
  const g = geometrieFace(po, face), b = boite(g.contour);
  const W = Math.max(1, Math.round(b.l * pxParMm)), H = Math.max(1, Math.round(b.h * pxParMm));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const tracer = (poly) => poly.forEach((q, i) => { const X = (q[0] - b.x0) * pxParMm, Y = (b.y1 - q[1]) * pxParMm; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); });
  x.beginPath(); tracer(g.contour); x.closePath();
  x.fillStyle = '#000'; x.fill();
  x.beginPath(); for (const bo of g.boucles.concat(g.trous || [])) { tracer(bo); x.closePath(); }
  x.fillStyle = '#fff'; x.fill('evenodd');
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return pngAvecResolution(blob, Math.round(pxParMm * 1000));
}
