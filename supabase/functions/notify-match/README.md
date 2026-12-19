# notify-match — notifiche push per match e messaggi

Due **Database Webhook** chiamano questa Edge Function:
- **nuova riga in `matches`** → *"È un match!"* al cercatore e a tutti i coinquilini;
- **nuova riga in `messages`** → il messaggio a tutti gli altri della chat, mai a chi scrive. Chi ha la chat aperta in quel momento non viene avvisato: mentre la chat è aperta l'app imposta `match_reads.active_until` (adesso + 30 secondi, rinnovato ogni 15) e lo azzera quando esci o metti l'app in background.

Ogni messaggio ha la sua notifica (il telefono le raggruppa sotto Roommater). Toccandola si apre la chat.

La cifratura delle notifiche (RFC 8291, `aes128gcm`) e la firma VAPID (RFC 8292) sono scritte a mano con le Web Crypto API, senza librerie: funzionano su Chrome, Firefox, Edge e Safari/iPhone.

## Installazione (una volta sola)

1. **Database**: esegui `supabase/migrations/0004_push.sql` (e, per i messaggi, `0005_unread.sql` e `0007_chat_presence.sql`) nello SQL Editor.

2. **Chiavi VAPID**: dal terminale
   ```bash
   npx @pushforge/builder vapid
   ```
   - la **Public Key** va in `src/environments/environment.ts` e `environment.development.ts` (`vapidPublicKey`);
   - la **Private Key (JWK)**, cioè tutta la riga `{"alg":"ES256",...}`, va nei segreti di Supabase (punto 3). Non metterla mai nel codice.

3. **Segreti** (Supabase → Edge Functions → Secrets):
   | Nome | Valore |
   |---|---|
   | `VAPID_PRIVATE_JWK` | il JSON della chiave privata, così com'è |
   | `VAPID_CONTACT` | `mailto:tuaemail@esempio.it` |
   | `WEBHOOK_SECRET` | una stringa casuale lunga, es. l'output di `openssl rand -hex 32` |

4. **Deploy della funzione** (Supabase → Edge Functions → Deploy a new function → Via Editor): nome `notify-match`, incolla `index.ts` e fai Deploy. Poi nelle impostazioni della funzione **disattiva la verifica del JWT** ("Verify JWT"): la funzione si protegge da sola con `WEBHOOK_SECRET`.

   In alternativa con la CLI: `npx supabase functions deploy notify-match --no-verify-jwt`.

5. **Webhook** (Supabase → Integrations → Database Webhooks → Create a new hook), **due**, identici tranne la tabella:
   - tabella `matches` (il primo) e `messages` (il secondo), evento **Insert**;
   - tipo **Supabase Edge Functions** → `notify-match`, metodo POST;
   - header HTTP:
     - `x-webhook-secret` con lo **stesso valore** di `WEBHOOK_SECRET`;
     - `apikey` con la chiave **publishable** (`sb_publishable_…`): senza, il "portiere" delle Edge Functions risponde 401 `MISSING_CREDENTIALS`.

   In alternativa via SQL (dopo aver abilitato i Database Webhooks):
   ```sql
   create trigger notify_message_webhook
   after insert on public.messages
   for each row execute function supabase_functions.http_request(
     'https://<progetto>.supabase.co/functions/v1/notify-match',
     'POST',
     '{"Content-Type":"application/json","x-webhook-secret":"<SEGRETO>","apikey":"<sb_publishable_...>"}',
     '{}',
     '5000'
   );
   ```

## Prova

1. Apri l'app pubblicata sul telefono. Su iPhone aggiungila prima alla schermata Home e aprila da lì.
2. Profilo → **Attiva le notifiche** → consenti.
3. Con un altro account fai scattare un match: arriva la notifica.

Se non arriva, guarda le risposte ricevute dai webhook:
```sql
select created, status_code, content from net._http_response order by created desc limit 5;
```
- `401` con `MISSING_CREDENTIALS` → manca l'header `apikey`;
- `401` con `Unauthorized` → `x-webhook-secret` non coincide con `WEBHOOK_SECRET`;
- `Hello …` → è online la funzione di esempio, non questo codice;
- `{"sent":0}` → nessun destinatario con le notifiche attive (o stava leggendo la chat).
