// Parcours de l'interface : démarrage, image d'exemple, calcul, les cinq vues, la 3D, le curseur avant/après,
// annuler/rétablir, les exports (ZIP, planche SVG en mm, simulation PNG) et la mise en page téléphone.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const CAPTURES = path.join(__dirname, 'captures');
fs.mkdirSync(CAPTURES, { recursive: true });
const mobile = (testInfo) => testInfo.project.name === 'telephone';

/* Ouvre l'appli sur un projet neuf, avec l'image d'exemple « Anneaux et lettres », et attend le calcul. */
async function demarrer(page, testInfo) {
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
  await page.goto('./');
  await page.waitForFunction(() => document.documentElement.classList.contains('pret') && window.ombrePortee);
  await ouvrirPanneau(page, testInfo, 'Image');
  await page.getByLabel('Image d\'exemple').first().selectOption('anneaux');
  await fermerPanneau(page, testInfo);
  await attendreCalcul(page);
  return erreurs;
}
async function attendreCalcul(page) {
  await page.waitForFunction(async () => {
    const r = await window.ombrePortee.calculateur.attendreResultat();
    return !!(r && r.simulation && r.assemblage);
  }, null, { timeout: 90000 });
}
/* Sur téléphone, les réglages sont dans des tiroirs ouverts par les onglets du bas. */
async function ouvrirPanneau(page, testInfo, nom) {
  if (!mobile(testInfo)) return;
  await page.locator('nav.onglets button', { hasText: nom }).click();
  await expect(page.locator('.feuille.ouverte')).toHaveCount(1);
}
async function fermerPanneau(page, testInfo) {
  if (!mobile(testInfo)) return;
  await page.locator('.voile').click({ position: { x: 10, y: 10 } });
  await expect(page.locator('.feuille.ouverte')).toHaveCount(0);
}
async function vue(page, nom) {
  await page.locator('.vue-barre button', { hasText: new RegExp(`^${nom}$`) }).click();
}

test('Tests de la géométrie, des pochoirs, de l\'export, de l\'assemblage et de la simulation : tous réussis', async ({ page }, testInfo) => {
  test.skip(mobile(testInfo), 'une seule fois, sur PC');
  await page.goto('tests/');
  const r = await page.waitForFunction(() => window.resultatsTests, null, { timeout: 110000 });
  const res = await r.jsonValue();
  const ko = res.details.filter((d) => !d.ok).map((d) => `${d.nom} : ${d.erreur}`);
  expect(ko, ko.join('\n')).toEqual([]);
  expect(res.reussis).toBe(res.total);
  testInfo.annotations.push({ type: 'tests', description: `${res.reussis}/${res.total}` });
});

test('Démarrage, calcul et les cinq vues du centre', async ({ page }, testInfo) => {
  const erreurs = await demarrer(page, testInfo);
  const r = await page.evaluate(async () => { const x = await window.ombrePortee.calculateur.attendreResultat(); return { iou: x.simulation.iou, pieces: x.assemblage.pieces.length, ech: x.simulation.echantillons }; });
  expect(r.iou).toBeGreaterThan(0.85);
  expect(r.pieces).toBeGreaterThanOrEqual(6);
  expect(r.ech).toBeGreaterThan(1);
  for (const [nom, attente] of [['Mur', 'image'], ['Pochoirs', 'polygon, path'], ['Boîte', 'polygon, path'], ['Ensemble', 'polygon, path, line']]) {
    await vue(page, nom);
    const svg = page.locator('.vue-cadre svg.visionneuse:visible');
    await expect(svg).toHaveCount(1);
    expect(await svg.locator(attente).count(), nom).toBeGreaterThan(0);
  }
  await vue(page, 'Mur');
  await page.screenshot({ path: path.join(CAPTURES, `${testInfo.project.name}-mur.png`) });
  expect(erreurs, erreurs.join('\n')).toEqual([]);
});

test('Vue 3D : la pièce, la boîte, et l\'ombre des pochoirs sur le mur', async ({ page }, testInfo) => {
  const erreurs = await demarrer(page, testInfo);
  await vue(page, '3D');
  const cadre = page.locator('.vue3d-cadre');
  await expect(cadre).toBeVisible();
  await expect.poll(() => cadre.getAttribute('data-rendu').then((v) => +v || 0)).toBeGreaterThan(0);
  // Point de vue « Mur » : l'image projetée doit avoir de la lumière ET de l'ombre (pas un écran uni).
  await page.locator('.vue-affichage button', { hasText: /^Mur$/ }).click();
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => {
    const c = document.querySelector('canvas.vue3d'), t = document.createElement('canvas');
    t.width = 200; t.height = Math.round(200 * c.height / c.width);
    const x = t.getContext('2d'); x.drawImage(c, 0, 0, t.width, t.height);
    const d = x.getImageData(0, 0, t.width, t.height).data;
    let clairs = 0, sombres = 0;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l > 150) clairs++; else if (l < 40) sombres++; }
    return { clairs, sombres, n: d.length / 4 };
  });
  expect(st.clairs / st.n).toBeGreaterThan(0.05);
  expect(st.sombres / st.n).toBeGreaterThan(0.05);
  // On tourne autour en glissant : un nouveau rendu.
  const avant = +(await cadre.getAttribute('data-rendu'));
  const b = await page.locator('canvas.vue3d').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2 + 30, { steps: 6 }); await page.mouse.up();
  await expect.poll(() => cadre.getAttribute('data-rendu').then((v) => +v)).toBeGreaterThan(avant);
  await page.screenshot({ path: path.join(CAPTURES, `${testInfo.project.name}-3d.png`) });
  expect(erreurs, erreurs.join('\n')).toEqual([]);
});

test('Avant / après : le curseur glisse entre l\'image voulue et la simulation, avec la ressemblance', async ({ page }, testInfo) => {
  await demarrer(page, testInfo);
  await vue(page, 'Mur');
  await page.locator('.vue-affichage button', { hasText: 'Comparer' }).click();
  const curseur = page.getByLabel('Curseur avant / après');
  await expect(curseur).toBeVisible();
  const x = () => page.locator('#ligne-comparer').getAttribute('x1').then(Number);
  await curseur.fill('200');
  const a = await x();
  await curseur.fill('800');
  expect(await x()).toBeGreaterThan(a);
  if (!mobile(testInfo)) await expect(page.locator('.legende')).toContainText('ressemblance');
  await page.screenshot({ path: path.join(CAPTURES, `${testInfo.project.name}-comparer.png`) });
});

test('Annuler / rétablir une modification (Ctrl+Z, Ctrl+Y)', async ({ page }, testInfo) => {
  test.skip(mobile(testInfo), 'raccourcis clavier : sur PC');
  await demarrer(page, testInfo);
  const champ = page.getByLabel('Distance LED → mur');
  const avant = await champ.inputValue();
  await champ.fill('1500'); await champ.press('Enter');
  await expect.poll(() => page.evaluate(() => window.ombrePortee.projet.courant().mur.distance)).toBe(1500);
  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => window.ombrePortee.projet.courant().mur.distance)).toBe(Number(avant.replace(',', '.').replace(/\s/g, '')));
  await page.keyboard.press('Control+y');
  await expect.poll(() => page.evaluate(() => window.ombrePortee.projet.courant().mur.distance)).toBe(1500);
});

test('Exports : ZIP complet, planche SVG en millimètres, image de la simulation', async ({ page }, testInfo) => {
  await demarrer(page, testInfo);
  await ouvrirPanneau(page, testInfo, 'Export');
  const telecharger = async (texte) => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: texte }).click()]);
    const f = path.join(testInfo.outputDir, d.suggestedFilename());
    await d.saveAs(f);
    return { nom: d.suggestedFilename(), f, taille: fs.statSync(f).size };
  };
  const zip = await telecharger('Tout télécharger (ZIP)');
  expect(zip.nom).toMatch(/\.zip$/);
  const contenu = fs.readFileSync(zip.f).toString('latin1');
  for (const n of ['planche-1.svg', 'notice-montage.html', 'simulation.png', 'LISEZMOI.txt', 'patron-carton.html']) expect(contenu, n).toContain(n);
  const svg = await telecharger('Planches SVG (LightBurn)');
  const texte = fs.readFileSync(svg.f, 'utf8');
  if (svg.nom.endsWith('.svg')) {
    expect(texte).toMatch(/<svg[^>]+width="600mm"[^>]+height="400mm"/);
    expect(texte).toMatch(/viewBox="0 0 600 400"/);
  }
  const png = await telecharger('Image de la simulation (PNG)');
  expect(png.nom).toMatch(/simulation\.png$/);
  expect(fs.readFileSync(png.f).subarray(1, 4).toString()).toBe('PNG');
  expect(png.taille).toBeGreaterThan(20000);
});

test('Applique (cadre au mur) : réglages, calcul, bords libres découpés, vues et 3D', async ({ page }, testInfo) => {
  const erreurs = await demarrer(page, testInfo);
  // Type « Applique » dans le panneau Lampe : le cadre et la hauteur des côtés apparaissent.
  await ouvrirPanneau(page, testInfo, 'Lampe');
  await page.getByRole('group', { name: 'Type de boîte' }).getByRole('button', { name: 'Applique' }).click();
  await expect(page.getByText('Cadre (cotes intérieures)')).toBeVisible();
  await fermerPanneau(page, testInfo);
  await expect.poll(() => page.evaluate(() => { const p = window.ombrePortee.projet.courant(); return [p.boite.type, p.boite.prereglage, p.mur.distance]; })).toEqual(['applique', 'applique', 53]);
  // Panneau LED : hauteur au-dessus du fond ; la distance au mur suit.
  await ouvrirPanneau(page, testInfo, 'LED');
  const hauteur = page.getByLabel('Hauteur au-dessus du fond');
  await expect(hauteur).toHaveValue('50');
  await hauteur.fill('60'); await hauteur.press('Enter');
  await expect.poll(() => page.evaluate(() => window.ombrePortee.projet.courant().mur.distance)).toBe(63);
  await hauteur.fill('50'); await hauteur.press('Enter');
  await fermerPanneau(page, testInfo);
  // Image d'exemple « Couronne de sapins » : calcul complet.
  await ouvrirPanneau(page, testInfo, 'Image');
  await page.getByLabel('Image d\'exemple').first().selectOption('couronne');
  await fermerPanneau(page, testInfo);
  await expect.poll(() => page.evaluate(() => window.ombrePortee.projet.courant().image.source?.nom || '')).toContain('Couronne');
  await attendreCalcul(page);
  const r = await page.evaluate(async () => {
    const x = await window.ombrePortee.calculateur.attendreResultat();
    return { iou: x.simulation.iou, ouverts: x.pochoirs.filter((p) => p.ouvert).length, fond: !!x.assemblage.fond?.applique, fixations: x.assemblage.fond?.fixations?.length, pieces: x.assemblage.pieces.length };
  });
  expect(r.ouverts).toBe(4);
  expect(r.fond).toBe(true);
  expect(r.fixations).toBe(2);
  expect(r.pieces).toBe(5);
  expect(r.iou).toBeGreaterThan(0.95);
  for (const [nom, attente] of [['Mur', 'image'], ['Pochoirs', 'path'], ['Boîte', 'polygon, path, line'], ['Ensemble', 'polygon, path, line']]) {
    await vue(page, nom);
    const svg = page.locator('.vue-cadre svg.visionneuse:visible');
    await expect(svg).toHaveCount(1);
    expect(await svg.locator(attente).count(), nom).toBeGreaterThan(0);
  }
  await vue(page, 'Mur');
  await page.locator('.vue-affichage button', { hasText: 'Lumière' }).click();
  await page.screenshot({ path: path.join(CAPTURES, `${testInfo.project.name}-applique-mur.png`) });
  // 3D : le cadre au mur et la silhouette autour (lumière et ombre sur le mur).
  await vue(page, '3D');
  const cadre = page.locator('.vue3d-cadre');
  await expect.poll(() => cadre.getAttribute('data-rendu').then((v) => +v || 0)).toBeGreaterThan(0);
  await page.locator('.vue-affichage button', { hasText: /^Mur$/ }).click();
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => {
    const c = document.querySelector('canvas.vue3d'), t = document.createElement('canvas');
    t.width = 200; t.height = Math.round(200 * c.height / c.width);
    const x = t.getContext('2d'); x.drawImage(c, 0, 0, t.width, t.height);
    const d = x.getImageData(0, 0, t.width, t.height).data;
    let clairs = 0, sombres = 0;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l > 150) clairs++; else if (l < 40) sombres++; }
    return { clairs, sombres, n: d.length / 4 };
  });
  // LED à 5 cm du mur : l'éclairement baisse très vite loin du cadre (cos⁴), la zone claire est petite.
  expect(st.clairs / st.n).toBeGreaterThan(0.02);
  expect(st.sombres / st.n).toBeGreaterThan(0.03);
  await page.screenshot({ path: path.join(CAPTURES, `${testInfo.project.name}-applique-3d.png`) });
  // Retour à une lampe posée : la LED repasse dans la boîte, le mur reprend sa distance.
  await ouvrirPanneau(page, testInfo, 'Lampe');
  await page.getByRole('group', { name: 'Type de boîte' }).getByRole('button', { name: 'Pyramide' }).click();
  await fermerPanneau(page, testInfo);
  await expect.poll(() => page.evaluate(() => { const p = window.ombrePortee.projet.courant(); return [p.boite.type, p.led.z > 0, p.mur.distance]; })).toEqual(['pyramide', true, 800]);
  expect(erreurs, erreurs.join('\n')).toEqual([]);
});

test('Téléphone : les 8 onglets tiennent en largeur et ouvrent chacun leur tiroir', async ({ page }, testInfo) => {
  test.skip(!mobile(testInfo), 'mise en page du téléphone');
  await demarrer(page, testInfo);
  const onglets = page.locator('nav.onglets button');
  await expect(onglets).toHaveCount(8);
  const largeur = page.viewportSize().width;
  for (let i = 0; i < 8; i++) {
    const b = await onglets.nth(i).boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(-0.5);
    expect(b.x + b.width).toBeLessThanOrEqual(largeur + 0.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largeur);
  for (const nom of ['Image', 'Lampe', 'LED', 'Fabric.', 'Montage', 'Mur', 'Mesure', 'Export']) {
    await onglets.filter({ hasText: nom }).click();
    await expect(page.locator('.feuille.ouverte')).toHaveCount(1);
    await expect(page.locator('.feuille-corps')).not.toBeEmpty();
    if (nom === 'Montage') await page.screenshot({ path: path.join(CAPTURES, 'telephone-montage.png') });
    await fermerPanneau(page, testInfo);
  }
});
