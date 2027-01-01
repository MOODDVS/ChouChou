/**
 * IL MODALE «NUOVO / MODIFICA CLIENTE» (1/1/2027, roadmap M12).
 *
 *     <ModaliCliente lang={lang} />     nel markup della pagina
 *     apriNuovoCliente();               nello script
 *     modificaCliente(cliente);
 *
 * Il guscio e' `components/admin/modali/ModaleCliente.astro`. Salvato, avvisa
 * chi mostra i clienti (`azioni.ts`).
 */
import { CLIENT } from "../../../config/client";
import { esc } from "../../esc";
import { PREFISSI, separaPrefisso, collegaPrefissoTel } from "../../prefissi";
import { LINGUE_WIDGET } from "../../reservationI18n";
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { clientiCambiati, salvaCliente } from "./azioni";
import { iniziali, leggiPreferenze, LINGUE_MAP, tr, type Cliente } from "./dati";

interface Modale { nuovo: () => void; modifica: (c: Cliente) => void }
let modale: Modale | null = null;

export function apriNuovoCliente(): void { (modale ??= avvia()).nuovo(); }
export function modificaCliente(c: Cliente): void { (modale ??= avvia()).modifica(c); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): Modale {
  const PREFISSO_DEFAULT = PREFISSI.find((pf) => pf.code === CLIENT.paese)?.dial ?? PREFISSI[0].dial;
  // La stessa lista di prefissi del widget.
  const edPrefixEl = () => document.getElementById("cl-prefix") as HTMLSelectElement;
  edPrefixEl().innerHTML = PREFISSI.map(
    (pf) => `<option value="${pf.dial}" title="${pf.nome}">${pf.flag} ${pf.dial}</option>`
  ).join("");
  edPrefixEl().value = PREFISSO_DEFAULT;
  // Lingue pubbliche attive del sito; finche' non arrivano, FR + EN.
  let publicLangs: string[] = ["fr", "en"];
  // Lingua del cliente: pillole (lingue pubbliche attive) + "+N lingue"
  // per svelare le altre. Valore selezionato tenuto in un input nascosto.
  const edLangEl = () => document.getElementById("cl-lang") as HTMLInputElement;
  let edLangExpanded = false;
  function costruisciEdLingue(): void {
    const cont = document.getElementById("cl-langs");
    if (!cont) return;
    const sel = (edLangEl().value || "").toLowerCase();
    const pubSet = new Set(publicLangs.filter((c) => LINGUE_MAP.has(c)));
    const publiche = [...pubSet];
    const extra = LINGUE_WIDGET.map((l) => l.code).filter((c) => !pubSet.has(c));
    // se il cliente ha una lingua non pubblica, mostrala comunque
    const mostraExtra = edLangExpanded || (sel !== "" && !pubSet.has(sel));
    const pill = (code: string): string => {
      const l = LINGUE_MAP.get(code);
      if (!l) return "";
      const on = sel === code ? " is-on" : "";
      return `<button type="button" class="cl-lang-pill${on}" data-l="${code}">${l.flag} ${l.label}</button>`;
    };
    let html = publiche.map(pill).join("");
    if (mostraExtra) {
      html += extra.map(pill).join("");
    } else if (extra.length) {
      html += `<button type="button" class="cl-lang-piu" id="cl-lang-piu">+${extra.length} ${tr("cli.langsMore")}</button>`;
    }
    cont.innerHTML = html;
  }
  document.getElementById("cl-langs")?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest("button");
    if (!btn) return;
    if (btn.id === "cl-lang-piu") { edLangExpanded = true; costruisciEdLingue(); return; }
    const code = (btn as HTMLElement).dataset.l;
    if (!code) return;
    const cur = (edLangEl().value || "").toLowerCase();
    edLangEl().value = cur === code ? "" : code;  // riclic = deseleziona
    costruisciEdLingue();
  });
  // "+33 6…" o "0033…" digitato nel numero → prefisso riconosciuto e
  // spostato nella tendina, numero ripulito. Il comportamento sta in
  // prefissi.ts: qui c'era una seconda copia, con una differenza —
  // non controllava che il prefisso fosse fra le opzioni del select.
  collegaPrefissoTel(edPrefixEl(), document.getElementById("cl-phone") as HTMLInputElement);

  const edOverlay = document.getElementById("cl-overlay") as HTMLDivElement;
  const edAvatar = document.getElementById("cl-avatar") as HTMLSpanElement;
  const edUplState = document.getElementById("cl-upl-state") as HTMLParagraphElement;
  const edPhotoRm = document.getElementById("cl-photo-rm") as HTMLButtonElement;
  const edFile = document.getElementById("cl-file") as HTMLInputElement;
  let edCliente: Cliente | null = null;
  let edPhotoUrl = "";
  let edOptout = false;
  let edBlocked = false;

  function edRenderFlags() {
    const haEmail = !!(document.getElementById("cl-email") as HTMLInputElement).value.trim();
    const newsState = document.getElementById("cl-news-state") as HTMLElement;
    const newsBtn = document.getElementById("cl-news-btn") as HTMLButtonElement;
    if (!haEmail) {
      newsState.textContent = tr("cli.noEmailNoNews");
      newsState.className = "cl-hint";
      newsBtn.hidden = true;
    } else {
      newsBtn.hidden = false;
      newsState.textContent = edOptout ? tr("cli.optedOut") : tr("cli.optedIn");
      newsState.className = "cl-hint" + (edOptout ? " warn" : " ok");
      newsBtn.setAttribute("aria-checked", edOptout ? "false" : "true");
    }
    const blockState = document.getElementById("cl-block-state") as HTMLElement;
    const blockBtn = document.getElementById("cl-block-btn") as HTMLButtonElement;
    blockState.textContent = edBlocked
      ? tr("cli.blocked")
      : tr("cli.allowed");
    blockState.className = "cl-hint" + (edBlocked ? " warn" : " ok");
    blockBtn.setAttribute("aria-checked", edBlocked ? "false" : "true");
  }

  function edRenderAvatar() {
    const nome = `${(document.getElementById("cl-fname") as HTMLInputElement).value} ${(document.getElementById("cl-lname") as HTMLInputElement).value}`;
    if (edPhotoUrl) {
      edAvatar.innerHTML = `<img src="${esc(edPhotoUrl)}" alt="" />`;
    } else {
      edAvatar.textContent = iniziali(nome);
    }
    edPhotoRm.hidden = !edPhotoUrl;
  }
  function apriNuovo() {
    edCliente = null;
    edPhotoUrl = "";
    edOptout = false;
    edBlocked = false;
    (document.getElementById("cl-title") as HTMLElement).textContent = tr("cli.addClient");
    (document.getElementById("cl-block-row") as HTMLElement).hidden = true;
    for (const idc of ["cl-fname", "cl-lname", "cl-email", "cl-phone"])
      (document.getElementById(idc) as HTMLInputElement).value = "";
    edPrefixEl().value = PREFISSO_DEFAULT;
    edLangEl().value = "";
    edLangExpanded = false;
    costruisciEdLingue();
    (document.getElementById("cl-err") as HTMLElement).textContent = "";
    (document.getElementById("cl-save") as HTMLButtonElement).textContent = tr("common.add");
    edUplState.textContent = "";
    edRenderAvatar();
    edRenderFlags();
    mostraModale(edOverlay);
  }
  function apriEdit(c: Cliente) {
    edCliente = c;
    edPhotoUrl = c.photo_url ?? "";
    (document.getElementById("cl-title") as HTMLElement).textContent = tr("cli.editClient");
    (document.getElementById("cl-block-row") as HTMLElement).hidden = false;
    (document.getElementById("cl-save") as HTMLButtonElement).textContent = tr("common.save");
    edOptout = Boolean(c.newsletter_optout);
    edBlocked = Boolean(c.blocked);
    const parti = (c.name ?? "").trim().split(/\s+/).filter(Boolean);
    (document.getElementById("cl-fname") as HTMLInputElement).value = parti[0] ?? "";
    (document.getElementById("cl-lname") as HTMLInputElement).value = parti.slice(1).join(" ");
    (document.getElementById("cl-email") as HTMLInputElement).value = c.email ?? "";
    edLangEl().value = (c.lang || "").toLowerCase();
    edLangExpanded = false;
    costruisciEdLingue();
    {
      const sep = separaPrefisso(c.phone ?? "");
      edPrefixEl().value = sep?.dial ?? PREFISSO_DEFAULT;
      (document.getElementById("cl-phone") as HTMLInputElement).value = sep ? sep.resto : (c.phone ?? "");
    }
    (document.getElementById("cl-err") as HTMLElement).textContent = "";
    edUplState.textContent = "";
    edRenderAvatar();
    edRenderFlags();
    mostraModale(edOverlay);
  }
  (document.getElementById("cl-news-btn") as HTMLButtonElement).addEventListener("click", () => {
    edOptout = !edOptout;
    edRenderFlags();
  });
  (document.getElementById("cl-block-btn") as HTMLButtonElement).addEventListener("click", () => {
    edBlocked = !edBlocked;
    edRenderFlags();
  });
  (document.getElementById("cl-email") as HTMLInputElement).addEventListener("input", edRenderFlags);
  const chiudi = () => { edOverlay.hidden = true; };
  // Esc con la Libreria aperta sopra: e' per lei.
  collegaChiusura(edOverlay, chiudi, () => document.getElementById("imgpick-overlay")?.hidden === false);
  for (const idc of ["cl-fname", "cl-lname"])
    (document.getElementById(idc) as HTMLInputElement).addEventListener("input", () => {
      if (!edPhotoUrl) edRenderAvatar();
    });
  (document.getElementById("cl-upload") as HTMLButtonElement).addEventListener("click", () => edFile.click());
  // «Libreria»: la stessa ImagePicker degli altri modali, cosi' una foto
  // gia' caricata non va ricaricata una seconda volta.
  (document.getElementById("cl-photo-lib") as HTMLButtonElement).addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("imgpick:open"));
  });
  window.addEventListener("imgpick:pick", (e) => {
    // Solo se il modale e' aperto: la Libreria sta fuori da lui.
    if (edOverlay.hidden) return;
    const url = (e as CustomEvent<{ url?: string }>).detail?.url ?? "";
    if (!url) return;
    edPhotoUrl = url;
    edRenderAvatar();
    edUplState.textContent = "";
  });
  edPhotoRm.addEventListener("click", () => {
    edPhotoUrl = "";
    edRenderAvatar();
  });
  edFile.addEventListener("change", async () => {
    const file = edFile.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      edUplState.textContent = tr("cli.fileTooBig");
      return;
    }
    edUplState.textContent = tr("cli.uploading");
    try {
      const base64 = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(",")[1] ?? "");
        r.onerror = () => rej(new Error());
        r.readAsDataURL(file);
      });
      const resp = await fetch("/api/admin/upload", {
        method: "POST",
        headers: await authFresh(),
        body: JSON.stringify({ filename: file.name, data: base64 }),
      });
      const j = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !j.url) {
        edUplState.textContent = j.error ?? tr("cli.uploadError");
        return;
      }
      edPhotoUrl = j.url;
      edRenderAvatar();
      edUplState.textContent = tr("cli.photoUploaded");
    } catch {
      edUplState.textContent = tr("res.connErr");
    } finally {
      edFile.value = "";
    }
  });
  (document.getElementById("cl-save") as HTMLButtonElement).addEventListener("click", async () => {
    const errEl = document.getElementById("cl-err") as HTMLElement;
    errEl.textContent = "";
    const prenomV = (document.getElementById("cl-fname") as HTMLInputElement).value.trim();
    const cognomeV = (document.getElementById("cl-lname") as HTMLInputElement).value.trim();
    const nome = `${prenomV} ${cognomeV}`.trim();
    const emailV = (document.getElementById("cl-email") as HTMLInputElement).value.trim();
    const telGrezzo = (document.getElementById("cl-phone") as HTMLInputElement).value.trim();
    const telV = telGrezzo
      ? telGrezzo.startsWith("+") || telGrezzo.startsWith("00")
        ? telGrezzo
        : `${edPrefixEl().value} ${telGrezzo.replace(/^0/, "")}`
      : "";
    if (!cognomeV && !prenomV) {
      errEl.textContent = tr("res.nameRequired");
      return;
    }
    // Anche in modifica: il server lo pretende su OGNI scrittura, e
    // fermarlo qui significa un messaggio tradotto invece del 400 in
    // francese che arrivava dall'API.
    if (!emailV && !telV) {
      errEl.textContent = tr("cli.emailOrPhone");
      return;
    }
    const btn = document.getElementById("cl-save") as HTMLButtonElement;
    if (btn.disabled) return; // Invio due volte di fila
    btn.disabled = true;
    btn.classList.add("is-loading"); // su rete lenta un bottone solo spento non dice niente
    try {
      const corpo: Record<string, unknown> = {
        id: edCliente?.id ?? null,
        match_email: edCliente ? edCliente.email : emailV,
        match_phone: edCliente ? edCliente.phone : telV,
        name: nome,
        email: emailV,
        phone: telV,
        photo_url: edPhotoUrl || null,
        newsletter_optout: edOptout,
        lang: edLangEl().value || null,
      };
      if (edCliente) corpo.blocked = edBlocked; // in creazione il blocco non si tocca
      await salvaCliente(corpo);
      chiudi();
      avvisa(edCliente ? tr("cli.clientModified") : tr("cli.clientAdded"));
      await clientiCambiati();
    } catch (err) {
      errEl.textContent = err instanceof Error && !(err instanceof TypeError) ? err.message : tr("res.connErr");
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-loading");
    }
  });

  // Invio salva, da qualunque campo del modale: c'era nel modale morto
  // e si era perso in quello unificato.
  for (const idc of ["cl-fname", "cl-lname", "cl-email", "cl-phone"]) {
    document.getElementById(idc)?.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key !== "Enter") return;
      e.preventDefault();
      (document.getElementById("cl-save") as HTMLButtonElement).click();
    });
  }

  void leggiPreferenze().then((p) => {
    publicLangs = p.lingue;
    costruisciEdLingue(); // il modale e' gia' aperto: si aggiornano le pillole
  });
  return { nuovo: apriNuovo, modifica: apriEdit };
}
