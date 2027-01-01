/**
 * IL MODALE «NUOVO / MODIFICA ORDINE» (1/1/2027, roadmap M12).
 *
 *     <ModaliOrdine lang={lang} />     nel markup della pagina
 *     apriNuovoOrdine();               nello script
 *     modificaOrdine(ordine);
 *
 * Prodotti → ritiro → cliente e pagamento. Il guscio e'
 * `components/admin/modali/ModaleOrdine.astro`. Si legge da se' menu, orari e
 * clienti; salvato, avvisa chi mostra gli ordini (`azioni.ts`).
 */
import { esc } from "../../esc";
import { ICONA_CARTA, ICONA_MONETE, ICONA_STRIPE } from "../../iconeSala";
import { metodoCambiabile, METODI_CASSA_SCELTA } from "../../ordiniRegole";
import { telefonoCompleto, collegaPrefissoTel, separaPrefisso } from "../../prefissi";
import { leggiVariantiDb, etichettaVariante, prezzoEffettivo } from "../../pricing";
import { authFresh } from "../auth";
import { creaDatepicker } from "../datepicker";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { ordiniCambiati } from "./azioni";
import { dayKeyBrussels, euro, fmtGiorno as fmtDataPick, isoDomani, isoOggi, LANG, LOC, oraBrussels, tr } from "./dati";
import type { Order } from "./tipi";

interface Modale { nuovo: () => Promise<void>; modifica: (o: Order) => Promise<void> }
let modale: Modale | null = null;

export function apriNuovoOrdine(): void { void (modale ??= avvia()).nuovo(); }
export function modificaOrdine(o: Order): void { void (modale ??= avvia()).modifica(o); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): Modale {
  const ncOverlay = document.getElementById("nc-overlay") as HTMLDivElement;
  const ncPay = ncOverlay.querySelector(".nc-pay") as HTMLElement;
  // ⚠️ `ms` esiste perche' un messaggio si legge in tempi diversi.
  const ncToast = (msg: string, err = false, ms = 3500) => avvisa(msg, { errore: err, durata: ms });
  // Icone del metodo di pagamento: le stesse delle card.
  document.getElementById("nc-cash")?.insertAdjacentHTML("afterbegin", ICONA_MONETE);
  document.getElementById("nc-card")?.insertAdjacentHTML("afterbegin", ICONA_CARTA);
  document.getElementById("nc-link")?.insertAdjacentHTML("afterbegin", ICONA_STRIPE);

  type VoceMenu = {
    id: string; name: string; category: string; price_cents: number;
    available: boolean; orderable?: boolean;
    /** Esaurito IN QUESTO PUNTO: l'API lo rende gia' sovrapposto. */
    sold_out?: boolean;
    discount_type?: string | null; discount_value?: number | null;
    variants?: unknown;
  };
  let ncMenu: VoceMenu[] = [];
  /** Riga di carrello. La CHIAVE e' `id|variante`: due formati dello stesso
   *  piatto sono due righe distinte, altrimenti la seconda sovrascrive la prima.
   *  `price` e' gia' risolto (variante + sconto): il resto del codice non
   *  deve piu' sapere se la riga ha un formato o no. */
  type RigaCart = { voce: VoceMenu; qty: number; variant?: string; label?: string; price: number };
  const ncCart = new Map<string, RigaCart>();
  const ncKey = (id: string, variant?: string) => (variant ? `${id}|${variant}` : id);
  // Testo piatto: serve come CHIAVE (riepilogo, confronto delle modifiche)
  // e per i posti dove l'HTML non si puo' mettere.
  const ncNome = (r: RigaCart) => (r.label ? `${r.voce.name} — ${r.label}` : r.voce.name);
  // Da mostrare: nome + PASTIGLIA corallo, la stessa `.v-chip` della card
  // ordine. Il trattino non c'e' piu': la variante si riconosce dal
  // colore, come ovunque nell'admin.
  const ncNomeHTML = (r: RigaCart) =>
    esc(r.voce.name) + (r.label ? ` <span class="v-chip">${esc(r.label)}</span>` : "");
  /** Formati ORDINABILI di un piatto (esclude spenti ed esauriti). */
  function ncVarianti(v: VoceMenu) {
    return leggiVariantiDb(v.variants).filter((x) => x.orderable && !x.sold_out);
  }
  /** Il piatto e' ordinabile ADESSO, in questo punto?
   *
   *  ⚠️ Due modi di essere finito, e vanno guardati tutti e due: il
   *  piatto segnato esaurito, e il piatto che ha formati ma nessuno
   *  ancora disponibile. Nel secondo caso `ncAggiungi` mandava una riga
   *  senza formato e il server la rifiutava con un 409 alla fine, dopo
   *  aver composto tutto l'ordine. */
  function ncFinito(v: VoceMenu): boolean {
    if (v.sold_out === true) return true;
    const tutti = leggiVariantiDb(v.variants).filter((x) => x.orderable);
    return tutti.length > 0 && ncVarianti(v).length === 0;
  }
  /** Aggiunge (o incrementa) una riga. Unico punto che scrive nel carrello. */
  function ncAggiungi(voce: VoceMenu, variantKey?: string) {
    // ⚠️ Il controllo sta QUI e non solo nella lista: al carrello si
    // arriva anche dalle pastiglie «piatti preferiti» del cliente, che
    // ripropongono quello che ha ordinato l'ultima volta — e l'ultima
    // volta la burrata c'era. Senza questa riga il rifiuto arrivava dal
    // server a ordine finito. (La MODIFICA di un ordine gia' esistente
    // non passa di qui: ricostruisce il carrello scrivendoci dentro, e
    // deve poterlo fare anche con un piatto finito stasera.)
    if (ncFinito(voce)) {
      ncToast(`${voce.name} — ${tr("menu.soldOut")}`, true);
      return;
    }
    const disp = ncVarianti(voce);
    // Piatto CON formati e nessuna chiave (preferito vecchio, senza
    // variante salvata): si prende il primo disponibile invece di mandare
    // una riga senza formato, che il server rifiuterebbe con un 409.
    const va = disp.length ? (disp.find((x) => x.key === variantKey) ?? disp[0]) : undefined;
    const label = va ? etichettaVariante(va, LANG) : undefined;
    const price = va
      ? prezzoEffettivo(va.price_cents, voce.discount_type as never, voce.discount_value ?? null)
      : ncPrezzo(voce);
    const k = ncKey(voce.id, va?.key);
    const cur = ncCart.get(k);
    ncCart.set(k, { voce, qty: (cur?.qty ?? 0) + 1, variant: va?.key, label, price });
  }
  // Lingua email dell'ordine: parte dalla predefinita della regola (data-default),
  // e può cambiare solo tra le lingue pubbliche ATTIVE (pillole renderizzate SSR).
  const NC_LANG_DEFAULT = (document.getElementById("nc-langs") as HTMLElement | null)?.dataset.default || "fr";
  let ncLang: string = NC_LANG_DEFAULT;
  // Metodo di pagamento scelto (vuoto finché non si clicca un pulsante).
  let ncPayment: "" | "cash" | "card" | "link" = "";
  // Modifica: id dell'ordine in corso di modifica ("" = creazione nuova) e suo stato.
  let ncEditId = "";
  let ncOrig: { items: Map<string, number>; date: string; slot: string; total: number; cliente: string; pay: string } | null = null;
  let ncEditStatus = "";
  let ncSlot = "";
  // Slot separati per servizio (Midi/Soir): si sceglie il servizio, poi l'ora.
  let ncLunch: string[] = [];
  let ncDinner: string[] = [];
  let ncSvc: "lunch" | "dinner" = "lunch";
  let ncSlotsEstesi = false;
  // Data del ritiro (ISO YYYY-MM-DD, fuso del ristorante). Default: oggi.
  let ncDate = "";
  function ncSlotsCorrente(): string[] {
    return ncSvc === "dinner" ? ncDinner : ncLunch;
  }
  function ncRenderSvcs() {
    const box = document.getElementById("nc-svcs") as HTMLDivElement;
    // ⚠️ Le etichette Pranzo/Cena si mostrano SOLO con due fasce.
    //
    // Con la «giornata continua» il motore tiene l'unica fascia nelle
    // colonne `lunch_*` — anche quando quella fascia e' 17:00-23:00.
    // Stampandola comunque, il modale diceva «PRANZO» sopra una fila di
    // orari di sera. E con una fascia sola non c'e' niente da scegliere:
    // la pastiglia non era un comando, era una didascalia sbagliata.
    //
    // La regola esisteva gia' nel sito pubblico (`SlotPicker.tsx`,
    // `spezzato`); qui non era mai arrivata. Due implementazioni della
    // stessa idea, una sola corretta — il solito doppione.
    const spezzato = ncLunch.length > 0 && ncDinner.length > 0;
    if (!spezzato) { box.innerHTML = ""; return; }
    box.innerHTML =
      `<button type="button" class="nc-pill${ncSvc === "lunch" ? " is-on" : ""}" data-svc="lunch">${tr("ord.svcLunch")}</button>` +
      `<button type="button" class="nc-pill${ncSvc === "dinner" ? " is-on" : ""}" data-svc="dinner">${tr("ord.svcDinner")}</button>`;
  }
  function ncRenderSlots() {
    const slotsBox = document.getElementById("nc-slots") as HTMLDivElement;
    const slots = ncSlotsCorrente();
    if (!slots.length) {
      slotsBox.innerHTML = `<span class="nc-slots-empty">${tr("ord.noSlotsToday")}</span>`;
      return;
    }
    const LIM = 17; // ~3 righe; l'ultima cella è la pillola "+N"
    const visibili = ncSlotsEstesi ? slots : slots.slice(0, LIM);
    slotsBox.innerHTML =
      visibili
        .map((sl) => `<button type="button" class="nc-pill${sl === ncSlot ? " is-on" : ""}" data-slot="${sl}">${sl}</button>`)
        .join("") +
      (slots.length > LIM
        ? `<button type="button" class="nc-pill nc-more" data-more="1">${ncSlotsEstesi ? tr("ord.less") : `+${slots.length - LIM}`}</button>`
        : "");
  }
  // Stesso calcolo di lib/pricing.ts (il server ricalcola comunque dal DB)
  function ncPrezzo(v: VoceMenu): number {
    const val = Math.round(Number(v.discount_value ?? 0));
    if (!v.discount_type || val <= 0) return v.price_cents;
    if (v.discount_type === "fixed") return Math.min(v.price_cents, val);
    if (v.discount_type === "percent") return Math.max(0, Math.round(v.price_cents * (1 - Math.min(val, 100) / 100)));
    return v.price_cents;
  }
  let ncCat = "";
  function ncRenderCats() {
    const catte: string[] = [];
    for (const v of ncMenu) if (!catte.includes(v.category)) catte.push(v.category);
    if (!ncCat && catte.length) ncCat = catte[0];
    (document.getElementById("nc-cats") as HTMLDivElement).innerHTML = catte
      .map((c) => `<button type="button" class="nc-pill${c === ncCat ? " is-on" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`)
      .join("");
  }
  function ncRenderItems() {
    (document.getElementById("nc-items") as HTMLDivElement).innerHTML = ncMenu
      .filter((v) => v.category === ncCat)
      .map((v) => {
        // Finito qui: si vede, con la pastiglia, e il «+» non c'e'.
        if (ncFinito(v)) {
          return `<div class="nc-item is-off"><span class="n">${esc(v.name)}</span><span class="nc-soldout">${esc(tr("menu.soldOut"))}</span><span class="p">${euro(ncPrezzo(v))}</span></div>`;
        }
        const va = ncVarianti(v);
        // Piatto SENZA formati: riga singola, identica a prima.
        if (!va.length) {
          return `<div class="nc-item"><span class="n">${esc(v.name)}</span><span class="p">${euro(ncPrezzo(v))}</span><button type="button" class="nc-plus" data-add="${v.id}">+</button></div>`;
        }
        // Piatto CON formati: il nome fa da testata (niente prezzo, niente +),
        // e ogni formato ha la sua riga col suo prezzo e il suo +. Cosi si
        // sceglie in un colpo solo, senza un modale in mezzo.
        return (
          `<div class="nc-item nc-item-head"><span class="n">${esc(v.name)}</span></div>` +
          va
            .map(
              (x) =>
                `<div class="nc-item nc-item-var"><span class="n">${esc(etichettaVariante(x, LANG))}</span><span class="p">${euro(prezzoEffettivo(x.price_cents, v.discount_type as never, v.discount_value ?? null))}</span><button type="button" class="nc-plus" data-add="${v.id}" data-var="${esc(x.key)}">+</button></div>`
            )
            .join("")
        );
      })
      .join("");
  }
  function ncRenderCart() {
    const box = document.getElementById("nc-cart") as HTMLDivElement;
    const righe = [...ncCart.values()];
    const ICO_BIN =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
    box.innerHTML = righe.length
      ? righe
          .map((r) => {
            const k = ncKey(r.voce.id, r.variant);
            return `<div class="nc-cline">
                 <div class="nc-cline-top"><span class="nc-cline-nome">${ncNomeHTML(r)}</span><span class="nc-cline-prezzo">${euro(r.price * r.qty)}</span></div>
                 <div class="nc-cline-controls">
                   <button type="button" data-meno="${esc(k)}" aria-label="${tr("ord.less")}">−</button>
                   <span class="nc-cline-qty">${r.qty}</span>
                   <button type="button" data-piu="${esc(k)}" aria-label="${tr("ord.more")}">+</button>
                   <button type="button" class="nc-cline-remove" data-del="${esc(k)}" aria-label="${tr("ord.remove")}">${ICO_BIN}</button>
                 </div>
               </div>`;
          })
          .join("")
      : `<div class="nc-cart-empty">${tr("ord.cartEmpty")}</div>`;
    const tot = righe.reduce((t, r) => t + r.price * r.qty, 0);
    (document.getElementById("nc-total") as HTMLElement).textContent = euro(tot);
  }
  async function apriNc() {
    ncCart.clear();
    ncSlot = "";
    ncLang = NC_LANG_DEFAULT;
    // Torna in modalità CREAZIONE: titolo, pagamento visibile, niente edit.
    ncEditId = "";
    ncEditStatus = "";
    ncOrig = null;
    (document.getElementById("nc-title") as HTMLElement).textContent = tr("ord.newOrder");
    (document.getElementById("nc-pay-lab") as HTMLElement).hidden = false;
    ncPay.hidden = false;
    // ⚠️ `data-off` viene dal server e dice che qui non si incassa: il
    // reset del modale non deve farlo riapparire.
    const ncLk = document.getElementById("nc-link") as HTMLElement;
    ncLk.hidden = ncLk.dataset.off === "1";
    mostraStep(1);
    for (const id of ["nc-prenom", "nc-nom", "nc-email", "nc-tel", "nc-note"])
      (document.getElementById(id) as HTMLInputElement).value = "";
    // Reset suggerimenti clienti + piatti preferiti
    const ncFavEl = document.getElementById("nc-fav");
    if (ncFavEl) { ncFavEl.hidden = true; ncFavEl.innerHTML = ""; }
    const ncTaEl = document.getElementById("nc-ta");
    if (ncTaEl) ncTaEl.hidden = true;
    const ncClrEl = document.getElementById("nc-cli-clear");
    if (ncClrEl) ncClrEl.hidden = true;
    document
      .querySelectorAll("#nc-langs .nc-pill")
      .forEach((b) => b.classList.toggle("is-on", (b as HTMLElement).dataset.lang === NC_LANG_DEFAULT));
    // Prefisso telefono: torna al default del ristorante a ogni apertura.
    const ncTp = document.getElementById("nc-tel-prefix") as HTMLSelectElement | null;
    const ncTpDef = ncTp?.querySelector("option[selected]") as HTMLOptionElement | null;
    if (ncTp && ncTpDef) ncTp.value = ncTpDef.value;
    // Reset pagamento: nessun metodo scelto, lingua + conferma nascoste.
    ncPayment = "";
    ["nc-cash", "nc-card", "nc-link"].forEach((id) => document.getElementById(id)?.classList.remove("is-on"));
    (document.getElementById("nc-email") as HTMLInputElement).placeholder = tr("ord.emailReq");
    (document.getElementById("nc-prenom") as HTMLInputElement).placeholder = tr("ord.firstNameReq");
    (document.getElementById("nc-tel") as HTMLInputElement).placeholder = tr("ord.phoneReq");
    ncRenderCart();
    mostraModale(ncOverlay);
    // Data = oggi, pillole resettate, poi carico gli slot di quella data.
    ncDate = isoOggi();
    document.querySelectorAll<HTMLElement>("#nc-dates [data-date]").forEach((b) => b.classList.toggle("is-on", b.dataset.date === "today"));
    resetPickLabel();
    void caricaSlot();
    await ncCaricaMenu();
  }
  // Il menu (solo piatti ordinabili), poi categorie e articoli. ⚠️ Si
  // rilegge dopo due minuti: la pagina resta aperta tutta la sera, e un
  // piatto finito alle otto restava ordinabile fino alla ricarica.
  let ncMenuLetto = 0;
  async function ncCaricaMenu() {
    if (!ncMenu.length || Date.now() - ncMenuLetto > 2 * 60_000) {
      try {
        const r = await fetch("/api/admin/menu", { headers: await authFresh() });
        if (r.ok) {
          const j = (await r.json()) as { items: VoceMenu[] };
          ncMenu = (j.items ?? []).filter((v) => v.available && v.orderable !== false);
          ncMenuLetto = Date.now();
        }
      } catch { /* menu assente: lista vuota */ }
    }
    ncRenderCats();
    ncRenderItems();
  }
  // Apre il modale in modalità MODIFICA, precompilato dall'ordine scelto.
  async function apriNcEdit(o: Order) {
    ncEditId = o.id;
    ncEditStatus = o.status;
    await ncCaricaMenu();               // serve per ricostruire il carrello
    ncCart.clear();
    ncSlot = "";
    ncLang = o.lang && ["fr", "en", "it", "nl", "es"].includes(o.lang) ? o.lang : NC_LANG_DEFAULT;
    mostraStep(1);
    (document.getElementById("nc-title") as HTMLElement).textContent = tr("ord.editOrder");
    // Carrello dai piatti dell'ordine (esclude la riga "note")
    for (const it of o.items) {
      if (it.id === "note") continue;
      const voce = ncMenu.find((v) => v.id === it.id);
      if (!voce) continue;
      const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
      // Ricostruisce anche il formato: senza, modificare un ordine con
      // varianti lo riscriverebbe tutto sul formato base.
      const va = it.variant ? ncVarianti(voce).find((x) => x.key === it.variant) : undefined;
      ncCart.set(ncKey(voce.id, va?.key), {
        voce,
        qty,
        variant: va?.key,
        label: va ? etichettaVariante(va, LANG) : undefined,
        price: va
          ? prezzoEffettivo(va.price_cents, voce.discount_type as never, voce.discount_value ?? null)
          : ncPrezzo(voce),
      });
    }
    ncRenderCart();
    // Cliente: ultima parola = cognome (campo obbligatorio), resto = nome
    const parti = (o.customer_name || "").trim().split(/\s+/).filter(Boolean);
    const cognome = parti.length ? parti[parti.length - 1] : "";
    const nome = parti.slice(0, -1).join(" ");
    (document.getElementById("nc-prenom") as HTMLInputElement).value = nome;
    (document.getElementById("nc-nom") as HTMLInputElement).value = cognome;
    (document.getElementById("nc-email") as HTMLInputElement).value = o.customer_email || "";
    const nota = o.items.find((i) => i.id === "note");
    (document.getElementById("nc-note") as HTMLTextAreaElement).value = nota?.notes || "";
    // Telefono: separa prefisso + resto se il prefisso è tra le opzioni
    const tp = document.getElementById("nc-tel-prefix") as HTMLSelectElement;
    const tel = document.getElementById("nc-tel") as HTMLInputElement;
    const tpDef = tp.querySelector("option[selected]") as HTMLOptionElement | null;
    if (tpDef) tp.value = tpDef.value;
    const sep = separaPrefisso(o.customer_phone || "");
    if (sep && Array.from(tp.options).some((op) => op.value === sep.dial)) {
      tp.value = sep.dial;
      tel.value = sep.resto;
    } else {
      tel.value = o.customer_phone || "";
    }
    // Lingua email
    document.querySelectorAll("#nc-langs .nc-pill").forEach((b) => b.classList.toggle("is-on", (b as HTMLElement).dataset.lang === ncLang));
    /* Pagamento in MODIFICA: si cambia solo fra contanti e carta, e solo
       se i soldi li prende una persona al banco. Su un ordine incassato
       da Stripe il blocco sparisce del tutto: il metodo e' la prova di
       dove sono i soldi, e cambiarlo farebbe sparire dal pannello il
       rimborso di un incasso che esiste davvero.
       Il link di pagamento non si offre mai qui: mandarlo e' un altro
       gesto, non la correzione di un ordine che esiste gia'. */
    const puoCambiarePay = metodoCambiabile(o.payment_method);
    ncPayment = METODI_CASSA_SCELTA.includes(String(o.payment_method ?? ""))
      ? (String(o.payment_method) as "cash" | "card")
      : "";
    (document.getElementById("nc-pay-lab") as HTMLElement).hidden = !puoCambiarePay;
    ncPay.hidden = !puoCambiarePay;
    (document.getElementById("nc-link") as HTMLElement).hidden = true;
    ["nc-cash", "nc-card"].forEach((idB) => {
      const bt = document.getElementById(idB) as HTMLElement;
      bt.classList.toggle("is-on", bt.dataset.pay === ncPayment);
    });
    /* ⚠️ Il bottone NON si accende qui. Su un ordine aperto e non toccato
       invitava a premerlo, e premerlo riscriveva l'ordine e faceva
       ripartire l'email al cliente per niente. Lo accende `aggiornaSalva`,
       l'unico punto che sa se qualcosa e' cambiato davvero. */
    const send = document.getElementById("nc-send") as HTMLButtonElement;
    send.textContent = tr("ord.saveChanges");
    (document.getElementById("nc-email") as HTMLInputElement).placeholder = ncEditStatus === "pending" ? tr("ord.emailReq") : tr("ord.emailOpt");
    // In MODIFICA niente asterischi: gli ordini presi dal sito pubblico non
    // hanno per forza un telefono (il checkout chiede solo nome ed email),
    // e non si puo' bloccare la modifica per un dato mai raccolto.
    (document.getElementById("nc-prenom") as HTMLInputElement).placeholder = tr("ord.firstName");
    (document.getElementById("nc-tel") as HTMLInputElement).placeholder = tr("ord.phone");
    mostraModale(ncOverlay);
    // Data + orario dal pickup_time
    const dayKey = dayKeyBrussels(o.pickup_time);
    const hhmm = oraBrussels(o.pickup_time);
    ncDate = dayKey;
    const btnToday = document.querySelector('#nc-dates [data-date="today"]') as HTMLElement;
    const btnTom = document.querySelector('#nc-dates [data-date="tomorrow"]') as HTMLElement;
    const btnPick = document.getElementById("nc-date-pick") as HTMLElement;
    resetPickLabel();
    if (dayKey === isoOggi()) attivaData(btnToday);
    else if (dayKey === isoDomani()) attivaData(btnTom);
    else { btnPick.textContent = fmtDataPick(dayKey); attivaData(btnPick); }
    await caricaSlot();
    // Orario originale dell'ordine: resta SELEZIONATO anche se ormai e'
    // passato (non piu' tra gli slot disponibili). Lo reinserisco nel
    // servizio giusto e lo pre-seleziono, sempre modificabile.
    const minutiSlot = (sl: string): number => {
      const [H, M] = sl.split(":").map((n) => parseInt(n, 10));
      return (H < 5 ? H + 24 : H) * 60 + M; // dopo mezzanotte (cena) in coda
    };
    if (ncLunch.includes(hhmm)) {
      ncSvc = "lunch"; ncSlot = hhmm;
    } else if (ncDinner.includes(hhmm)) {
      ncSvc = "dinner"; ncSlot = hhmm;
    } else if (/^\d{2}:\d{2}$/.test(hhmm)) {
      const h = parseInt(hhmm.slice(0, 2), 10);
      const svc: "lunch" | "dinner" = h >= 17 || h < 5 ? "dinner" : "lunch";
      const arr = svc === "dinner" ? ncDinner : ncLunch;
      if (!arr.includes(hhmm)) { arr.push(hhmm); arr.sort((a, b) => minutiSlot(a) - minutiSlot(b)); }
      ncSvc = svc; ncSlot = hhmm;
    }
    /* Fotografia dell'ordine com'e' adesso, per il recap "cosa cambia".
     *
     * ⚠️ Le chiavi si prendono dal CARRELLO appena ricostruito e con la
     * STESSA `ncNome` che usa il recap. Il recap confronta "piatto —
     * formato"; questa fotografia prendeva il solo nome del piatto. Su un
     * ordine con una variante i due lati non si incontravano mai, e
     * bastava aprire la modifica — senza toccare niente — per vedersi
     * annunciare "− 1× Bruschette / + 1× Bruschette — test2".
     * Un confronto si fa con una chiave sola, calcolata in un posto solo. */
    const origItems = new Map<string, number>();
    for (const r of ncCart.values()) origItems.set(ncNome(r), (origItems.get(ncNome(r)) ?? 0) + r.qty);
    /* Piatti dell'ordine spariti dal menu: non entrano nel carrello, ma al
     * salvataggio spariscono davvero — restano qui per comparire tra i tolti. */
    for (const it of o.items) {
      if (it.id === "note") continue;
      if (ncMenu.some((v) => v.id === it.id)) continue;
      const nome2 = String((it as { name?: string }).name ?? it.id);
      origItems.set(nome2, (origItems.get(nome2) ?? 0) + Math.max(1, Math.floor(Number(it.qty) || 1)));
    }
    ncOrig = { items: origItems, date: dayKey, slot: hhmm, total: Number(o.total_cents ?? 0), cliente: "", pay: ncPayment };
    ncOrig.cliente = ncFirmaCliente();
    ncRenderSvcs();
    ncRenderSlots();
    aggiornaSalva();
  }
  // Salva le modifiche (PUT) invece di creare un nuovo ordine.
  async function salvaModifiche() {
    const nom = (document.getElementById("nc-nom") as HTMLInputElement).value.trim();
    const emailCl = (document.getElementById("nc-email") as HTMLInputElement).value.trim();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailCl);
    if (!nom) { ncToast(tr("ord.nameEmailReq"), true); return; }
    if (ncEditStatus === "pending" && !emailOk) { ncToast(tr("ord.nameEmailReq"), true); return; }
    if (emailCl && !emailOk) { ncToast(tr("ord.nameEmailReq"), true); return; }
    if (!ncSlot) { ncToast(tr("ord.chooseSlot"), true); return; }
    if (!ncCart.size) { ncToast(tr("ord.cartIsEmpty"), true); return; }
    const send = document.getElementById("nc-send") as HTMLButtonElement;
    send.disabled = true;
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PUT",
        headers: await authFresh(),
        body: JSON.stringify({
          id: ncEditId,
          first_name: (document.getElementById("nc-prenom") as HTMLInputElement).value,
          last_name: nom,
          email: emailCl,
          phone: telefonoCompleto((document.getElementById("nc-tel-prefix") as HTMLSelectElement).value, (document.getElementById("nc-tel") as HTMLInputElement).value) ?? "",
          lang: ncLang,
          date: ncDate,
          slot: ncSlot,
          note: (document.getElementById("nc-note") as HTMLTextAreaElement).value,
          items: [...ncCart.values()].map((r) => ({ id: r.voce.id, qty: r.qty, ...(r.variant ? { variant: r.variant } : {}) })),
          ...(ncPayment ? { payment: ncPayment } : {}),
        }),
      });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(j.error || tr("ord.createFailed"));
      chiudiNc();
      ncToast(tr("ord.orderUpdated"));
      void ordiniCambiati();
    } catch (e2) {
      ncToast(e2 instanceof Error ? e2.message : tr("ord.createFailed"), true);
    } finally {
      send.disabled = false;
    }
  }
  function chiudiNc() { dp.chiudi(); ncTaHide(); ncOverlay.hidden = true; }
  // Esc chiude prima il calendario o i suggerimenti, se sono aperti.
  collegaChiusura(ncOverlay, chiudiNc, () => dp.aperto() || !ncTa.hidden);
  /* Un solo ascolto per tutto il modale, invece di una chiamata appesa a
   * ogni bottone: qualunque cosa si tocchi qui dentro, la risposta a «c'e'
   * qualcosa da salvare?» viene rifatta. Sta su `ncOverlay`, quindi parte
   * DOPO i gestori dei pezzi interni, quando il carrello, l'orario e i
   * campi hanno gia' il valore nuovo. */
  for (const ev of ["click", "input", "change"]) {
    ncOverlay.addEventListener(ev, () => {
      aggiornaSalva();
      if (ncStep === 3) renderModRecap();
    });
  }
  (document.getElementById("nc-cats") as HTMLDivElement).addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest(".nc-pill") as HTMLElement | null;
    if (!b || !b.dataset.cat) return;
    ncCat = b.dataset.cat;
    ncRenderCats();
    ncRenderItems();
  });
  (document.getElementById("nc-langs") as HTMLDivElement).addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest(".nc-pill") as HTMLElement | null;
    if (!b) return;
    if (!b.dataset.lang) return;
    ncLang = b.dataset.lang;
    document.querySelectorAll("#nc-langs .nc-pill").forEach((x) => x.classList.toggle("is-on", x === b));
  });
  (document.getElementById("nc-svcs") as HTMLDivElement).addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest(".nc-pill") as HTMLElement | null;
    if (!b || !b.dataset.svc) return;
    ncSvc = b.dataset.svc === "dinner" ? "dinner" : "lunch";
    ncSlot = "";
    ncSlotsEstesi = false;
    ncRenderSvcs();
    ncRenderSlots();
  });

  // ---- Data del ritiro: Oggi / Domani / datepicker ----
  function resetPickLabel() {
    (document.getElementById("nc-date-pick") as HTMLElement).textContent = tr("ord.otherDate");
  }
  function attivaData(el: HTMLElement) {
    document.querySelectorAll<HTMLElement>("#nc-dates [data-date]").forEach((b) => b.classList.toggle("is-on", b === el));
  }
  // Carica gli slot della data scelta (stessa fonte del sito, con ?date=).
  async function caricaSlot() {
    const slotsBox = document.getElementById("nc-slots") as HTMLDivElement;
    slotsBox.innerHTML = `<span class="nc-slots-empty">${tr("sup.loading")}</span>`;
    (document.getElementById("nc-svcs") as HTMLDivElement).innerHTML = "";
    ncLunch = [];
    ncDinner = [];
    ncSlot = "";
    ncSlotsEstesi = false;
    try {
      const r = await fetch("/api/admin/slots?date=" + encodeURIComponent(ncDate), { headers: await authFresh() });
      if (!r.ok) throw new Error();
      const j = (await r.json()) as { lunch: string[]; dinner: string[]; closed?: boolean };
      // Giorno chiuso: niente servizi né slot, messaggio "Chiuso oggi/domani".
      if (j.closed) {
        ncLunch = [];
        ncDinner = [];
        ncSlot = "";
        (document.getElementById("nc-svcs") as HTMLDivElement).innerHTML = "";
        const msg = ncDate === isoOggi()
          ? tr("ord.closedToday")
          : ncDate === isoDomani()
            ? tr("ord.closedTomorrow")
            : `${tr("ord.closed")} · ${fmtDataPick(ncDate)}`;
        slotsBox.innerHTML = `<span class="nc-slots-empty">${esc(msg)}</span>`;
        return;
      }
      ncLunch = j.lunch ?? [];
      ncDinner = j.dinner ?? [];
      ncSvc = ncLunch.length ? "lunch" : "dinner";
      ncRenderSvcs();
      ncRenderSlots();
    } catch {
      slotsBox.innerHTML = `<span class="nc-slots-empty">${tr("ord.slotsUnavailable")}</span>`;
    }
  }
  (document.getElementById("nc-dates") as HTMLDivElement).addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("[data-date]") as HTMLElement | null;
    if (!b) return;
    if (b.dataset.date === "pick") {
      e.stopPropagation(); // se no il clic richiude il calendario appena aperto
      b.dataset.iso = ncDate || isoOggi();
      dp.apri(b as unknown as HTMLInputElement);
      return;
    }
    ncDate = b.dataset.date === "tomorrow" ? isoDomani() : isoOggi();
    attivaData(b);
    resetPickLabel();
    void caricaSlot();
  });

  // Il calendario condiviso: giorni chiusi al take-away spenti.
  const dp = creaDatepicker({
    loc: LOC, dow: tr("res.dowInitials").split(","), oggi: isoOggi,
    parole: { chiuso: tr("ord.closed") },
    mese: async (chiave) => {
      const r = await fetch("/api/admin/slots?month=" + chiave, { headers: await authFresh() });
      if (!r.ok) return null;
      const j = (await r.json()) as { closed?: string[] };
      return { closed: j.closed ?? [], full: [], busy: [], taux: {} };
    },
  });
  {
    const pick = document.getElementById("nc-date-pick") as HTMLElement;
    pick.addEventListener("change", () => {
      ncDate = pick.dataset.iso ?? isoOggi();
      pick.textContent = fmtDataPick(ncDate);
      attivaData(pick);
      void caricaSlot();
    });
  }
  (document.getElementById("nc-slots") as HTMLDivElement).addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest(".nc-pill") as HTMLElement | null;
    if (!b) return;
    if (b.dataset.more) {
      ncSlotsEstesi = !ncSlotsEstesi;
      ncRenderSlots();
      return;
    }
    if (!b.dataset.slot) return;
    ncSlot = b.dataset.slot;
    ncRenderSlots();
  });
  (document.getElementById("nc-items") as HTMLDivElement).addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("[data-add]") as HTMLElement | null;
    if (!b) return;
    const voce = ncMenu.find((v) => v.id === b.dataset.add);
    if (!voce) return;
    ncAggiungi(voce, b.dataset.var);
    ncRenderCart();
  });
  (document.getElementById("nc-cart") as HTMLDivElement).addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const del = t.closest("[data-del]") as HTMLElement | null;
    if (del) {
      ncCart.delete(del.dataset.del ?? "");
      ncRenderCart();
      return;
    }
    const piu = t.closest("[data-piu]") as HTMLElement | null;
    const meno = t.closest("[data-meno]") as HTMLElement | null;
    const idv = piu?.dataset.piu ?? meno?.dataset.meno ?? "";
    const riga = ncCart.get(idv);
    if (!riga) return;
    riga.qty += piu ? 1 : -1;
    if (riga.qty <= 0) ncCart.delete(idv);
    ncRenderCart();
  });
  // ---- Typeahead clienti: digitando nome/cognome propone i clienti che
  //      hanno GIÀ ordinato. Al click precompila i campi, seleziona la
  //      lingua email e mostra i 5 piatti più ordinati (da riproporre). ----
  const ncTa = document.getElementById("nc-ta") as HTMLDivElement;
  const ncFav = document.getElementById("nc-fav") as HTMLDivElement;
  type TaCli = { name: string; first_name: string; last_name: string; email: string; phone: string; lang: string };
  let ncTaItems: TaCli[] = [];
  let ncTaActive = -1;
  let ncTaTimer = 0;
  let ncTaSeq = 0;
  const gcampo = (id: string) => document.getElementById(id) as HTMLInputElement;
  function ncTaHide() { ncTa.hidden = true; ncTaItems = []; ncTaActive = -1; }
  function ncTaRender() {
    if (!ncTaItems.length) { ncTaHide(); return; }
    ncTa.innerHTML = ncTaItems.map((c, i) => {
      const sub = [c.phone, c.email].filter(Boolean).join(" · ");
      return `<button type="button" class="nc-ta-item${i === ncTaActive ? " is-active" : ""}" data-i="${i}"><span class="nc-ta-name">${esc(c.name)}</span>${sub ? `<span class="nc-ta-sub">${esc(sub)}</span>` : ""}</button>`;
    }).join("");
    ncTa.hidden = false;
  }
  function ncSelLang(code: string) {
    const pill = document.querySelector(`#nc-langs .nc-pill[data-lang="${code}"]`) as HTMLElement | null;
    if (!pill) return; // lingua non attiva tra le pubbliche: si tiene la default
    ncLang = code;
    document.querySelectorAll("#nc-langs .nc-pill").forEach((x) => x.classList.toggle("is-on", x === pill));
  }
  function ncTaPick(c: TaCli) {
    gcampo("nc-prenom").value = c.first_name || "";
    gcampo("nc-nom").value = c.last_name || "";
    gcampo("nc-email").value = c.email || "";
    const tp = document.getElementById("nc-tel-prefix") as HTMLSelectElement;
    gcampo("nc-tel").value = "";
    if (c.phone) {
      const sep = separaPrefisso(c.phone);
      if (sep && Array.from(tp.options).some((op) => op.value === sep.dial)) { tp.value = sep.dial; gcampo("nc-tel").value = sep.resto; }
      else { gcampo("nc-tel").value = c.phone; }
    }
    ncSelLang(c.lang);
    ncTaHide();
    (document.getElementById("nc-cli-clear") as HTMLButtonElement).hidden = false;
    void ncCaricaPreferiti(c.email, c.phone);
  }
  async function ncTaCerca(term: string) {
    const seq = ++ncTaSeq;
    try {
      const res = await fetch("/api/admin/orders?client_search=" + encodeURIComponent(term), { headers: await authFresh() });
      if (!res.ok) return;
      const j = (await res.json()) as { clients?: TaCli[] };
      if (seq !== ncTaSeq) return;
      ncTaItems = j.clients ?? [];
      ncTaActive = -1;
      ncTaRender();
    } catch { /* rete assente */ }
  }
  function ncTaOnInput() {
    window.clearTimeout(ncTaTimer);
    const fn = gcampo("nc-prenom").value.trim();
    const ln = gcampo("nc-nom").value.trim();
    const term = fn.length >= ln.length ? fn : ln;
    if (term.length < 2) { ncTaHide(); return; }
    ncTaTimer = window.setTimeout(() => void ncTaCerca(term), 250);
  }
  ["nc-prenom", "nc-nom"].forEach((id) => {
    gcampo(id).addEventListener("input", ncTaOnInput);
    gcampo(id).addEventListener("keydown", (e) => {
      if (ncTa.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); ncTaActive = Math.min(ncTaActive + 1, ncTaItems.length - 1); ncTaRender(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); ncTaActive = Math.max(ncTaActive - 1, 0); ncTaRender(); }
      else if (e.key === "Enter") { if (ncTaActive >= 0 && ncTaItems[ncTaActive]) { e.preventDefault(); ncTaPick(ncTaItems[ncTaActive]); } }
      else if (e.key === "Escape") { ncTaHide(); }
    });
  });
  ncTa.addEventListener("mousedown", (e) => {
    const b = (e.target as HTMLElement).closest(".nc-ta-item") as HTMLElement | null;
    if (!b) return;
    e.preventDefault(); // evita il blur del campo prima della scelta
    const i = Number(b.dataset.i);
    if (ncTaItems[i]) ncTaPick(ncTaItems[i]);
  });
  document.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest(".nc-ta-anchor")) return;
    ncTaHide();
  });

  // 5 piatti più ordinati dal cliente: chip cliccabili (aggiungono al
  // carrello). Un piatto non più a menu è mostrato disabilitato.
  let ncFavSeq = 0;
  async function ncCaricaPreferiti(email: string, phone: string) {
    const seq = ++ncFavSeq;
    ncFav.hidden = true; ncFav.innerHTML = "";
    if (!email && !phone) return;
    try {
      const qs = new URLSearchParams({ client_top: "1" });
      if (email) qs.set("email", email);
      if (phone) qs.set("phone", phone);
      const res = await fetch("/api/admin/orders?" + qs.toString(), { headers: await authFresh() });
      if (!res.ok) return;
      const j = (await res.json()) as { top_items?: Array<{ id: string; name: string; qty: number; variant?: string }> };
      if (seq !== ncFavSeq) return;
      const items = j.top_items ?? [];
      if (!items.length) return;
      ncFav.innerHTML =
        `<span class="nc-lab">${esc(tr("ord.favItems"))}</span>` +
        `<div class="nc-fav-chips">` +
        items.map((it) => {
          const inMenu = ncMenu.some((v) => v.id === it.id);
          return `<button type="button" class="nc-fav-chip${inMenu ? "" : " off"}" data-fav="${esc(it.id)}"${it.variant ? ` data-favvar="${esc(it.variant)}"` : ""}${inMenu ? "" : " disabled"} title="${esc(tr("ord.favAdd"))}"><span class="nc-fav-n">${esc(it.name)}</span><span class="nc-fav-q">×${it.qty}</span></button>`;
        }).join("") +
        `</div>`;
      ncFav.hidden = false;
    } catch { /* rete assente */ }
  }
  ncFav.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("[data-fav]") as HTMLElement | null;
    if (!b) return;
    const voce = ncMenu.find((v) => v.id === b.dataset.fav);
    if (!voce) return;
    // Il preferito porta anche il formato ordinato l'ultima volta, se c'era.
    ncAggiungi(voce, b.dataset.favvar || undefined);
    ncRenderCart();
    ncRenderRecap(); // siamo allo step 3: aggiorna anche il riepilogo carrello
    ncToast(tr("ord.favAdded"));
  });
  // «Svuota»: azzera i dati del cliente selezionato (campi + lingua + preferiti)
  const ncCliClear = document.getElementById("nc-cli-clear") as HTMLButtonElement;
  function ncSvuotaCliente() {
    for (const id of ["nc-prenom", "nc-nom", "nc-email", "nc-tel"])
      (document.getElementById(id) as HTMLInputElement).value = "";
    const tp = document.getElementById("nc-tel-prefix") as HTMLSelectElement | null;
    const def = tp?.querySelector("option[selected]") as HTMLOptionElement | null;
    if (tp && def) tp.value = def.value;
    ncLang = NC_LANG_DEFAULT;
    document.querySelectorAll("#nc-langs .nc-pill").forEach((b) => b.classList.toggle("is-on", (b as HTMLElement).dataset.lang === NC_LANG_DEFAULT));
    ncFav.hidden = true; ncFav.innerHTML = "";
    ncCliClear.hidden = true;
    ncTaHide();
    (document.getElementById("nc-prenom") as HTMLInputElement).focus();
  }
  ncCliClear.addEventListener("click", ncSvuotaCliente);

  // Campi obbligatori alla CREAZIONE di un ordine: NOME e TELEFONO.
  // Il cognome è facoltativo (al banco spesso non lo si chiede) e l'email
  // pure — tranne col link di pagamento, che via email va spedito.
  // Ritorna "" se va bene, altrimenti il messaggio da mostrare.
  function ncErroreCliente(payment: "cash" | "card" | "link" | null): string {
    const nome = (document.getElementById("nc-prenom") as HTMLInputElement).value.trim();
    const tel = (document.getElementById("nc-tel") as HTMLInputElement).value.trim();
    const email = (document.getElementById("nc-email") as HTMLInputElement).value.trim();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!nome || !tel) return tr("ord.namePhoneReq");
    if (email && !emailOk) return tr("ord.emailInvalid");
    if (payment === "link" && !emailOk) return tr("ord.emailForLink");
    return "";
  }

  // payment: "cash"/"card" = pagato in cassa (ordine subito confermato) ·
  // "link" = invio del link di pagamento Stripe via email.
  async function inviaOrdine(payment: "cash" | "card" | "link") {
    if (!payment) { ncToast(tr("ord.payLabel"), true); return; }
    const nom = (document.getElementById("nc-nom") as HTMLInputElement).value.trim();
    const emailCl = (document.getElementById("nc-email") as HTMLInputElement).value.trim();
    const errCli = ncErroreCliente(payment);
    if (errCli) { ncToast(errCli, true); return; }
    if (!ncSlot) { ncToast(tr("ord.chooseSlot"), true); return; }
    if (!ncCart.size) { ncToast(tr("ord.cartIsEmpty"), true); return; }
    const btns = ["nc-cash", "nc-card", "nc-link", "nc-send"].map((id) => document.getElementById(id) as HTMLButtonElement);
    btns.forEach((b) => (b.disabled = true));
    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: await authFresh(),
        body: JSON.stringify({
          first_name: (document.getElementById("nc-prenom") as HTMLInputElement).value,
          last_name: nom,
          email: emailCl,
          phone: telefonoCompleto((document.getElementById("nc-tel-prefix") as HTMLSelectElement).value, (document.getElementById("nc-tel") as HTMLInputElement).value) ?? "",
          lang: ncLang,
          payment,
          date: ncDate,
          slot: ncSlot,
          note: (document.getElementById("nc-note") as HTMLTextAreaElement).value,
          items: [...ncCart.values()].map((r) => ({ id: r.voce.id, qty: r.qty, ...(r.variant ? { variant: r.variant } : {}) })),
        }),
      });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(j.error || tr("ord.createFailed"));
      chiudiNc();
      ncToast(payment === "link" ? tr("ord.orderCreated") : tr("ord.orderPaid"));
      void ordiniCambiati();
    } catch (e2) {
      ncToast(e2 instanceof Error ? e2.message : tr("ord.createFailed"), true);
    } finally {
      btns.forEach((b) => (b.disabled = false));
    }
  }
  // Scelta del metodo: NON invia, ma rivela la scelta della lingua email e
  // il pulsante di conferma. Email obbligatoria solo per il link.
  function selezionaPagamento(method: "cash" | "card" | "link") {
    ncPayment = method;
    ["nc-cash", "nc-card", "nc-link"].forEach((id) => {
      const b = document.getElementById(id) as HTMLElement;
      b.classList.toggle("is-on", b.dataset.pay === method);
    });
    const send = document.getElementById("nc-send") as HTMLButtonElement;
    send.textContent = ncEditId ? tr("ord.saveChanges") : method === "link" ? tr("ord.send") : tr("ord.confirm");
    aggiornaSalva();
    const email = document.getElementById("nc-email") as HTMLInputElement;
    email.placeholder = method === "link" ? tr("ord.emailReq") : tr("ord.emailOpt");
  }
  (document.getElementById("nc-cash") as HTMLButtonElement).addEventListener("click", () => selezionaPagamento("cash"));
  (document.getElementById("nc-card") as HTMLButtonElement).addEventListener("click", () => selezionaPagamento("card"));
  (document.getElementById("nc-link") as HTMLButtonElement).addEventListener("click", () => selezionaPagamento("link"));
  (document.getElementById("nc-send") as HTMLButtonElement).addEventListener("click", () => {
    if (ncEditId) { void salvaModifiche(); return; }
    if (ncPayment) void inviaOrdine(ncPayment);
  });

  // ---- Wizard multi-step: Prodotti → Ritiro → Cliente → Pagamento ----
  let ncStep = 1;
  function ncRenderRecap() {
    const box = document.getElementById("nc-recap") as HTMLDivElement;
    const righe = [...ncCart.values()];
    box.innerHTML = righe.length
      ? righe.map((r) => `<div class="nc-recap-row"><span>${r.qty}× ${ncNomeHTML(r)}</span><span>${euro(r.price * r.qty)}</span></div>`).join("")
      : `<div class="nc-cart-empty">${tr("ord.cartEmpty")}</div>`;
    const tot = righe.reduce((t, r) => t + r.price * r.qty, 0);
    (document.getElementById("nc-total-2") as HTMLElement).textContent = euro(tot);
  }
  /* L'ordine e' cambiato, si'/no — UN POSTO SOLO.
   *
   * ⚠️ Lo chiedono in due: il riquadro MODIFICHE e il bottone «Salva
   * modifiche». Se rispondessero da soli, prima o poi direbbero cose
   * diverse — un bottone acceso sopra un riquadro che dice «nessuna
   * modifica», e il ristoratore non sa piu' a chi credere. */
  function ncFirmaCliente(): string {
    const v = (id: string) =>
      ((document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? "").trim();
    const pref = (document.getElementById("nc-tel-prefix") as HTMLSelectElement | null)?.value ?? "";
    return [v("nc-prenom"), v("nc-nom"), v("nc-email"), pref, v("nc-tel"), v("nc-note"), ncLang].join("\u0001");
  }
  function ncCarrelloOra(): Map<string, number> {
    const cur = new Map<string, number>();
    for (const r of ncCart.values()) cur.set(ncNome(r), (cur.get(ncNome(r)) ?? 0) + r.qty);
    return cur;
  }
  function ncCambiato(): boolean {
    if (!ncEditId || !ncOrig) return false;
    if (ncOrig.date !== ncDate || ncOrig.slot !== ncSlot) return true;
    if (ncOrig.cliente !== ncFirmaCliente()) return true;
    if (ncOrig.pay !== ncPayment) return true;
    const cur = ncCarrelloOra();
    if (cur.size !== ncOrig.items.size) return true;
    for (const [n2, q] of cur) if ((ncOrig.items.get(n2) ?? 0) !== q) return true;
    const tot = [...ncCart.values()].reduce((tt, r) => tt + r.price * r.qty, 0);
    return tot !== ncOrig.total;
  }
  /* Chi accende il bottone di invio, in tutt'e due i modi del modale.
   * In CREAZIONE: ultimo passo e metodo di pagamento scelto.
   * In MODIFICA: solo se c'e' davvero qualcosa da salvare. */
  function aggiornaSalva() {
    const b = document.getElementById("nc-send") as HTMLButtonElement | null;
    if (!b) return;
    const mostra = ncEditId ? ncCambiato() : ncStep === 3 && !!ncPayment;
    // ⚠️ `hidden` e nient'altro (1/1/2027): l'apertura lo spegneva con
    // `hidden` e qui si riaccendeva con lo stile. Restava spento, e dal
    // 16/12 un ordine nuovo non si poteva confermare.
    b.hidden = !mostra;
  }
  // Recap "cosa cambia" (solo in modifica): confronta carrello/orario/totale
  // attuali con lo snapshot originale dell'ordine.
  function renderModRecap() {
    const box = document.getElementById("nc-mod-recap") as HTMLElement;
    if (!ncEditId || !ncOrig) { box.hidden = true; box.innerHTML = ""; return; }
    const cur = ncCarrelloOra();
    const added: string[] = [];
    const removed: string[] = [];
    for (const [name, q] of cur) { const d = q - (ncOrig.items.get(name) ?? 0); if (d > 0) added.push(`${d}× ${esc(name)}`); }
    for (const [name, q] of ncOrig.items) { const d = q - (cur.get(name) ?? 0); if (d > 0) removed.push(`${d}× ${esc(name)}`); }
    const curTotal = [...ncCart.values()].reduce((tt, r) => tt + r.price * r.qty, 0);
    const timeChanged = ncOrig.date !== ncDate || ncOrig.slot !== ncSlot;
    const totalChanged = curTotal !== ncOrig.total;
    const cliChanged = ncOrig.cliente !== ncFirmaCliente();
    box.hidden = false;
    // La domanda "e' cambiato qualcosa" ha una risposta sola, e la da'
    // `ncCambiato`: cosi' il riquadro e il bottone «Salva» non possono
    // raccontare due storie diverse.
    if (!ncCambiato()) {
      box.innerHTML = `<div class="nc-mod-title">${tr("ord.changesTitle")}</div><div class="nc-mod-none">${tr("ord.noChanges")}</div>`;
      return;
    }
    const rows: string[] = [];
    if (timeChanged) {
      const showDate = ncOrig.date !== ncDate;
      const fromT = showDate ? `${fmtDataPick(ncOrig.date)} ${ncOrig.slot}` : ncOrig.slot;
      const toT = showDate ? `${fmtDataPick(ncDate)} ${ncSlot}` : ncSlot;
      rows.push(`<div class="nc-mod-line"><span class="nc-mod-k">${tr("ord.chTime")}</span><span>${esc(fromT)} → ${esc(toT)}</span></div>`);
    }
    for (const a of added) rows.push(`<div class="nc-mod-line add"><span>+ ${a}</span></div>`);
    for (const rmv of removed) rows.push(`<div class="nc-mod-line rem"><span>− ${rmv}</span></div>`);
    if (cliChanged) {
      rows.push(`<div class="nc-mod-line"><span class="nc-mod-k">${tr("ord.chCustomer")}</span><span>${tr("ord.chEdited")}</span></div>`);
    }
    if (totalChanged) {
      rows.push(`<div class="nc-mod-line"><span class="nc-mod-k">${tr("ord.chTotal")}</span><span>${euro(ncOrig.total)} → ${euro(curTotal)}</span></div>`);
    }
    box.innerHTML = `<div class="nc-mod-title">${tr("ord.changesTitle")}</div>${rows.join("")}`;
  }
  function mostraStep(n: number) {
    ncStep = n;
    document.querySelectorAll<HTMLElement>(".nc-panel").forEach((p2) => { p2.hidden = Number(p2.dataset.panel) !== n; });
    document.querySelectorAll<HTMLElement>(".nc-step").forEach((st) => {
      const sN = Number(st.dataset.s);
      st.classList.toggle("is-on", sN === n);
      st.classList.toggle("done", sN < n);
    });
    const prev = document.getElementById("nc-prev") as HTMLButtonElement;
    const next = document.getElementById("nc-next") as HTMLButtonElement;
    prev.style.visibility = n === 1 ? "hidden" : "visible";
    next.hidden = n === 3;
    aggiornaSalva();
    if (n === 3) { ncRenderRecap(); renderModRecap(); }
  }
  // Validazione minima per avanzare (l'email è richiesta solo al pagamento link)
  function validaStep(n: number): boolean {
    if (n === 1 && !ncCart.size) { ncToast(tr("ord.cartIsEmpty"), true); return false; }
    if (n === 2 && !ncSlot) { ncToast(tr("ord.chooseSlot"), true); return false; }
    if (n === 3) {
      const errCli = ncErroreCliente(null);
      if (errCli) { ncToast(errCli, true); return false; }
    }
    return true;
  }
  (document.getElementById("nc-next") as HTMLButtonElement).addEventListener("click", () => {
    if (ncStep < 3 && validaStep(ncStep)) mostraStep(ncStep + 1);
  });
  (document.getElementById("nc-prev") as HTMLButtonElement).addEventListener("click", () => {
    if (ncStep > 1) mostraStep(ncStep - 1);
  });
  // Titoli dello stepper cliccabili: salto diretto alla sezione.
  (document.getElementById("nc-steps") as HTMLDivElement).addEventListener("click", (e) => {
    const st = (e.target as HTMLElement).closest(".nc-step") as HTMLElement | null;
    if (st?.dataset.s) mostraStep(Number(st.dataset.s));
  });
  // Il form cliente serve solo a raggruppare i campi per l'autofill: mai inviarlo.
  document.getElementById("nc-cli-form")?.addEventListener("submit", (e) => e.preventDefault());
  // Riconoscimento automatico del prefisso digitato nel campo numero.
  {
    const tp = document.getElementById("nc-tel-prefix") as HTMLSelectElement | null;
    const ti = document.getElementById("nc-tel") as HTMLInputElement | null;
    if (tp && ti) collegaPrefissoTel(tp, ti);
  }
  return { nuovo: apriNc, modifica: apriNcEdit };
}
