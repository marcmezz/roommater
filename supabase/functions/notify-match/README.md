# notify-match — notifiche push quando nasce un match

Quando nel database nasce una riga in `matches`, un **Database Webhook** chiama questa Edge Function, che manda una notifica push al cercatore e a tutti i coinquilini della casa. Toccando la notifica si apre la chat del match.

La cifratura delle notifiche (RFC 8291, `aes128gcm`) e la firma VAPID (RFC 8292) sono scritte a mano con le Web Crypto API, senza librerie: funzionano su Chrome, Firefox, Edge e Safari/iPhone.

## Installazione (una volta sola)

1. **Database**: esegui `supabase/migrations/0004_push.sql` nello SQL Editor.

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

5. **Webhook** (Supabase → Database → Webhooks → Create a new hook):
   - tabella `matches`, evento **Insert**;
   - tipo **Supabase Edge Functions** (o HTTP Request verso `https://<progetto>.supabase.co/functions/v1/notify-match`), metodo POST;
   - header HTTP: `x-webhook-secret` con lo **stesso valore** di `WEBHOOK_SECRET`.

## Prova

1. Apri l'app pubblicata sul telefono. Su iPhone aggiungila prima alla schermata Home e aprila da lì.
2. Profilo → **Attiva le notifiche** → consenti.
3. Con un altro account fai scattare un match: arriva la notifica.

Se non arriva: Supabase → Edge Functions → notify-match → **Logs**. Un `401` vuol dire che il segreto del webhook non coincide. `sent: 0` vuol dire che nessun dispositivo dei due utenti ha attivato le notifiche.
