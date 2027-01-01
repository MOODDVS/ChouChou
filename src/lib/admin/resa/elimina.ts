/**
 * IL MODALE DEL CESTINO (1/1/2027, roadmap M12): annullare avvisando il
 * cliente, o eliminare in silenzio.
 *
 *     apriEliminaPrenotazione(prenotazione);
 *
 * Il guscio e' `components/admin/modali/ModaleEliminaPrenotazione.astro`.
 */
import { esc } from "../../esc";
import { conAttesa } from "../attesa";
import { collegaChiusura, mostraModale } from "../modale";
import { cambiaStato, eliminaPrenotazione } from "./azioni";
import { LANG, tr } from "./dati";
import type { Resa } from "./tipi";

let apri: ((r: Resa) => void) | null = null;

export function apriEliminaPrenotazione(r: Resa): void {
  (apri ??= avvia())(r);
}

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (r: Resa) => void {
  // ---- Modale cestino: Annuler (email cliente) / Supprimer (silenzioso) ----
  const rmOverlay = document.getElementById("rm-overlay") as HTMLDivElement;
  let rmR: Resa | null = null;
  function apriRm(r: Resa) {
    rmR = r;
    rmMostraScelte();
    // Gia' annullata o no-show: il cliente e' gia' stato avvisato.
    (document.getElementById("rm-cancel-email") as HTMLElement).hidden = r.status === "cancelled" || r.status === "noshow";
    mostraModale(rmOverlay);
  }
  function chiudiRm() {
    rmOverlay.hidden = true;
    rmR = null;
  }
  const rmChoices = document.getElementById("rm-choices") as HTMLDivElement;
  const rmReasonBox = document.getElementById("rm-reason-box") as HTMLDivElement;
  const rmReason = document.getElementById("rm-reason") as HTMLTextAreaElement;
  function rmMostraScelte() { rmChoices.hidden = false; rmReasonBox.hidden = true; }
  collegaChiusura(rmOverlay, chiudiRm);
  // "Annuler et prévenir": mostra il textarea per la ragione (facoltativa).
  function nomeLingua(code: string): string {
    const c = (code || "").trim();
    if (!c) return "";
    try {
      const n = new Intl.DisplayNames([LANG], { type: "language" }).of(c);
      return n ? n.charAt(0).toUpperCase() + n.slice(1) : c.toUpperCase();
    } catch {
      return c.toUpperCase();
    }
  }
  (document.getElementById("rm-cancel-email") as HTMLElement).addEventListener("click", () => {
    rmReason.value = "";
    const r = rmR;
    const lh = document.getElementById("rm-lang-hint") as HTMLElement;
    const nome = r?.lang ? nomeLingua(r.lang) : "";
    if (nome) { lh.innerHTML = `${esc(tr("res.delReasonLang"))} <span style="display:inline-block;background:color-mix(in srgb, var(--c-accent) 16%, transparent);color:var(--c-accent);padding:3px 11px;border-radius:999px;font-size:0.82rem;font-weight:700;margin-left:4px;">${esc(nome)}</span>`; lh.hidden = false; }
    else { lh.hidden = true; }
    rmChoices.hidden = true;
    rmReasonBox.hidden = false;
    rmReason.focus();
  });
  (document.getElementById("rm-back") as HTMLElement).addEventListener("click", rmMostraScelte);
  // Il modale resta aperto finche' il server non ha risposto, con la
  // rotella sul bottone: chiuderlo subito lasciava la lista invariata per
  // qualche secondo, e sembrava che non fosse successo niente.
  (document.getElementById("rm-confirm-cancel") as HTMLElement).addEventListener("click", async (ev) => {
    const id = rmR?.id;
    const reason = rmReason.value.trim();
    if (!id) { chiudiRm(); return; }
    await conAttesa(ev.currentTarget as HTMLElement, () => cambiaStato(id, "cancelled", reason || undefined));
    chiudiRm();
  });
  (document.getElementById("rm-delete") as HTMLElement).addEventListener("click", async (ev) => {
    const id = rmR?.id;
    if (!id) { chiudiRm(); return; }
    await conAttesa(ev.currentTarget as HTMLElement, () => eliminaPrenotazione(id));
    chiudiRm();
  });
  return apriRm;
}
