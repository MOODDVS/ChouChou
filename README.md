# RestoHub — Template

Motore admin per ristoranti (Astro SSR + Supabase + Stripe + Resend):
commandes, réservations con plan de salle, clients CRM, menu + lunch,
statistiques, marketing (pop-up, newsletter con segmenti e programmate,
coupons), assets, documents con scadenze contratti, permessi per pagina e tab.

**Questo repo è il TEMPLATE**: la fonte della verità del motore. Ogni cliente
è un repo separato creato da qui con la storia git condivisa.

- **Setup di un nuovo cliente e aggiornamenti** → [`SETUP.md`](SETUP.md)
- **Architettura del motore** → [`ENGINE.md`](ENGINE.md)
- **Migrazioni database (in ordine)** → [`supabase/MIGRATIONS.md`](supabase/MIGRATIONS.md)

## Prove nel browser

`npm run prova` costruisce il motore, lo accende contro un Postgres in memoria
(lo schema vero, `supabase/TUTTO.sql`) e clicca come un ristoratore: accesso,
tutte le pagine su PC / iPad / telefono, ordini, incassi, rimborsi, clienti,
prenotazioni, palmare, Sala; e dal sito ordine, prenotazione e QR al tavolo.
Un paio di minuti.

- Non tocca nessun database vero, non manda email, non muove soldi: le chiavi
  del `.env` si coprono, Stripe e Resend sono finti (`prove/senza-rete.mjs`).
- Serve Google Chrome. Gli attrezzi (40 MB) si scaricano alla prima volta in
  `node_modules/.cache/prova`, fuori da `package.json`: i clienti e il server
  non li scaricano.
- `npm run prova -- commandes` un giro solo · `--guarda` col browser visibile ·
  `PROVA_FUSO=Asia/Dubai npm run prova` un ristorante in un altro fuso.
- `scripts/sync-clienti.sh` le lancia da solo prima di mandare il motore ai
  clienti; `--senza-prova` per un'urgenza.
- Un guasto trovato in produzione diventa un passo in `prove/giri/`.

©2026 MOODD — admin@moodd.online
