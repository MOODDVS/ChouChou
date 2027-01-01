/**
 * IL MODALE «IL CLIENTE DEVE ANCORA X» (1/1/2027, roadmap M12): si sta
 * completando un ordine con un supplemento in sospeso.
 *
 *     apriSupplemento({ id, importo });      importo in centesimi
 *
 * Tre vie: incassalo adesso in contanti o con la carta, oppure completa lo
 * stesso — e in quel caso la somma resta sulla card completata, perche'
 * sparire sarebbe il modo piu' rapido di dimenticarsela.
 */
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { correggiOrdine, incassaSupplemento, ordiniCambiati } from "./azioni";
import { euro, tr } from "./dati";

export interface Supplemento { id: string; importo: number }
let apri: ((s: Supplemento) => void) | null = null;

export function apriSupplemento(s: Supplemento): void { (apri ??= avvia())(s); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (s: Supplemento) => void {
  const supOverlay = document.getElementById("sup-overlay") as HTMLDivElement;
  const supTitle = document.getElementById("sup-title") as HTMLElement;
  const supBody = document.getElementById("sup-body") as HTMLElement;
  const supCash = document.getElementById("sup-cash") as HTMLButtonElement;
  const supCard = document.getElementById("sup-card") as HTMLButtonElement;
  const supAnyway = document.getElementById("sup-anyway") as HTMLButtonElement;
  const bottoni = [supCash, supCard, supAnyway];
  let supId = "";
  const chiudi = () => { supOverlay.hidden = true; };
  const spegni = (si: boolean) => bottoni.forEach((b) => (b.disabled = si));

  collegaChiusura(supOverlay, chiudi);
  for (const [b, metodo] of [[supCash, "cash"], [supCard, "card"]] as const) {
    b.addEventListener("click", async () => {
      spegni(true);
      await incassaSupplemento(supId, metodo);
      chiudi();
    });
  }
  // ⚠️ Completare lo stesso NON incassa niente: l'ordine diventa completato e
  // il supplemento resta dovuto, scritto sulla card.
  supAnyway.addEventListener("click", async () => {
    spegni(true);
    try {
      await correggiOrdine({ id: supId, status: "done" });
      await ordiniCambiati();
    } catch (e) {
      avvisa(e instanceof Error ? e.message : tr("ord.errShort"), { errore: true });
    }
    chiudi();
  });
  return ({ id, importo }) => {
    supId = id;
    supTitle.textContent = tr("ord.supTitle").replace("{x}", euro(importo));
    supBody.textContent = tr("ord.supBody");
    supCash.textContent = tr("ord.payCash");
    supCard.textContent = tr("ord.payCard");
    supAnyway.textContent = tr("ord.supAnyway");
    spegni(false);
    mostraModale(supOverlay);
  };
}
