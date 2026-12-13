/* Mini outil de tests, sans dépendance : test('nom', () => { proche(a, b, 0.1); }). */
const liste = [];

export function test(nom, fn) { liste.push({ nom, fn }); }

export function vrai(condition, message = 'condition fausse') {
  if (!condition) throw new Error(message);
}

export function proche(obtenu, attendu, tolerance, message = '') {
  if (!(Math.abs(obtenu - attendu) <= tolerance)) {
    throw new Error(`${message ? message + ' : ' : ''}attendu ${attendu}, obtenu ${obtenu} (écart ${Math.abs(obtenu - attendu).toExponential(2)}, tolérance ${tolerance})`);
  }
}

export function prochePoint(obtenu, attendu, tolerance, message = '') {
  vrai(obtenu != null, `${message} : point manquant`);
  for (let i = 0; i < attendu.length; i++) proche(obtenu[i], attendu[i], tolerance, `${message} [${i}]`);
}

export async function lancer() {
  const resultats = [];
  for (const t of liste) {
    const debut = performance.now();
    try {
      const info = await t.fn();
      resultats.push({ nom: t.nom, ok: true, info: info || '', duree: performance.now() - debut });
    } catch (e) {
      resultats.push({ nom: t.nom, ok: false, erreur: e.message, duree: performance.now() - debut });
    }
  }
  return resultats;
}
