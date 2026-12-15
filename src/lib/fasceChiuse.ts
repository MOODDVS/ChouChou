/**
 * FASCE ORARIE CHIUSE dentro un service (migrazione #105, 13/12/2026).
 *
 * Il ristoratore chiude solo una parte di un service di una data — «stasera
 * niente prenotazioni dalle 19 alle 21, poi si riapre» — senza spegnere il
 * service intero (quello resta `service_closures`).
 *
 * Una fascia e' MEZZA APERTA: `da` incluso, `a` escluso. «19:00 – 21:00»
 * chiude 19:00 … 20:45 e lascia prenotabile 21:00. E' la lettura naturale
 * («si riapre alle 21») e fa si' che due fasce attaccate (19–20, 20–21) non
 * lascino un buco alle 20.
 *
 * ⚠️ Niente import: questo file lo usano il widget (nel browser), l'API delle
 * prenotazioni, gli orari di ritiro e i test. Deve restare calcolo puro.
 */

export type MotivoFascia = "full" | "closed";

export interface FasciaChiusa {
  service_key: string;
  /** "HH:MM" */
  da: string;
  /** "HH:MM", sempre dopo `da` */
  a: string;
  /** full = gli orari restano visibili come «complet»; closed = spariscono. */
  reason: MotivoFascia;
  /** Vale anche per gli orari di ritiro dell'asporto. */
  pickup: boolean;
}

const RE_ORA = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;

/** Minuti dalla mezzanotte, o -1 se l'ora non e' valida. Accetta "HH:MM:SS"
 *  (il tipo `time` di Postgres arriva cosi'). */
export function minutiDi(ora: string): number {
  const m = RE_ORA.exec(String(ora ?? "").trim());
  if (!m) return -1;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return -1;
  return h * 60 + mi;
}

/** "HH:MM" da minuti. */
export function oraDi(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** La fascia normalizzata ("HH:MM", "HH:MM"), o null se non e' una fascia
 *  valida (ore sbagliate, fine prima dell'inizio, fascia vuota). */
export function normalizzaFascia(da: unknown, a: unknown): { da: string; a: string } | null {
  const m1 = minutiDi(String(da ?? ""));
  const m2 = minutiDi(String(a ?? ""));
  if (m1 < 0 || m2 < 0 || m2 <= m1) return null;
  return { da: oraDi(m1), a: oraDi(m2) };
}

/** Il minuto cade in una delle fasce? (`da` incluso, `a` escluso). */
export function dentroFasce(min: number, fasce: readonly { da: string; a: string }[]): boolean {
  if (min < 0) return false;
  return fasce.some((f) => {
    const d = minutiDi(f.da);
    const e = minutiDi(f.a);
    return d >= 0 && e > d && min >= d && min < e;
  });
}

/** Due fasce dello stesso service si sovrappongono? Attaccate (19–20, 20–21)
 *  NON si sovrappongono. */
export function siSovrappongono(x: { da: string; a: string }, y: { da: string; a: string }): boolean {
  return minutiDi(x.da) < minutiDi(y.a) && minutiDi(y.da) < minutiDi(x.a);
}

/** Le fasce di un service, filtrate per motivo. */
export function fasceDi(
  fasce: readonly FasciaChiusa[],
  serviceKey: string | null | undefined,
  motivo?: MotivoFascia,
): FasciaChiusa[] {
  return fasce.filter((f) => f.service_key === serviceKey && (!motivo || f.reason === motivo));
}

/** Toglie da una lista di orari "HH:MM" quelli che cadono nelle fasce. */
export function senzaFasce(orari: readonly string[], fasce: readonly { da: string; a: string }[]): string[] {
  if (!fasce.length) return [...orari];
  return orari.filter((o) => !dentroFasce(minutiDi(o), fasce));
}
