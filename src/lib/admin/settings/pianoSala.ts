/**
 * RÉGLAGES → RÉSERVATIONS → PLAN DE SALLE (16/12/2026, pulizia di settings.astro).
 *
 * L'editor delle piantine (tavoli, sala, elementi, tavoli uniti) era dentro
 * lo script unico della pagina. Ora e' un modulo a parte, caricato con
 * `import()` appena la pagina e' pronta: lo script principale e' piu' corto
 * e i due pezzi si scaricano insieme.
 *
 * ⚠️ NON si carica «solo quando serve»: le pillole delle sale e i posti
 * disegnati (`slTotali`) servono anche al salvataggio delle sale e
 * all'aperçu del widget, su qualunque tab si salvi.
 *
 * ⚠️ Il codice e' quello di prima, spostato. Restano nella pagina, e
 * arrivano qui nel contesto, le cose che anche il resto della pagina usa:
 * le mappe dei posti, l'elenco delle sale, le tre caselle del piano.
 */
import { esc } from "../../esc";
import { supabaseBrowser } from "../../supabaseBrowser";
import { conAttesa } from "../attesa";
import { tipoElemento, ETICHETTA_MAX, disegnoElemento, coloreElemento } from "../../elementiSala";
import { PENTAGONO, PASSO_ROTAZIONE, normalizzaRotazione, TELA, PUNTI_MIN, PUNTI_MAX, SALA_DI_SEMPRE, normalizzaArea, tracciatoSala, tracciatoMuro, muroSala, puntiIngombro, aggiungiAngolo, type PuntoSala } from "../../salaForma";

export interface ContestoPiano {
  tr: (chiave: string) => string;
  dirty: () => void;
  renderAnteprima: () => void;
  rZonesBox: HTMLDivElement;
  slTotali: Map<string, number>;
  slMaxIns: Map<string, number>;
  slNomiZone: () => string[];
  slDimSeats: () => void;
}

/** Cio' che la pagina chiama dopo: l'avviso dei tavoli orfani lo accende il salvataggio. */
export interface Piano {
  mostraOrfani: (lista: unknown) => void;
}

export function avviaPianoSala({ tr, dirty, renderAnteprima, rZonesBox, slTotali, slMaxIns, slNomiZone, slDimSeats }: ContestoPiano): Piano {
    // ================= PLAN DE SALLE (tavoli per section) =================
    type Tavolo = { id: string; zone: string; name: string; seats: number; shape: string; rotation?: number; x: number; y: number; w: number; h: number };
    // Il database ha la #92 (pentagono e rotazione)? Lo dice il GET dei tavoli.
    let slForme92 = false;
    const slRuotaGradi = document.getElementById("sl-ruota-gradi") as HTMLSpanElement;
    const slFiltri = document.getElementById("sl-filtri") as HTMLDivElement;
    const slOverlay = document.getElementById("sl-overlay") as HTMLDivElement;
    const slTitle = document.getElementById("sl-title") as HTMLElement;
    const slCanvas = document.getElementById("sl-canvas") as HTMLDivElement;
    const slEdit = document.getElementById("sl-edit") as HTMLDivElement;
    const slNome = document.getElementById("sl-nome") as HTMLInputElement;
    const slPosti = document.getElementById("sl-posti") as HTMLInputElement;
    const slDel = document.getElementById("sl-del") as HTMLButtonElement;
    const slDup = document.getElementById("sl-dup") as HTMLButtonElement;
    const slMsg = document.getElementById("sl-msg") as HTMLSpanElement;
    const SL_TRASH = slDel.innerHTML;
    let slZona: string | null = null;          // null = "Liste"
    let slTavoli: Tavolo[] = [];
    let slSel: Tavolo | null = null;
    // Decor (piante / muri) — oggetti non-tavolo salvati per section
    // Un elemento del piano (elementiSala.ts): pianta, muro, scala, porta…
    type Decor = { id: string; type: string; color?: string; label?: string; rotation?: number; x: number; y: number; w: number; h: number };
    let slDecor: Decor[] = [];
    let slDecorSel: Decor | null = null;
    const slDecorEdit = document.getElementById("sl-decor-edit") as HTMLDivElement;
    const slDeW = document.getElementById("sl-de-w") as HTMLInputElement;
    const slDeH = document.getElementById("sl-de-h") as HTMLInputElement;
    const slDecorDel = document.getElementById("sl-decor-del") as HTMLButtonElement;
    const slDecorDup = document.getElementById("sl-decor-dup") as HTMLButtonElement;
    const slDecorLab = document.getElementById("sl-decor-lab") as HTMLElement;
    const slDeColors = document.getElementById("sl-de-colors") as HTMLDivElement;
    const SL_DECOR_TRASH = slDecorDel.innerHTML;
    const slDeLabel = document.getElementById("sl-de-label") as HTMLInputElement;
    const slDeGradi = document.getElementById("sl-de-gradi") as HTMLSpanElement;
    const slElBtn = document.getElementById("sl-el-btn") as HTMLButtonElement;
    const slElMenu = document.getElementById("sl-el-menu") as HTMLDivElement;
    const slEsc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    /** Il disegno di un elemento nel suo riquadro, girato; l'etichetta resta dritta. */
    const slDisegnoDecor = (d: Decor): string => {
      const { svg, defs } = disegnoElemento(d.type, d.w, d.h, coloreElemento(d));
      const giro = d.rotation ? ` style="transform:rotate(${d.rotation}deg)"` : "";
      const lab = d.label ? `<b class="sl-el-lab">${slEsc(d.label)}</b>` : "";
      return `<span class="sl-forma"${giro}><svg viewBox="0 0 ${d.w} ${d.h}" preserveAspectRatio="none" aria-hidden="true">${defs ? `<defs>${defs}</defs>` : ""}${svg}</svg></span>${lab}`;
    };
    const slDecorId = () => "d" + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);


    async function slCaricaTotali() {
      try {
        const res = await slFetch("/api/admin/tables");
        if (!res.ok) return;
        const j = await res.json();
        slTotali.clear();
        slMaxIns.clear();
        const postiId = new Map<string, number>();
        for (const t of (j.tables as { id?: string; zone?: string; seats?: number }[]) ?? []) {
          const z = String(t.zone ?? "").trim();
          const n = Math.floor(Number(t.seats)) || 0;
          if (!z || n <= 0) continue;
          postiId.set(String(t.id), n);
          slTotali.set(z, (slTotali.get(z) ?? 0) + n);
          slMaxIns.set(z, Math.max(slMaxIns.get(z) ?? 0, n));
        }
        const legami = (j.links ?? {}) as Record<string, string[][]>;
        for (const [z, gruppi] of Object.entries(legami)) {
          if (!Array.isArray(gruppi)) continue;
          for (const g of gruppi) {
            if (!Array.isArray(g)) continue;
            const somma = g.reduce((t, id) => t + (postiId.get(String(id)) ?? 0), 0);
            slMaxIns.set(z, Math.max(slMaxIns.get(z) ?? 0, somma));
          }
        }
        slRenderFiltri();
      } catch { /* pillole senza numero */ }
    }


    async function slFetch(url: string, init?: RequestInit): Promise<Response> {
      const { data: sf } = await supabaseBrowser.auth.getSession();
      return fetch(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${sf.session?.access_token ?? ""}`,
          "Content-Type": "application/json",
          ...((init?.headers as Record<string, string>) ?? {}),
        },
      });
    }

    /* ============================================================
       I TAVOLI RIMASTI SENZA SECTION

       ⚠️ Le sections stanno in `app_config`, i tavoli in una tabella, e
       niente tiene insieme le due cose: cancellare o RINOMINARE una
       section lascia i suoi tavoli agganciati a una zona che non esiste
       piu'. Il plan de salle non li mostra — chiede sempre una zona alla
       volta — quindi non c'e' nessun posto in cui ci si possa accorgere
       del problema. Si sono visti dall'altra parte, nel selettore del QR
       sul tavolo: ventuno quadrati per diciannove tavoli, due «T1», e
       chi toccava quello sbagliato mandava i piatti a un tavolo morto.

       ⚠️ L'avviso compare DOPO il salvataggio, non durante: il conto lo
       fa il server sulle sections appena scritte. Qui non si indovina
       niente, e soprattutto non si cancella niente da soli — il motore
       dice quanti sono, la mano resta al ristoratore.
       ============================================================ */
    const orfBox = document.getElementById("r-orfani") as HTMLDivElement;
    const orfLista = document.getElementById("r-orfani-lista") as HTMLParagraphElement;
    const orfDel = document.getElementById("r-orfani-del") as HTMLButtonElement;
    const orfMsg = document.getElementById("r-orfani-msg") as HTMLSpanElement;

    function mostraOrfani(lista: unknown): void {
      const righe = Array.isArray(lista) ? (lista as { zone?: unknown; tavoli?: unknown }[]) : [];
      orfMsg.textContent = "";
      orfLista.textContent = righe
        .map((o) => `${String(o.zone ?? "")} · ${Math.floor(Number(o.tavoli)) || 0} ${tr("set.res.orphansTables")}`)
        .join("    ");
      orfBox.hidden = righe.length === 0;
    }

    orfDel.addEventListener("click", async () => {
      orfDel.disabled = true;
      orfMsg.textContent = "";
      try {
        /* ⚠️ Nessun id nella richiesta: quali tavoli siano orfani lo
           ricalcola il server adesso. Una lista costruita qui sarebbe
           vecchia di quanto e' rimasta aperta la pagina. */
        const res = await slFetch("/api/admin/tables?orphans=1", {
          method: "POST",
          headers: { "X-Method-Override": "DELETE" },
        });
        if (!res.ok) { orfMsg.textContent = tr("set.gen.deleteErrDot"); return; }
        orfMsg.textContent = tr("set.res.orphansDone");
        orfLista.textContent = "";
        setTimeout(() => { orfBox.hidden = true; }, 1600);
      } catch {
        orfMsg.textContent = tr("common.netErr");
      } finally {
        orfDel.disabled = false;
      }
    });

    // Dimensioni (unità canvas 1000×600) da forma + posti
    function slMisura(shape: string, seats: number): { w: number; h: number } {
      if (shape === "rect") return { w: Math.min(240, 90 + seats * 12), h: 70 };
      const lato = Math.min(160, 70 + seats * 8);
      return { w: lato, h: lato };
    }

    function slRenderFiltri() {
      slDimSeats();
      const zone = slNomiZone();
      if (slZona && !zone.includes(slZona)) slChiudi();
      slFiltri.innerHTML = zone.length
        ? zone.map((z) => {
            const posti = slTotali.get(z);
            const extra = posti ? ` <span class="sl-pn">${posti} ${tr("res.placesShort")}</span>` : "";
            return `<button type="button" class="sl-pill" data-z="${z.replace(/"/g, "&quot;")}">${z}${extra}</button>`;
          }).join("")
        : `<span class="lab-hint">${tr("set.res.addZoneFirst")}</span>`;
    }
    function slApri(zona: string) {
      slZona = zona;
      slTitle.textContent = tr("set.res.floorPlan") + " — " + zona;
      slOverlay.hidden = false;
      void slCarica(zona);
    }
    function slChiudi() {
      // Chiusa a meta' modifica della sala: si salva com'e', come «Termina».
      if (slForma && slZona) { const forma = slForma; slForma = null; slFormaSel = null; void slSalvaArea(forma); }
      slZona = null;
      slSel = null;
      slOverlay.hidden = true;
      void slCaricaTotali().then(() => renderAnteprima()); // pillole + aperçu aggiornati
    }

    const slTot = document.getElementById("sl-tot") as HTMLSpanElement;
    const slAreaSvg = document.getElementById("sl-area-svg") as unknown as SVGElement;
    const slTavoliBox = document.getElementById("sl-tavoli") as HTMLDivElement;
    const slAreaBtn = document.getElementById("sl-area-btn") as HTMLButtonElement;
    const slAreaDel = document.getElementById("sl-area-del") as HTMLButtonElement;
    const SL_AREA_RESET = slAreaDel.innerHTML;
    const SL_AREA_TRASH = slAreaDel.querySelector("svg")?.outerHTML ?? "";
    let slArea: PuntoSala[] | null = null; // perimetro salvato (null = la sala di sempre, 1000×600)
    let slLinks: string[][] = [];         // gruppi di tavoli unibili
    let slLinksOk: string[][] = [];       // ultimo stato accettato dal server
    let slLinkMode = false;
    const slLinkSel = new Set<string>();
    const slLinkBtn = document.getElementById("sl-link-btn") as HTMLButtonElement;
    const slLinksBox = document.getElementById("sl-links") as HTMLDivElement;
    let slForma: PuntoSala[] | null = null; // la sala mentre la si modifica

    // ---- LA VISTA (1/11/2026) ----
    // La parte della tela che si vede: tutta la sala (con tavoli e decori)
    // ingrandita nello spazio che c'e', sempre con la forma del riquadro,
    // cosi' un'unita' e' larga quanto alta. Tavoli e decori sono <div> in
    // percentuale DELLA VISTA; muri e griglia stanno nell'SVG, col viewBox
    // uguale alla vista. Si ricalcola all'apertura, quando cambia la sala
    // e quando cambia la finestra — non mentre si trascina un tavolo, se
    // no la sala scapperebbe da sotto il dito.
    let slVista = { x: 0, y: 0, w: 1000, h: 600 };
    type Riquadro = { x: number; y: number; w: number; h: number };
    const slPct = (r: Riquadro): string =>
      `left:${((r.x - slVista.x) / slVista.w) * 100}%;top:${((r.y - slVista.y) / slVista.h) * 100}%;width:${(r.w / slVista.w) * 100}%;height:${(r.h / slVista.h) * 100}%`;
    const slMettiAPosto = (el: HTMLElement, r: Riquadro) => {
      el.style.left = ((r.x - slVista.x) / slVista.w) * 100 + "%";
      el.style.top = ((r.y - slVista.y) / slVista.h) * 100 + "%";
      el.style.width = (r.w / slVista.w) * 100 + "%";
      el.style.height = (r.h / slVista.h) * 100 + "%";
    };
    /** Pixel per unita'. */
    const slScala = (): number => slCanvas.clientWidth / slVista.w || 1;
    /** Il punto sotto il dito, in unita' della tela. */
    const slUnita = (ev: PointerEvent): [number, number] => {
      const rc = slCanvas.getBoundingClientRect();
      return [slVista.x + ((ev.clientX - rc.left) / rc.width) * slVista.w, slVista.y + ((ev.clientY - rc.top) / rc.height) * slVista.h];
    };
    /** Un riquadro tenuto dentro la tela e dentro quello che si vede. */
    const slEntro = (x: number, y: number, w: number, h: number): [number, number] => {
      const x0 = Math.max(TELA.x0, slVista.x), x1 = Math.min(TELA.x1, slVista.x + slVista.w);
      const y0 = Math.max(TELA.y0, slVista.y), y1 = Math.min(TELA.y1, slVista.y + slVista.h);
      return [Math.max(x0, Math.min(x, x1 - w)), Math.max(y0, Math.min(y, y1 - h))];
    };
    /** L'angolo in alto a sinistra della sala: i tavoli e i decori nuovi
     *  nascono da li', non da 0,0 (una sala puo' essere altrove). */
    const slOrigine = (): [number, number] => {
      const pts = slArea ?? SALA_DI_SEMPRE;
      return [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1]))];
    };
    /** La sala di una section nuova: un rettangolo con la forma dello
     *  spazio che c'e' (2/11/2026). Alto 600 su uno schermo largo, largo
     *  1000 su uno in piedi; prima era sempre 1000×600, con due strisce
     *  vuote ai lati. Le sale con tavoli ma senza perimetro restano 1000×600. */
    function slSalaNuova(): PuntoSala[] {
      const W = slCanvas.clientWidth, H = slCanvas.clientHeight;
      if (!W || !H) return SALA_DI_SEMPRE.map((q) => [...q] as PuntoSala);
      const m = 40; // il margine di `slAdatta`
      const giro = (v: number) => Math.round(v / 25) * 25;
      let w = 1000, h = 600;
      if (W / H >= w / h) w = giro(((h + 2 * m) * W) / H - 2 * m);
      else h = giro(((w + 2 * m) * H) / W - 2 * m);
      w = Math.min(w, TELA.x1);
      h = Math.min(h, TELA.y1);
      return [[0, 0], [w, 0], [w, h], [0, h]];
    }
    function slAdatta() {
      const W = slCanvas.clientWidth, H = slCanvas.clientHeight;
      if (!W || !H) return;
      const xs: number[] = [], ys: number[] = [];
      for (const [x, y] of puntiIngombro(slForma ?? slArea ?? SALA_DI_SEMPRE)) { xs.push(x); ys.push(y); }
      for (const q of [...slTavoli, ...slDecor]) { xs.push(q.x, q.x + q.w); ys.push(q.y, q.y + q.h); }
      // Mentre si modifica la sala, piu' aria attorno: e' li' che si tirano gli angoli.
      const m = slForma ? 160 : 40;
      let x = Math.min(...xs) - m, y = Math.min(...ys) - m;
      let w = Math.max(...xs) + m - x, h = Math.max(...ys) + m - y;
      if (w / h < W / H) { const nw = (h * W) / H; x -= (nw - w) / 2; w = nw; }
      else { const nh = (w * H) / W; y -= (nh - h) / 2; h = nh; }
      slVista = { x, y, w, h };
      slAreaSvg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    }

    // La stanza È la superficie quadrettata: fondo (tutta la vista) +
    // griglia ritagliata sulla forma della sala + bordo. Mentre la si
    // modifica, una griglia lieve anche fuori, per sapere dove si tira.
    const SL_DEFS = `<defs><pattern id="sl-griglia" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="rgba(150,140,132,0.4)" stroke-width="1" /></pattern><pattern id="sl-griglia-lieve" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="rgba(150,140,132,0.14)" stroke-width="1" /></pattern></defs>`;
    const slStanza = (punti: PuntoSala[], modifica: boolean): string => {
      const v = slVista, d = tracciatoSala(punti);
      return SL_DEFS +
        `<rect class="sl-r-base" x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" style="fill:var(--c-bg)" />` +
        (modifica ? `<rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="url(#sl-griglia-lieve)" />` : "") +
        `<path class="sl-r-grid" d="${d}" fill="url(#sl-griglia)" />` +
        `<path class="sl-r-bordo" d="${d}" fill="none" stroke="${modifica ? "var(--c-accent)" : "#e8e4de"}" stroke-width="${modifica ? 2 : 6}" stroke-linejoin="round" vector-effect="non-scaling-stroke"${modifica ? ' stroke-dasharray="8 5"' : ""} />`;
    };

    function slRenderArea() {
      if (slForma) { slRenderEdit(); return; } // in modifica: angoli, «+» e curve
      let svg = slStanza(slArea ?? SALA_DI_SEMPRE, false);
      // Linee tratteggiate tra i tavoli di ogni liaison
      const centro = (id: string): [number, number] | null => {
        const t = slTavoli.find((x) => x.id === id);
        return t ? [t.x + t.w / 2, t.y + t.h / 2] : null;
      };
      for (const gruppo of slLinks) {
        const pts = gruppo.map(centro).filter(Boolean) as [number, number][];
        for (let i = 1; i < pts.length; i++) {
          svg += `<line x1="${pts[i - 1][0]}" y1="${pts[i - 1][1]}" x2="${pts[i][0]}" y2="${pts[i][1]}" stroke-width="2.5" stroke-dasharray="4 5" opacity="0.75" vector-effect="non-scaling-stroke" style="stroke:var(--c-accent)" />`;
        }
      }
      slAreaSvg.innerHTML = svg;
    }

    function slRenderLinks() {
      slLinksBox.innerHTML = slLinks
        .map((gruppo, i) => {
          // La liaison è una CATENA (ordine dei click = ordine fisico della
          // fila): le combinazioni valide sono le sotto-catene CONTIGUE di
          // 2+ tavoli. Elenco OGNI combinazione possibile con i suoi posti.
          const fila = gruppo
            .map((id) => slTavoli.find((x) => x.id === id))
            .filter(Boolean) as Tavolo[];
          if (fila.length < 2) return "";
          const combos: { nomi: string; posti: number; len: number; start: number }[] = [];
          for (let da = 0; da < fila.length; da++) {
            let somma = 0;
            const nomi: string[] = [];
            for (let a = da; a < fila.length; a++) {
              somma += fila[a].seats || 0;
              nomi.push(esc(fila[a].name));
              if (a > da) combos.push({ nomi: nomi.join("+"), posti: somma, len: a - da + 1, start: da });
            }
          }
          combos.sort((x, y) => x.len - y.len || x.start - y.start);
          const testa = fila.map((t) => esc(t.name)).join(" + ");
          const righe = combos
            .map((c) => `<div class="sl-combo"><span class="sl-c-nomi">${c.nomi}</span><span class="sl-c-posti">${c.posti} ${tr("res.placesShort")}</span></div>`)
            .join("");
          return `<div class="sl-link-group"><div class="sl-lg-head"><span class="sl-lg-nomi">🔗 ${testa}</span><button type="button" data-i="${i}" aria-label="${tr("set.res.removeLink")}">×</button></div><div class="sl-lg-combos">${righe}</div></div>`;
        })
        .join("");
    }

    async function slSalvaLinks() {
      try {
        const res = await slFetch("/api/admin/tables", { method: "PUT", body: JSON.stringify({ zone: slZona, links: slLinks }) });
        if (res.ok) {
          slMsg.textContent = "";
          slLinksOk = slLinks.map((g) => [...g]);
        } else {
          // Il server spiega PERCHÉ ha rifiutato (es. troppi tavoli in una
          // combinazione): si mostra il suo messaggio e si annulla la
          // modifica, altrimenti a schermo resterebbe una combinazione che
          // in realtà non è stata salvata.
          const j = (await res.json().catch(() => null)) as { error?: string } | null;
          slMsg.textContent = j?.error || tr("set.res.linksSaveErr");
          slLinks = slLinksOk.map((g) => [...g]);
        }
      } catch {
        slMsg.textContent = tr("common.netErr");
        slLinks = slLinksOk.map((g) => [...g]);
      }
      slRenderLinks();
      slRenderArea();
    }

    function slAggiornaLinkBtn() {
      slLinkBtn.classList.toggle("attivo", slLinkMode);
      slLinkBtn.textContent = slLinkMode
        ? slLinkSel.size >= 2 ? `✓ ${tr("set.res.linkConfirm")} (${slLinkSel.size})` : `${tr("set.res.linkPrompt")} (${slLinkSel.size})`
        : "🔗 " + tr("set.res.linkTables");
    }

    slLinkBtn.addEventListener("click", () => {
      if (!slLinkMode) {
        slLinkMode = true;
        slLinkSel.clear();
        slSeleziona(null);
      } else {
        if (slLinkSel.size >= 2) {
          slLinks.push([...slLinkSel]);
          void slSalvaLinks();
        }
        slLinkMode = false;
        slLinkSel.clear();
        slRenderCanvas();
      }
      slAggiornaLinkBtn();
    });

    slLinksBox.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button[data-i]") as HTMLButtonElement | null;
      if (!b) return;
      if (!b.classList.contains("armato")) {
        b.classList.add("armato");
        b.textContent = tr("set.res.removeQ");
        setTimeout(() => { b.classList.remove("armato"); b.textContent = "×"; }, 4000);
        return;
      }
      slLinks.splice(Number(b.dataset.i), 1);
      void slSalvaLinks();
    });

    // ---- MODIFICA LA SALA: angoli, muri diagonali, muri curvi (1/11/2026) ----
    // Gli angoli si trascinano (griglia di 25; con Maiusc liberi), il «+»
    // a meta' di ogni muro aggiunge un angolo, e sul muro scelto un
    // pallino si tira per curvarlo. Le regole della forma: salaForma.ts.
    let slFormaSel: { tipo: "angolo" | "muro"; i: number } | null = null;
    const slFormaPop = document.getElementById("sl-forma-pop") as HTMLDivElement;
    const SL_GRIGLIA = 25;

    function slRenderEdit() {
      const p = slForma;
      if (!p) return;
      const k = 1 / slScala(); // un pixel, in unita': le maniglie restano grandi uguali
      let svg = slStanza(p, true);
      for (let i = 0; i < p.length; i++) {
        const scelto = slFormaSel?.tipo === "muro" && slFormaSel.i === i;
        svg += `<path class="sl-lato${scelto ? " sel" : ""}" data-muro="${i}" d="${tracciatoMuro(p, i)}" />`;
      }
      for (let i = 0; i < p.length; i++) {
        const m = muroSala(p, i);
        if (slFormaSel?.tipo === "muro" && slFormaSel.i === i) {
          svg += `<line class="sl-guida" x1="${m.mx - m.nx * 3000}" y1="${m.my - m.ny * 3000}" x2="${m.mx + m.nx * 3000}" y2="${m.my + m.ny * 3000}" />`;
          svg += `<circle class="sl-curva" data-curva="${i}" cx="${m.px}" cy="${m.py}" r="${9 * k}" />`;
        } else if (p.length < PUNTI_MAX) {
          svg += `<g class="sl-piu" data-piu="${i}"><circle cx="${m.px}" cy="${m.py}" r="${10 * k}" /><path d="M${m.px - 5 * k} ${m.py}H${m.px + 5 * k}M${m.px} ${m.py - 5 * k}V${m.py + 5 * k}" /></g>`;
        }
      }
      p.forEach((q, i) => {
        const scelto = slFormaSel?.tipo === "angolo" && slFormaSel.i === i;
        svg += `<circle class="sl-angolo${scelto ? " sel" : ""}" data-angolo="${i}" cx="${q[0]}" cy="${q[1]}" r="${10 * k}" />`;
      });
      slAreaSvg.innerHTML = svg;
      slFormaFumetto();
    }

    // Il fumetto dell'angolo (toglierlo) o del muro (angolo qui, raddrizza),
    // come quello del tavolo.
    function slFormaFumetto() {
      const sel = slFormaSel, p = slForma;
      const riga = slFormaPop.firstElementChild as HTMLElement;
      if (!sel || !p) { slFormaPop.style.display = "none"; return; }
      let x: number, y: number, html = "";
      if (sel.tipo === "angolo") {
        [x, y] = p[sel.i];
        html = `<button type="button" class="tm-ibtn del" data-fa="togli" aria-label="${tr("set.res.removeCorner")}" title="${tr("set.res.removeCorner")}"${p.length <= PUNTI_MIN ? " disabled" : ""}>${SL_AREA_TRASH}</button>`;
      } else {
        const m = muroSala(p, sel.i);
        x = m.px; y = m.py;
        if (p.length < PUNTI_MAX) html += `<button type="button" class="btn btn-sm sl-dup" data-fa="angolo">+ ${tr("set.res.addCorner")}</button>`;
        if (m.s) html += `<button type="button" class="btn btn-sm sl-dup" data-fa="dritto">${tr("set.res.straighten")}</button>`;
      }
      riga.innerHTML = html;
      slFormaPop.style.display = html ? "" : "none";
      if (!html) return;
      const rc = slCanvas.getBoundingClientRect();
      const sx = rc.left + ((x - slVista.x) / slVista.w) * rc.width;
      const sy = rc.top + ((y - slVista.y) / slVista.h) * rc.height;
      const pw = slFormaPop.offsetWidth || 160, ph = slFormaPop.offsetHeight || 44;
      let left = sx - pw / 2, top = sy + 18;
      left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
      if (top + ph > window.innerHeight - 8) top = Math.max(8, sy - ph - 18);
      slFormaPop.style.left = left + "px";
      slFormaPop.style.top = top + "px";
    }
    slFormaPop.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-fa]");
      if (!b || !slForma || !slFormaSel) return;
      const i = slFormaSel.i;
      if (b.dataset.fa === "togli" && slForma.length > PUNTI_MIN) {
        slForma.splice(i, 1);
        slFormaSel = null;
      } else if (b.dataset.fa === "angolo") {
        const r = aggiungiAngolo(slForma, i);
        if (r.nuovo >= 0) { slForma = r.punti; slFormaSel = { tipo: "angolo", i: r.nuovo }; }
      } else if (b.dataset.fa === "dritto") {
        const q = slForma[i];
        slForma[i] = [q[0], q[1]];
      }
      slAdatta();
      slRenderCanvas();
    });

    function slAggiornaAreaBtn() {
      if (slForma) slAreaBtn.classList.remove("salvata");
      const salvata = slAreaBtn.classList.contains("salvata");
      slAreaBtn.classList.toggle("attivo", !!slForma);
      slAreaBtn.textContent = salvata ? tr("common.saved") : slForma ? "✓ " + tr("common.save") : slArea ? "✎ " + tr("set.res.editRoom") : "✎ " + tr("set.res.drawRoom");
      // «Reset» c'e' solo mentre si modifica la sala.
      slAreaDel.style.display = slForma ? "" : "none";
      if (!slForma) { slAreaDel.classList.remove("confirm"); slAreaDel.innerHTML = SL_AREA_RESET; }
      slCanvas.classList.toggle("disegno", !!slForma);
      if (!slForma) slFormaPop.style.display = "none";
      // Come si usa, in fondo, finche' si modifica.
      if (slForma) slMsg.textContent = tr("set.res.roomHint");
      else if (slMsg.textContent === tr("set.res.roomHint")) slMsg.textContent = "";
    }

    /** `conferma`: il bottone diventa verde «Salvato» per un attimo (dopo
     *  «Salva»; non quando la sala nuova si salva da sola). */
    async function slSalvaArea(area: PuntoSala[] | null, conferma = false) {
      const prima = slArea;
      slArea = area ? normalizzaArea(area) : null; // subito, senza aspettare la rete
      let ok = false;
      try {
        const res = await slFetch("/api/admin/tables", { method: "PUT", body: JSON.stringify({ zone: slZona, area: slArea }) });
        if (!res.ok) { slArea = prima; slMsg.textContent = tr("set.res.roomSaveErr"); }
        else ok = true;
      } catch { slArea = prima; slMsg.textContent = tr("common.netErr"); }
      if (ok && conferma && !slForma) {
        slAreaBtn.classList.add("salvata");
        setTimeout(() => { slAreaBtn.classList.remove("salvata"); slAggiornaAreaBtn(); }, 1600);
      }
      slAggiornaAreaBtn();
      slAdatta();
      slRenderCanvas();
    }

    slAreaBtn.addEventListener("click", () => {
      if (!slForma) {
        slForma = (slArea ?? SALA_DI_SEMPRE).map((q) => [...q] as PuntoSala);
        slFormaSel = null;
        slSeleziona(null);
        slAggiornaAreaBtn();
        slAdatta();
        slRenderCanvas();
      } else {
        const forma = slForma;
        slForma = null;
        slFormaSel = null;
        void slSalvaArea(forma, true);
      }
    });

    // Angoli, «+», muri e curve: un solo ascoltatore sull'SVG.
    slAreaSvg.addEventListener("pointerdown", (e) => {
      if (!slForma) return;
      const bersaglio = e.target as Element;
      const angolo = bersaglio.closest("[data-angolo]");
      const curva = bersaglio.closest("[data-curva]");
      const piu = bersaglio.closest("[data-piu]");
      const muro = bersaglio.closest("[data-muro]");
      if (!angolo && !curva && !piu && !muro) return;
      e.preventDefault();
      e.stopPropagation();
      if (piu) {
        const r = aggiungiAngolo(slForma, Number(piu.getAttribute("data-piu")));
        if (r.nuovo >= 0) { slForma = r.punti; slFormaSel = { tipo: "angolo", i: r.nuovo }; }
        slRenderEdit();
        return;
      }
      if (muro) {
        slFormaSel = { tipo: "muro", i: Number(muro.getAttribute("data-muro")) };
        slRenderEdit();
        return;
      }
      const suAngolo = !!angolo;
      const i = Number(suAngolo ? angolo!.getAttribute("data-angolo") : curva!.getAttribute("data-curva"));
      slFormaSel = { tipo: suAngolo ? "angolo" : "muro", i };
      slRenderEdit();
      const onMove = (ev: PointerEvent) => {
        const forma = slForma;
        if (!forma) return;
        const [ux, uy] = slUnita(ev);
        const q = forma[i];
        if (suAngolo) {
          let x = ux, y = uy;
          if (!ev.shiftKey) { x = Math.round(x / SL_GRIGLIA) * SL_GRIGLIA; y = Math.round(y / SL_GRIGLIA) * SL_GRIGLIA; }
          [x, y] = slEntro(x, y, 0, 0);
          x = Math.round(x); y = Math.round(y);
          forma[i] = q[2] ? [x, y, q[2]] : [x, y];
        } else {
          const m = muroSala(forma, i);
          const lung = Math.hypot(m.bx - m.ax, m.by - m.ay);
          let s = (ux - m.mx) * m.nx + (uy - m.my) * m.ny;
          if (!ev.shiftKey) s = Math.round(s / 10) * 10;
          if (Math.abs(s) < 8) s = 0;
          s = Math.round(Math.max(-lung, Math.min(lung, s)));
          forma[i] = s ? [q[0], q[1], s] : [q[0], q[1]];
        }
        slRenderEdit();
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        slAdatta(); // la sala e' cambiata: si rifa' la vista, con l'aria per tirare ancora
        slRenderCanvas();
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp, { once: true });
    });

    // RESET (2/11/2026): mentre si modifica la sala, la riporta a un
    // rettangolo semplice — quello di una sala nuova se e' vuota, il
    // 1000×600 di sempre se ha gia' tavoli o decori. Due tocchi, come gli
    // altri gesti che cancellano; si salva con «Termina», come il resto.
    slAreaDel.addEventListener("click", () => {
      if (!slForma) return;
      if (!slAreaDel.classList.contains("confirm")) {
        slAreaDel.classList.add("confirm");
        slAreaDel.textContent = tr("set.res.resetRoomQ");
        setTimeout(() => {
          if (slAreaDel.classList.contains("confirm")) {
            slAreaDel.classList.remove("confirm");
            slAreaDel.innerHTML = SL_AREA_RESET;
          }
        }, 4000);
        return;
      }
      slAreaDel.classList.remove("confirm");
      slAreaDel.innerHTML = SL_AREA_RESET;
      slForma = !slTavoli.length && !slDecor.length ? slSalaNuova() : SALA_DI_SEMPRE.map((q) => [...q] as PuntoSala);
      slFormaSel = null;
      slAdatta();
      slRenderCanvas();
    });
    function slAggiornaTot() {
      if (!slZona) { slTot.textContent = ""; return; }
      const posti = slTavoli.reduce((t, x) => t + (x.seats || 0), 0);
      slTot.textContent = `${slTavoli.length} ${slTavoli.length === 1 ? tr("set.res.tableSg") : tr("set.res.tablePl")} · ${posti} ${posti === 1 ? tr("set.res.placeSg") : tr("set.res.placePl")}`;
    }

    const SL_PENTAGONO = PENTAGONO.map(([u, v]) => `${u * 100},${v * 100}`).join(" ");
    function slRenderCanvas() {
      slAggiornaTot();
      slRenderLinks();
      slRenderArea();
      slTavoliBox.innerHTML = slTavoli
        .map((t) => {
          const isSel = !!slSel && slSel.id === t.id;
          const sel = isSel || slLinkSel.has(t.id) ? " sel" : "";
          const handles = isSel ? `<span class="sl-th" data-h="nw"></span><span class="sl-th" data-h="ne"></span><span class="sl-th" data-h="sw"></span><span class="sl-th" data-h="se"></span>` : "";
          const giro = t.rotation ? ` style="transform:rotate(${t.rotation}deg)"` : "";
          const pentagono = t.shape === "pentagon" ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="${SL_PENTAGONO}" /></svg>` : "";
          return `<div class="sl-table ${t.shape}${sel}" data-id="${t.id}" style="${slPct(t)}"><span class="sl-forma"${giro}>${pentagono}</span><b>${t.name.replace(/</g, "&lt;")}</b><i>${t.seats} ${tr("res.placesShort")}</i>${handles}</div>`;
        })
        .join("") +
        slDecor
          .map((d) => {
            const isSelD = !!slDecorSel && slDecorSel.id === d.id;
            const sel = isSelD ? " sel" : "";
            const handles = isSelD ? `<span class="sl-th" data-h="nw"></span><span class="sl-th" data-h="ne"></span><span class="sl-th" data-h="sw"></span><span class="sl-th" data-h="se"></span>` : "";
            return `<div class="sl-decor ${d.type}${sel}" data-did="${d.id}" style="${slPct(d)}">${slDisegnoDecor(d)}${handles}</div>`;
          })
          .join("");
    }

    // Posiziona un popover (edit tavolo / decor) flottante sotto l'elemento cliccato
    function slFloatEdit(pop: HTMLElement, sel: string) {
      const el = slTavoliBox.querySelector(sel) as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const pw = pop.offsetWidth || 260, ph = pop.offsetHeight || 48;
      let left = r.left + r.width / 2 - pw / 2;
      let top = r.bottom + 10;
      left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
      if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 10);
      pop.style.left = left + "px";
      pop.style.top = top + "px";
    }
    async function slSalvaDecor() {
      if (!slZona) return;
      try {
        const res = await slFetch("/api/admin/tables", { method: "PUT", body: JSON.stringify({ zone: slZona, decor: slDecor }) });
        if (!res.ok) slMsg.textContent = tr("set.gen.saveErrDot");
      } catch { slMsg.textContent = tr("common.netErr"); }
    }
    function slDecorSelezionato(d: Decor | null) {
      slSel = null; slEdit.style.display = "none";
      slDecorSel = d;
      slDecorEdit.style.display = d ? "" : "none";
      if (d) {
        slDeW.value = String(d.w); slDeH.value = String(d.h);
        slDecorLab.textContent = tr(`set.res.el.${d.type}`);
        slDeLabel.value = d.label ?? "";
        slDeGradi.textContent = `${d.rotation ?? 0}°`;
        // la pianta di prima e' «brown» (il vecchio ripiego): e' la naturale
        const cc = coloreElemento(d) === null ? "natural" : d.color;
        slDeColors.querySelectorAll<HTMLElement>(".sl-de-color").forEach((b) => b.classList.toggle("is-on", b.dataset.color === cc));
      }
      slDecorEdit.classList.toggle("is-plant", !!d && d.type === "plant");
      slRenderCanvas();
      if (d) slFloatEdit(slDecorEdit, `[data-did="${d.id}"]`);
    }
    function slSeleziona(t: Tavolo | null) {
      slSel = t;
      slDecorSel = null;
      slDecorEdit.style.display = "none";
      slEdit.style.display = t ? "" : "none";
      if (t) {
        slNome.value = t.name;
        slPosti.value = String(t.seats);
        document.querySelectorAll<HTMLElement>(".sl-sh[data-sh]").forEach((b) => b.classList.toggle("is-on", b.dataset.sh === t.shape));
        // Pentagono e rotazione solo col database pronto (#92).
        document.querySelectorAll<HTMLElement>("#sl-edit .sl-92").forEach((b) => { b.hidden = !slForme92; });
        slRuotaGradi.textContent = `${t.rotation ?? 0}°`;
      }
      slRenderCanvas();
      if (t) slFloatEdit(slEdit, `[data-id="${t.id}"]`);
    }

    async function slCarica(zona: string) {
      slMsg.textContent = tr("sup.loading");
      try {
        const res = await slFetch("/api/admin/tables?zone=" + encodeURIComponent(zona));
        const j = await res.json();
        if (!res.ok) throw new Error();
        slTavoli = (j.tables as Tavolo[]) ?? [];
        slForme92 = j.forme_92 === true;
        slArea = normalizzaArea(j.area);
        slLinks = Array.isArray(j.links) ? (j.links as string[][]) : [];
        slLinksOk = slLinks.map((g) => [...g]);
        slDecor = Array.isArray(j.decor) ? (j.decor as Decor[]) : [];
        slDecorSel = null;
        slDecorEdit.style.display = "none";
        slLinkMode = false;
        slLinkSel.clear();
        slAggiornaLinkBtn();
        slRenderLinks();
        slForma = null;
        slFormaSel = null;
        slAggiornaAreaBtn();
        slRenderArea();
        slMsg.textContent = slTavoli.length ? "" : tr("set.res.noTable");
        // Una sala NUOVA (niente perimetro, niente tavoli, niente decori)
        // prende la forma dello spazio, e la si salva subito: il palmare
        // deve vedere la stessa sala che vede il ristoratore.
        if (!slArea && !slTavoli.length && !slDecor.length) void slSalvaArea(slSalaNuova());
      } catch {
        slTavoli = [];
        slMsg.textContent = tr("set.res.loadErrMigration");
      }
      slAdatta();
      slSeleziona(null);
    }
    // La finestra cambia (o la modale si apre): si rifa' la vista.
    new ResizeObserver(() => {
      if (!slZona) return;
      slAdatta();
      slRenderCanvas();
      if (slSel) slFloatEdit(slEdit, `[data-id="${slSel.id}"]`);
    }).observe(slCanvas);

    slFiltri.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest(".sl-pill") as HTMLElement | null;
      if (b?.dataset.z) slApri(b.dataset.z);
    });
    // Chiusura: le ancore del guscio condiviso (sfondo, ×, Chiudi).
    slOverlay.querySelectorAll("[data-md-close]").forEach((el) => el.addEventListener("click", () => slChiudi()));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !slOverlay.hidden) slChiudi(); });

    // Aggiunta tavolo
    document.querySelectorAll<HTMLButtonElement>(".sl-add:not(.sl-decor-add)").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!slZona) return;
        const shape = btn.dataset.sh ?? "square";
        const mis = slMisura(shape, 4);
        // ⚠️ Nome e posto si CERCANO, non si contano: vedi `slNomeLibero`
        // e `slPostoLibero`. Col conteggio, cancellare un tavolo in mezzo
        // faceva nascere il successivo con un nome gia' usato e sopra un
        // tavolo esistente.
        const riga = {
          zone: slZona,
          name: slNomeLibero("T"),
          seats: 4,
          shape,
          ...slPostoLibero(mis.w, mis.h),
          ...mis,
        };
        try {
          const res = await slFetch("/api/admin/tables", { method: "POST", body: JSON.stringify(riga) });
          const j = await res.json();
          if (!res.ok) { slMsg.textContent = j.error ?? tr("set.gen.createErr"); return; }
          slTavoli.push(j.table as Tavolo);
          slMsg.textContent = "";
          slSeleziona(j.table as Tavolo);
        } catch { slMsg.textContent = tr("common.netErr"); }
      });
    });

    // «+ Elemento»: il menu dei tipi, accanto al bottone.
    const slElChiudi = () => { slElMenu.hidden = true; slElBtn.setAttribute("aria-expanded", "false"); };
    slElBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!slElMenu.hidden) { slElChiudi(); return; }
      slElMenu.hidden = false;
      slElBtn.setAttribute("aria-expanded", "true");
      const r = slElBtn.getBoundingClientRect();
      const mw = slElMenu.offsetWidth, mh = slElMenu.offsetHeight;
      let left = r.right + 10, top = r.top;
      if (left + mw > window.innerWidth - 8) { left = Math.max(8, r.left); top = r.bottom + 8; }
      top = Math.max(8, Math.min(top, window.innerHeight - mh - 8));
      slElMenu.style.left = left + "px";
      slElMenu.style.top = top + "px";
    });
    document.addEventListener("click", (e) => { if (!slElMenu.hidden && !slElMenu.contains(e.target as Node)) slElChiudi(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") slElChiudi(); });
    slElMenu.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-tipo]");
      const tipo = b ? tipoElemento(b.dataset.tipo ?? "") : undefined;
      if (!tipo || !slZona) return;
      slElChiudi();
      const n = slDecor.length;
      const [ox, oy] = slOrigine();
      const d: Decor = { id: slDecorId(), type: tipo.k, color: tipo.colore, label: "", rotation: 0,
        x: ox + Math.min(1000 - tipo.w, 80 + (n % 6) * 40), y: oy + Math.min(600 - tipo.h, 80 + (n % 6) * 30), w: tipo.w, h: tipo.h };
      slDecor.push(d);
      slDecorSelezionato(d);
      slDeLabel.focus();
      void slSalvaDecor();
    });
    // L'etichetta: si vede mentre si scrive, si salva quando si esce dal campo.
    slDeLabel.addEventListener("input", () => {
      if (!slDecorSel) return;
      slDecorSel.label = slDeLabel.value.slice(0, ETICHETTA_MAX);
      slRenderCanvas();
    });
    slDeLabel.addEventListener("change", () => { if (slDecorSel) void slSalvaDecor(); });
    // Girare l'elemento: 15° a ogni tocco, come i tavoli.
    document.getElementById("sl-de-ruota")?.addEventListener("click", () => {
      if (!slDecorSel) return;
      slDecorSel.rotation = normalizzaRotazione((slDecorSel.rotation ?? 0) + PASSO_ROTAZIONE);
      slDeGradi.textContent = `${slDecorSel.rotation}°`;
      slRenderCanvas();
      slFloatEdit(slDecorEdit, `[data-did="${slDecorSel.id}"]`);
      void slSalvaDecor();
    });
    slDeColors.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest(".sl-de-color") as HTMLElement | null;
      if (!b || !slDecorSel) return;
      slDecorSel.color = b.dataset.color || "white";
      slDeColors.querySelectorAll<HTMLElement>(".sl-de-color").forEach((x) => x.classList.toggle("is-on", x === b));
      slRenderCanvas();
      slFloatEdit(slDecorEdit, `[data-did="${slDecorSel.id}"]`);
      void slSalvaDecor();
    });
    slDeW.addEventListener("change", () => {
      if (!slDecorSel) return;
      let w = Math.round((Number(slDeW.value) || 40) / 10) * 10;
      w = Math.min(TELA.x1 - slDecorSel.x, Math.max(20, w));
      slDeW.value = String(w); slDecorSel.w = w; slRenderCanvas(); void slSalvaDecor();
    });
    slDeH.addEventListener("change", () => {
      if (!slDecorSel) return;
      let h = Math.round((Number(slDeH.value) || 40) / 10) * 10;
      h = Math.min(TELA.y1 - slDecorSel.y, Math.max(10, h));
      slDeH.value = String(h); slDecorSel.h = h; slRenderCanvas(); void slSalvaDecor();
    });
    slDecorDel.addEventListener("click", () => {
      if (!slDecorSel) return;
      if (!slDecorDel.classList.contains("confirm")) {
        slDecorDel.classList.add("confirm"); slDecorDel.textContent = tr("home.deleteQ");
        setTimeout(() => { slDecorDel.classList.remove("confirm"); slDecorDel.innerHTML = SL_DECOR_TRASH; }, 4000);
        return;
      }
      slDecorDel.classList.remove("confirm"); slDecorDel.innerHTML = SL_DECOR_TRASH;
      slDecor = slDecor.filter((x) => x.id !== slDecorSel!.id);
      slDecorSelezionato(null);
      void slSalvaDecor();
    });
    /**
     * IL PRIMO POSTO LIBERO DELLA GRIGLIA — non la casella numero N.
     *
     * ⚠️ Qui si usava `slTavoli.length`: il CONTEGGIO dei tavoli come
     * numero di casella. Finche' si aggiunge e basta funziona; basta
     * cancellarne uno in mezzo e il conto torna indietro, cosi' il tavolo
     * dopo nasce esattamente SOPRA uno che c'e' gia'. Due riquadri
     * sovrapposti non danno nessun errore — si vedono, e solo se qualcuno
     * apre quella sala.
     *
     * Si cercano le caselle una per una e si prende la prima che non ha
     * niente addosso. Se sono tutte prese (venti tavoli), si torna in
     * fondo: meglio un tavolo da spostare che un tavolo che non nasce.
     */
    function slPostoLibero(w: number, h: number): { x: number; y: number } {
      const [ox, oy] = slOrigine();
      const occupato = (x: number, y: number) =>
        slTavoli.some((t) => Math.abs(t.x - x) < 40 && Math.abs(t.y - y) < 40);
      for (let i = 0; i < 20; i++) {
        const x = ox + Math.min(1000 - w, 40 + (i % 5) * 180);
        const y = oy + Math.min(600 - h, 40 + Math.floor(i / 5) * 150);
        if (!occupato(x, y)) return { x, y };
      }
      return { x: ox + Math.min(1000 - w, 40), y: oy + Math.min(600 - h, 490) };
    }

    /**
     * IL PRIMO NOME LIBERO col prefisso dato.
     *
     * ⚠️ Stessa storia del posto: il nome era «T» + il conteggio. In una
     * sala con T1…T6, cancellato il T3, il tavolo dopo si chiamava di
     * nuovo T6 — due tavoli con lo stesso nome, in una lista dove il nome
     * e' l'unica cosa che li distingue a colpo d'occhio, e dove le
     * combinazioni («T6+T5») si leggono per nome.
     */
    function slNomeLibero(prefix: string): string {
      const presi = new Set(slTavoli.map((t) => t.name));
      for (let n = 1; n < 999; n++) {
        const cand = (prefix + n).slice(0, 12);
        if (!presi.has(cand)) return cand;
      }
      return prefix + "1";
    }

    function slNomeIncrement(name: string): string {
      const m = name.match(/^(.*?)(\d+)$/);
      const prefix = m ? m[1] : name;
      let n = m ? parseInt(m[2], 10) : 1;
      const names = new Set(slTavoli.map((t) => t.name));
      let cand = "";
      do { n++; cand = (prefix + n).slice(0, 12); } while (names.has(cand) && n < 999);
      return cand;
    }
    slDup.addEventListener("click", async () => {
      if (!slSel || !slZona) return;
      const src = slSel;
      const riga = { zone: slZona, name: slNomeIncrement(src.name), seats: src.seats, shape: src.shape,
        x: Math.min(TELA.x1 - src.w, src.x + 30), y: Math.min(TELA.y1 - src.h, src.y + 30), w: src.w, h: src.h };
      try {
        const res = await slFetch("/api/admin/tables", { method: "POST", body: JSON.stringify(riga) });
        const j = await res.json();
        if (!res.ok) { slMsg.textContent = j.error ?? tr("set.gen.createErr"); return; }
        slTavoli.push(j.table as Tavolo);
        slMsg.textContent = "";
        slSeleziona(j.table as Tavolo);
      } catch { slMsg.textContent = tr("common.netErr"); }
    });
    slDecorDup.addEventListener("click", () => {
      if (!slDecorSel || !slZona) return;
      const src = slDecorSel;
      const d: Decor = { id: slDecorId(), type: src.type, color: src.color, label: src.label, rotation: src.rotation,
        x: Math.min(TELA.x1 - src.w, src.x + 30), y: Math.min(TELA.y1 - src.h, src.y + 30), w: src.w, h: src.h };
      slDecor.push(d);
      slDecorSelezionato(d);
      void slSalvaDecor();
    });
    async function slPatch(t: Tavolo, campi: Partial<Tavolo>) {
      Object.assign(t, campi);
      slRenderCanvas();
      try {
        const res = await slFetch("/api/admin/tables", { method: "PATCH", body: JSON.stringify({ id: t.id, ...campi }) });
        if (!res.ok) slMsg.textContent = tr("set.gen.saveErrDot");
      } catch { slMsg.textContent = tr("common.netErr"); }
    }

    // Drag con snap (20 unità) + click per selezionare
    slCanvas.addEventListener("pointerdown", (e) => {
      // In modifica della sala si usano solo angoli e muri: un tocco nel
      // vuoto toglie la scelta.
      if (slForma) { if (slFormaSel) { slFormaSel = null; slRenderEdit(); } return; }
      // Handle di ridimensionamento del tavolo selezionato
      const elH = (e.target as HTMLElement).closest(".sl-th") as HTMLElement | null;
      if (elH && slSel) {
        e.preventDefault();
        const t = slSel;
        const dir = elH.dataset.h || "se";
        const elT = elH.closest(".sl-table") as HTMLElement | null;
        const scala = slScala();
        const sx = e.clientX, sy = e.clientY, ox = t.x, oy = t.y, ow = t.w, oh = t.h;
        elH.setPointerCapture(e.pointerId);
        const onMove = (ev: PointerEvent) => {
          const dx = (ev.clientX - sx) / scala, dy = (ev.clientY - sy) / scala;
          let w = ow, h = oh;
          if (dir.includes("e")) w = ow + dx;
          if (dir.includes("s")) h = oh + dy;
          if (dir.includes("w")) w = ow - dx;
          if (dir.includes("n")) h = oh - dy;
          w = Math.max(40, Math.min(600, w));
          h = Math.max(40, Math.min(500, h));
          let x = dir.includes("w") ? ox + ow - w : ox;
          let y = dir.includes("n") ? oy + oh - h : oy;
          x = Math.max(TELA.x0, Math.min(x, TELA.x1 - w));
          y = Math.max(TELA.y0, Math.min(y, TELA.y1 - h));
          w = Math.min(w, TELA.x1 - x); h = Math.min(h, TELA.y1 - y);
          t.x = Math.round(x); t.y = Math.round(y); t.w = Math.round(w); t.h = Math.round(h);
          if (elT) slMettiAPosto(elT, t);
          slFloatEdit(slEdit, `[data-id="${t.id}"]`);
        };
        const onUp = (ev: PointerEvent) => {
          elH.releasePointerCapture(ev.pointerId);
          elH.removeEventListener("pointermove", onMove);
          elH.removeEventListener("pointerup", onUp);
          void slPatch(t, { x: t.x, y: t.y, w: t.w, h: t.h });
        };
        elH.addEventListener("pointermove", onMove);
        elH.addEventListener("pointerup", onUp);
        return;
      }
      // Handle di resize per un decor (pianta/muro) selezionato
      if (elH && slDecorSel) {
        e.preventDefault();
        const d = slDecorSel;
        const dir = elH.dataset.h || "se";
        const elD = elH.closest(".sl-decor") as HTMLElement | null;
        const scala = slScala();
        const sx = e.clientX, sy = e.clientY, ox = d.x, oy = d.y, ow = d.w, oh = d.h;
        elH.setPointerCapture(e.pointerId);
        const onMove = (ev: PointerEvent) => {
          const dx = (ev.clientX - sx) / scala, dy = (ev.clientY - sy) / scala;
          let w = ow, h = oh;
          if (dir.includes("e")) w = ow + dx;
          if (dir.includes("s")) h = oh + dy;
          if (dir.includes("w")) w = ow - dx;
          if (dir.includes("n")) h = oh - dy;
          w = Math.max(20, Math.min(1000, w));
          h = Math.max(20, Math.min(600, h));
          let x = dir.includes("w") ? ox + ow - w : ox;
          let y = dir.includes("n") ? oy + oh - h : oy;
          x = Math.max(TELA.x0, Math.min(x, TELA.x1 - w));
          y = Math.max(TELA.y0, Math.min(y, TELA.y1 - h));
          w = Math.min(w, TELA.x1 - x); h = Math.min(h, TELA.y1 - y);
          d.x = Math.round(x); d.y = Math.round(y); d.w = Math.round(w); d.h = Math.round(h);
          if (elD) slMettiAPosto(elD, d);
          slDeW.value = String(d.w); slDeH.value = String(d.h);
          slFloatEdit(slDecorEdit, `[data-did="${d.id}"]`);
        };
        const onUp = (ev: PointerEvent) => {
          elH.releasePointerCapture(ev.pointerId);
          elH.removeEventListener("pointermove", onMove);
          elH.removeEventListener("pointerup", onUp);
          void slSalvaDecor();
        };
        elH.addEventListener("pointermove", onMove);
        elH.addEventListener("pointerup", onUp);
        return;
      }
      const el = (e.target as HTMLElement).closest(".sl-table") as HTMLElement | null;
      // Modalità liaison: click = seleziona/deseleziona il tavolo
      if (slLinkMode) {
        if (el?.dataset.id) {
          if (slLinkSel.has(el.dataset.id)) slLinkSel.delete(el.dataset.id);
          else slLinkSel.add(el.dataset.id);
          slRenderCanvas();
          slAggiornaLinkBtn();
        }
        return;
      }
      // Decor (piante/muri): drag + selezione
      const elDec = (e.target as HTMLElement).closest(".sl-decor") as HTMLElement | null;
      if (elDec?.dataset.did) {
        e.preventDefault();
        const d = slDecor.find((x) => x.id === elDec.dataset.did);
        if (!d) return;
        const scala = slScala();
        const sx = e.clientX, sy = e.clientY, ox = d.x, oy = d.y;
        let mosso = false;
        elDec.setPointerCapture(e.pointerId);
        const onMove = (ev: PointerEvent) => {
          const dx = (ev.clientX - sx) / scala, dy = (ev.clientY - sy) / scala;
          if (Math.abs(dx) + Math.abs(dy) > 6) mosso = true;
          if (!mosso) return;
          const [ex, ey] = slEntro(ox + dx, oy + dy, d.w, d.h);
          d.x = Math.round(ex / 20) * 20; d.y = Math.round(ey / 20) * 20;
          slMettiAPosto(elDec, d);
          if (slDecorSel && slDecorSel.id === d.id) slFloatEdit(slDecorEdit, `[data-did="${d.id}"]`);
        };
        const onUp = (ev: PointerEvent) => {
          elDec.releasePointerCapture(ev.pointerId);
          elDec.removeEventListener("pointermove", onMove);
          elDec.removeEventListener("pointerup", onUp);
          if (mosso) void slSalvaDecor(); else slDecorSelezionato(d);
        };
        elDec.addEventListener("pointermove", onMove);
        elDec.addEventListener("pointerup", onUp);
        return;
      }
      if (!el) { slSeleziona(null); return; }
      e.preventDefault();
      const t = slTavoli.find((x) => x.id === el.dataset.id);
      if (!t) return;
      const scala = slScala();
      const sx = e.clientX, sy = e.clientY, ox = t.x, oy = t.y;
      let mosso = false;
      el.setPointerCapture(e.pointerId);
      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - sx) / scala, dy = (ev.clientY - sy) / scala;
        if (Math.abs(dx) + Math.abs(dy) > 6) mosso = true;
        if (!mosso) return;
        const [ex, ey] = slEntro(ox + dx, oy + dy, t.w, t.h);
        t.x = Math.round(ex / 20) * 20; t.y = Math.round(ey / 20) * 20;
        slMettiAPosto(el, t);
        if (slSel && slSel.id === t.id) slFloatEdit(slEdit, `[data-id="${t.id}"]`);
      };
      const onUp = (ev: PointerEvent) => {
        el.releasePointerCapture(ev.pointerId);
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerup", onUp);
        if (mosso) void slPatch(t, { x: t.x, y: t.y });
        else slSeleziona(t);
      };
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", onUp);
    });

    // Pannello di modifica
    slNome.addEventListener("change", () => { if (slSel && slNome.value.trim()) void slPatch(slSel, { name: slNome.value.trim() }); });
    slPosti.addEventListener("change", () => {
      if (!slSel) return;
      const seats = Math.min(30, Math.max(1, Math.floor(Number(slPosti.value)) || 1));
      slPosti.value = String(seats);
      void slPatch(slSel, { seats });
    });
    document.querySelectorAll<HTMLButtonElement>(".sl-sh[data-sh]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!slSel) return;
        const shape = b.dataset.sh ?? "square";
        document.querySelectorAll<HTMLElement>(".sl-sh[data-sh]").forEach((x) => x.classList.toggle("is-on", x === b));
        void slPatch(slSel, { shape });
      });
    });
    // Girare il tavolo: 15° a ogni tocco, in senso orario (#92).
    document.getElementById("sl-ruota")?.addEventListener("click", () => {
      if (!slSel) return;
      const rotation = normalizzaRotazione((slSel.rotation ?? 0) + PASSO_ROTAZIONE);
      slRuotaGradi.textContent = `${rotation}°`;
      void slPatch(slSel, { rotation });
    });
    slDel.addEventListener("click", async () => {
      if (!slSel) return;
      if (!slDel.classList.contains("confirm")) {
        slDel.classList.add("confirm");
        slDel.textContent = tr("home.deleteQ");
        setTimeout(() => { slDel.classList.remove("confirm"); slDel.innerHTML = SL_TRASH; }, 4000);
        return;
      }
      slDel.classList.remove("confirm");
      slDel.innerHTML = SL_TRASH;
      const t = slSel;
      await conAttesa(slDel, async () => {
        try {
          const res = await slFetch("/api/admin/tables?id=" + t.id, { method: "POST", headers: { "X-Method-Override": "DELETE" } });
          if (!res.ok) { slMsg.textContent = tr("set.gen.deleteErrDot"); return; }
          slTavoli = slTavoli.filter((x) => x.id !== t.id);
          const prima = slLinks.length;
          slLinks = slLinks.map((g) => g.filter((id) => id !== t.id)).filter((g) => g.length >= 2);
          if (slLinks.length !== prima) void slSalvaLinks();
          slSeleziona(null);
        } catch { slMsg.textContent = tr("common.netErr"); }
      });
    });

    // Le pillole seguono le section (aggiunta/rinomina/cancellazione)
    rZonesBox.addEventListener("input", slRenderFiltri);
    new MutationObserver(slRenderFiltri).observe(rZonesBox, { childList: true });
    slRenderFiltri();
    void slCaricaTotali();
    // ================= fine PLAN DE SALLE =================

  return { mostraOrfani };
}
