/**
 * UN FILE .ZIP SENZA LIBRERIE, e un CSV che Excel apre bene (29/12/2026).
 *
 * Serve all'export dei dati di una sede prima di cancellarla: una tabella =
 * un CSV, tutti in un .zip. I file non si comprimono (metodo «stored»): un
 * export si scarica una volta, e una dipendenza in piu' nel motore di tutti
 * i clienti costa piu' di qualche kilobyte.
 *
 * Formato: PKWARE APPNOTE, sezioni 4.3.7 (intestazione locale), 4.3.12
 * (directory centrale), 4.3.16 (fine). Nomi in UTF-8 (bit 11).
 */

const TABELLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(dati: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dati.length; i++) c = TABELLA_CRC[(c ^ dati[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Data e ora DOS (quelle che lo zip scrive): ai due secondi. */
function dataDos(d: Date): { ora: number; giorno: number } {
  const ora = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const giorno = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { ora, giorno };
}

export function creaZip(file: { nome: string; dati: Uint8Array | string }[], quando = new Date()): Uint8Array {
  const enc = new TextEncoder();
  const { ora, giorno } = dataDos(quando);
  const pezzi: Uint8Array[] = [];
  const centrale: Uint8Array[] = [];
  let offset = 0;

  for (const f of file) {
    const nome = enc.encode(f.nome);
    const dati = typeof f.dati === "string" ? enc.encode(f.dati) : f.dati;
    const crc = crc32(dati);

    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true);
    loc.setUint16(4, 20, true);          // versione necessaria
    loc.setUint16(6, 0x0800, true);      // nomi in UTF-8
    loc.setUint16(8, 0, true);           // stored
    loc.setUint16(10, ora, true);
    loc.setUint16(12, giorno, true);
    loc.setUint32(14, crc, true);
    loc.setUint32(18, dati.length, true);
    loc.setUint32(22, dati.length, true);
    loc.setUint16(26, nome.length, true);
    loc.setUint16(28, 0, true);
    pezzi.push(new Uint8Array(loc.buffer), nome, dati);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, ora, true);
    cen.setUint16(14, giorno, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, dati.length, true);
    cen.setUint32(24, dati.length, true);
    cen.setUint16(28, nome.length, true);
    cen.setUint32(42, offset, true);
    centrale.push(new Uint8Array(cen.buffer), nome);

    offset += 30 + nome.length + dati.length;
  }

  const lungCentrale = centrale.reduce((s, p) => s + p.length, 0);
  const fine = new DataView(new ArrayBuffer(22));
  fine.setUint32(0, 0x06054b50, true);
  fine.setUint16(8, file.length, true);
  fine.setUint16(10, file.length, true);
  fine.setUint32(12, lungCentrale, true);
  fine.setUint32(16, offset, true);

  const tutti = [...pezzi, ...centrale, new Uint8Array(fine.buffer)];
  const out = new Uint8Array(tutti.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of tutti) { out.set(p, i); i += p.length; }
  return out;
}

/** Un valore in una cella CSV. Oggetti e liste in JSON; `;` come separatore
 *  (Excel in francese e in italiano lo vuole); BOM all'inizio del file. */
function cella(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[";\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function versoCsv(righe: readonly Record<string, unknown>[]): string {
  const colonne: string[] = [];
  for (const r of righe) for (const k of Object.keys(r)) if (!colonne.includes(k)) colonne.push(k);
  const linee = [colonne.map(cella).join(";"), ...righe.map((r) => colonne.map((c) => cella(r[c])).join(";"))];
  return "\uFEFF" + linee.join("\r\n") + "\r\n";
}
