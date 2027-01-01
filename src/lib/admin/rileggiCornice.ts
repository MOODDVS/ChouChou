/**
 * RILEGGERE UNA CORNICE SENZA LAMPI (1/1/2027) — la pagina «Sala» del banco e
 * la voce «Résa.» del palmare.
 *
 * Prima, dopo ogni azione, le cornici si RICARICAVANO: per un secondo si
 * vedeva la pagina vuota, poi la sala dell'ultima volta (e non «Toutes»), la
 * pillola e la barra del palmare, e infine la vista giusta. Enzo: «qualsiasi
 * interazione ha dei flickering».
 *
 * Adesso le pagine che stanno nelle cornici (la sala, Commandes, l'asporto,
 * le prenotazioni in colonna) espongono `window.rhRileggi`: rileggono i dati
 * e cambiano SOLO quello che e' cambiato, come fanno da sole ogni minuto.
 * Ricaricare resta il ripiego (una pagina vecchia senza `rhRileggi`), e in
 * quel caso la cornice resta invisibile finche' non e' pronta.
 */
type ConRileggi = Window & { rhRileggi?: () => unknown };

export function rileggiCornice(f: HTMLIFrameElement | null | undefined, dopo?: () => void): void {
  if (!f) return;
  let w: ConRileggi | null = null;
  try { w = f.contentWindow as ConRileggi | null; } catch { w = null; }
  const rileggi = w?.rhRileggi;
  if (typeof rileggi === "function") {
    Promise.resolve()
      .then(() => rileggi())
      .catch(() => { /* niente rete: la pagina riprova da sola al suo giro */ })
      .finally(() => dopo?.());
    return;
  }
  f.style.visibility = "hidden";
  f.addEventListener("load", () => { f.style.visibility = ""; dopo?.(); }, { once: true });
  try { w?.location.reload(); } catch { f.src = f.src; }
}
