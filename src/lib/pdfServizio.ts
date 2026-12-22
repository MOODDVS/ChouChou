/**
 * IL PDF DEL BUONO DIGITALE DAL SERVIZIO DEL VPS (22/12/2026).
 *
 * `pdf.restohub.cloud` apre la pagina del buono di questo sito
 * (`/print/bon-cadeau?t=<token>`) in un Chromium e ne fa il PDF: stesso
 * disegno del buono di carta, col vestito e lo stampa.css del sito. Qui si
 * chiede quel PDF; se il servizio non risponde (spento, lento, sito in
 * locale che il VPS non vede) si rende `null` e `/api/bon-pdf` disegna il
 * PDF di prima con pdf-lib: un guasto del servizio non lascia nessuno
 * senza buono.
 *
 * Variabili (facoltative): PDF_SERVICE_URL (base, «off» per spegnerlo),
 * nessuna chiave: il servizio accetta solo le pagine dei buoni dei clienti.
 */
export const SERVIZIO_PDF_BASE = "https://pdf.restohub.cloud";

function base(): string {
  const v = String(process.env.PDF_SERVICE_URL ?? import.meta.env.PDF_SERVICE_URL ?? "").trim();
  if (v.toLowerCase() === "off") return "";
  return (v || SERVIZIO_PDF_BASE).replace(/\/+$/, "");
}

/** Il PDF della pagina, o null. `pagina` e' l'indirizzo pubblico, https. */
export async function pdfDalServizio(pagina: string, attesaMs = 25_000): Promise<Uint8Array | null> {
  const b = base();
  if (!b || !/^https:\/\//i.test(pagina)) return null;
  try {
    const r = await fetch(`${b}/buono?url=${encodeURIComponent(pagina)}`, { signal: AbortSignal.timeout(attesaMs) });
    if (!r.ok || !String(r.headers.get("content-type") ?? "").startsWith("application/pdf")) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    // Un PDF comincia con «%PDF»: altrimenti non lo si manda a nessuno.
    return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 ? bytes : null;
  } catch {
    return null;
  }
}
