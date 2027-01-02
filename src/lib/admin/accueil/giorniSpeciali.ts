/**
 * IL MODALE «JOURS SPÉCIAUX» (2/1/2027, roadmap M12).
 *
 *     <ModaleGiorniSpeciali lang={lang} />   nel markup della pagina
 *     apriGiorniSpeciali();                  evento del locale
 *     apriGiorniSpeciali("2026-12-25");      chiusura, con la data gia' dentro
 *
 * Due linguette: gli eventi del locale (`eventi.ts`) e le chiusure vere, che
 * sono il modulo condiviso `SpecialDaysForm` (lo stesso di Réglages): gli si
 * parla con i suoi eventi `spf:*`.
 */
import { esc } from "../../esc";
import { creaDatepicker } from "../datepicker";
import { LOC, tr } from "../lingua";
import { collegaChiusura, mostraModale } from "../modale";
import { ICO_TRASH } from "../resa/icone";
import { avvisa } from "../toast";
import { aggiungiEvento, caricaEventi, eventiLocali, quandoEventiCambiano, togliEvento } from "./eventi";

let apri: ((iso?: string) => void) | null = null;

export function apriGiorniSpeciali(iso?: string): void { (apri ??= avvia())(iso); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (iso?: string) => void {
  const overlay = document.getElementById("evt-overlay") as HTMLDivElement;
  const nome = document.getElementById("evt-nom") as HTMLInputElement;
  const data = document.getElementById("evt-date") as HTMLInputElement;
  const ogniAnno = document.getElementById("evt-yearly") as HTMLInputElement;
  const bottone = document.getElementById("evt-add") as HTMLButtonElement;
  const elenco = document.getElementById("evt-list") as HTMLDivElement;
  const tabs = document.getElementById("evt-tabs") as HTMLDivElement;
  const dp = creaDatepicker({ loc: LOC, dow: tr("res.dowInitials").split(",") });
  dp.collega(data);

  function disegna(): void {
    const lista = eventiLocali();
    elenco.innerHTML = lista.length
      ? lista.map((ev, i) =>
          `<div class="evm-row"><span class="d">${dp.fmt(ev.date)}</span><span class="n">${esc(ev.label)}</span>` +
          (ev.yearly ? `<span class="y">${esc(tr("home.yearlyShort"))}</span>` : "") +
          `<button type="button" class="ibtn ibtn-danger evm-del" data-i="${i}" title="${esc(tr("common.delete"))}" aria-label="${esc(tr("common.delete"))}">${ICO_TRASH}</button></div>`,
        ).join("")
      : `<div class="evm-vide">${esc(tr("home.noLocalEvents"))}</div>`;
  }
  quandoEventiCambiano(disegna);

  /** La linguetta e il SUO bottone in fondo: senza, si vedrebbe «Aggiungi»
   *  dell'altra, che crea la cosa che non si sta guardando. */
  function linguetta(p: string): void {
    tabs.querySelectorAll<HTMLElement>(".m-tab").forEach((x) => x.classList.toggle("is-on", x.dataset.p === p));
    overlay.querySelectorAll<HTMLElement>(".evm-pane, .evm-ok").forEach((x) => { x.hidden = x.dataset.p !== p; });
  }
  tabs.addEventListener("click", (e) => {
    const p = (e.target as HTMLElement).closest<HTMLElement>(".m-tab")?.dataset.p;
    if (p) linguetta(p);
  });

  bottone.addEventListener("click", async () => {
    const label = nome.value.trim();
    const iso = data.dataset.iso ?? "";
    // ⚠️ Il pezzo che manca si indica: premere e non vedere niente fa
    // pensare che il bottone sia rotto.
    if (!label) { nome.focus(); return; }
    if (!iso) { dp.apri(data); return; }
    bottone.disabled = true;
    const ok = await aggiungiEvento({ date: iso, label, yearly: ogniAnno.checked });
    bottone.disabled = false;
    if (!ok) { disegna(); avvisa(tr("home.addFailed"), { errore: true }); return; }
    nome.value = "";
    dp.metti(data, "");
    ogniAnno.checked = false;
  });

  document.getElementById("evt-add-cl")?.addEventListener("click", () => {
    document.dispatchEvent(new CustomEvent("spf:aggiungi"));
  });

  elenco.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".evm-del");
    if (!b) return;
    // Due tocchi, come ogni cestino del pannello.
    if (!b.classList.contains("confirm")) {
      b.classList.add("confirm");
      b.textContent = tr("home.deleteQ");
      window.setTimeout(() => { b.classList.remove("confirm"); b.innerHTML = ICO_TRASH; }, 3000);
      return;
    }
    const ev = eventiLocali()[Number(b.dataset.i)];
    if (ev && !(await togliEvento(ev))) { disegna(); avvisa(tr("home.deleteFailed"), { errore: true }); }
  });

  collegaChiusura(overlay, () => { overlay.hidden = true; dp.chiudi(); }, dp.aperto);

  return (iso) => {
    disegna();
    void caricaEventi().then(disegna);
    linguetta(iso ? "cl" : "ev");
    if (iso) document.dispatchEvent(new CustomEvent("spf:data", { detail: { iso } }));
    mostraModale(overlay);
  };
}
