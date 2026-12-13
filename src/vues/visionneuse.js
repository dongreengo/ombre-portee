/* Zone de dessin SVG en mm, avec zoom (molette, pincement) et déplacement (glisser).
   dessiner(html, boite) remplace le contenu ; tant qu'on n'a pas zoomé, la vue s'ajuste au contenu. */
const NS = 'http://www.w3.org/2000/svg';

export function creerVisionneuse() {
  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('visionneuse');
  svg.setAttribute('role', 'img');
  let vb = null, contenu = null, ajuste = true;

  const taille = () => { const r = svg.getBoundingClientRect(); return { l: Math.max(1, r.width), h: Math.max(1, r.height), x: r.left, y: r.top }; };
  /* --k = mm par pixel écran : les textes s'en servent pour garder la même taille quel que soit le zoom. */
  const appliquerVB = () => {
    if (!vb) return;
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.l} ${vb.h}`);
    svg.style.setProperty('--k', String(vb.l / taille().l));
  };

  function ajuster() {
    if (!contenu) return;
    const t = taille(), marge = 0.1;
    const l = contenu.l * (1 + 2 * marge), hh = contenu.h * (1 + 2 * marge);
    const k = Math.max(l / t.l, hh / t.h);
    vb = { l: t.l * k, h: t.h * k };
    vb.x = contenu.x + contenu.l / 2 - vb.l / 2;
    vb.y = contenu.y + contenu.h / 2 - vb.h / 2;
    svg.__l = t.l;
    ajuste = true;
    appliquerVB();
  }

  function dessiner(html, boite) {
    svg.innerHTML = html;
    contenu = boite;
    if (ajuste || !vb) ajuster();
  }

  /* Zoom autour d'un point de l'écran. */
  function zoomer(facteur, cx, cy) {
    if (!vb) return;
    const t = taille(), px = vb.x + (cx - t.x) / t.l * vb.l, py = vb.y + (cy - t.y) / t.h * vb.h;
    vb.l *= facteur; vb.h *= facteur;
    vb.x = px - (cx - t.x) / t.l * vb.l; vb.y = py - (cy - t.y) / t.h * vb.h;
    ajuste = false;
    appliquerVB();
  }

  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomer(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });

  const pointeurs = new Map();
  let ecart0 = 0, depart = null, surClic = null;
  svg.addEventListener('pointerdown', (e) => {
    svg.setPointerCapture(e.pointerId);
    depart = pointeurs.size === 0 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointeurs.size === 2) { const [a, b] = [...pointeurs.values()]; ecart0 = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  svg.addEventListener('pointermove', (e) => {
    const p = pointeurs.get(e.pointerId);
    if (!p || !vb) return;
    const t = taille();
    if (pointeurs.size === 1) {
      vb.x -= (e.clientX - p.x) / t.l * vb.l;
      vb.y -= (e.clientY - p.y) / t.h * vb.h;
      ajuste = false;
      appliquerVB();
    } else if (pointeurs.size === 2) {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...pointeurs.values()], ecart = Math.hypot(a.x - b.x, a.y - b.y);
      if (ecart0 > 0 && ecart > 0) zoomer(ecart0 / ecart, (a.x + b.x) / 2, (a.y + b.y) / 2);
      ecart0 = ecart;
      return;
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  const lacher = (e) => {
    // Un clic (ou un toucher) sans glisser : on donne le point en mm du dessin.
    if (e.type === 'pointerup' && depart && surClic && vb && pointeurs.size === 1 && Math.hypot(e.clientX - depart.x, e.clientY - depart.y) < 6 && performance.now() - depart.t < 600) {
      const t = taille();
      surClic(vb.x + (e.clientX - t.x) / t.l * vb.l, vb.y + (e.clientY - t.y) / t.h * vb.h);
    }
    if (pointeurs.size > 1) depart = null;
    pointeurs.delete(e.pointerId); ecart0 = 0;
  };
  svg.addEventListener('pointerup', lacher);
  svg.addEventListener('pointercancel', lacher);
  svg.addEventListener('dblclick', ajuster);

  /* Quand la zone change de taille : on garde l'échelle et le centre (ou on réajuste). */
  new ResizeObserver(() => {
    if (!contenu) return;
    if (ajuste || !vb) { ajuster(); return; }
    const t = taille(), k = vb.l / Math.max(1, svg.__l || t.l);
    const cx = vb.x + vb.l / 2, cy = vb.y + vb.h / 2;
    vb.l = t.l * k; vb.h = t.h * k; vb.x = cx - vb.l / 2; vb.y = cy - vb.h / 2;
    appliquerVB();
    svg.__l = t.l;
  }).observe(svg);

  /* Taille d'un pixel écran en mm (pour l'épaisseur des textes). */
  const mmParPixel = () => (vb ? vb.l / taille().l : 1);

  return { el: svg, dessiner, ajuster, zoomer: (f) => { const t = taille(); zoomer(f, t.x + t.l / 2, t.y + t.h / 2); }, mmParPixel, surClic: (fn) => { surClic = fn; } };
}
