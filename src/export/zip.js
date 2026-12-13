/* Création de fichiers .zip sans bibliothèque (mode « stocké », sans compression), repris de My Studio.
   Format ZIP standard, lisible partout. */

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(octets) {
  let c = 0xffffffff;
  for (let i = 0; i < octets.length; i++) c = TABLE_CRC[(c ^ octets[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* Date et heure au format DOS (utilisé dans les zip). */
function dateDos(d = new Date()) {
  return {
    heure: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    jour: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/* fichiers = [{ nom: 'dossier/fichier.svg', contenu: Blob | string | Uint8Array }] → Blob zip */
export async function creerZip(fichiers) {
  const encodeur = new TextEncoder();
  const morceaux = [];
  const central = [];
  let position = 0;
  const { heure, jour } = dateDos();
  for (const f of fichiers) {
    const nom = encodeur.encode(f.nom);
    const donnees = typeof f.contenu === 'string' ? encodeur.encode(f.contenu)
      : f.contenu instanceof Uint8Array ? f.contenu : new Uint8Array(await f.contenu.arrayBuffer());
    const crc = crc32(donnees);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint16(8, 0, true); local.setUint16(10, heure, true); local.setUint16(12, jour, true);
    local.setUint32(14, crc, true); local.setUint32(18, donnees.length, true); local.setUint32(22, donnees.length, true);
    local.setUint16(26, nom.length, true); local.setUint16(28, 0, true);
    morceaux.push(local.buffer, nom, donnees);

    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true); c.setUint16(12, heure, true); c.setUint16(14, jour, true);
    c.setUint32(16, crc, true); c.setUint32(20, donnees.length, true); c.setUint32(24, donnees.length, true);
    c.setUint16(28, nom.length, true); c.setUint32(42, position, true);
    central.push(c.buffer, nom);
    position += 30 + nom.length + donnees.length;
  }
  const tailleCentral = central.reduce((s, b) => s + b.byteLength, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, tailleCentral, true); fin.setUint32(16, position, true);
  return new Blob([...morceaux, ...central, fin.buffer], { type: 'application/zip' });
}
