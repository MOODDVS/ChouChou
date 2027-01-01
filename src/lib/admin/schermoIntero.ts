/**
 * IL TUTTO-SCHERMO DEL BROWSER (API standard + webkit per l'iPad), per il
 * bottone dell'header e per l'interruttore del modale «Choisir l'écran».
 * ⚠️ Decade cambiando pagina: per restarci sempre, l'app installata (PWA).
 */
type DocW = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type RootW = HTMLElement & { webkitRequestFullscreen?: () => void };

/** Si puo' usare? No nell'app installata (e' gia' a tutto schermo). */
export function schermoInteroDisponibile(): boolean {
  const root = document.documentElement as RootW;
  const standalone = window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !standalone && Boolean(root.requestFullscreen || root.webkitRequestFullscreen);
}

export function schermoInteroAttivo(): boolean {
  const d = document as DocW;
  return Boolean(document.fullscreenElement || d.webkitFullscreenElement);
}

/** Entra o esce. Un rifiuto del browser non rompe niente. */
export async function cambiaSchermoIntero(): Promise<void> {
  const d = document as DocW;
  const root = document.documentElement as RootW;
  try {
    if (schermoInteroAttivo()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else d.webkitExitFullscreen?.();
    } else if (root.requestFullscreen) await root.requestFullscreen();
    else root.webkitRequestFullscreen?.();
  } catch { /* rifiutato */ }
}

/** Avvisa a ogni ingresso/uscita (anche col tasto Esc). */
export function quandoCambiaSchermoIntero(fn: () => void): void {
  document.addEventListener("fullscreenchange", fn);
  document.addEventListener("webkitfullscreenchange", fn);
}
