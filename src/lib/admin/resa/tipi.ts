/** I DATI DI UNA PRENOTAZIONE nell'admin, come li rende `/api/admin/reservations`. */
export interface Resa {
  id: string;
  date: string;
  heure: string;
  service_key: string | null;
  people: number;
  zone: string | null;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  lang: string;
  high_chair: boolean;
  quiet: boolean;
  business: boolean;
  company: string | null;
  birthday?: boolean;
  special_event?: boolean;
  seated_at?: string | null;
  table_minutes?: number | null;
  extra_minutes?: number;
  spent_cents?: number | null;
  notes: string | null;
  status: string;
  source?: string | null;
  tables?: string[] | null; // id dei tavoli assegnati (plan de salle, #37)
  recontact?: boolean; // "à recontacter" (fermeture d'une section, #43)
}

/** La configurazione che serve a prenotare, dentro la risposta del giorno. */
export interface ConfigResa {
  slot_minutes: number;
  services: { key: string; from: string; to: string; hold?: number; slot?: number; days?: number[] }[];
  zones: string[];
  capacity?: number;
  zone_seats?: Record<string, number>;
  timezone?: string;
}

export interface Chiusura { service_key: string; reason: string }
export interface ChiusuraZona { zone: string; reason: string }
export interface Fascia { id: string; service_key: string; from: string; to: string; reason: string }

/** La risposta di `GET /api/admin/reservations?date=`. */
export interface RispostaGiorno {
  reservations: Resa[];
  closures?: Chiusura[];
  zone_closures?: ChiusuraZona[];
  ranges?: Fascia[];
  special_open?: boolean;
  special_services?: string[] | null;
  hold_minutes?: number;
  arrivi_a_mano?: boolean;
  config?: ConfigResa;
  missing?: boolean;
}

/** Un giorno letto, tenuto in memoria (`dati.ts`). */
export interface GiornoResa {
  letto: number;
  rese: Resa[];
  chiusure: Chiusura[];
  chiusureZone: ChiusuraZona[];
  speciale: boolean;
  serviziSpeciali: string[] | null;
}

/** Un servizio della giornata, in minuti. */
export interface ServizioGiorno { key: string; label: string; da: number; a: number; hold: number; slot: number; days: number[] }
