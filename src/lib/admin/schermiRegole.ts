/**
 * LE TRE SCHERMATE DEL MOTORE (31/12/2026, Enzo) — il bottone nell'header
 * («Changer d'écran») apre un modale con:
 *  - Admin: tutte le pagine (`/admin`);
 *  - Salle: la sala del banco (`/admin/sala`: mappa, prenotazioni, ordini);
 *  - Terminal / Palmare: la sala del cameriere (`/admin/salle`).
 * Regole pure, senza database: le usano l'header dell'admin e la testa del
 * palmare.
 */
import { puoVederePagina, type Ruolo } from "./permessiRegole";

export type Schermo = "admin" | "sala" | "palmare";

export const SCHERMI: { k: Schermo; href: string }[] = [
  { k: "admin", href: "/admin" },
  { k: "sala", href: "/admin/sala" },
  { k: "palmare", href: "/admin/salle" },
];

/** Su quale schermata si e' adesso, dal percorso. */
export function schermoDi(percorso: string): Schermo {
  const p = String(percorso ?? "").replace(/\/+$/, "");
  if (p === "/admin/sala") return "sala";
  if (p === "/admin/salle" || p.startsWith("/admin/salle/")) return "palmare";
  return "admin";
}

/**
 * Chi puo' cambiare schermata: super admin e admin sempre; un utente se ha
 * Réservations o Commandes — le stesse pagine che servono a usare la sala.
 * Il telefono del locale (ruolo «palmare») no: ha solo la sua sala.
 */
export function puoCambiareSchermo(ctx: Parameters<typeof puoVederePagina>[1] & { ruolo: Ruolo }): boolean {
  if (ctx.ruolo === "palmare") return false;
  if (ctx.ruolo === "super" || ctx.ruolo === "admin") return true;
  return puoVederePagina("reservations", ctx) || puoVederePagina("orders", ctx);
}
