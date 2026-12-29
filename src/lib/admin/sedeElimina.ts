/**
 * ELIMINARE UNA SEDE CHE HA DATI COLLEGATI — il lavoro (29/12/2026).
 *
 * Le regole (gruppi, piano) stanno in `sedeEliminaRegole.ts`; il lavoro
 * sulle RIGHE lo fa la funzione SQL `elimina_sede` (#108), tutto o niente.
 * Qui: il conteggio, la chiamata, i DOCUMENTI nello Storage e l'export.
 *
 * ⚠️ I DOCUMENTI NON SONO RIGHE. Stanno nel bucket sotto `sedi/<id>/…` e
 * l'SQL non li vede. Si toccano DOPO la funzione, quando le righe sono gia'
 * passate: se lo Storage si ferma a meta' restano dei file nella cartella
 * della sede cancellata (si ritrovano e si spostano a mano), mai una
 * sede ancora viva con i suoi documenti spariti.
 */
import { supabaseAdmin } from "../db";
import { bucketDocs } from "./bucketDocs";
import { pianoPer, riepiloga, leggiErrore, type Riga, type Modo, type Riepilogo } from "./sedeEliminaRegole";
import { creaZip, versoCsv } from "../zipSemplice";

export type Esito<T> = { ok: true; valore: T } | { ok: false; errore: ReturnType<typeof leggiErrore> };

/** Quante righe puntano alla sede, colonna per colonna. */
export async function datiDiSede(sedeId: string): Promise<Esito<Riga[]>> {
  const { data, error } = await supabaseAdmin.rpc("dati_di_sede", { sede: sedeId });
  if (error) {
    console.error(`[sedeElimina] dati_di_sede: ${error.code ?? "?"} ${error.message ?? ""}`);
    const e = leggiErrore(`${error.code ?? ""} ${error.message ?? ""}`);
    return { ok: false, errore: e.tipo === "altro" && error.code === "PGRST202" ? { tipo: "migrazione" } : e };
  }
  const righe = ((data ?? []) as { tabella: string; colonna: string; n: number | string }[])
    .map((r) => ({ tabella: String(r.tabella), colonna: String(r.colonna), n: Number(r.n) || 0 }));
  return { ok: true, valore: righe };
}

/** Tutti i file sotto un percorso del bucket (le cartelle di categoria
 *  sono un livello, le anteprime `.thumb-…` stanno accanto ai PDF). */
async function elencaFile(bucket: string, prefisso: string, prof = 0): Promise<string[]> {
  if (prof > 3) return [];
  const out: string[] = [];
  try {
    const { data } = await supabaseAdmin.storage.from(bucket).list(prefisso, { limit: 1000 });
    for (const f of data ?? []) {
      if (!f.name) continue;
      const p = `${prefisso}/${f.name}`;
      // `list()` rende anche le cartelle: hanno `id` nullo.
      if (f.id === null) out.push(...(await elencaFile(bucket, p, prof + 1)));
      else out.push(p);
    }
  } catch {
    /* bucket o cartella assenti: niente */
  }
  return out;
}

/** I PDF della sede (non le anteprime), per dirlo nel modale. */
export async function contaDocumenti(sedeId: string): Promise<number> {
  const file = await elencaFile(await bucketDocs(), `sedi/${sedeId}`);
  return file.filter((p) => !p.split("/").pop()?.startsWith(".")).length;
}

export interface Panoramica extends Riepilogo { documenti: number }

export async function panoramica(sedeId: string): Promise<Esito<Panoramica>> {
  const d = await datiDiSede(sedeId);
  if (!d.ok) return d;
  return { ok: true, valore: { ...riepiloga(d.valore), documenti: await contaDocumenti(sedeId) } };
}

/** I file della sede: nella cartella della sede di arrivo, o via. */
async function sistemaDocumenti(sedeId: string, verso: string | null): Promise<void> {
  const bucket = await bucketDocs();
  const file = await elencaFile(bucket, `sedi/${sedeId}`);
  if (!file.length) return;
  if (!verso) {
    for (let i = 0; i < file.length; i += 100) {
      const { error } = await supabaseAdmin.storage.from(bucket).remove(file.slice(i, i + 100));
      if (error) console.error(`[sedeElimina] remove: ${error.message}`);
    }
    return;
  }
  for (const da of file) {
    const a = `sedi/${verso}/` + da.slice(`sedi/${sedeId}/`.length);
    const { error } = await supabaseAdmin.storage.from(bucket).move(da, a);
    if (error) { console.error(`[sedeElimina] move ${da}: ${error.message}`); continue; }
    await supabaseAdmin.from("admin_docs_meta").update({ path: a }).eq("path", da);
  }
}

export interface Risultato { spostate: number; staccate: number; cancellate: number }

/**
 * Sposta, stacca e cancella come chiede il piano, poi cancella la sede.
 * Il conteggio si rifa' QUI, non si prende dal browser: il piano si compone
 * sulle tabelle che ci sono adesso.
 */
export async function eliminaSede(sedeId: string, modo: Modo, verso: string | null, scelte: Record<string, unknown>): Promise<Esito<Risultato>> {
  const d = await datiDiSede(sedeId);
  if (!d.ok) return d;
  const piano = pianoPer(d.valore, modo, scelte);
  const { data, error } = await supabaseAdmin.rpc("elimina_sede", { sede: sedeId, verso: modo === "sposta" ? verso : null, piano });
  if (error) {
    console.error(`[sedeElimina] elimina_sede: ${error.code ?? "?"} ${error.message ?? ""}`);
    return { ok: false, errore: leggiErrore(`${error.code ?? ""} ${error.message ?? ""}`) };
  }
  // I documenti seguono la scelta del gruppo «ufficio».
  const tieniDocumenti = modo === "sposta" && scelte.ufficio !== "cancella";
  await sistemaDocumenti(sedeId, tieniDocumenti ? verso : null);
  const r = (Array.isArray(data) ? data[0] : data) as Partial<Risultato> | null;
  return { ok: true, valore: { spostate: Number(r?.spostate ?? 0), staccate: Number(r?.staccate ?? 0), cancellate: Number(r?.cancellate ?? 0) } };
}

/** Tutte le righe che puntano alla sede: un CSV per tabella, in un .zip. */
export async function esportaSede(sedeId: string): Promise<Esito<Uint8Array>> {
  const d = await datiDiSede(sedeId);
  if (!d.ok) return d;
  const file: { nome: string; dati: string }[] = [];
  // La scheda della sede, per sapere di chi era tutto il resto.
  const { data: sede } = await supabaseAdmin.from("locations").select("*").eq("id", sedeId).maybeSingle();
  if (sede) file.push({ nome: "point-de-vente.csv", dati: versoCsv([sede as Record<string, unknown>]) });
  for (const r of d.valore) {
    const righe: Record<string, unknown>[] = [];
    for (let da = 0; ; da += 1000) {
      const { data, error } = await supabaseAdmin.from(r.tabella).select("*").eq(r.colonna, sedeId).range(da, da + 999);
      if (error) { console.error(`[sedeElimina] export ${r.tabella}: ${error.message}`); break; }
      righe.push(...((data ?? []) as Record<string, unknown>[]));
      if (!data || data.length < 1000) break;
    }
    if (!righe.length) continue;
    const nome = r.colonna === "location_id" ? r.tabella : `${r.tabella}-${r.colonna}`;
    file.push({ nome: `${nome}.csv`, dati: versoCsv(righe) });
  }
  return { ok: true, valore: creaZip(file) };
}
