// =====================================================================
// Roommater — Edge Function "notify-match"
//
// La chiamano due Database Webhook:
//   - nuova riga in "matches"  → "È un match!" al cercatore e ai coinquilini
//   - nuova riga in "messages" → il messaggio a tutti gli altri della chat
//     (mai a chi scrive, e non a chi ha la chat aperta in questo momento)
//
// Segreti da impostare su Supabase (Edge Functions → Secrets):
//   VAPID_PRIVATE_JWK  la chiave privata VAPID (il JSON stampato da: npx @pushforge/builder vapid)
//   VAPID_CONTACT      es. mailto:tuonome@email.it
//   WEBHOOK_SECRET     una stringa lunga e casuale, la stessa messa nell'header dei webhook
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY li fornisce Supabase da solo.
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';

interface MatchRecord {
  id: string;
  house_id: string;
  seeker_id: string;
}

interface MessageRecord {
  id: number;
  match_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

interface WebhookPayload {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  record: Record<string, unknown> | null;
}

interface Subscription {
  endpoint: string;
  profile_id: string;
  p256dh: string;
  auth: string;
}

/** Una notifica da mandare a un gruppo di persone */
interface Outgoing {
  profileIds: string[];
  title: string;
  body: string;
  url: string;
  /** Notifiche con lo stesso tag si sostituiscono invece di accumularsi */
  tag: string;
}

/** Chi ha letto la chat negli ultimi 45 secondi la sta guardando: niente push */
const READING_WINDOW_MS = 45_000;

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
);

const VAPID_PRIVATE_JWK = Deno.env.get('VAPID_PRIVATE_JWK') ?? '';
const VAPID_CONTACT = Deno.env.get('VAPID_CONTACT') ?? '';
const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET') ?? '';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  // Solo i nostri webhook possono chiamarci
  if (!WEBHOOK_SECRET || req.headers.get('x-webhook-secret') !== WEBHOOK_SECRET) {
    return new Response('Unauthorized', { status: 401 });
  }

  const payload = (await req.json()) as WebhookPayload;
  if (payload.type !== 'INSERT' || !payload.record) {
    return json({ skipped: true });
  }

  try {
    let outgoing: Outgoing[];
    if (payload.table === 'matches') {
      outgoing = await forNewMatch(payload.record as unknown as MatchRecord);
    } else if (payload.table === 'messages') {
      outgoing = await forNewMessage(payload.record as unknown as MessageRecord);
    } else {
      return json({ skipped: true });
    }
    return json(await deliver(outgoing));
  } catch (err) {
    console.error('notify-match', err);
    return json({ error: 'internal_error' }, 500);
  }
});

// ---------- Chi avvisare, e con che testo ----------

/** Dati comuni di un match: casa, coinquilini, cercatore */
async function matchContext(houseId: string, seekerId: string) {
  const [houseRes, membersRes, seekerRes] = await Promise.all([
    supabase.from('houses').select('title').eq('id', houseId).single(),
    supabase.from('house_members').select('profile_id, profiles(display_name)').eq('house_id', houseId),
    supabase.from('profiles').select('display_name').eq('id', seekerId).single(),
  ]);
  if (houseRes.error) throw houseRes.error;
  if (membersRes.error) throw membersRes.error;
  if (seekerRes.error) throw seekerRes.error;

  const members = (membersRes.data ?? []) as unknown as {
    profile_id: string;
    profiles: { display_name: string } | null;
  }[];

  return {
    houseTitle: houseRes.data.title as string,
    seekerName: seekerRes.data.display_name as string,
    memberIds: members.map((m) => m.profile_id),
    names: new Map<string, string>([
      [seekerId, seekerRes.data.display_name as string],
      ...members.map((m) => [m.profile_id, m.profiles?.display_name ?? 'Qualcuno'] as [string, string]),
    ]),
    mateNames: joinNames(members.flatMap((m) => (m.profiles ? [m.profiles.display_name] : []))),
  };
}

async function forNewMatch(match: MatchRecord): Promise<Outgoing[]> {
  const ctx = await matchContext(match.house_id, match.seeker_id);
  const url = `/chat/${match.id}`;
  const tag = `chat-${match.id}`;
  return [
    {
      profileIds: [match.seeker_id],
      title: 'È un match! 🏠',
      body: `Tu e ${ctx.mateNames || 'la casa'} vi piacete. Scrivetevi per conoscervi!`,
      url,
      tag,
    },
    {
      profileIds: ctx.memberIds,
      title: 'È un match! 🏠',
      body: `${ctx.seekerName} vorrebbe venire a vivere in "${ctx.houseTitle}". Scrivetegli!`,
      url,
      tag,
    },
  ];
}

async function forNewMessage(message: MessageRecord): Promise<Outgoing[]> {
  const { data: match, error } = await supabase
    .from('matches')
    .select('id, house_id, seeker_id')
    .eq('id', message.match_id)
    .single();
  if (error) throw error;

  const ctx = await matchContext(match.house_id, match.seeker_id);
  const everyone = [match.seeker_id as string, ...ctx.memberIds];

  // Tutti tranne chi ha scritto e chi ha la chat aperta in questo momento
  const since = new Date(Date.now() - READING_WINDOW_MS).toISOString();
  const { data: reading, error: readsError } = await supabase
    .from('match_reads')
    .select('profile_id')
    .eq('match_id', message.match_id)
    .gte('last_read_at', since);
  if (readsError) throw readsError;
  const busy = new Set([message.sender_id, ...(reading ?? []).map((r) => r.profile_id as string)]);
  const recipients = everyone.filter((id) => !busy.has(id));

  const sender = ctx.names.get(message.sender_id) ?? 'Qualcuno';
  return [
    {
      profileIds: recipients,
      title: `${sender} · ${ctx.houseTitle}`,
      body: shorten(message.body, 140),
      url: `/chat/${message.match_id}`,
      tag: `chat-${message.match_id}`,
    },
  ];
}

// ---------- Invio ----------

async function deliver(outgoing: Outgoing[]): Promise<{ sent: number; removed: number }> {
  let sent = 0;
  let removed = 0;

  for (const item of outgoing) {
    if (item.profileIds.length === 0) continue;

    const { data: subs, error } = await supabase
      .from('push_subscriptions')
      .select('endpoint, profile_id, p256dh, auth')
      .in('profile_id', item.profileIds);
    if (error) throw error;

    for (const sub of (subs ?? []) as Subscription[]) {
      const status = await sendPush(sub, {
        // Formato del service worker di Angular: un tocco apre la chat
        notification: {
          title: item.title,
          body: item.body,
          icon: '/icons/icon-192x192.png',
          badge: '/icons/icon-96x96.png',
          tag: item.tag,
          renotify: true, // stessa chat: sostituisce la notifica ma vibra di nuovo
          data: {
            onActionClick: {
              default: { operation: 'navigateLastFocusedOrOpen', url: item.url },
            },
          },
        },
      });

      if (status === 404 || status === 410) {
        // Iscrizione scaduta (app disinstallata, permesso revocato): la togliamo
        await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        removed++;
      } else if (status >= 200 && status < 300) {
        sent++;
      } else {
        console.error('Push non consegnata', status, sub.endpoint.slice(0, 60));
      }
    }
  }

  return { sent, removed };
}

async function sendPush(sub: Subscription, payload: unknown): Promise<number> {
  return sendWebPush(
    { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
    payload,
    { privateJwk: JSON.parse(VAPID_PRIVATE_JWK), contact: VAPID_CONTACT },
  );
}

// ---------- Piccoli aiuti ----------

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// ---------- Web Push (RFC 8291 aes128gcm + VAPID RFC 8292), solo Web Crypto ----------

interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface Vapid {
  privateJwk: JsonWebKey;
  contact: string;
}

const enc = new TextEncoder();

function b64uDecode(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function b64uEncode(bytes: Uint8Array<ArrayBuffer>): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8);
  return new Uint8Array(bits);
}

/** Firma VAPID: un JWT ES256 per il servizio push del browser */
async function vapidAuthorization(endpoint: string, vapid: Vapid): Promise<string> {
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64uEncode(
    enc.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: vapid.contact,
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const { d: _d, key_ops: _ops, ...publicJwk } = vapid.privateJwk;
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    { ...vapid.privateJwk, key_ops: ['sign'] },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, enc.encode(unsigned)),
  );
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    { ...publicJwk, key_ops: ['verify'] },
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['verify'],
  );
  const rawPublic = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
  return `vapid t=${unsigned}.${b64uEncode(signature)}, k=${b64uEncode(rawPublic)}`;
}

/** Cifra il messaggio per quel browser (aes128gcm, un solo record) */
async function encryptPayload(target: PushTarget, payload: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = b64uDecode(target.p256dh);
  const authSecret = b64uDecode(target.auth);

  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256),
  );

  const ikm = await hkdf(authSecret, ecdhSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plaintext = concat(payload, new Uint8Array([2])); // 0x02 = ultimo record
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext));

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096);
  return concat(salt, recordSize, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}

/** Manda una push e restituisce lo status HTTP del servizio push */
async function sendWebPush(target: PushTarget, data: unknown, vapid: Vapid, ttlSeconds = 86400): Promise<number> {
  const body = await encryptPayload(target, enc.encode(JSON.stringify(data)));
  const res = await fetch(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(target.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttlSeconds),
      Urgency: 'high',
    },
    body,
  });
  return res.status;
}
