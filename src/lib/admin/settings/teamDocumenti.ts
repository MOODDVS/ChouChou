/**
 * RÉGLAGES → TEAM E DOCUMENTS (16/12/2026, pulizia di settings.astro).
 *
 * Era dentro lo script unico della pagina (114 KB per otto tab). Ora e' un
 * modulo a parte, caricato con `import()` la PRIMA volta che si apre uno dei
 * due tab: chi apre Réglages per gli orari non lo scarica.
 *
 * ⚠️ Il codice e' quello di prima, spostato. Dalla pagina arrivano solo le
 * cose che usava da fuori (`ContestoTD`). `intestazioni` e' una funzione e
 * non un oggetto: la pagina riscrive l'header quando Supabase rinnova il
 * token, e qui serve sempre quello del momento.
 */
import { conAttesa } from "../attesa";
import { generaAnteprimaPdf } from "../pdfThumb";
import type { AdminLang } from "../../../i18n/adminClient";

export interface ContestoTD {
  tr: (chiave: string) => string;
  LANG: AdminLang;
  LOC: string;
  intestazioni: () => Record<string, string>;
  dpApri: (campo: HTMLInputElement) => void;
}

export function avviaTeamDocumenti({ tr, LANG, LOC, intestazioni, dpApri }: ContestoTD): void {
    // ============================================================
    // ----- Team (rubrica contatti) -----
    // ============================================================
    const TM_CATS: { k: string; label: string }[] = [
      { k: "direction", label: tr("set.tm.catDirection") },
      { k: "cuisine", label: tr("set.tm.catCuisine") },
      { k: "salle", label: tr("set.tm.catSalle") },
      { k: "admin", label: tr("set.tm.catAdmin") },
      { k: "fournisseurs", label: tr("set.tm.catFournisseurs") },
      { k: "technique", label: tr("set.tm.catTechnique") },
      { k: "marketing", label: tr("set.tm.catMarketing") },
      { k: "consultants", label: tr("set.tm.catConsultants") },
      { k: "partenaires", label: tr("set.tm.catPartenaires") },
    ];

    interface TeamMember {
      id: string; name: string; category: string; role: string | null;
      is_employee: boolean; phone: string | null; email: string | null;
      phone2: string | null; email2: string | null; company: string | null;
      website: string | null; photo_url: string | null; notes: string | null; active: boolean;
    }

    // ---------- Documents (tab Documents): PDF per categoria ----------
    const DOC_CATS: { k: string; lab: string }[] = [
      { k: "contrat", lab: tr("set.doc.catContrat") },
      { k: "facture", lab: tr("set.doc.catFacture") },
      { k: "recu", lab: tr("set.doc.catRecu") },
      { k: "legal", lab: tr("set.doc.catLegal") },
      { k: "autre", lab: tr("set.doc.catAutre") },
    ];
    interface DocAmm {
      cat: string; name: string; url: string; thumb_url: string | null; size: number; created_at: string;
      email: string | null; expires: string | null; notice_value: number | null; notice_unit: string | null; lang?: string | null;
      resiliation_at: string | null;
    }
    let dcDocs: DocAmm[] = [];
    let dcFiltro = "all";
    let dcCatScelta = "autre";
    let dcFilePronto: File | null = null;
    // Anteprima della prima pagina: parte quando si SCEGLIE il file, non
    // quando si clicca «Carica». Mentre si sceglie la categoria, pdf.js si
    // carica e la miniatura si disegna: al click e' gia' pronta.
    let dcAnteprimaPronta: Promise<string | null> | null = null;
    let dcEditDoc: DocAmm | null = null; // documento in modifica (null = upload)
    const dcGrid = document.getElementById("dc-grid") as HTMLDivElement;
    const dcStateEl = document.getElementById("dc-state") as HTMLParagraphElement;
    const dcFiltriEl = document.getElementById("dc-filtri") as HTMLDivElement;
    const dcOverlay = document.getElementById("dc-overlay") as HTMLDivElement;
    const dcCatsEl = document.getElementById("dc-cats") as HTMLDivElement;
    const dcErr = document.getElementById("dc-err") as HTMLSpanElement;
    const dcUp = document.getElementById("dc-up") as HTMLButtonElement;
    const dcFile = document.getElementById("dc-file") as HTMLInputElement;
    const DC_TRASH =
      '<svg class="dc-ico" viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>';
    const DC_PDF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>';

    const dcLab = (cat: string) => DOC_CATS.find((c) => c.k === cat)?.lab ?? cat;
    function dcPeso(b: number): string {
      if (b > 1024 * 1024) return (b / (1024 * 1024)).toFixed(1).replace(".", ",") + " Mo";
      if (b > 1024) return Math.round(b / 1024) + " Ko";
      return b + " o";
    }
    function dcData(iso: string): string {
      return iso ? new Date(iso).toLocaleDateString(LOC, { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
    }
    // Riga scadenza dei contratti: oro < 30 giorni dal limite di recesso,
    // rossa quando il limite è raggiunto/superato
    function dcEcheance(d: DocAmm): string {
      if (d.cat !== "contrat" || !d.expires) return "";
      const giorni = (d.notice_value ?? 0) * (d.notice_unit === "jours" ? 1 : 30);
      const exp = new Date(d.expires + "T12:00:00");
      const limite = new Date(exp.getTime() - giorni * 86400000);
      const fmt = (x: Date) => x.toLocaleDateString(LOC, { day: "2-digit", month: "2-digit", year: "numeric" });
      const oggi = Date.now();
      const cls = oggi >= limite.getTime() ? " dc-warn2" : limite.getTime() - oggi < 30 * 86400000 ? " dc-warn1" : "";
      const preavviso = d.notice_value ? ` · ${tr("set.doc.terminateBefore")} ${fmt(limite)}` : "";
      return `<p class="dc-date${cls}">${tr("set.doc.dueOn")} ${fmt(exp)}${preavviso}</p>`;
    }
    function dcRenderFiltri() {
      const conta = (k: string) => dcDocs.filter((d) => d.cat === k).length;
      dcFiltriEl.innerHTML =
        `<button type="button" class="tm-fil${dcFiltro === "all" ? " is-on" : ""}" data-f="all">${tr("cli.all")} (${dcDocs.length})</button>` +
        DOC_CATS.map((c) => `<button type="button" class="tm-fil${dcFiltro === c.k ? " is-on" : ""}" data-f="${c.k}">${c.lab} (${conta(c.k)})</button>`).join("");
    }
    function dcRender() {
      dcRenderFiltri();
      const lista = dcDocs.filter((d) => dcFiltro === "all" || d.cat === dcFiltro);
      if (!lista.length) {
        dcGrid.style.display = "none";
        dcStateEl.style.display = "";
        dcStateEl.textContent = dcDocs.length ? tr("set.doc.emptyCat") : tr("set.doc.empty");
        return;
      }
      dcStateEl.style.display = "none";
      dcGrid.style.display = "";
      dcGrid.innerHTML = lista
        .map((d) => `
        <div class="dc-card" data-cat="${d.cat}" data-name="${tmEsc(d.name)}">
          <a class="dc-img" href="${tmEsc(d.url)}" target="_blank" rel="noopener" title="${tr("as.openPdf")}">
            ${d.thumb_url ? `<img src="${tmEsc(d.thumb_url)}" alt="" loading="lazy" />` : `<span class="dc-ph">${DC_PDF}</span>`}
          </a>
          <div class="dc-body">
            <div class="dc-name">${tmEsc(d.name)}</div>
            <div class="dc-meta"><span class="dc-tag">${dcLab(d.cat)}</span><span class="dc-txt">${dcPeso(d.size)}</span></div>
            <p class="dc-date">${dcData(d.created_at)}</p>${dcEcheance(d)}
            ${d.resiliation_at ? `<p class="dc-date dc-resil-ok">${tr("set.doc.terminationRequested")} ${dcData(d.resiliation_at)}</p>` : ""}
          </div>
          <div class="dc-actions">
            <button type="button" class="dc-btn dc-ren" title="${tr("as.rename")}">✎</button>
            <span class="dc-spacer"></span>
            <button type="button" class="dc-btn dc-del" title="${tr("common.delete")}" aria-label="${tr("common.delete")}">${DC_TRASH}</button>
          </div>
        </div>`)
        .join("");
    }
    async function dcCarica() {
      try {
        const res = await fetch("/api/admin/docs", { headers: intestazioni() });
        if (!res.ok) throw new Error();
        dcDocs = ((await res.json()) as { documents: DocAmm[] }).documents ?? [];
        dcRender();
      } catch {
        dcStateEl.textContent = tr("sup.load.error");
      }
    }
    dcFiltriEl.addEventListener("click", (e) => {
      const t = (e.target as HTMLElement).closest(".tm-fil") as HTMLElement | null;
      if (!t?.dataset.f) return;
      dcFiltro = t.dataset.f;
      dcRender();
    });

    // Scelta file → modale categoria → upload
    (document.getElementById("dc-add") as HTMLButtonElement).addEventListener("click", () => dcFile.click());
    const dcTitle = document.getElementById("dc-title") as HTMLHeadingElement;
    const dcFnameEl = document.getElementById("dc-fname") as HTMLParagraphElement;
    const dcNomBox = document.getElementById("dc-nom-box") as HTMLElement;
    const dcNom = document.getElementById("dc-nom") as HTMLInputElement;
    const dcMail = document.getElementById("dc-mail") as HTMLInputElement;
    const dcExp = document.getElementById("dc-exp") as HTMLInputElement;
    const dcNval = document.getElementById("dc-nval") as HTMLInputElement;
    const dcNunit = document.getElementById("dc-nunit") as HTMLSelectElement;
    const dcLang = document.getElementById("dc-lang") as HTMLSelectElement;
    const LINGUE_LETTERA = ["fr", "en", "it", "nl", "es"];
    function dcRenderCats() {
      dcCatsEl.innerHTML = DOC_CATS.map((c) => `<button type="button" class="tm-fil${dcCatScelta === c.k ? " is-on" : ""}" data-c="${c.k}">${c.lab}</button>`).join("");
      (document.getElementById("dc-contrat") as HTMLElement).style.display = dcCatScelta === "contrat" ? "" : "none";
    }
    // Data di scadenza col datepicker brand della pagina
    dcExp.addEventListener("click", (e) => {
      e.stopPropagation();
      dpApri(dcExp);
    });
    (document.getElementById("dc-exp-x") as HTMLButtonElement).addEventListener("click", () => {
      dcExp.value = "";
      dcExp.dataset.iso = "";
    });
    function dcMetaPayload(): Record<string, unknown> {
      if (dcCatScelta !== "contrat") return {};
      return {
        email: dcMail.value.trim(),
        expires: dcExp.dataset.iso ?? "",
        notice_value: Number(dcNval.value || 0),
        notice_unit: dcNunit.value,
        lang: dcLang.value,
      };
    }
    function dcCompilaMeta(d: DocAmm | null) {
      dcMail.value = d?.email ?? "";
      dcExp.dataset.iso = d?.expires ?? "";
      dcExp.value = d?.expires ? dcData(d.expires) : "";
      dcNval.value = d?.notice_value ? String(d.notice_value) : "";
      dcNunit.value = d?.notice_unit === "jours" ? "jours" : "mois";
      // Lingua della lettera: quella salvata sul documento, altrimenti
      // quella dell'admin come punto di partenza ragionevole.
      dcLang.value = d?.lang && LINGUE_LETTERA.includes(d.lang) ? d.lang : LANG;
    }
    // Bottone «Demander la résiliation»: solo in MODIFICA di un contrat
    // con email di riferimento salvata e senza richiesta già inviata
    function dcAggiornaResil() {
      const btn = document.getElementById("dc-resil") as HTMLButtonElement;
      const info = document.getElementById("dc-resil-info") as HTMLElement;
      const d = dcEditDoc;
      const attivo = !!d && d.cat === "contrat" && !!d.email && !d.resiliation_at;
      btn.style.display = attivo ? "" : "none";
      btn.disabled = false;
      btn.classList.remove("confirm");
      btn.textContent = tr("set.doc.requestTermination");
      if (d?.resiliation_at) {
        info.style.display = "";
        info.textContent = `${tr("set.doc.terminationRequested")} ${dcData(d.resiliation_at)}`;
      } else {
        info.style.display = "none";
      }
    }
    (document.getElementById("dc-resil") as HTMLButtonElement).addEventListener("click", async () => {
      const d = dcEditDoc;
      const btn = document.getElementById("dc-resil") as HTMLButtonElement;
      if (!d) return;
      if (!btn.classList.contains("confirm")) {
        btn.classList.add("confirm");
        btn.textContent = tr("set.doc.sendRequestQ");
        setTimeout(() => {
          btn.classList.remove("confirm");
          btn.textContent = tr("set.doc.requestTermination");
        }, 4000);
        return;
      }
      btn.disabled = true;
      btn.textContent = tr("mk.sending");
      try {
        const res = await fetch("/api/admin/docs", {
          method: "POST",
          headers: { ...intestazioni(), "Content-Type": "application/json" },
          body: JSON.stringify({ cat: d.cat, name: d.name, resiliation: true }),
        });
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          dcErr.textContent = j.error ?? tr("set.doc.sendFail");
          dcAggiornaResil();
          return;
        }
        dcEditDoc = null;
        dcOverlay.hidden = true;
        await dcCarica();
      } catch {
        dcErr.textContent = tr("common.netErr");
        dcAggiornaResil();
      }
    });
    dcCatsEl.addEventListener("click", (e) => {
      const t = (e.target as HTMLElement).closest(".tm-fil") as HTMLElement | null;
      if (!t?.dataset.c) return;
      dcCatScelta = t.dataset.c;
      dcRenderCats();
    });
    dcFile.addEventListener("change", () => {
      const f = dcFile.files?.[0];
      dcFile.value = "";
      if (!f) return;
      if (!f.name.toLowerCase().endsWith(".pdf")) {
        dcStateEl.style.display = "";
        dcStateEl.textContent = tr("set.doc.onlyPdf");
        return;
      }
      if (f.size > 10 * 1024 * 1024) {
        dcStateEl.style.display = "";
        dcStateEl.textContent = tr("set.doc.tooBig10");
        return;
      }
      dcFilePronto = f;
      dcAnteprimaPronta = dcAnteprima(f);
      dcEditDoc = null;
      dcErr.textContent = "";
      dcTitle.textContent = tr("set.doc.newDoc");
      dcUp.textContent = tr("mk.upload");
      dcFnameEl.textContent = f.name;
      dcFnameEl.style.display = "";
      dcNomBox.style.display = "none";
      dcCompilaMeta(null);
      dcAggiornaResil();
      dcCatScelta = dcFiltro !== "all" ? dcFiltro : "autre";
      dcRenderCats();
      dcOverlay.hidden = false;
    });
    // Chiusura: le ancore del guscio condiviso (sfondo, ×, Annulla).
    // Non durante un caricamento: chiudere il modale mentre il PDF sale
    // farebbe sparire l'unico segnale che qualcosa sta succedendo.
    const dcOccupato = () => dcUp.classList.contains("is-loading");
    dcOverlay.querySelectorAll("[data-md-close]").forEach((el) => el.addEventListener("click", () => { if (!dcOccupato()) dcOverlay.hidden = true; }));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !dcOverlay.hidden && !dcOccupato()) dcOverlay.hidden = true; });

    // L'anteprima della prima pagina la fa `src/lib/admin/pdfThumb.ts`,
    // lo stesso modulo della pagina Assets. Qui c'era una SECONDA copia
    // che caricava pdf.js da cdnjs: la CSP dell'admin la bloccava e
    // l'anteprima non si generava mai, in silenzio.
    const dcAnteprima = (file: File) => generaAnteprimaPdf(file, "settings");
    dcUp.addEventListener("click", async () => {
      // ---- MODIFICA: nome + categoria + metadati contratto ----
      if (dcEditDoc) {
        dcErr.textContent = "";
        const nuovo = dcNom.value.trim();
        if (!nuovo) { dcErr.textContent = tr("as.nameRequired"); return; }
        dcUp.disabled = true;
        dcUp.classList.add("is-loading");
        try {
          const res = await fetch("/api/admin/docs", {
            method: "PATCH",
            headers: { ...intestazioni(), "Content-Type": "application/json" },
            body: JSON.stringify({
              cat: dcEditDoc.cat,
              name: dcEditDoc.name,
              new_name: nuovo,
              new_cat: dcCatScelta,
              ...dcMetaPayload(),
            }),
          });
          const j = await res.json();
          if (!res.ok) throw new Error(j.error ?? tr("us.editErr"));
          dcEditDoc = null;
          dcOverlay.hidden = true;
          await dcCarica();
        } catch (err) {
          dcErr.textContent = err instanceof Error ? err.message : tr("us.editErr");
        } finally {
          dcUp.disabled = false;
          dcUp.classList.remove("is-loading");
        }
        return;
      }
      const f = dcFilePronto;
      if (!f) return;
      dcErr.textContent = "";
      // Un PDF da 10 MB diventa ~13 MB di base64 da spedire, poi c'e'
      // l'anteprima da disegnare e una seconda chiamata: sono secondi in
      // cui un bottone solo spento sembra un click andato perso. La rotella
      // di `.is-loading` (button.css) dice che sta lavorando.
      dcUp.disabled = true;
      dcUp.classList.add("is-loading");
      try {
        const b64 = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
          r.onerror = () => reject(new Error(tr("as.fileUnreadable")));
          r.readAsDataURL(f);
        });
        const res = await fetch("/api/admin/docs", {
          method: "POST",
          headers: { ...intestazioni(), "Content-Type": "application/json" },
          body: JSON.stringify({ cat: dcCatScelta, filename: f.name, data: b64, ...dcMetaPayload() }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? tr("as.uploadFailed"));

        // Il documento e' SALVATO: da qui in poi non c'e' piu' niente da
        // aspettare. L'anteprima e' cosmetica, e prima teneva il modale
        // aperto per tutto il tempo di pdf.js (la prima volta, secondi):
        // per chi guarda era il caricamento a essere lentissimo. Ora si
        // chiude subito, la card compare con l'icona, e la miniatura la
        // sostituisce quando e' pronta.
        const cat = dcCatScelta;
        const nome = String(j.name ?? "");
        const anteprima = dcAnteprimaPronta;
        dcAnteprimaPronta = null;
        dcFilePronto = null;
        dcOverlay.hidden = true;
        dcFiltro = cat; // si atterra sulla categoria appena usata
        await dcCarica();

        void (async () => {
          const thumb = anteprima ? await anteprima : null;
          if (!thumb || !nome) return;
          const ok = await fetch("/api/admin/docs", {
            method: "POST",
            headers: { ...intestazioni(), "Content-Type": "application/json" },
            body: JSON.stringify({ cat, name: nome, thumb }),
          }).then((r) => r.ok).catch(() => false);
          if (ok) await dcCarica();
        })();
      } catch (err) {
        dcErr.textContent = err instanceof Error ? err.message : tr("as.uploadFailed");
      } finally {
        dcUp.disabled = false;
        dcUp.classList.remove("is-loading");
      }
    });

    // Azioni card: rinomina inline + elimina con conferma 2 tap
    // Cestino a due tempi, UNO SOLO armato alla volta: e' la stessa
    // guardia di Assets e Ordini. Senza, ogni bottone si arma per conto
    // suo e resta armato 3 secondi — con sei card in riga ci si ritrova
    // due o tre cestini pronti a scattare, e un click distratto cancella
    // un documento che non si stava guardando.
    let dcCestino: HTMLButtonElement | null = null;
    let dcCestinoTimer = 0;
    function dcDisarmaCestino() {
      window.clearTimeout(dcCestinoTimer);
      if (!dcCestino) return;
      dcCestino.classList.remove("confirm");
      dcCestino.innerHTML = DC_TRASH;
      dcCestino = null;
    }
    dcGrid.addEventListener("click", async (e) => {
      const t = e.target as HTMLElement;
      const card = t.closest(".dc-card") as HTMLElement | null;
      if (!t.closest(".dc-del")) dcDisarmaCestino();
      if (!card) return;
      const cat = card.dataset.cat ?? "";
      const name = card.dataset.name ?? "";

      if (t.closest(".dc-ren")) {
        const d = dcDocs.find((x) => x.cat === cat && x.name === name);
        if (!d) return;
        dcEditDoc = d;
        dcFilePronto = null;
        dcAnteprimaPronta = null;
        dcErr.textContent = "";
        dcTitle.textContent = tr("set.doc.editDoc");
        dcUp.textContent = tr("common.save");
        dcFnameEl.style.display = "none";
        dcNomBox.style.display = "";
        dcNom.value = d.name;
        dcCatScelta = d.cat;
        dcCompilaMeta(d);
        dcAggiornaResil();
        dcRenderCats();
        dcOverlay.hidden = false;
        return;
      }

      const del = t.closest(".dc-del") as HTMLButtonElement | null;
      if (del) {
        if (del !== dcCestino) {
          dcDisarmaCestino(); // il precedente torna al primo tempo
          dcCestino = del;
          del.classList.add("confirm");
          del.textContent = tr("common.confirm");
          dcCestinoTimer = window.setTimeout(dcDisarmaCestino, 3000);
          return;
        }
        dcDisarmaCestino();
        await conAttesa(del, async () => {
          const res = await fetch(`/api/admin/docs?cat=${encodeURIComponent(cat)}&name=${encodeURIComponent(name)}`, {
            method: "POST",
            headers: { ...intestazioni(), "X-Method-Override": "DELETE" },
          });
          if (!res.ok) {
            dcStateEl.style.display = "";
            dcStateEl.textContent = tr("set.gen.deleteErrDot");
            return;
          }
          await dcCarica();
        });
      }
    });
    void dcCarica();

    const tmListEl = document.getElementById("tm-list") as HTMLDivElement;
    const tmEmptyEl = document.getElementById("tm-empty") as HTMLParagraphElement;
    const tmFiltersEl = document.getElementById("tm-filters") as HTMLDivElement;
    const tmOverlay = document.getElementById("tm-overlay") as HTMLDivElement;
    const tmTitle = document.getElementById("tm-title") as HTMLHeadingElement;
    const tmName = document.getElementById("tm-name") as HTMLInputElement;
    const tmCat = document.getElementById("tm-cat") as HTMLSelectElement;
    const tmRole = document.getElementById("tm-role") as HTMLInputElement;
    const tmPhone = document.getElementById("tm-phone") as HTMLInputElement;
    const tmEmail = document.getElementById("tm-email") as HTMLInputElement;
    const tmPhone2 = document.getElementById("tm-phone2") as HTMLInputElement;
    const tmEmail2 = document.getElementById("tm-email2") as HTMLInputElement;
    const tmCompany = document.getElementById("tm-company") as HTMLInputElement;
    const tmWebsite = document.getElementById("tm-website") as HTMLInputElement;
    const tmNotes = document.getElementById("tm-notes") as HTMLTextAreaElement;
    const tmAvatarPrev = document.getElementById("tm-avatar-prev") as HTMLSpanElement;
    const tmUpload = document.getElementById("tm-upload") as HTMLButtonElement;
    const tmPhotoRm = document.getElementById("tm-photo-rm") as HTMLButtonElement;
    const tmFile = document.getElementById("tm-file") as HTMLInputElement;
    const tmUploadState = document.getElementById("tm-upload-state") as HTMLElement;
    const tmEmp = document.getElementById("tm-emp") as HTMLInputElement;
    const tmActive = document.getElementById("tm-active") as HTMLInputElement;
    const tmSave = document.getElementById("tm-save") as HTMLButtonElement;
    const tmErr = document.getElementById("tm-err") as HTMLSpanElement;

    tmCat.innerHTML = TM_CATS.map((c) => `<option value="${c.k}">${c.label}</option>`).join("");

    let team: TeamMember[] = [];
    let tmEditId: string | null = null;
    let tmFiltro = "all";
    let tmPhotoUrl = "";

    function tmEsc(s: string): string {
      return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    // Avatar: foto se presente, altrimenti pastiglia rotonda con le iniziali
    // (colore stabile derivato dal nome).
    function tmInitiali(name: string): string {
      const parts = name.trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) return "";
      if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    function tmColore(name: string): string {
      let h = 0;
      for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
      return `hsl(${h}, 42%, 40%)`;
    }
    function tmAvatarHTML(m: TeamMember): string {
      if (m.photo_url) return `<span class="tm-avatar"><img src="${tmEsc(m.photo_url)}" alt="" loading="lazy" /></span>`;
      return `<span class="tm-avatar" style="background:${tmColore(m.name)}">${tmEsc(tmInitiali(m.name))}</span>`;
    }
    function tmRenderAvatarPreview() {
      if (tmPhotoUrl) {
        tmAvatarPrev.innerHTML = `<img src="${tmEsc(tmPhotoUrl)}" alt="" />`;
        tmAvatarPrev.style.background = "";
        tmPhotoRm.style.display = "";
      } else {
        const name = tmName.value;
        tmAvatarPrev.textContent = tmInitiali(name);
        tmAvatarPrev.style.background = name.trim() ? tmColore(name) : "";
        tmPhotoRm.style.display = "none";
      }
    }

    function tmRenderFiltri() {
      const usate = new Set(team.map((m) => m.category));
      const chips = [`<button type="button" class="tm-fil${tmFiltro === "all" ? " is-on" : ""}" data-f="all">${tr("cli.all")}</button>`];
      for (const c of TM_CATS) {
        if (!usate.has(c.k)) continue;
        chips.push(`<button type="button" class="tm-fil${tmFiltro === c.k ? " is-on" : ""}" data-f="${c.k}">${c.label}</button>`);
      }
      tmFiltersEl.innerHTML = chips.join("");
    }

    const TM_ICO_PHONE = `<svg class="tm-ico-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.98.36 1.92.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.89.34 1.83.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
    const TM_ICO_MAIL = `<svg class="tm-ico-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><polyline points="22 6 12 13 2 6"/></svg>`;
    const TM_ICO_GLOBE = `<svg class="tm-ico-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`;
    function tmCardHTML(m: TeamMember): string {
      // Righe con icona in colonna fissa (icone allineate verticalmente).
      const lines: string[] = [];
      if (m.phone) {
        const p2 = m.phone2 ? ` · <a href="tel:${tmEsc(m.phone2)}">${tmEsc(m.phone2)}</a>` : "";
        lines.push(`<div class="tm-card-line"><span class="tm-card-ico">${TM_ICO_PHONE}</span><span><a href="tel:${tmEsc(m.phone)}">${tmEsc(m.phone)}</a>${p2}</span></div>`);
      } else if (m.phone2) {
        lines.push(`<div class="tm-card-line"><span class="tm-card-ico">${TM_ICO_PHONE}</span><span><a href="tel:${tmEsc(m.phone2)}">${tmEsc(m.phone2)}</a></span></div>`);
      }
      const mail = m.email || m.email2;
      if (mail) lines.push(`<div class="tm-card-line"><span class="tm-card-ico">${TM_ICO_MAIL}</span><span><a href="mailto:${tmEsc(mail)}">${tmEsc(mail)}</a></span></div>`);
      if (m.website) {
        const u = /^https?:\/\//.test(m.website) ? m.website : "https://" + m.website;
        const disp = m.website.replace(/^https?:\/\//, "").replace(/\/+$/, "");
        lines.push(`<div class="tm-card-line"><span class="tm-card-ico">${TM_ICO_GLOBE}</span><span><a href="${tmEsc(u)}" target="_blank" rel="noopener">${tmEsc(disp)}</a></span></div>`);
      }
      const dettInner =
        (m.company ? `<div class="tm-card-company">${tmEsc(m.company)}</div>` : "") +
        lines.join("") +
        (m.notes ? `<div class="tm-card-note">${tmEsc(m.notes)}</div>` : "");
      const dettagli = dettInner ? `<div class="tm-card-details">${dettInner}</div>` : "";
      return `
        <div class="tm-card${m.active ? "" : " is-off"}">
          <div class="tm-card-head">
            ${tmAvatarHTML(m)}
            <div class="tm-card-id">
              <div class="tm-card-nameline">
                <span class="tm-card-name">${tmEsc(m.name)}</span>
                ${m.is_employee ? `<span class="tm-badge emp">${tr("set.tm.employee")}</span>` : ""}
              </div>
              ${m.role ? `<span class="tm-card-role">${tmEsc(m.role)}</span>` : ""}
              ${dettagli}
            </div>
          </div>
          <div class="tm-card-actions">
            <button type="button" class="tm-ibtn edit" data-edit="${m.id}" aria-label="${tr("common.edit")}">✎</button>
            <button type="button" class="tm-ibtn del" data-del="${m.id}" aria-label="${tr("common.delete")}">✕</button>
          </div>
        </div>`;
    }

    function tmRender() {
      tmRenderFiltri();
      const visibili = team.filter((m) => tmFiltro === "all" || m.category === tmFiltro);
      if (visibili.length === 0) {
        tmListEl.innerHTML = "";
        tmEmptyEl.style.display = "block";
        return;
      }
      tmEmptyEl.style.display = "none";
      const html: string[] = [];
      for (const c of TM_CATS) {
        const membri = visibili.filter((m) => m.category === c.k);
        if (membri.length === 0) continue;
        html.push(
          `<div class="tm-group"><div class="tm-group-title">${c.label}</div><div class="tm-cards">${membri.map(tmCardHTML).join("")}</div></div>`
        );
      }
      tmListEl.innerHTML = html.join("");
    }

    async function tmCarica() {
      try {
        const res = await fetch("/api/admin/team", { headers: intestazioni() });
        const j = await res.json();
        team = j.team ?? [];
        tmRender();
      } catch {
        tmListEl.innerHTML = "";
        tmEmptyEl.textContent = tr("sup.load.error");
        tmEmptyEl.style.display = "block";
      }
    }

    function tmApri(m: TeamMember | null) {
      tmEditId = m?.id ?? null;
      tmTitle.textContent = m ? tr("set.tm.editContact") : tr("set.tm.newContact");
      tmErr.textContent = "";
      tmName.value = m?.name ?? "";
      tmCat.value = m?.category ?? "direction";
      tmRole.value = m?.role ?? "";
      tmPhone.value = m?.phone ?? "";
      tmEmail.value = m?.email ?? "";
      tmPhone2.value = m?.phone2 ?? "";
      tmEmail2.value = m?.email2 ?? "";
      tmCompany.value = m?.company ?? "";
      tmWebsite.value = m?.website ?? "";
      tmNotes.value = m?.notes ?? "";
      tmEmp.checked = m?.is_employee ?? false;
      tmActive.checked = m ? m.active : true;
      tmPhotoUrl = m?.photo_url ?? "";
      tmUploadState.textContent = "";
      tmRenderAvatarPreview();
      tmOverlay.hidden = false;
    }
    function tmChiudi() {
      tmOverlay.hidden = true;
    }

    document.getElementById("tm-add")?.addEventListener("click", () => tmApri(null));
    // Chiusura: le ancore del guscio condiviso (sfondo, ×, Annulla).
    tmOverlay.querySelectorAll("[data-md-close]").forEach((el) => el.addEventListener("click", tmChiudi));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !tmOverlay.hidden) tmChiudi(); });

    // Aggiorna le iniziali mentre si scrive il nome (se non c'è foto)
    tmName.addEventListener("input", () => {
      if (!tmPhotoUrl) tmRenderAvatarPreview();
    });

    // Upload foto (riusa /api/admin/upload, bucket popups)
    tmUpload.addEventListener("click", () => tmFile.click());
    tmFile.addEventListener("change", async () => {
      const file = tmFile.files?.[0];
      if (!file) return;
      if (file.size > 4 * 1024 * 1024) {
        tmUploadState.textContent = tr("cli.fileTooBig");
        return;
      }
      tmUpload.disabled = true;
      tmUploadState.textContent = tr("cli.uploading");
      try {
        const base64 = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result).split(",")[1] ?? "");
          r.onerror = () => rej(new Error());
          r.readAsDataURL(file);
        });
        const resp = await fetch("/api/admin/upload", {
          method: "POST",
          headers: { ...intestazioni(), "Content-Type": "application/json" },
          body: JSON.stringify({ filename: file.name, data: base64 }),
        });
        const j = await resp.json();
        if (!resp.ok) {
          tmUploadState.textContent = j.error ?? tr("cli.uploadError");
          return;
        }
        tmPhotoUrl = j.url;
        tmRenderAvatarPreview();
        tmUploadState.textContent = tr("cli.photoUploaded");
      } catch {
        tmUploadState.textContent = tr("res.connErr");
      } finally {
        tmUpload.disabled = false;
        tmFile.value = "";
      }
    });
    tmPhotoRm.addEventListener("click", () => {
      tmPhotoUrl = "";
      tmUploadState.textContent = "";
      tmRenderAvatarPreview();
    });

    tmFiltersEl.addEventListener("click", (e) => {
      const el = (e.target as HTMLElement).closest(".tm-fil") as HTMLElement | null;
      if (!el) return;
      tmFiltro = el.dataset.f ?? "all";
      tmRender();
    });

    tmSave.addEventListener("click", async () => {
      const payload = {
        id: tmEditId ?? undefined,
        name: tmName.value.trim(),
        category: tmCat.value,
        role: tmRole.value.trim(),
        phone: tmPhone.value.trim(),
        email: tmEmail.value.trim(),
        phone2: tmPhone2.value.trim(),
        email2: tmEmail2.value.trim(),
        company: tmCompany.value.trim(),
        website: tmWebsite.value.trim(),
        photo_url: tmPhotoUrl,
        notes: tmNotes.value.trim(),
        is_employee: tmEmp.checked,
        active: tmActive.checked,
      };
      if (!payload.name) {
        tmErr.textContent = tr("res.nameRequired");
        return;
      }
      tmErr.textContent = "";
      tmSave.disabled = true;
      try {
        const res = await fetch("/api/admin/team", {
          method: tmEditId ? "PUT" : "POST",
          headers: { ...intestazioni(), "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const j = await res.json();
        if (!res.ok) {
          tmErr.textContent = j.error ?? tr("common.saveErr");
          return;
        }
        tmChiudi();
        await tmCarica();
      } catch {
        tmErr.textContent = tr("res.connErr");
      } finally {
        tmSave.disabled = false;
      }
    });

    let tmDelPending: string | null = null;
    let tmDelTimer: number | undefined;
    tmListEl.addEventListener("click", async (e) => {
      const t = e.target as HTMLElement;
      const edit = t.closest("[data-edit]") as HTMLElement | null;
      if (edit) {
        const m = team.find((x) => x.id === edit.dataset.edit);
        if (m) tmApri(m);
        return;
      }
      const del = t.closest("[data-del]") as HTMLElement | null;
      if (del) {
        const id = del.dataset.del!;
        if (tmDelPending === id) {
          window.clearTimeout(tmDelTimer);
          tmDelPending = null;
          await conAttesa(del, async () => {
            try {
              const res = await fetch("/api/admin/team?id=" + id, { method: "POST", headers: { ...intestazioni(), "X-Method-Override": "DELETE" } });
              if (res.ok) await tmCarica();
            } catch {
              /* noop */
            }
          });
          return;
        }
        tmDelPending = id;
        del.classList.add("confirm");
        del.textContent = tr("common.confirm");
        window.clearTimeout(tmDelTimer);
        tmDelTimer = window.setTimeout(() => {
          tmDelPending = null;
          del.classList.remove("confirm");
          del.textContent = "✕";
        }, 3000);
      }
    });

    tmCarica();
}
