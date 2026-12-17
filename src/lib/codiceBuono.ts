/**
 * IL CODICE DI UN BUONO REGALO — `ARION-7K2P-9QXM` (estratto da
 * `api/admin/gift-cards.ts` il 17/12/2026: lo usa anche la vendita sul sito,
 * `api/bon-cadeau.ts`, e due generatori diversi vorrebbero dire due formati).
 */
import { randomInt } from "node:crypto";
import { datiRistorante } from "./ristorante";
import type { Ambito } from "./admin/sede";

// Alfabeto senza caratteri ambigui (niente 0/O, 1/I)
const ALF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Prefisso del codice: le 5 iniziali del nome del ristorante (Réglages →
 * Général, fallback client.ts), accenti tolti, solo A-Z0-9.
 * Es. « Bella Napoli » → BELLA. Fallback: BON.
 */
export async function prefissoCodice(ambito: Ambito): Promise<string> {
  try {
    const dati = await datiRistorante(ambito);
    const n = String(dati.nome ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "")
      .slice(0, 5);
    return n || "BON";
  } catch {
    return "BON";
  }
}

export function generaCodice(prefisso: string): string {
  let blocco = "";
  for (let i = 0; i < 8; i++) {
    if (i === 4) blocco += "-";
    // ⚠️ Generatore crittografico: il codice di un buono E' il buono (chi lo
    // conosce lo spende). Con Math.random era prevedibile (audit 12/11/2026).
    blocco += ALF[randomInt(ALF.length)];
  }
  return prefisso + "-" + blocco;
}
