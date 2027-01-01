/**
 * IL MODALE DEL RIMBORSO (1/1/2027, roadmap M12): Stripe, totale o parziale.
 *
 *     apriRimborso({ id, importo });                       quanto si puo' rendere
 *     apriRimborso({ id, importo, differenza: true });     un debito gia' calcolato
 *
 * ⚠️ Due rimborsi diversi dallo stesso modale. Quello normale rende quello che
 * vuoi, fino al residuo. Quello di DIFFERENZA salda un debito che il motore ha
 * gia' calcolato (una modifica al ribasso su un ordine pagato online) e deve
 * partire con `difference: true`: senza, il server non azzera
 * `refund_due_cents` e il bottone «Rimborsa» resta li' per sempre, su soldi
 * gia' usciti.
 */
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { ordiniCambiati } from "./azioni";
import { euro, tr } from "./dati";

export interface Rimborso { id: string; importo: number; differenza?: boolean }
let apri: ((r: Rimborso) => void) | null = null;

export function apriRimborso(r: Rimborso): void { (apri ??= avvia())(r); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (r: Rimborso) => void {
  const rfOverlay = document.getElementById("rf-overlay") as HTMLDivElement;
  const rfSub = document.getElementById("rf-sub") as HTMLParagraphElement;
  const rfAmount = document.getElementById("rf-amount") as HTMLInputElement;
  const rfMsg = document.getElementById("rf-msg") as HTMLParagraphElement;
  const rfConfirm = document.getElementById("rf-confirm") as HTMLButtonElement;
  const rfAll = document.getElementById("rf-all") as HTMLButtonElement;
  let rfId = "";
  let rfResiduo = 0;
  let rfDiff = false;
  let giro = 0; // chiude da solo dopo l'esito, ma non il rimborso aperto DOPO

  const chiudi = () => { window.clearTimeout(giro); rfOverlay.hidden = true; };
  const dici = (testo: string, ok = false) => {
    rfMsg.classList.toggle("ok", ok);
    rfMsg.textContent = testo;
  };
  const tutto = () => { rfAmount.value = (rfResiduo / 100).toFixed(2); };

  collegaChiusura(rfOverlay, chiudi);
  rfAll.addEventListener("click", tutto);
  rfConfirm.addEventListener("click", async () => {
    const cents = Math.round(Number(String(rfAmount.value).replace(",", ".")) * 100);
    if (!Number.isFinite(cents) || cents <= 0) { dici(tr("ord.invalidAmount")); return; }
    if (cents > rfResiduo) { dici(`${tr("ord.maximum")} : ${euro(rfResiduo)}.`); return; }
    rfConfirm.disabled = true;
    dici(tr("ord.refunding"));
    try {
      const r = await fetch("/api/admin/refund", {
        method: "POST",
        headers: await authFresh(),
        body: JSON.stringify({ id: rfId, amount_cents: cents, ...(rfDiff ? { difference: true } : {}) }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string; amount?: number };
      if (!r.ok) {
        dici(j.error || tr("ord.refundFailed"));
        rfConfirm.disabled = false;
        return;
      }
      dici(`${tr("ord.refunded")} : ${euro(Number(j.amount ?? cents))} ✓`, true);
      giro = window.setTimeout(chiudi, 1200);
      await ordiniCambiati();
    } catch {
      dici(tr("common.netErr"));
      rfConfirm.disabled = false;
    }
  });
  return ({ id, importo, differenza = false }) => {
    window.clearTimeout(giro);
    rfId = id;
    rfDiff = differenza;
    rfResiduo = Math.max(0, Math.round(importo));
    dici("");
    rfSub.textContent = `${tr("ord.refundable")} : ${euro(rfResiduo)}`;
    tutto();
    rfAmount.max = rfAmount.value;
    rfConfirm.disabled = false;
    mostraModale(rfOverlay);
    rfAmount.focus();
    rfAmount.select();
  };
}
