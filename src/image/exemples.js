/* Images d'exemple dessinées par l'appli (aucun fichier à télécharger), pour essayer tout de suite.
   Blanc = la lumière passe ; noir = ombre. */

function aleatoire(graine) {
  let a = graine >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function etoile(x, cx, cy, r, branches = 5, creux = 0.45, angle = -Math.PI / 2) {
  x.beginPath();
  for (let i = 0; i < branches * 2; i++) {
    const a = angle + i * Math.PI / branches, rr = i % 2 ? r * creux : r;
    const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
    if (i) x.lineTo(px, py); else x.moveTo(px, py);
  }
  x.closePath(); x.fill();
}

/* Sapin dont le pied est en (0, 0) et la pointe vers −y (repère du canvas, déjà tourné). */
function sapin(x, h, w) {
  x.fillRect(-w * 0.06, -h * 0.14, w * 0.12, h * 0.16);
  for (let k = 0; k < 4; k++) {
    const y0 = -h * 0.1 - k * h * 0.21, ww = w * (1 - k * 0.2);
    x.beginPath(); x.moveTo(-ww / 2, y0); x.lineTo(ww / 2, y0); x.lineTo(0, y0 - h * 0.37); x.closePath(); x.fill();
  }
}

const DESSINS = {
  couronne: {
    nom: 'Couronne de sapins (applique)',
    // Proportions de la zone que couvrent les 4 côtés d'une applique (cadre 100 × 130) : le cadre en occupe
    // à peu près 1/5,3 en largeur et en hauteur, au centre (rapport distance au mur / distance au bord libre).
    taille: [1230, 1600],
    dessiner(x, L, H) {
      const r = aleatoire(23), cx = L / 2, cy = H / 2, k = 1 / 5.3, fx = k * L / 2, fy = k * H / 2;
      x.fillStyle = '#fff'; x.fillRect(0, 0, L, H);
      x.fillStyle = '#000';
      // Ombre du cadre et de sa bande pleine, puis des sapins tout autour, la pointe vers l'extérieur.
      x.fillRect(cx - 1.4 * fx, cy - 1.4 * fy, 2.8 * fx, 2.8 * fy);
      const cotes = [
        { a: 0, n: 6, pied: (t) => [cx + t * 1.25 * fx, cy - 1.32 * fy], long: fy },
        { a: Math.PI, n: 6, pied: (t) => [cx - t * 1.25 * fx, cy + 1.32 * fy], long: fy },
        { a: -Math.PI / 2, n: 8, pied: (t) => [cx - 1.32 * fx, cy - t * 1.25 * fy], long: fx },
        { a: Math.PI / 2, n: 8, pied: (t) => [cx + 1.32 * fx, cy + t * 1.25 * fy], long: fx },
      ];
      for (const c of cotes) for (let i = 0; i < c.n; i++) {
        const t = -1 + (2 * i + 1) / c.n + (r() - 0.5) * 0.12, [px, py] = c.pied(t);
        const hh = c.long * (1.6 + r() * 1.5), ww = Math.min(hh * (0.36 + r() * 0.08), (c === cotes[0] || c === cotes[1] ? 2.5 * fx : 2.5 * fy) / c.n * 1.5);
        x.save(); x.translate(px, py); x.rotate(c.a); sapin(x, hh, ww); x.restore();
      }
    },
  },
  ciel: {
    nom: 'Ciel étoilé',
    dessiner(x, L, H) {
      const r = aleatoire(7);
      x.fillStyle = '#000'; x.fillRect(0, 0, L, H);
      x.fillStyle = '#fff';
      // Lune
      x.beginPath(); x.arc(L * 0.78, H * 0.26, H * 0.13, 0, 2 * Math.PI); x.fill();
      x.fillStyle = '#000'; x.beginPath(); x.arc(L * 0.81, H * 0.22, H * 0.115, 0, 2 * Math.PI); x.fill();
      x.fillStyle = '#fff';
      for (let i = 0; i < 70; i++) {
        const cx = r() * L, cy = r() * H, t = 0.35 + r() * r() * 1.4;
        if (Math.hypot(cx - L * 0.78, cy - H * 0.26) < H * 0.18) continue;
        if (r() < 0.55) etoile(x, cx, cy, H * 0.018 * t, 5, 0.42, -Math.PI / 2 + r());
        else { x.beginPath(); x.arc(cx, cy, H * 0.006 * t + 1.5, 0, 2 * Math.PI); x.fill(); }
      }
    },
  },
  foret: {
    nom: 'Forêt de sapins',
    dessiner(x, L, H) {
      const r = aleatoire(11);
      x.fillStyle = '#fff'; x.fillRect(0, 0, L, H);
      x.fillStyle = '#000';
      x.fillRect(0, H * 0.9, L, H * 0.1);
      for (let i = 0; i < 26; i++) {
        const cx = (i + 0.3 + r() * 0.4) / 26 * L, h = H * (0.35 + r() * 0.45), w = h * (0.32 + r() * 0.1), base = H * 0.92;
        x.fillRect(cx - w * 0.05, base - h * 0.12, w * 0.1, h * 0.14);
        for (let k = 0; k < 4; k++) {
          const y0 = base - h * 0.1 - k * h * 0.22, ww = w * (1 - k * 0.2);
          x.beginPath(); x.moveTo(cx - ww / 2, y0); x.lineTo(cx + ww / 2, y0); x.lineTo(cx, y0 - h * 0.38); x.closePath(); x.fill();
        }
      }
      // Quelques oiseaux
      x.strokeStyle = '#000'; x.lineWidth = H * 0.006; x.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const cx = L * (0.15 + r() * 0.7), cy = H * (0.08 + r() * 0.22), s = H * (0.015 + r() * 0.015);
        x.beginPath(); x.moveTo(cx - s, cy); x.quadraticCurveTo(cx - s / 2, cy - s * 0.7, cx, cy); x.quadraticCurveTo(cx + s / 2, cy - s * 0.7, cx + s, cy); x.stroke();
      }
    },
  },
  anneaux: {
    nom: 'Anneaux et lettres (ponts)',
    dessiner(x, L, H) {
      // Lumière en anneaux et en lettres : l'intérieur d'un O est un îlot de matière, tenu par des ponts.
      const r = aleatoire(5);
      x.fillStyle = '#000'; x.fillRect(0, 0, L, H);
      x.strokeStyle = '#fff'; x.fillStyle = '#fff';
      for (let i = 0; i < 18; i++) {
        const cx = r() * L, cy = r() * H, rr = H * (0.03 + r() * 0.07);
        if (Math.abs(cy - H * 0.5) < H * 0.16 && cx > L * 0.15 && cx < L * 0.85) continue;
        x.lineWidth = rr * (0.25 + r() * 0.25);
        x.beginPath(); x.arc(cx, cy, rr, 0, 2 * Math.PI); x.stroke();
      }
      x.font = `900 ${Math.round(H * 0.26)}px "Arial Black", "Segoe UI Black", system-ui, sans-serif`;
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('OMBRE', L / 2, H * 0.52);
    },
  },
  grille: {
    nom: 'Grille de contrôle',
    dessiner(x, L, H) {
      // Carrés réguliers : sur le mur, ils doivent rester carrés (la déformation est compensée).
      x.fillStyle = '#000'; x.fillRect(0, 0, L, H);
      x.fillStyle = '#fff';
      const n = 16, c = L / n;
      for (let i = 0; i < n; i++) for (let j = 0; j * c < H; j++) if ((i + j) % 2 === 0) x.fillRect(i * c + c * 0.12, j * c + c * 0.12, c * 0.76, c * 0.76);
      x.beginPath(); x.arc(L / 2, H / 2, H * 0.3, 0, 2 * Math.PI); x.lineWidth = c * 0.25; x.strokeStyle = '#fff'; x.stroke();
    },
  },
};

export const EXEMPLES = Object.fromEntries(Object.entries(DESSINS).map(([id, d]) => [id, d.nom]));

/* Dessine l'exemple et renvoie un PNG (Blob). */
export async function creerExemple(id, L = 2000, H = 1250) {
  const d = DESSINS[id];
  if (!d) throw new Error('Exemple inconnu');
  if (d.taille) [L, H] = d.taille;
  const c = document.createElement('canvas');
  c.width = L; c.height = H;
  d.dessiner(c.getContext('2d'), L, H);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
