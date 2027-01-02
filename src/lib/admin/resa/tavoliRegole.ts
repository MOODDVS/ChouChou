/**
 * QUALE TAVOLO per una prenotazione — le regole, senza browser ne' database
 * (2/1/2027, Enzo). Le usa il modale «Changer de table» (`tavoli.ts`).
 *
 * Prima i tavoli con i posti ESATTI, poi quelli a un posto di differenza
 * (−1 e +1), poi a due (−2 e +2). Oltre, niente: per 15 persone un tavolo da
 * 2 non serve.
 */
export interface Tavolo { id: string; zone: string; name: string; seats: number }
/** Un tavolo, o piu' tavoli vicini che si uniscono. */
export interface Opzione { zone: string; ids: string[]; nomi: string[]; posti: number }
/** Le opzioni a `distanza` posti dalle persone. */
export interface Gradino { distanza: number; opzioni: Opzione[] }
/** Quando un tavolo e' preso, in minuti dalla mezzanotte. */
export interface Impegno { ini: number; fin: number }
export type Stato = { tipo: "libero" } | { tipo: "occupato" } | { tipo: "fino"; fino: number };

/** Un posto in piu' o due, non di piu'. */
export const DISTANZA_MAX = 2;

const chiave = (ids: string[]): string => [...ids].sort().join(",");
export const stessiTavoli = (a: string[], b: string[]): boolean => chiave(a) === chiave(b);

/** I tavoli da soli e ogni pezzo contiguo delle catene (`legami`). */
export function opzioniTavoli(tavoli: Tavolo[], legami: Record<string, string[][]>): Opzione[] {
  const perId = new Map(tavoli.map((t) => [t.id, t]));
  const visti = new Set<string>();
  const out: Opzione[] = [];
  const aggiungi = (ids: string[]) => {
    const t = ids.map((id) => perId.get(id)).filter((x): x is Tavolo => Boolean(x));
    if (!t.length || visti.has(chiave(ids))) return;
    visti.add(chiave(ids));
    out.push({ zone: t[0].zone, ids, nomi: t.map((x) => x.name), posti: t.reduce((s, x) => s + x.seats, 0) });
  };
  for (const t of tavoli) aggiungi([t.id]);
  for (const zona of new Set(tavoli.map((t) => t.zone))) {
    const gruppi = legami[zona];
    for (const g of Array.isArray(gruppi) ? gruppi : []) {
      if (!Array.isArray(g)) continue;
      const fila = g.map(String);
      // ⚠️ Un tavolo che non c'e' piu' SPEZZA la catena: saltandolo si
      // proporrebbero insieme due tavoli che non si toccano.
      for (let da = 0; da < fila.length; da++) {
        for (let a = da; a < fila.length && perId.get(fila[a])?.zone === zona; a++) {
          if (a > da) aggiungi(fila.slice(da, a + 1));
        }
      }
    }
  }
  return out;
}

/**
 * I gradini che hanno qualcosa da mostrare. Il primo (distanza 0) c'e' sempre,
 * anche vuoto: «nessun tavolo perfetto» va detto. Gli altri, vuoti, si saltano.
 * Dentro un gradino: prima chi ha un posto in piu', poi chi ne ha uno in meno;
 * a parita', meno tavoli da unire.
 */
export function gradini(opzioni: Opzione[], persone: number): Gradino[] {
  const out: Gradino[] = [];
  for (let d = 0; d <= DISTANZA_MAX; d++) {
    const sue = opzioni
      .filter((o) => o.posti > 0 && Math.abs(o.posti - persone) === d)
      .sort((a, b) => b.posti - a.posti || a.ids.length - b.ids.length);
    if (d === 0 || sue.length) out.push({ distanza: d, opzioni: sue });
  }
  return out;
}

/** Libero per tutta la durata, preso all'arrivo, o libero fino a un'ora. */
export function statoTavoli(ids: string[], impegni: Map<string, Impegno[]>, arrivo: number, durata: number): Stato {
  let fino = Infinity;
  for (const id of ids) {
    for (const r of impegni.get(id) ?? []) {
      if (r.ini <= arrivo && r.fin > arrivo) return { tipo: "occupato" };
      if (r.ini > arrivo && r.ini < arrivo + durata) fino = Math.min(fino, r.ini);
    }
  }
  return Number.isFinite(fino) ? { tipo: "fino", fino } : { tipo: "libero" };
}

/**
 * Quanti gradini mostrare all'apertura: fino al primo che ha un tavolo che si
 * puo' dare (Enzo, 2/1/2027). Con dei perfetti liberi, solo quelli; senza, o
 * tutti occupati, si vedono subito quelli a un posto, e cosi' via.
 */
export function gradiniAperti(passi: Gradino[], sipuo: (o: Opzione) => boolean): number {
  const i = passi.findIndex((g) => g.opzioni.some(sipuo));
  return i < 0 ? passi.length : i + 1;
}

/**
 * Il tavolo scelto a mano vale ancora, dopo aver cambiato ora, persone o
 * sezione? Se no, si torna alla proposta automatica.
 * `persone` allora: con lo stesso numero la scelta non si discute (in 3 a un
 * tavolo da 2 l'ha deciso chi lavora).
 */
export function sceltaValida(s: {
  tavoli: Tavolo[]; stato: Stato; zona: string; persone: number; personeAllora: number;
}): boolean {
  if (!s.tavoli.length || s.stato.tipo === "occupato") return false;
  if (s.zona && s.tavoli.some((t) => t.zone !== s.zona)) return false;
  if (s.persone === s.personeAllora) return true;
  const posti = s.tavoli.reduce((n, t) => n + t.seats, 0);
  return posti >= s.persone && posti <= s.persone + DISTANZA_MAX;
}
