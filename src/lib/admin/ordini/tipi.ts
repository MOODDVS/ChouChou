/** GLI ORDINI nell'admin, come li rende `GET /api/admin/orders`. */
export type Item = {
  id: string;
  /** Stringa completa «Margherita — 33 cm (Sans gluten)»: c'e' SEMPRE, anche sugli ordini vecchi. */
  name: string;
  /** Pezzi separati: solo dagli ordini fatti dopo il 10/09/2026. */
  base_name?: string;
  variant_label?: string;
  /** Chiave del formato scelto, quando il piatto ne ha. */
  variant?: string;
  qty: number;
  price_cents: number;
  notes: string;
};
export type Order = {
  id: string;
  status: string;
  pickup_time: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  items: Item[];
  total_cents: number;
  lang: string | null;
  created_at: string;
  refunded_cents?: number;
  stripe_session_id?: string | null;
  supplement_due_cents?: number;
  refund_due_cents?: number;
  supplement_paid_at?: string | null;
  payment_method?: string | null;
  /** #29 — 'web' (dal sito) o 'manual' (creato dall'admin): il nastro. */
  source?: string | null;
  /** #90 — chi l'ha preso (palmare): il filtro «Palmare». */
  taken_by_id?: string | null;
  taken_by_name?: string | null;
  /** #82 — da asporto ('pickup', o assente) oppure al tavolo ('table'). */
  service?: string | null;
  /** Come si chiamava QUEL tavolo quel giorno: e’ cio’ che si dice a voce. */
  table_label?: string | null;
  reservation_id?: string | null;
  /** #84 — dove portarla (jsonb), solo se `service = 'delivery'`. */
  delivery_address?: unknown;
  /** #85 — quanto e' costata la consegna (gia' dentro `total_cents`). */
  delivery_fee_cents?: number | null;
  /** #86 — la mancia lasciata pagando online (gia' dentro `total_cents`). */
  tip_cents?: number | null;
  /** #89 — «pronto» segnato prima dell'incasso (cliente gia' chiamato). */
  ready_at?: string | null;
  /** #101 — l'ordine per un altro giorno aspetta l'apertura per il
   *  ticket e il suono. Nel futuro = ancora in attesa. */
  announce_at?: string | null;
  /** Quanto la seduta del tavolo ha gia' pagato a pezzi dal palmare
   *  (`table_payments`, 26/10/2026): lo stesso numero su ogni ordine
   *  del tavolo. */
  parziale_cents?: number;
};
