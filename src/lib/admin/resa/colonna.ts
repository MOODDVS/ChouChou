/**
 * LA COLONNA «RÉSA.» DENTRO UN'ALTRA PAGINA (la Sala del banco, il palmare).
 *
 * La lista di oggi e' la pagina Prenotazioni in una cornice (`?colonna=1`).
 * I modali invece si aprono SOPRA la pagina di fuori, a tutto schermo: la
 * lista li chiede con un messaggio, e qui si aprono. La prenotazione viaggia
 * nel messaggio, quindi non c'e' niente da rileggere.
 *
 * Fino al 1/1/2027 i modali erano un'altra cornice (`?solo=1`): Safari la
 * dipingeva di bianco mentre caricava, a ogni apertura.
 */
import { apriEliminaPrenotazione } from "./elimina";
import { apriNoShow } from "./noShow";
import { apriPrenotazione } from "./dettagli";
import { modificaPrenotazione } from "./modifica";
import type { Resa } from "./tipi";

export type AzioneColonna = "dettagli" | "modifica" | "elimina" | "noshow" | "cambiata";
export interface MessaggioColonna { tipo: "rh-colonna"; azione: AzioneColonna; resa?: Resa }

const APRE: Record<Exclude<AzioneColonna, "cambiata">, (r: Resa) => unknown> = {
  dettagli: apriPrenotazione,
  modifica: modificaPrenotazione,
  elimina: apriEliminaPrenotazione,
  noshow: apriNoShow,
};

/** Dalla parte della LISTA: chiede un modale, o dice che ha cambiato uno stato. */
export function chiediAllaPagina(azione: AzioneColonna, resa?: Resa): void {
  window.parent.postMessage({ tipo: "rh-colonna", azione, resa } satisfies MessaggioColonna, location.origin);
}

/** Dalla parte della PAGINA che la ospita. */
export function collegaColonna(opz: {
  /** La finestra della lista: si ascolta solo lei. */
  colonna: () => Window | null | undefined;
  /** La lista ha cambiato uno stato da sola (il menu della pastiglia). */
  cambiata?: () => void;
}): void {
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== opz.colonna()) return;
    const m = e.data as Partial<MessaggioColonna> | null;
    if (m?.tipo !== "rh-colonna") return;
    if (m.azione === "cambiata") { opz.cambiata?.(); return; }
    const apri = m.azione ? APRE[m.azione] : undefined;
    if (apri && m.resa && /^[0-9a-f-]{36}$/i.test(String(m.resa.id ?? ""))) apri(m.resa);
  });
}
