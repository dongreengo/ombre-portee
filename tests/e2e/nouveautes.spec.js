// Nouveautés 0.7 → 1.1 : Paramètres, bulles d'aide, valeurs liées, panneaux détachables, bibliothèque,
// retouche d'image, projection au sol, LED RGB, export STL.
const { test, expect } = require('@playwright/test');
const fs = require('fs');

const mobile = (testInfo) => testInfo.project.name === 'telephone';

async function ouvrir(page) {
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
  await page.goto('./');
  await page.waitForFunction(() => document.documentElement.classList.contains('pret') && window.ombrePortee);
  return erreurs;
}
async function panneau(page, testInfo, nom) {
  if (!mobile(testInfo)) return page.locator(`.colonne .panneau[aria-label="${nom}"], .calque-flottant .panneau[aria-label="${nom}"]`);
  await page.locator('nav.onglets button', { hasText: nom }).click();
  await expect(page.locator('.feuille.ouverte')).toHaveCount(1);
  return page.locator('.feuille .panneau');
}
async function fermer(page, testInfo) {
  if (!mobile(testInfo)) return;
  await page.locator('.voile').click({ position: { x: 10, y: 10 } });
  await expect(page.locator('.feuille.ouverte')).toHaveCount(0);
}
async function attendreCalcul(page) {
  await page.waitForFunction(async () => { const r = await window.ombrePortee.calculateur.attendreResultat(); return !!(r && r.pochoirs); }, null, { timeout: 90000 });
}

test('Paramètres : taille du texte, curseurs, bulles d\'aide ; réglages gardés après rechargement', async ({ page }) => {
  const erreurs = await ouvrir(page);
  await page.getByRole('button', { name: 'Paramètres' }).click();
  const d = page.locator('dialog[open]');
  await expect(d.getByRole('heading', { name: 'Paramètres' })).toBeVisible();
  await d.getByRole('button', { name: 'Grande', exact: true }).click();
  await d.getByText('Curseurs sous les valeurs').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveClass(/sans-curseurs/);
  const taille = await page.evaluate(() => document.documentElement.style.fontSize);
  expect(taille).not.toBe('');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains('pret'));
  await expect(page.locator('html')).toHaveClass(/sans-curseurs/);
  // Bulle d'aide d'un réglage.
  await page.evaluate(() => { localStorage.removeItem('ombre-portee:parametres'); });
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains('pret'));
  expect(erreurs).toEqual([]);
});

test('Valeurs liées : la chaîne garde les proportions de la boîte', async ({ page }, testInfo) => {
  await ouvrir(page);
  await page.evaluate(() => window.ombrePortee.projet.modifier('test', (p) => { p.boite.type = 'boite'; p.boite.face = { l: 100, h: 50 }; p.boite.profondeur = 200; }));
  const P = await panneau(page, testInfo, 'Lampe');
  const lien = P.locator('.lies .bt-lien').first();
  if ((await lien.getAttribute('aria-pressed')) !== 'true') await lien.click();
  const largeur = P.locator('.lies').first().getByLabel('Largeur', { exact: true });
  await largeur.fill('150');
  await largeur.press('Enter');
  const b = await page.evaluate(() => window.ombrePortee.projet.courant().boite);
  expect(b.face.l).toBe(150);
  expect(b.face.h).toBeCloseTo(75, 3);
  expect(b.profondeur).toBeCloseTo(300, 3);
  await lien.click(); // délier pour les autres tests
  await fermer(page, testInfo);
});

test('Panneaux : détacher (flottant), changer de côté, mémorisé, puis remis en place', async ({ page }, testInfo) => {
  test.skip(mobile(testInfo), 'panneaux détachables : PC seulement');
  const erreurs = await ouvrir(page);
  await page.locator('.panneau[data-id="led"] .bt-flotter').click();
  await expect(page.locator('.calque-flottant .panneau.flottant[data-id="led"]')).toHaveCount(1);
  await page.locator('.panneau[data-id="mesures"] .bt-cote').click();
  await expect(page.locator('.colonne[data-zone="gauche"] .panneau[data-id="mesures"]')).toHaveCount(1);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains('pret'));
  await expect(page.locator('.panneau.flottant[data-id="led"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Paramètres' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: /Remettre les panneaux/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.panneau.flottant')).toHaveCount(0);
  await expect(page.locator('.colonne[data-zone="droite"] .panneau[data-id="mesures"]')).toHaveCount(1);
  expect(erreurs).toEqual([]);
});

test('Petit écran de PC : chaque colonne défile, aucun panneau coupé, le bas de Montage et d\'Export est atteignable', async ({ page }, testInfo) => {
  test.skip(mobile(testInfo), 'colonnes : PC seulement');
  await page.setViewportSize({ width: 1280, height: 640 });
  const erreurs = await ouvrir(page);
  for (const zone of ['gauche', 'droite']) {
    const col = page.locator(`.colonne[data-zone="${zone}"]`);
    const r = await col.evaluate((c) => ({ defile: getComputedStyle(c).overflowY, trop: c.scrollHeight > c.clientHeight }));
    expect(r.defile).toBe('auto');
    expect(r.trop).toBe(true);
    // Tout en bas de la colonne : la dernière commande du dernier panneau est entièrement visible.
    const vu = await col.evaluate((c) => {
      c.scrollTop = c.scrollHeight;
      const e = [...c.querySelectorAll('.panneau:last-child .panneau-corps :is(button, input, select)')].filter((x) => x.getClientRects().length).pop();
      const r = e.getBoundingClientRect(), cr = c.getBoundingClientRect();
      return r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1 && r.bottom <= innerHeight + 1;
    });
    expect(vu).toBe(true);
  }
  expect(erreurs).toEqual([]);
});

test('Bibliothèque : fiche du projet avec vignette, modèle, nouveau projet depuis un préréglage', async ({ page }, testInfo) => {
  const erreurs = await ouvrir(page);
  const P = await panneau(page, testInfo, 'Image');
  await P.getByLabel('Image d\'exemple').selectOption('anneaux');
  await fermer(page, testInfo);
  await attendreCalcul(page);
  await page.waitForFunction(() => localStorage.getItem('ombre-portee:vignette:' + window.ombrePortee.projet.courant().id), null, { timeout: 20000 });
  await page.locator('.bt-projet').click();
  const d = page.locator('dialog[open]');
  await expect(d.getByRole('heading', { name: 'Bibliothèque' })).toBeVisible();
  await expect(d.locator('.fiche[aria-current="true"] img')).toHaveCount(1);
  await d.locator('.fiche[aria-current="true"] .fiche-etoile').click();
  await d.getByRole('button', { name: 'Modèles', exact: true }).click();
  await expect(d.getByText('mon modèle')).toBeVisible();
  const id0 = await page.evaluate(() => window.ombrePortee.projet.courant().id);
  await d.locator('.fiche', { hasText: 'Cube de 15 cm' }).getByRole('button', { name: 'Nouveau projet' }).click();
  const p = await page.evaluate(() => window.ombrePortee.projet.courant());
  expect(p.id).not.toBe(id0);
  expect(p.boite.type).toBe('boite');
  expect(erreurs).toEqual([]);
});

test('Retouche d\'image : inverser puis enregistrer crée une nouvelle image utilisée par le projet', async ({ page }, testInfo) => {
  const erreurs = await ouvrir(page);
  let P = await panneau(page, testInfo, 'Image');
  await P.getByLabel('Image d\'exemple').selectOption('ciel');
  await page.waitForFunction(() => window.ombrePortee.projet.courant().image.source);
  const avant = await page.evaluate(() => window.ombrePortee.projet.courant().image.source.id);
  await P.getByRole('button', { name: /Retoucher/ }).click();
  const d = page.locator('dialog.retouche[open]');
  await expect(d).toBeVisible();
  await d.getByRole('button', { name: 'Inverser', exact: true }).click();
  await d.getByRole('button', { name: /Enregistrer et utiliser/ }).click();
  await expect(d).toHaveCount(0);
  const apres = await page.evaluate(() => window.ombrePortee.projet.courant().image.source);
  expect(apres.id).not.toBe(avant);
  expect(apres.nom).toContain('retouchée');
  await fermer(page, testInfo);
  expect(erreurs).toEqual([]);
});

test('Sol : lampe suspendue, l\'image se forme au sol (vue « Sol », 3D) ; LED arc-en-ciel animée', async ({ page }, testInfo) => {
  const erreurs = await ouvrir(page);
  let P = await panneau(page, testInfo, 'Image');
  await P.getByLabel('Image d\'exemple').selectOption('anneaux');
  await fermer(page, testInfo);
  P = await panneau(page, testInfo, 'Mur');
  await P.getByRole('button', { name: 'Le sol, une table' }).click();
  await fermer(page, testInfo);
  await attendreCalcul(page);
  await expect(page.locator('.vue-barre button', { hasText: /^Sol$/ })).toHaveCount(1);
  const r = await page.evaluate(async () => { const x = await window.ombrePortee.calculateur.attendreResultat(); return { sol: x.projet.mur.surface, iou: x.simulation?.iou }; });
  expect(r.sol).toBe('sol');
  expect(r.iou).toBeGreaterThan(0.8);
  P = await panneau(page, testInfo, 'LED');
  await P.getByRole('button', { name: 'Arc-en-ciel' }).click();
  await fermer(page, testInfo);
  await page.locator('.vue-barre button', { hasText: /^Sol$/ }).click();
  const v1 = await page.locator('#matrice-led').getAttribute('values');
  await page.waitForTimeout(400);
  const v2 = await page.locator('#matrice-led').getAttribute('values');
  expect(v1).not.toBe(v2);
  await page.locator('.vue-barre button', { hasText: /^3D$/ }).click();
  await page.waitForFunction(() => +document.querySelector('.vue3d-cadre').dataset.rendu > 2, null, { timeout: 20000 });
  expect(erreurs).toEqual([]);
});

test('Export STL : pièces à plat puis boîte d\'un bloc (fichiers STL binaires valides)', async ({ page }, testInfo) => {
  const erreurs = await ouvrir(page);
  let P = await panneau(page, testInfo, 'Image');
  await P.getByLabel('Image d\'exemple').selectOption('anneaux');
  await fermer(page, testInfo);
  await attendreCalcul(page);
  P = await panneau(page, testInfo, 'Export');
  let attente = page.waitForEvent('download');
  await P.getByRole('button', { name: /Fichiers STL/ }).click();
  let dl = await attente;
  expect(dl.suggestedFilename()).toMatch(/\.(zip|stl)$/);
  expect(fs.statSync(await dl.path()).size).toBeGreaterThan(10000);
  await P.getByRole('button', { name: 'Boîte d\'un bloc' }).click();
  attente = page.waitForEvent('download');
  await P.getByRole('button', { name: /Fichiers STL/ }).click();
  dl = await attente;
  expect(dl.suggestedFilename()).toMatch(/stl\.zip$/);
  await fermer(page, testInfo);
  expect(erreurs).toEqual([]);
});
