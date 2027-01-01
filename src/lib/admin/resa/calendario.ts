/**
 * IL CALENDARIO DELLE PRENOTAZIONI: quello di tutto l'admin
 * (`lib/admin/datepicker.ts`) che in piu' sa quali giorni sono chiusi, al
 * completo, e quanto sono pieni. Uno per pagina, condiviso fra il modale e
 * chi altro sceglie una data di prenotazione.
 */
import { authFresh } from "../auth";
import { creaDatepicker, type Datepicker } from "../datepicker";
import { isoOggi, LOC, tr } from "./dati";

let uno: Datepicker | null = null;

export function calendarioPrenotazioni(): Datepicker {
  return (uno ??= creaDatepicker({
    loc: LOC,
    dow: tr("res.dowInitials").split(","),
    oggi: isoOggi,
    parole: { chiuso: tr("home.tagClosed"), pieno: tr("res.full") },
    mese: async (chiave) => {
      const res = await fetch(`/api/admin/reservations?month=${chiave}`, { headers: await authFresh() });
      if (!res.ok) return null;
      const j = await res.json();
      return { closed: j.closed ?? [], full: j.full ?? [], busy: j.busy ?? [], taux: j.taux ?? {} };
    },
  }));
}
