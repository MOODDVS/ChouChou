/**
 * IL MODALE DEL RITARDO (1/1/2027, roadmap M12): spostare il ritiro, e dirlo
 * al cliente.
 *
 *     apriRitardo(ordine);
 *
 * ⚠️ L'ora nuova la calcola il SERVER e la rende indietro: qui si mostra solo
 * una previsione. Contarla nel browser e rimetterla nella card vorrebbe dire
 * due orologi — e quello che conta e' il suo.
 * ⚠️ L'elenco dei ritardi (`RITARDI_MIN`) e' quello del server, che rifiuta
 * tutto il resto: due liste divergenti vorrebbero dire un bottone che esiste
 * e una rotta che lo rifiuta.
 */
import { esc } from "../../esc";
import { RITARDI_MIN } from "../../ordiniRegole";
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { ordiniCambiati } from "./azioni";
import { oraBrussels, tr } from "./dati";
import type { Order } from "./tipi";

let apri: ((o: Order) => void) | null = null;

export function apriRitardo(o: Order): void { (apri ??= avvia())(o); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (o: Order) => void {
  const ritOverlay = document.getElementById("rit-overlay") as HTMLDivElement;
  const ritSub = document.getElementById("rit-sub") as HTMLParagraphElement;
  const ritScelte = document.getElementById("rit-scelte") as HTMLDivElement;
  const ritAvviso = document.getElementById("rit-avviso") as HTMLParagraphElement;
  const ritMsg = document.getElementById("rit-msg") as HTMLSpanElement;
  const ritOk = document.getElementById("rit-ok") as HTMLButtonElement;
  let ordine: Order | null = null;
  let ritMin = 0;
  let ritConMail = false;

  /** L'ora che risulta, nel fuso del ristorante. */
  const oraPiu = (iso: string, min: number) => oraBrussels(new Date(new Date(iso).getTime() + min * 60000).toISOString());
  const testo = (chiave: string, h: string) => tr(chiave).replace("{h}", h);
  const chiudi = () => { ritOverlay.hidden = true; };

  collegaChiusura(ritOverlay, chiudi);
  ritScelte.addEventListener("click", (e) => {
    const scelta = (e.target as HTMLElement).closest<HTMLButtonElement>(".c-pack");
    if (!scelta || !ordine) return;
    ritMin = Number(scelta.dataset.min);
    const h = oraPiu(ordine.pickup_time, ritMin);
    ritScelte.querySelectorAll(".c-pack").forEach((b) => b.classList.toggle("is-on", b === scelta));
    ritAvviso.innerHTML = ritConMail ? testo("ord.delayWillMail", `<b>${h}</b>`) : `<b>${tr("ord.delayNoMail")}</b>`;
    ritOk.textContent = testo(ritConMail ? "ord.delayConfirm" : "ord.delayConfirmNoMail", h);
    ritOk.disabled = false;
  });
  ritOk.addEventListener("click", async () => {
    if (!ritMin || !ordine) return;
    ritOk.disabled = true;
    ritMsg.textContent = "";
    try {
      const r = await fetch("/api/admin/order-delay", {
        method: "POST",
        headers: await authFresh(),
        body: JSON.stringify({ id: ordine.id, minuti: ritMin }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string; pickup_time?: string };
      if (!r.ok || !j.pickup_time) { ritMsg.textContent = j.error || tr("err.update"); ritOk.disabled = false; return; }
      // ⚠️ Si dice l'ora DEL SERVER, non quella prevista qui: se qualcun
      // altro l'aveva gia' spostata, e' la sua che vale.
      avvisa(testo(ritConMail ? "ord.delayOk" : "ord.delayOkNoMail", oraBrussels(j.pickup_time)), { durata: 3500 });
      await ordiniCambiati();
      chiudi();
    } catch {
      ritMsg.textContent = tr("err.network");
      ritOk.disabled = false;
    }
  });
  return (o) => {
    ordine = o;
    ritMin = 0;
    ritConMail = Boolean(String(o.customer_email ?? "").trim());
    ritMsg.textContent = "";
    ritSub.innerHTML = `${tr("ord.delayPlanned")} <b>${esc(oraBrussels(o.pickup_time))}</b> &nbsp;·&nbsp; ${esc(o.customer_name)}`;
    ritScelte.innerHTML = RITARDI_MIN.map((m) =>
      `<button type="button" class="c-pack" data-min="${m}"><span class="c-pack-n">+${m}</span><span class="c-pack-p">${esc(oraPiu(o.pickup_time, m))}</span></button>`,
    ).join("");
    ritAvviso.innerHTML = "";
    ritOk.textContent = tr("ord.delayTitle");
    ritOk.disabled = true;
    mostraModale(ritOverlay);
  };
}
